// Zugriff auf die WA-Website. Seit dem 14.12.2026 ist worldathletics.org eine Next.js-App; die alte GraphQL-Schnittstelle
// liefert nichts mehr. Die Seiten enthalten ihre Daten als eingebettetes JSON (React-Daten „self.__next_f“) – wir laden
// sie wie ein Browser: ehrliche Kennung, Pausen zwischen den Abrufen (Aufrufer), keine Umgehung von Bot-Schutz.
import { errorText, parsePlace, RateLimitError, sleep, type WaResult } from "./wa";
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

/**
 * Ergebnisse eines Jahres aus der Profilseite. Die Seite zeigt nur die aktuelle Saison des Athleten (die neueste mit
 * Ergebnissen). `null` = dieses Jahr steht nicht auf der Seite (ältere Saison oder Athlet ohne Daten) – dann nichts ändern.
 */
export function seasonResults(html: string, year: number): WaResult[] | null {
  const data = pageData(html);
  const bySeason = jsonAfter<Record<string, SiteResult[]>>(data, "rowsBySeason");
  if (bySeason === undefined) throw new Error("Ergebnisseite ohne Ergebnisdaten (Aufbau der WA-Seite geändert?)");
  const seasons = (jsonAfter<string[]>(data, "activeSeasons") ?? []).map(Number).filter(Boolean);
  const rows = bySeason[String(year)];
  if (rows) return rows.filter((r) => r.dateIso && r.discipline).map(mapSiteResult);
  // neue Saison ohne Ergebnisse (die Seite zeigt dann noch das Vorjahr)
  if (seasons.length && year > Math.max(...seasons)) return [];
  return null;
}

export async function fetchAthleteResults(athleteId: number, year: number): Promise<WaResult[] | null> {
  return seasonResults(await fetchPage(`${SITE}/en/athletes/a-${athleteId}/results`), year);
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
