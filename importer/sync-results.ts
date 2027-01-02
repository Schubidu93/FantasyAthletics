// Ergebnisse von World Athletics (Profilseiten der neuen WA-Website, siehe wa-site.ts) – so wenige Abrufe wie möglich:
//
// MODUS=neu   (stündlich 8–23 Uhr): alle Kader-Athleten (ihre Punkte zählen), dazu die HOURLY am längsten nicht
//             geprüften übrigen Athleten und Athleten mit neuer Leistung in der Topliste, aber fehlendem Ergebnis.
// MODUS=nacht (3 Uhr): neue Athleten, alle Kader-Athleten und ein Siebtel der übrigen (fängt Korrekturen ab).
// Wettkampf-Signal (neu/nacht): Wettkämpfe bis 5 Tage nach dem Ende (bekannt aus Ergebnissen oder dem Kalender) – ihre
//             Ergebnisseite zeigt alle Teilnehmer, fehlende Pool-Athleten werden im selben Lauf nachgeladen.
// MODUS=voll  (von Hand): alle Athleten für RESULT_YEARS komplett.
// Die Profilseite zeigt die neueste Saison des Athleten, ältere Jahre lädt fetchAthleteResults wie die Jahresauswahl der Seite.
//
// Danach: geteilte Finals und Vorrunden auflösen, Wettkämpfe speichern, Punkte (rebuild_results),
// Saisonwertungen und fällige Stichtage (run_maintenance).
//
// Umgebung: SUPABASE_URL, SUPABASE_SERVICE_KEY, MODUS, optional RESULT_YEARS (nur MODUS=voll, z. B. "2026"),
//           WA_CONCURRENCY, WA_SITE_URL (Tests)
import { adminClient, chunked, currentYear, rpc, run, selectAll } from "./supabase";
import { blocksFromDays, championshipPlacing, combinedPlace, distanceInPartTitle, partTitle, isPrelimRace, isSplitFinal, prelimPlacing, racesForCompetition, PRELIM_CATEGORIES,
  type EventBlock, type SiteDayView } from "./placings";
import { SIGNAL_DAYS, SIGNAL_MAX, competitionMisses } from "./competition-signal";
import { TOPLIST_DAYS, toplistMisses } from "./toplist-signal";
import { RateLimitError, sleep, type WaResult } from "./wa";
import { adoptKnown, countChanges, fetchAthleteResults, fetchCompetitionCategory, fetchCompetitionDays } from "./wa-site";

const CONCURRENCY = Number(process.env.WA_CONCURRENCY ?? 2);
const MODE = (process.env.MODUS || "neu") as "neu" | "nacht" | "voll";
/** stündlich zusätzlich geprüfte Athleten (16 Läufe am Tag: jeder Athlet etwa alle drei bis vier Tage, zusammen mit der Nacht) */
const HOURLY = Number(process.env.WA_HOURLY ?? 30);
const db = adminClient();
/** Detailergebnisse nur für neue oder kürzliche Ergebnisse laden (ältere sind gelöst oder bleiben offen): jeder Wettkampf
 *  kostet eine Abfrage je Tag */
const DETAIL_DAYS = 14;
/** Wettkampf ist selbst eine Meisterschaft (dann gibt es kein offenes Rennen daneben) */
/** Ergebnisseiten der Wettkämpfe (alle Tage), je Lauf nur einmal geladen: Wettkampf-Signal und Detailergebnisse */
const dayCache = new Map<number, Promise<SiteDayView[]>>();
const CHAMPIONSHIP = /\bCh\.|Championships?|Meisterschaft|Kampioenschap/i;
type Row = Record<string, unknown>;
type Athlete = { slug: string; id: number; name: string };
type Job = { slug: string; id: number; year: number };
/** eingebetteter Meisterschaftsplatz eines Ergebnisses (separates Update, siehe saveResults) */
type ChampRow = { athlete_id: string; date: string; discipline: string; wa_race: string; competition: string; not_legal: boolean;
                  place: number; category: string | null };

await run(db, async () => {
  const started = new Date().toISOString();
  const Y = currentYear();
  const { athletes, rostered } = await loadAthletes();
  if (!athletes.length) return "Keine Athleten im Pool – zuerst den Athletenpool laden";
  const names = new Map(athletes.map((a) => [a.slug, a.name]));
  const bySlug = new Map(athletes.map((a) => [a.slug, a]));

  // ---- Was muss geladen werden? -------------------------------------------------------------
  const plan = await planJobs(athletes, new Set(rostered), Y);
  if (MODE !== "voll") plan.summary += await toplistSignal(bySlug, plan.add, started);
  const { jobs, add } = plan;
  if (!jobs.length) {
    await rpc(db, "refresh_pool", {});   // Pool-Rang aktuell halten (z. B. nach Nachträgen oder geänderter Wertung)
    await rpc(db, "run_maintenance");
    return `${plan.summary} – nichts zu laden`;
  }

  // ---- Einzelabruf mit WA-Punkten -----------------------------------------------------------
  const f = fetcher();
  await f.load(jobs);
  // Wettkampf-Signal: fehlende Teilnehmer neuer Wettkämpfe gleich mitladen
  if (MODE !== "voll" && !f.throttled) {
    const more = await competitionSignal(f.rows, bySlug, add, started);
    if (more.jobs.length) {
      await f.load(more.jobs);
      plan.summary += `; Wettkämpfe: ${more.jobs.length} Athleten aus ${more.competitions} Wettkämpfen nachgeladen`;
    }
  }
  const { rows, loaded, unavailable, failures, throttled } = f;
  if (failures.length > Math.max(5, jobs.length / 4)) throw new Error(`Zu viele Fehler:\n${failures.slice(0, 50).join("\n")}`);
  const years = [...new Set(loaded.map((j) => j.year))];

  // schon bekannte Ergebnisse behalten ihre bisherigen Namen (siehe adoptKnown)
  const existing = await loadExisting(loaded, years);
  const adopted = adoptKnown(rows, existing);
  // Doppelte Schlüssel innerhalb eines Batches würden den Upsert abbrechen.
  const unique = [...new Map(rows.map((r) => [resultKey(r), r])).values()];
  const status = async () => {
    if (failures.length || throttled) {
      await db.from("sync_status").update({ ok: false,
        message: throttled ? "World Athletics bremst – Rest folgt beim nächsten Abruf" : `${failures.length} Athleten nicht geladen` }).eq("id", 1);
    }
  };
  const problems = (throttled ? `\nWA bremst (429) – Lauf vorzeitig beendet, ${jobs.length - loaded.length} offen` : "") +
    (failures.length ? `\n${failures.length} Fehler:\n${failures.slice(0, 20).join("\n")}` : "");
  // nichts Neues (der Normalfall bei den stündlichen Kontrollen): keine Neuberechnung
  const changes = countChanges(unique, existing);
  if (!changes) {
    await saveSync([...loaded, ...unavailable], started);
    await rpc(db, "run_maintenance");
    await status();
    return `${plan.summary}; ${loaded.length} Athleten/Jahre geprüft (${unavailable.length} ohne Daten für das Jahr) – keine Änderungen${problems}`;
  }

  const before = new Set(existing.map(resultKey));
  const since = new Date(Date.parse(started) - DETAIL_DAYS * 864e5).toISOString().slice(0, 10);
  const fresh = (r: Row) => MODE === "voll" || !before.has(resultKey(r)) || String(r.date) >= since;
  const { summary: placings, champs } = years.length ? await resolveEventPlacings(unique, years, names, fresh) : { summary: "", champs: [] };
  await saveResults(unique, champs, loaded, years, started);
  await saveSync([...loaded, ...unavailable], started);
  await saveCompetitions(unique, started);

  // Punkte, Saisonwertung, Stichtage
  const scored = years.length ? await rpc<number>(db, "rebuild_results", { p_from: `${Math.min(...years)}-01-01` }) : 0;
  for (const y of new Set([...years, Y])) await rpc(db, "refresh_season_stats", { p_year: y });
  // nachts: WA-Punkteformel für Nachträge aus den aktuellen Daten neu berechnen
  if (MODE !== "neu") console.log(`WA-Punktetabellen: ${await rpc<number>(db, "fit_scoring_coefficients", {})}`);
  // Disziplingruppe und Pool-Rang aus den Punkten des Bezugsjahrs neu bestimmen – nach jedem Abruf mit neuen Ergebnissen,
  // damit die Reihenfolge im Pool zu den angezeigten Punkten passt
  await rpc(db, "refresh_pool", {});
  await rpc(db, "run_maintenance");
  await status();

  return `${plan.summary}; geladen: ${loaded.length} Athleten/Jahre (${unavailable.length} ohne Daten für das Jahr), ` +
    `${unique.length} Ergebnisse (${adopted} schon bekannt, ${changes} Änderungen), ${scored} mit Punkten; ${placings}${problems}`;
});

/** Athleten des Laufs: Pool und alle, die gerade in einem Kader stehen (mit ATHLETE_IDS nur diese); dazu die Kader-Athleten */
async function loadAthletes(): Promise<{ athletes: Athlete[]; rostered: string[] }> {
  const pool = await selectAll<{ id: string; wa_id: number | null; name: string }>((a, b) =>
    db.from("athletes").select("id, wa_id, name").not("pool_rank", "is", null).order("id").range(a, b));
  const rostered = [...new Set((await selectAll<{ athlete_id: string }>((a, b) =>
    db.from("roster_entries").select("athlete_id").is("released_on", null).order("id").range(a, b))).map((r) => r.athlete_id))];
  const extra = rostered.filter((s) => !pool.some((p) => p.id === s));
  const more = extra.length ? (await db.from("athletes").select("id, wa_id, name").in("id", extra)).data ?? [] : [];
  // ATHLETE_IDS (z. B. „Athlet hinzufügen“): nur diese Athleten laden
  const only = (process.env.ATHLETE_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const chosen = only.length ? (await db.from("athletes").select("id, wa_id, name").in("id", only)).data ?? [] : [...pool, ...more];
  const athletes = chosen.filter((a) => a.wa_id || /^wa-\d+$/.test(a.id))
    .map((a) => ({ slug: a.id, id: Number(a.wa_id ?? a.id.slice(3)), name: a.name }));
  return { athletes, rostered };
}

/** Aufträge (Athlet und Jahr) je Modus; add() nimmt weitere auf und meldet, ob der Auftrag neu war */
async function planJobs(athletes: Athlete[], inRoster: Set<string>, Y: number) {
  const jobs: Job[] = [];
  const add = (a: Athlete, year: number) => {
    if (jobs.some((j) => j.slug === a.slug && j.year === year)) return false;
    jobs.push({ slug: a.slug, id: a.id, year });
    return true;
  };
  const synced = MODE === "voll" ? [] : await selectAll<{ athlete_id: string; year: number; checked_at: string }>((a, b) =>
    db.from("athlete_sync").select("athlete_id, year, checked_at").in("year", [Y, Y - 1]).order("athlete_id").range(a, b));
  const at = new Map(synced.map((s) => [`${s.athlete_id}|${s.year}`, s.checked_at]));
  const squad = athletes.filter((a) => inRoster.has(a.slug));
  const others = athletes.filter((a) => !inRoster.has(a.slug) && at.has(`${a.slug}|${Y}`));
  /** übrige Athleten, am längsten nicht geprüfte zuerst */
  const oldest = (n: number) => [...others]
    .sort((a, b) => String(at.get(`${a.slug}|${Y}`)).localeCompare(String(at.get(`${b.slug}|${Y}`)))).slice(0, n);

  let summary: string;
  if (MODE === "voll") {
    const years = (process.env.RESULT_YEARS || String(Y)).split(",").map((y) => Number(y.trim())).filter(Boolean);
    for (const a of athletes) for (const y of years) add(a, y);
    summary = `voll (${years.join(", ")})`;
  } else if (MODE === "nacht") {
    // neu im Pool: einmal komplett; Kader-Athleten jede Nacht, dazu ein Siebtel der übrigen (im Januar auch das Vorjahr,
    // solange die Profilseite es noch zeigt)
    const fresh = athletes.filter((a) => !at.has(`${a.slug}|${Y}`));
    const january = new Date().getMonth() === 0;
    const rest = oldest(Math.ceil(others.length / 7));
    for (const a of [...fresh, ...squad, ...rest]) { add(a, Y); if (january) add(a, Y - 1); }
    summary = `nacht: ${fresh.length} neue Athleten, ${squad.length} aus Kadern, ${rest.length} weitere zur Kontrolle`;
  } else {
    const rest = oldest(HOURLY);
    for (const a of [...squad, ...rest]) add(a, Y);
    summary = `stündlich: ${squad.length} aus Kadern, ${rest.length} weitere`;
  }
  return { jobs, add, summary };
}

/** Toplisten-Signal (stündlich und nachts): neue Leistung in der Topliste, Ergebnis fehlt → Athlet nachladen */
async function toplistSignal(bySlug: Map<string, Athlete>, add: (a: Athlete, year: number) => boolean, started: string) {
  const today = started.slice(0, 10);
  const since = new Date(Date.parse(today) - TOPLIST_DAYS * 864e5).toISOString().slice(0, 10);
  const tl = (await selectAll<{ athlete_id: string; date: string }>((a, b) =>
    db.from("toplist_entries").select("athlete_id, date").gte("date", since).order("athlete_id").range(a, b)))
    .filter((e) => bySlug.has(e.athlete_id));
  if (!tl.length) return "";
  const ids = [...new Set(tl.map((e) => e.athlete_id))];
  const have = new Set<string>(), checked = new Map<string, string>();
  await chunked(ids, 100, async (chunk) => {
    const { data: res, error } = await db.from("wa_results").select("athlete_id, date").in("athlete_id", chunk).gte("date", since);
    if (error) throw new Error(`wa_results: ${error.message}`);
    for (const r of res ?? []) have.add(`${r.athlete_id}|${r.date}`);
    const { data: sy, error: e2 } = await db.from("athlete_sync").select("athlete_id, year, checked_at").in("athlete_id", chunk);
    if (e2) throw new Error(`athlete_sync: ${e2.message}`);
    for (const r of sy ?? []) checked.set(`${r.athlete_id}|${r.year}`, r.checked_at);
  });
  const misses = toplistMisses(tl, have, checked, started);
  for (const m of misses) add(bySlug.get(m.athlete_id)!, m.year);
  return misses.length ? `; Topliste: ${misses.length} Athleten mit fehlendem Ergebnis nachgeladen` : "";
}

/** Profilseiten abrufen (CONCURRENCY gleichzeitig, mit Pausen); bremst WA (429), endet der Abruf und der Rest folgt beim nächsten Lauf */
function fetcher() {
  const state = { rows: [] as Row[], loaded: [] as Job[], unavailable: [] as Job[], failures: [] as string[], throttled: false };
  const queue: Job[] = [];
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const results = await fetchAthleteResults(job.id, job.year);
        if (!results) state.unavailable.push(job);   // Jahr steht nicht (mehr) auf der Profilseite: nichts ändern
        for (const r of results ?? []) state.rows.push(toRow(job, r));
        if (results) state.loaded.push(job);
      } catch (e) {
        if (e instanceof RateLimitError) {
          state.throttled = true;
          queue.length = 0;
          break;
        }
        state.failures.push(`${job.slug}/${job.year}: ${(e as Error).message}`);
      }
      await sleep(300 + Math.random() * 500);
    }
  }
  return Object.assign(state, {
    async load(jobs: Job[]) {
      queue.push(...jobs);
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    },
  });
}

/** Ergebnis der Profilseite → Zeile für wa_results */
function toRow(job: Job, r: WaResult): Row {
  return {
    athlete_id: job.slug, date: r.date, competition: r.competition, venue: r.venue,
    discipline: r.discipline, country: r.country, category: r.category,
    race: r.race, place: r.place, wa_race: r.race, wa_place: r.place,
    placing_round: null, placing_place: null,
    mark: r.mark, result_score: r.resultScore, remark: r.remark, wind: r.wind, not_legal: r.notLegal,
    wa_competition_id: r.competitionId, wa_event_id: r.eventId, imported_at: new Date().toISOString(), source: "wa",
  };
}

/** gespeicherte WA-Ergebnisse der geladenen Athleten in den geladenen Jahren (Vergleich und bisherige Namen) */
async function loadExisting(loaded: Job[], years: number[]) {
  const existing: Row[] = [];
  for (const year of years) {
    await chunked(loaded.filter((l) => l.year === year).map((l) => l.slug), 100, async (chunk) => {
      existing.push(...await selectAll<Row>((a, b) => db.from("wa_results")
        .select("athlete_id, date, wa_event_id, wa_race, mark, not_legal, competition, discipline, venue, wind, result_score, wa_place, category, remark")
        .in("athlete_id", chunk).eq("source", "wa").gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).order("id").range(a, b)));
    });
  }
  return existing;
}

/** Stand merken (auch für Jahre, die die Profilseite nicht zeigt: sonst würden sie jede Nacht erneut versucht) */
async function saveSync(jobs: Job[], started: string) {
  await chunked(jobs.map((l) => ({ athlete_id: l.slug, year: l.year, checked_at: started })), 500, async (chunk) => {
    const { error } = await db.from("athlete_sync").upsert(chunk, { onConflict: "athlete_id,year" });
    if (error) throw new Error(`athlete_sync: ${error.message}`);
  });
}

/** Ergebnisse speichern, eingebettete Meisterschaftsplätze setzen und von WA entfernte Ergebnisse löschen */
async function saveResults(unique: Row[], champs: ChampRow[], loaded: Job[], years: number[], started: string) {
  await chunked(unique, 500, async (chunk) => {
    const { error } = await db.from("wa_results").upsert(chunk, { onConflict: "athlete_id,date,discipline,wa_race,competition,not_legal" });
    if (error) throw new Error(`wa_results: ${error.message}`);
  });
  // Eingebettete Meisterschaften: Platz separat setzen (nicht im Upsert, damit Einträge des Admins bleiben)
  for (const c of champs) {
    const { error } = await db.from("wa_results").update({ champ_place: c.place, champ_category: c.category })
      .match({ athlete_id: c.athlete_id, date: c.date, discipline: c.discipline, wa_race: c.wa_race, competition: c.competition,
               not_legal: c.not_legal });
    if (error) throw new Error(`Meisterschaftsplatz: ${error.message}`);
  }
  // Ergebnisse, die WA nicht mehr führt (Korrekturen), für die erfolgreich geladenen Athleten entfernen
  for (const year of years) {
    const slugs = loaded.filter((l) => l.year === year).map((l) => l.slug);
    await chunked(slugs, 100, async (chunk) => {
      const { error } = await db.from("wa_results").delete().in("athlete_id", chunk).eq("source", "wa")
        .gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).lt("imported_at", started);
      if (error) throw new Error(`wa_results löschen: ${error.message}`);
    });
  }
}

/** Wettkämpfe (Name und Kategorie bei mehreren Teilen setzt danach refresh_competition_index: der höchste Teil) */
async function saveCompetitions(unique: Row[], started: string) {
  const competitions = new Map<string, Row>();
  for (const r of unique) {
    if (!r.wa_competition_id) continue;
    const slug = `wa-c${r.wa_competition_id}`;
    const prev = competitions.get(slug);
    const d = String(r.date);
    competitions.set(slug, {
      // Cross: Distanzangabe ("- XC 7.5km") gehört zum Rennen, nicht zum Wettkampf
      id: slug, name: String(r.competition).replace(/\s*-\s*XC\s*[\d.,]+\s*km$/i, ""), venue: r.venue, country: r.country, category: r.category,
      start_date: prev && String(prev.start_date) < d ? prev.start_date : d,
      end_date: prev && String(prev.end_date) > d ? prev.end_date : d,
      loaded_at: started,
    });
  }
  await chunked([...competitions.values()], 500, async (chunk) => {
    const { error } = await db.from("competitions").upsert(chunk, { onConflict: "id" });
    if (error) throw new Error(`competitions: ${error.message}`);
  });
}

/**
 * Wettkampf-Signal: alle Wettkämpfe, die vor höchstens SIGNAL_DAYS Tagen zu Ende gingen (aus den Ergebnissen dieses Laufs, den
 * gespeicherten Wettkämpfen und dem Kalender), werden auf ihrer Ergebnisseite geprüft; Pool-Athleten darauf ohne Ergebnis → Aufträge.
 */
async function competitionSignal(rows: Row[], bySlug: Map<string, Athlete>, add: (a: Athlete, year: number) => boolean, started: string) {
  const today = started.slice(0, 10);
  const since = new Date(Date.parse(today) - SIGNAL_DAYS * 864e5).toISOString().slice(0, 10);
  const dates = new Map<number, string>();   // Wettkampf -> letzter Tag
  const note = (id: number, d: string) => { if (id && d >= since && d <= today && !(String(dates.get(id) ?? "") >= d)) dates.set(id, d); };
  for (const r of rows) if (r.wa_competition_id) note(Number(r.wa_competition_id), String(r.date));
  const { data: comps, error } = await db.from("competitions").select("id, end_date").like("id", "wa-c%").gte("end_date", since);
  if (error) throw new Error(`competitions: ${error.message}`);
  for (const c of comps ?? []) note(Number(String(c.id).slice(4)), String(c.end_date));
  const { data: cal, error: e2 } = await db.from("calendar_events").select("id, start_date, end_date")
    .gte("start_date", new Date(Date.parse(since) - 14 * 864e5).toISOString().slice(0, 10)).lte("start_date", today);
  if (e2) throw new Error(`calendar_events: ${e2.message}`);
  for (const c of cal ?? []) note(Number(c.id), String(c.end_date ?? c.start_date));
  if (!dates.size) return { jobs: [] as Job[], competitions: 0 };
  // wer hat welche dieser Wettkämpfe schon (gespeichert oder in diesem Lauf geladen)
  const have = new Set<string>();
  await chunked([...dates.keys()], 100, async (chunk) => {
    const res = await selectAll<{ athlete_id: string; wa_competition_id: number }>((a, b) => db.from("wa_results")
      .select("athlete_id, wa_competition_id").in("wa_competition_id", chunk).order("id").range(a, b));
    for (const r of res) have.add(`${r.athlete_id}|${r.wa_competition_id}`);
  });
  for (const r of rows) if (r.wa_competition_id) have.add(`${r.athlete_id}|${r.wa_competition_id}`);
  const check = [...dates.keys()].sort((a, b) => dates.get(b)!.localeCompare(dates.get(a)!)).slice(0, SIGNAL_MAX);
  const known = new Set(bySlug.keys());
  const jobs: Job[] = [];
  let competitions = 0;
  for (const c of check) {
    let days: SiteDayView[];
    try {
      if (!dayCache.has(c)) { await sleep(500); dayCache.set(c, Promise.resolve(await fetchCompetitionDays(c))); }
      days = await dayCache.get(c)!;
    } catch (e) {
      if (e instanceof RateLimitError) break;
      console.warn(`Wettkampf-Signal ${c}: ${(e as Error).message}`);
      continue;
    }
    const year = Number(dates.get(c)!.slice(0, 4));
    const before = jobs.length;
    for (const slug of competitionMisses(days, c, known, have)) {
      const a = bySlug.get(slug)!;
      if (add(a, year)) jobs.push({ slug, id: a.id, year });
    }
    if (jobs.length > before) competitions++;
  }
  return { jobs, competitions };
}

/** Schlüssel eines WA-Ergebnisses (wie der eindeutige Schlüssel von wa_results): Rückenwind-Leistung und gültige Leistung
 *  derselben Runde sind zwei Ergebnisse */
function resultKey(r: { athlete_id?: unknown; date?: unknown; discipline?: unknown; wa_race?: unknown; competition?: unknown; not_legal?: unknown }) {
  return [r.athlete_id, r.date, r.discipline, r.wa_race, r.competition, r.not_legal ? "w" : ""].join("|");
}

/**
 * Platzierungen aus den Detailergebnissen des Events:
 * - Finals mit mehreren Läufen (F1, F2, ...) -> kombinierte Platzierung, gewertet als Lauf "F"
 * - letzte Runde vor dem Finale bei OW/DF/GW/GL -> placing_round P9/P10, placing_place (0 = Q/q)
 * Bereits aufgelöste Ergebnisse werden aus der DB übernommen, jedes Event nur einmal geladen.
 */
async function resolveEventPlacings(rows: Row[], years: number[], names: Map<string, string>, fresh: (r: Row) => boolean) {
  const champs: ChampRow[] = [];
  const split = rows.filter((r) => isSplitFinal(String(r.wa_race)));
  const prelims = rows.filter((r) => isPrelimRace(String(r.wa_race)) && PRELIM_CATEGORIES.includes(String(r.category)));
  // Meisterschaft im offenen Rennen (z. B. DM im Hannover-Marathon): eigener Block mit eigener Wertung. Früher stand der Titel
  // im Wettkampfnamen („… - German Marathon Ch.“), auf der neuen Website nennt das Ergebnis nur die Kategorie der Meisterschaft (B).
  const champRows = rows.filter((r) => r.wa_competition_id && r.wa_event_id &&
    (/ - .*(\bCh\.|Championships?)/i.test(String(r.competition)) || (r.category === "B" && !CHAMPIONSHIP.test(String(r.competition)))));
  // Cross und Straßenlauf mit krummer Distanz: die Strecke steht nur in der Überschrift des Wettkampfteils („XC 7.5km“,
  // „Non-standard distance 4.737 Mile“) → wie früher an den Wettkampfnamen hängen (cross_km/road_km lesen sie dort)
  const cross = rows.filter((r) => distanceInPartTitle(String(r.discipline)) &&
    !/ - (XC |Non-standard distance)/i.test(String(r.competition)) && r.wa_competition_id && r.wa_event_id && fresh(r));
  if (!split.length && !prelims.length && !champRows.length && !cross.length) return { summary: "keine Detailergebnisse nötig", champs };

  const key = resultKey;
  type Known = { athlete_id: string; date: string; discipline: string; wa_race: string; competition: string; not_legal: boolean;
                 race: string; place: number | null; placing_round: string | null; placing_place: number | null;
                 category: string | null; champ_place: number | null };
  const known = new Map<string, Known>();
  const prev = await selectAll<Known>((a, b) => db.from("wa_results")
    .select("athlete_id, date, discipline, wa_race, competition, not_legal, race, place, placing_round, placing_place, category, champ_place")
    .or("and(race.eq.F,wa_race.neq.F,wa_race.neq.),placing_round.not.is.null,champ_place.not.is.null")
    .gte("date", `${Math.min(...years)}-01-01`).lte("date", `${Math.max(...years)}-12-31`)
    .order("id").range(a, b));
  for (const r of prev) known.set(key(r), r);
  const who = (r: Row) => ({ id: Number(String(r.athlete_id).slice(3)), name: names.get(String(r.athlete_id)) });

  // je Wettkampf einmal alle Tage laden, nacheinander (Pausen zwischen den Abfragen)
  const days = dayCache;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(f: () => Promise<T>) => { const p = queue.then(f); queue = p.catch(() => undefined); return p; };
  const blocksFor = async (r: Row): Promise<EventBlock[]> => {
    const c = Number(r.wa_competition_id);
    if (!days.has(c)) {
      days.set(c, serial(() => sleep(500).then(() => fetchCompetitionDays(c))).catch((e) => {
        console.warn(`Detailergebnisse Wettkampf ${c}: ${(e as Error).message}`);
        return [];
      }));
    }
    return blocksFromDays(await days.get(c)!, Number(r.wa_event_id));
  };
  const categories = new Map<number, Promise<string | null>>();
  const mainCategory = (r: Row) => {
    const c = Number(r.wa_competition_id);
    if (!categories.has(c)) {
      categories.set(c, serial(() => fetchCompetitionCategory(c, String(r.date), r.country ? String(r.country) : null)).catch((e) => {
        console.warn(`Kategorie Wettkampf ${c}: ${(e as Error).message}`);
        return null;
      }));
    }
    return categories.get(c)!;
  };
  const racesFor = async (r: Row) => racesForCompetition(await blocksFor(r), String(r.competition));

  let crossCount = 0;
  for (const r of cross) {
    const title = partTitle(await blocksFor(r), who(r));
    if (title && /^XC\s*[\d.,]+\s*km$|^Non-standard distance/i.test(title)) {
      r.competition = `${r.competition} - ${title}`;
      crossCount++;
    }
  }

  let champCount = 0;
  for (const r of champRows) {
    const prev = known.get(key(r));
    if (prev?.champ_place) {
      // schon bekannt (auch von Hand): Kategorie der Hauptwertung beibehalten
      if (prev.category) r.category = prev.category;
      continue;
    }
    if (!fresh(r)) continue;
    const c = championshipPlacing(await blocksFor(r), who(r), String(r.discipline));
    if (!c) continue;
    // Platzierung im offenen Rennen nach dessen Kategorie (unbekannt: lieber keine als die der Meisterschaft)
    const main = await mainCategory(r);
    r.category = main;
    if (!main) console.warn(`Kategorie des offenen Rennens unbekannt: ${key(r)}`);
    champs.push({ athlete_id: String(r.athlete_id), date: String(r.date), discipline: String(r.discipline), wa_race: String(r.wa_race),
                  competition: String(r.competition), not_legal: !!r.not_legal, place: c.place, category: c.category ?? "B" });
    champCount++;
    console.log(`Meisterschaft: ${key(r)} → ${c.title} Platz ${c.place} (${c.category}), Rennen ${main}`);
  }

  const stats = { finals: 0, finalsOpen: 0, prelims: 0, prelimsOpen: 0 };
  for (const r of split) {
    const prev = known.get(key(r));
    let place = prev?.race === "F" ? prev.place : null;
    if (place === null && r.wa_competition_id && r.wa_event_id && fresh(r)) {
      place = combinedPlace(await racesFor(r), r.mark as string | null, who(r), String(r.discipline));
    }
    if (place !== null) {
      r.race = "F";
      r.place = place;
      stats.finals++;
    } else {
      // Ohne kombinierte Platzierung bleibt es beim Lauf F1/F2 -> keine Platzierungspunkte.
      stats.finalsOpen++;
      console.warn(`Keine kombinierte Platzierung für ${key(r)}`);
    }
  }
  for (const r of prelims) {
    const prev = known.get(key(r));
    let placing = prev?.placing_round ? { round: prev.placing_round, place: prev.placing_place } : null;
    if (!placing && r.wa_competition_id && r.wa_event_id && fresh(r)) {
      placing = prelimPlacing(await racesFor(r), who(r), String(r.discipline));
    }
    if (placing) {
      r.placing_round = placing.round;
      r.placing_place = placing.place;
      stats.prelims++;
    } else {
      // z. B. Vorlauf vor einem Halbfinale: keine Platzierungspunkte (aber erneuter Versuch beim nächsten Import)
      stats.prelimsOpen++;
    }
  }
  return { summary: `geteilte Finals: ${stats.finals} kombiniert, ${stats.finalsOpen} offen; ` +
    `Vorrunden: ${stats.prelims} gewertet, ${stats.prelimsOpen} ohne Wertung; Meisterschaften im offenen Rennen: ${champCount}; ` +
    `Cross-Strecken: ${crossCount} von ${cross.length}`, champs };
}
