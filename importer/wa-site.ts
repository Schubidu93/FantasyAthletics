// Zugriff auf die WA-Website. Seit dem 14.12.2026 ist worldathletics.org eine Next.js-App; die alte GraphQL-Schnittstelle
// liefert nichts mehr. Die Seiten enthalten ihre Daten als eingebettetes JSON (React-Daten „self.__next_f“) – wir laden
// sie wie ein Browser: ehrliche Kennung, Pausen zwischen den Abrufen (Aufrufer), keine Umgehung von Bot-Schutz.
import { errorText, parsePlace, RateLimitError, sleep, type ToplistRow, type WaResult } from "./wa";
import type { RawPb, RawProgression } from "./pbs";
import type { SiteDayView } from "./placings";
import { TOPLIST_DISCIPLINES } from "./disciplines";
import { WA_DISCIPLINES } from "./wa-disciplines";

export const SITE = (process.env.WA_SITE_URL || "https://www.worldathletics.org").replace(/\/$/, "");
export const SITE_UA = "AthleticsFantasy/2.0 (+https://github.com/Schubidu93/FantasyAthletics)";

/** Seite laden (bei Netzfehlern bis zu dreimal); 429/503 = WA bremst → RateLimitError */
export async function fetchPage(url: string, tries = 3): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": SITE_UA }, signal: AbortSignal.timeout(60_000) });
      if (res.status === 429 || (res.status === 503 && attempt >= 2)) throw new RateLimitError(`WA ${res.status}: zu viele Anfragen`);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.text();
    } catch (e) {
      if (e instanceof RateLimitError || attempt >= tries) throw e instanceof RateLimitError ? e : new Error(`GET ${url}: ${errorText(e)}`);
      await sleep(1000 * 2 ** attempt);
    }
  }
}

/** Eingebettete React-Daten einer Seite (self.__next_f.push([1,"…"])) als ein Text */
export function pageData(html: string): string {
  let text = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) text += JSON.parse(m[1]);
  return text;
}

/** JSON-Wert hinter dem ersten "key": im Text (Objekt, Liste, Text oder Zahl) */
export function jsonAfter<T = unknown>(text: string, key: string): T | undefined {
  const at = text.indexOf(`"${key}":`);
  if (at < 0) return undefined;
  const start = at + key.length + 3;
  if (text[start] !== "{" && text[start] !== "[") {
    const m = text.slice(start).match(/^("(?:[^"\\]|\\.)*"|[^,}\]]*)/);
    return m ? (JSON.parse(m[1]) as T) : undefined;
  }
  let depth = 0, inStr = false, j = start;
  for (; j < text.length; j++) {
    const ch = text[j];
    if (inStr) { if (ch === "\\") j++; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if ((ch === "}" || ch === "]") && --depth === 0) break;
  }
  return JSON.parse(text.slice(start, j + 1)) as T;
}

// ---------------------------------------------------------------------------
// Server-Aktionen: Daten, die die Seite beim Filtern nachlädt (z. B. Toplisten). Die Kennung einer Aktion steht im
// JavaScript der Seite und ändert sich mit jeder neuen Version der Website – daher bei Bedarf neu lesen.
// ---------------------------------------------------------------------------

const actionIds = new Map<string, string>();

/** Kennungen aller Server-Aktionen aus den Skripten einer Seite lesen */
export function actionIdsFromScript(js: string): [string, string][] {
  return [...js.matchAll(/createServerReference\)\("([0-9a-f]{20,})",[^)]*?"(\w+)"\)/g)].map((m) => [m[2], m[1]]);
}

async function discoverActions(page: string) {
  const html = await fetchPage(page);
  const scripts = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1], page).href))];
  for (const src of scripts) {
    for (const [name, id] of actionIdsFromScript(await fetchPage(src).catch(() => ""))) actionIds.set(name, id);
    await sleep(200);
  }
}

/** Antwort einer Server-Aktion (React-Format „0:{…}\n1:{…}“): der Wert der Aktion steht in Zeile 1 */
export function actionResult<T>(text: string): T {
  const line = text.split("\n").find((l) => l.startsWith("1:"));
  if (!line) throw new Error(`unerwartete Antwort: ${text.slice(0, 200)}`);
  if (line.startsWith("1:E")) throw new Error(`Fehler der WA-Website: ${line.slice(3, 200)}`);
  return JSON.parse(line.slice(2)) as T;
}

export async function serverAction<T>(name: string, args: unknown[], page: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    if (!actionIds.has(name)) await discoverActions(page);
    const id = actionIds.get(name);
    if (!id) throw new Error(`Server-Aktion ${name} nicht auf ${page} gefunden (Aufbau der WA-Seite geändert?)`);
    const res = await fetch(page, { method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(60_000),
      headers: { "User-Agent": SITE_UA, "Next-Action": id, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8" } })
      .catch((e: Error) => ({ ok: false, status: 0, statusText: errorText(e), text: async () => "" }) as unknown as Response);
    if (res.status === 429 || (res.status === 503 && attempt >= 2)) throw new RateLimitError(`WA ${res.status}: zu viele Anfragen`);
    const text = await res.text();
    if (res.ok && text.includes("\n1:") && !text.includes("\n1:E")) return actionResult<T>(text);
    // neue Version der Website (Kennung veraltet) oder kurzer Fehler: Kennung neu lesen und wiederholen
    if (attempt >= 3) throw new Error(`${name}: ${res.status} ${res.statusText} ${text.slice(0, 200)}`);
    actionIds.delete(name);
    await sleep(1000 * 2 ** attempt);
  }
}

// ---------------------------------------------------------------------------
// Toplisten (Stats → Top lists): Saison je Land und All-time-Listen (für Rekorde)
// ---------------------------------------------------------------------------

const TOPLIST_PAGE = () => `${SITE}/en/stats/top-lists`;
const TOPLIST_SIZE = 100;
/** Gebiet einer Liste: Land (WA-Kürzel wie GER), Kontinent (EUR) oder Welt */
export type Region = { scope: "federation" | "area" | "world"; code?: string };

export type SiteToplistRow = { result: string; resultScore: number; ISODate: string | null; records?: string[] | null;
  athlete: { id: number; name: string; ISOBirthDate?: string | null; nationalityCode?: string | null; genderCode?: string | null } };
export type SiteToplist = { pagination: { page: number; totalPages: number }; data: { results: SiteToplistRow[] } } | null;

export function toplistRows(list: SiteToplist): ToplistRow[] {
  return (list?.data?.results ?? []).filter((r) => r.athlete?.id && r.result).map((r) => ({
    athleteId: Number(r.athlete.id), name: r.athlete.name.replace(/\s+/g, " ").trim(), birthDate: r.athlete.ISOBirthDate?.slice(0, 10) || null,
    mark: r.result, date: r.ISODate?.slice(0, 10) ?? null, score: Number(r.resultScore),
  }));
}

function toplistArgs(disciplineId: number, mode: "season" | "allTime", season: string, region: Region, page: number) {
  return [{ mode, season, disciplineId: String(disciplineId), areaScope: region.scope, regionCode: region.code ?? "", ageCategory: "senior",
    timing: "automatic", windReading: "regular", bestResultsOnly: mode === "season", limitByCountry: "all", page, pageSize: TOPLIST_SIZE,
    startDate: "", endDate: "" }];
}

/** Saison-Topliste eines Landes (beste Leistung je Athlet), alle Seiten bis die Punktzahl unter `minScore` fällt */
export async function fetchToplist(disciplineId: number, year: number, country: string, minScore: number, maxPages = 20): Promise<ToplistRow[]> {
  const all: ToplistRow[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const list = await serverAction<SiteToplist>("getTopListsData",
      toplistArgs(disciplineId, "season", String(year), { scope: "federation", code: country.toUpperCase() }, page), TOPLIST_PAGE());
    const rows = toplistRows(list);
    all.push(...rows.filter((r) => r.score >= minScore));
    if (!rows.length || rows.some((r) => r.score < minScore) || page >= (list?.pagination.totalPages ?? 0)) break;
    await sleep(500);
  }
  return all;
}

/** All-time-Liste mit allen Leistungen bis zur ersten Leistung vor `since` (danach kann nichts mehr Rekord sein) */
export async function fetchAllTime(disciplineId: number, region: Region, since: string, maxPages = 6): Promise<ToplistRow[]> {
  const all: ToplistRow[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const list = await serverAction<SiteToplist>("getTopListsData", toplistArgs(disciplineId, "allTime", "", region, page), TOPLIST_PAGE());
    const rows = toplistRows(list);
    all.push(...rows);
    if (!rows.length || rows.some((r) => r.date && r.date < since) || page >= (list?.pagination.totalPages ?? 0)) break;
    await sleep(800);
  }
  return all;
}

// ---------------------------------------------------------------------------
// Ergebnisse eines Athleten (Profil → Results): die Seite enthält die Ergebnisse der aktuellen Saison mit WA-Punkten
// ---------------------------------------------------------------------------

export type SiteResult = {
  discipline: string; result: string | null; wind: string | number | null; score: number | null;
  competitionName: string; venueDisplayName: string | null; venueCountry: string | null; dateIso: string;
  competitionId: number | null; disciplineId: number | null; category: string | null; place: string | null; race: string | null;
  remark: string | null; notLegal: boolean | null;
};

/** Disziplinname wie bisher in wa_results: über die WA-Kennung, sonst aus dem neuen Namen („Men's 10 kilometres road“ →
 *  „10 Kilometres Road“, „Mixed 4x400 metres relay“ → „4x400 Metres Relay Mixed“) */
export function disciplineName(raw: string, id: number | null): string {
  const known = id ? WA_DISCIPLINES[id] : undefined;
  if (known) return known[0];
  const m = raw.trim().match(/^(Men's|Women's|Mixed)\s+(.+)$/i);
  const name = (m ? m[2] : raw.trim()).replace(/(^|[\s-])([a-z])/g, (_, a: string, c: string) => a + c.toUpperCase());
  return m?.[1].toLowerCase() === "mixed" ? `${name} Mixed` : name;
}

/** Wettkampf wie bisher: „Name, Ort“ (Ort ohne Land), Mehrkampf-Teile mit „ - Combined Events“ */
export function competitionLabel(r: Pick<SiteResult, "competitionName" | "venueDisplayName" | "race">): string {
  const venue = (r.venueDisplayName ?? "").replace(/\s*\([A-Z]{3}\)\s*$/, "").trim();
  const base = [r.competitionName?.trim(), venue].filter(Boolean).join(", ");
  return r.race === "CE" ? `${base} - Combined Events` : base;
}

const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export function mapSiteResult(r: SiteResult): WaResult {
  const wind = typeof r.wind === "number" ? `${r.wind > 0 ? "+" : ""}${r.wind.toFixed(1)}` : str(r.wind);
  return {
    date: r.dateIso.slice(0, 10),
    competition: competitionLabel(r),
    venue: str(r.venueDisplayName),
    discipline: disciplineName(r.discipline, r.disciplineId),
    country: str(r.venueCountry),
    category: str(r.category),
    race: r.race ?? "",
    place: parsePlace(r.place),
    mark: str(r.result),
    resultScore: typeof r.score === "number" ? r.score : null,
    remark: str(r.remark),
    competitionId: r.competitionId ?? null,
    eventId: r.disciplineId ?? null,
    wind,
    notLegal: r.notLegal === true,
  };
}

/** Datenquelle der Jahresauswahl (steht auch in der Seite, DE_API_BASE_URL) */
const RESULTS_API = "https://sdp-wa-proxy.worldathletics.org";

/** Ergebnisdaten der Profilseite: Ergebnisse der angezeigten Saison, alle Saisons der Jahresauswahl, Adresse der Datenquelle */
export function resultsPage(html: string) {
  const data = pageData(html);
  const bySeason = jsonAfter<Record<string, SiteResult[]>>(data, "rowsBySeason");
  if (bySeason === undefined) throw new Error("Ergebnisseite ohne Ergebnisdaten (Aufbau der WA-Seite geändert?)");
  const seasons = (jsonAfter<string[]>(data, "activeSeasons") ?? []).map(Number).filter(Boolean);
  return { bySeason, seasons, api: jsonAfter<string>(data, "DE_API_BASE_URL") || RESULTS_API };
}
const mapRows = (rows: SiteResult[]) => rows.filter((r) => r.dateIso && r.discipline).map(mapSiteResult);

/**
 * Ergebnisse eines Jahres, soweit sie schon auf der Profilseite stehen (die Seite zeigt die neueste Saison des Athleten).
 * `[]` = neue Saison noch ohne Ergebnisse; `null` = Jahr steht nicht auf der Seite (ältere Saison oder Athlet ohne Daten).
 */
export function seasonResults(html: string, year: number): WaResult[] | null {
  const { bySeason, seasons } = resultsPage(html);
  const rows = bySeason[String(year)];
  if (rows) return mapRows(rows);
  if (seasons.length && year > Math.max(...seasons)) return [];
  return null;
}

/**
 * Ergebnisse eines Jahres: die neueste Saison direkt von der Profilseite, ältere wie die Jahresauswahl der Seite über die
 * Server-Aktion `fetchResultsData`. `null` = WA hat für dieses Jahr nichts (dann nichts ändern).
 */
export async function fetchAthleteResults(athleteId: number, year: number): Promise<WaResult[] | null> {
  const page = `${SITE}/en/athletes/a-${athleteId}/results`;
  const html = await fetchPage(page);
  const shown = seasonResults(html, year);
  if (shown) return shown;
  const { seasons, api } = resultsPage(html);
  if (!seasons.includes(year)) return null;
  const data = await serverAction<{ rowsBySeason?: Record<string, SiteResult[]> } | null>("fetchResultsData",
    [[`${api}/athlete-profile/${athleteId}/results-by-year/${year}`, String(year)], {}], page);
  const rows = data?.rowsBySeason?.[String(year)];
  if (!rows) throw new Error(`fetchResultsData: keine Ergebnisdaten für ${year}`);
  return mapRows(rows);
}

// ---------------------------------------------------------------------------
// Kopf der Profilseite (Name, Land) und Saisonbestleistungen (Profil → Progression)
// ---------------------------------------------------------------------------

const jsonString = (s: string) => JSON.parse(`"${s}"`) as string;
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;

/** Name („Vorname NACHNAME“ wie auf der Seite) und Land aus dem Kopf jeder Profilseite; null, wenn nicht gefunden. */
export function athleteHeader(data: string): { name: string | null; nation: string | null; birth: string | null } {
  const given = data.match(new RegExp(String.raw`athlete-header-hero-label-primary","children":${STR}\}\],\["\$","h1"`));
  const family = data.match(new RegExp(String.raw`\["\$","h1",null,\{[^{}]*athlete-header-hero-label-primary","children":${STR}`));
  const nation = data.match(/"venueCountry":"([A-Z]{3})","aria-hidden":"true"/);
  const birth = data.match(/"children":"Date of birth"[^]{0,400}?"dateTime":"(\d{4}-\d{2}-\d{2})"/);
  const name = family ? [given ? jsonString(given[1]) : "", jsonString(family[1])].join(" ").replace(/\s+/g, " ").trim() : "";
  return { name: name || null, nation: nation?.[1] ?? null, birth: birth?.[1] ?? null };
}

export type SiteProgression = { discipline: { id: number; code: string; genderCode: string };
  rows: { result: string | null; wind: string | number | null; score: number | null; venueDisplayName: string | null; dateIso: string;
          notLegal: unknown }[] }[];

/** Irregulär: so markiert oder mit über 2,0 m/s Rückenwind (die Seite markiert windunterstützte Leistungen nicht) */
const irregular = (r: SiteProgression[number]["rows"][number]) => r.notLegal === true || Number(String(r.wind ?? "").replace(",", ".")) > 2;

/** Saisonbestleistungen je Disziplin (eine Zeile je Saison); [] = Athlet ohne Bestleistungen. Wirft, wenn der Abschnitt fehlt. */
export function progressionData(data: string): SiteProgression {
  if (data.includes('"progression-no-data-message"') && !data.includes('"children":"Progression"}],["$"')) return [];
  const i = data.indexOf('"children":"Progression"}],["$"');
  if (i < 0) throw new Error("Profilseite ohne Bestleistungen (Aufbau der WA-Seite geändert?)");
  return jsonAfter<SiteProgression>(data.slice(i), "data") ?? [];
}

const TOPLIST_NAMES = new Map(TOPLIST_DISCIPLINES.flatMap((d) => Object.values(d.ids).map((id) => [id, d.name] as const)));
/** Name einer WA-Disziplin-Kennung: aus den Ergebnissen bekannt oder eine Toplisten-Disziplin */
export const disciplineById = (id: number): string | undefined => WA_DISCIPLINES[id]?.[0] ?? TOPLIST_NAMES.get(id);

export type AthleteBests = { name: string | null; nation: string | null; birth: string | null; gender: "men" | "women" | null;
  pbs: RawPb[]; progression: RawProgression[]; unknown: number[] };

/** Für importer/pbs.ts aufbereitet: Disziplin über die WA-Kennung (Halle hat eigene Kennungen „… Short Track“), unbekannte
 *  Disziplinen (Jugendgeräte u. ä.) fallen weg und werden gemeldet. */
export function athleteBests(html: string): AthleteBests {
  const data = pageData(html);
  const progression = progressionData(data);
  // Geschlecht aus den Disziplinen (die Seite nennt es sonst nicht); gemischte Staffeln zählen nicht
  const codes = progression.map((p) => p.discipline.genderCode?.toLowerCase());
  const men = codes.filter((c) => c === "m").length, women = codes.filter((c) => c === "w" || c === "f").length;
  const gender = men > women ? "men" : women > men ? "women" : null;
  const out: AthleteBests = { ...athleteHeader(data), gender, pbs: [], progression: [], unknown: [] };
  for (const p of progression) {
    const discipline = disciplineById(p.discipline.id);
    if (!discipline) { out.unknown.push(p.discipline.id); continue; }
    const rows = p.rows.filter((r) => r.result && r.dateIso);
    out.pbs.push(...rows.map((r) => ({ discipline, mark: r.result, notLegal: irregular(r), venue: r.venueDisplayName ?? null,
                                       date: r.dateIso.slice(0, 10), resultScore: typeof r.score === "number" ? r.score : null })));
    out.progression.push({ discipline, results: rows.filter((r) => !irregular(r))
      .map((r) => ({ season: Number(r.dateIso.slice(0, 4)), mark: r.result, date: r.dateIso.slice(0, 10) })) });
  }
  return out;
}

export async function fetchAthleteBests(athleteId: number): Promise<AthleteBests> {
  return athleteBests(await fetchPage(`${SITE}/en/athletes/a-${athleteId}/progression`));
}

// ---------------------------------------------------------------------------
// Übergang alte → neue WA-Daten
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
const sameResult = (r: Row) => [r.athlete_id, r.date, r.wa_event_id, r.wa_race, String(r.mark ?? ""), r.not_legal ? "w" : ""].join("|");

/**
 * Ergebnisse, die schon in der Datenbank stehen, behalten ihren bisherigen Wettkampf- und Disziplinnamen, Ort und Wind:
 * Die alte Schnittstelle lieferte mehr (Cross-Distanz „- XC 7.5km“, Wettkampfteile wie „- U23 Events“, Wind). So bleiben
 * Schlüssel, Punkte, Einträge des Admins (Meisterschaftsplatz) und gemeldete Push-Nachrichten unverändert.
 */
export function adoptKnown(rows: Row[], existing: Row[]): number {
  const known = new Map(existing.map((r) => [sameResult(r), r]));
  let n = 0;
  for (const r of rows) {
    const old = known.get(sameResult(r));
    if (!old) continue;
    r.competition = old.competition;
    r.discipline = old.discipline;
    r.venue = old.venue ?? r.venue;
    r.wind = old.wind ?? r.wind;
    n++;
  }
  return n;
}

/** Wie viele Ergebnisse neu, geändert oder weggefallen sind (0 = nichts zu speichern und neu zu berechnen) */
export function countChanges(rows: Row[], existing: Row[]): number {
  const print = (r: Row) => [sameResult(r), r.competition, r.discipline, r.result_score ?? "", r.wa_place ?? "", r.category ?? "", r.remark ?? ""].join("|");
  const now = new Set(rows.map(print)), before = new Set(existing.map(print));
  return [...now].filter((x) => !before.has(x)).length + [...before].filter((x) => !now.has(x)).length;
}

// ---------------------------------------------------------------------------
// Wettkampfkalender (Seite „Calendar & results“ lädt ihn als JSON von /en/api/competitions)
// ---------------------------------------------------------------------------

export type SiteCompetition = {
  Id: string | number; Name: string; ISOStartDate: string; ISOEndDate: string | null; AreaCode: string | null;
  CompetitionDisciplineCategories: { Id: number; Label: string }[] | null; RankingCategory: { Id: number; Label: string } | null;
  Venue: { Name: string | null; DisplayName: string | null; CountryCode: string | null } | null;
  CompetitionGroups: { Id: number; Name: string }[] | null; Disciplines: { Id: number; Code: string; GenderCode: string }[] | null;
};

async function competitionPage(toggle: "upcoming" | "results", today: string, filter: Record<string, string>, skip: number) {
  const q = new URLSearchParams({ toggle, today, top: "100", skip: String(skip), ...filter });
  const body = JSON.parse(await fetchPage(`${SITE}/en/api/competitions?${q}`)) as { count?: number; documents?: SiteCompetition[] };
  if (!Array.isArray(body.documents)) throw new Error("Kalender: unerwartete Antwort (Aufbau der WA-Seite geändert?)");
  return { count: body.count ?? 0, documents: body.documents };
}

/** Kommende Wettkämpfe ab `today` mit Filtern (z. B. countryCode=GER, areaCode=EUR, rankingCategoryId=6), alle Seiten */
export async function fetchCompetitions(today: string, filter: Record<string, string>, pause = 800): Promise<SiteCompetition[]> {
  const out: SiteCompetition[] = [];
  for (let skip = 0; skip < 5000; skip += 100) {
    const page = await competitionPage("upcoming", today, filter, skip);
    out.push(...page.documents);
    if (page.documents.length < 100 || out.length >= page.count) break;
    await sleep(pause);
  }
  return out;
}

/** Kategorie eines vergangenen Wettkampfs (Kalender „Results“, neueste zuerst bis zum Tag des Wettkampfs) – die Ergebnisse
 *  nennen bei einer eingebetteten Meisterschaft nur deren Kategorie */
export async function fetchCompetitionCategory(competitionId: number, date: string, country: string | null, pause = 800): Promise<string | null> {
  const next = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
  for (let skip = 0; skip < 1000; skip += 100) {
    const page = await competitionPage("results", next, country ? { countryCode: country } : {}, skip);
    const hit = page.documents.find((c) => Number(c.Id) === competitionId);
    if (hit) return hit.RankingCategory?.Label ?? null;
    if (page.documents.length < 100 || page.documents.some((c) => (c.ISOEndDate ?? c.ISOStartDate) < date)) return null;
    await sleep(pause);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ergebnisse eines Wettkampfs (Seite „Results“): je Tag alle Läufe, für geteilte Finals, Vorrunden und Meisterschaften
// ---------------------------------------------------------------------------

/** Alle Wettkampftage (Server-Aktion getCompetitionResultsView mit Wettkampf und Tag) */
export async function fetchCompetitionDays(competitionId: number, pause = 800): Promise<SiteDayView[]> {
  const page = `${SITE}/en/competitions/calendar-results/results/${competitionId}`;
  const first = await serverAction<SiteDayView>("getCompetitionResultsView", [competitionId, 1], page);
  const days = [first];
  for (const o of first?.dayOptions ?? []) {
    if (o.value === (first?.selectedDay ?? "1")) continue;
    await sleep(pause);
    days.push(await serverAction<SiteDayView>("getCompetitionResultsView", [competitionId, Number(o.value)], page));
  }
  return days;
}
