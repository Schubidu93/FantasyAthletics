// Wettkampfkalender: kommende Wettkämpfe aus dem WA-Kalender (Seite „Calendar & results“, JSON von /en/api/competitions).
// Grenzen: weltweit ab Gold Label (OW, DF, GW, GL), in Europa ab A, in den Ländern aus pool_nations (Deutschland,
// Niederlande) ab E – für Bahn, Straße und Cross.
// Das Programm (Disziplin-Kürzel je Geschlecht) kommt gleich mit: Disziplinen für Erwachsene (keine Staffeln/Jugend) und
// daraus die Bereiche (calendar_events.areas: Lauf, Sprint, Hürden, Sprung, Wurf, Mehrkampf, Gehen); ohne Programm Art und Name.
// Wettkämpfe ganz ohne Disziplinen für Erwachsene fallen weg.
// Täglich im Ablauf „Athletenpool laden“. Umgebung: SUPABASE_URL, SUPABASE_SERVICE_KEY.
import { adminClient, chunked } from "./supabase";
import { calendarAreas, irrelevantChampionship, programme, seniorEvents } from "./calendar-filter";
import { fetchCompetitions } from "./wa-site";

const db = adminClient();
const DAYS_AHEAD = 365;
const CATEGORY_IDS: Record<string, number> = { OW: 4, DF: 11, GW: 5, GL: 6, A: 1 };
const TOP = ["OW", "DF", "GW", "GL"];
const HOME_CATEGORIES = [...TOP, "A", "B", "C", "D", "E"];   // in den Pool-Ländern
const KIND_OF: [RegExp, "track" | "road" | "cross"][] = [[/track/i, "track"], [/road/i, "road"], [/cross/i, "cross"]];

const main = async () => {
  const started = new Date().toISOString();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const from = iso(new Date());
  const to = iso(new Date(Date.now() + DAYS_AHEAD * 864e5));

  const { data: nations, error: nErr } = await db.from("pool_nations").select("code");
  if (nErr) throw nErr;
  const homes = (nations as { code: string }[]).map((n) => n.code);
  const queries: [string, Record<string, string>][] = [
    ...TOP.map((cat) => [`weltweit ${cat}`, { rankingCategoryId: String(CATEGORY_IDS[cat]) }] as [string, Record<string, string>]),
    ["Europa A", { areaCode: "EUR", rankingCategoryId: String(CATEGORY_IDS.A) }],
    ...homes.map((h) => [h, { countryCode: h }] as [string, Record<string, string>]),
  ];
  const byId = new Map<number, Record<string, unknown> & { kinds: string[]; events: unknown; areas?: string[] | null }>();
  const skipped = new Set<string>();
  const unknown = new Map<string, Set<string>>();   // unbekanntes Kürzel → Wettkämpfe (fürs Protokoll)
  let failures = 0, dropped = 0;
  for (const [label, filter] of queries) {
    try {
      for (const c of await fetchCompetitions(from, filter)) {
        const id = Number(c.Id), cat = c.RankingCategory?.Label ?? null, country = c.Venue?.CountryCode ?? null;
        if (!id || byId.has(id) || !c.ISOStartDate || c.ISOStartDate > to) continue;
        if (filter.countryCode && !HOME_CATEGORIES.includes(cat ?? "")) continue;
        const kinds = [...new Set((c.CompetitionDisciplineCategories ?? []).flatMap((k) => KIND_OF.filter(([re]) => re.test(k.Label)).map(([, v]) => v)))];
        if (!kinds.length) continue;   // z. B. nur Berg-/Traillauf
        const group = c.CompetitionGroups?.[0]?.Name ?? null;
        if (irrelevantChampionship({ name: c.Name, area: c.AreaCode, country, competitionGroup: group }, homes)) { skipped.add(c.Name); continue; }
        const codes = new Set<string>();
        const units = programme(c, codes);
        for (const code of codes) (unknown.get(code) ?? unknown.set(code, new Set()).get(code)!).add(`${c.Name} (${c.ISOStartDate.slice(0, 10)})`);
        const senior = units?.map((u) => ({ gender: u.gender, events: seniorEvents(u.events) })).filter((u) => u.events.length) ?? null;
        if (units && units.length && senior && !senior.length) { dropped++; skipped.add(c.Name); continue; }
        const events = senior?.length ? senior : null;
        byId.set(id, {
          id, name: c.Name, venue: c.Venue?.Name ?? null, country, category: cat, competition_group: group,
          start_date: c.ISOStartDate.slice(0, 10), end_date: (c.ISOEndDate || c.ISOStartDate).slice(0, 10),
          updated_at: started, kinds, events, events_checked_at: started,
          areas: calendarAreas(events, kinds, c.Name),
        });
      }
    } catch (err) {
      failures++;
      console.warn(`${label}: ${(err as Error).message}`);
    }
  }
  const rows = [...byId.values()];
  if (!rows.length) throw new Error(`Keine Wettkämpfe gefunden (${failures} Fehler)`);
  await chunked(rows, 500, async (chunk) => {
    const { error } = await db.from("calendar_events").upsert(chunk, { onConflict: "id" });
    if (error) throw new Error(`calendar_events: ${error.message}`);
  });
  // abgesagte/verschobene Termine und Vergangenes entfernen (nur wenn alle Abfragen geklappt haben)
  if (!failures) {
    const { error } = await db.from("calendar_events").delete().lt("updated_at", started);
    if (error) throw new Error(`calendar_events löschen: ${error.message}`);
  }
  return `Kalender: ${rows.length} kommende Wettkämpfe (${from} bis ${to}), ${skipped.size} übersprungen ` +
    `(${dropped} laut Programm ohne Erwachsene)` + (unknown.size ? `; unbekannte Disziplin-Kürzel: ${[...unknown].map(([code, comps]) => `${code} (${[...comps].slice(0, 3).join("; ")})`).join(", ")}` : "") +
    (failures ? `, ${failures} Abfragen fehlgeschlagen` : "");
};

try {
  console.log(await main());
} catch (e) {
  console.error(e instanceof Error ? (e.stack ?? e.message) : JSON.stringify(e));
  process.exitCode = 1;
}
