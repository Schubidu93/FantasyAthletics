// Platzierungen, die sich nicht direkt aus den Athletenergebnissen ablesen lassen.
// Dafür laden wir die Detailergebnisse des Events (alle Läufe aller Runden).
//
// 1. Finals mit mehreren Läufen (F1, F2, ...): kombinierte Platzierung über alle Finalläufe.
//    Beispiel: In F1 Fünfter, in F2 waren zwei Läufer schneller -> Platz 7, gewertet als "F".
//
// 2. Letzte Runde vor dem Finale (nur Kategorien OW, DF, GW, GL; WA-Regeln Tab. 2.3–2.8):
//    - für das Finale qualifiziert (Q oder q) -> fester Wert (place 0)
//    - sonst Gesamtplatz der Runde: Anzahl Qualifizierte + Rang unter den Nicht-Qualifizierten
//      nach Zeit (bei 8 Finalisten ist der schnellste Ausgeschiedene also 9.)
//    - Tabelle hängt von der Finalgröße ab: P9 (max. 9 Finalisten) oder P10 (10 und mehr)
//
// Q/q steht in den Ergebnissen im Feld `qualified` ("Q"/"q", ausgeschieden null).
// Zusätzlich gilt als qualifiziert, wer in der Finalliste steht.
import { markCost } from "./marks";
export { parseMark } from "./marks";

export type RaceEntry = {
  athleteId: number | null;
  name: string;
  mark: string;
  place: number | null;
  qualified: boolean;
};
export type Race = { name: string; number: number | null; date: string | null; entries: RaceEntry[] };
export type Athlete = { id?: number; name?: string };

export const PRELIM_CATEGORIES = ["OW", "DF", "GW", "GL"];

/** "F1", "F2" ... */
export function isSplitFinal(race: string) {
  return /^F\d+$/.test(race);
}

/** WA-Laufbezeichnung eines Athletenergebnisses ist eine Vorrunde (Vorlauf, Viertel-, Halbfinale)? */
export function isPrelimRace(race: string) {
  return /^(H|QF|SF|R)\d*$/.test(race);
}

/** "Final", "Final 1", "Final A", "F2" */
export function isFinalRaceName(name: string) {
  const n = name.trim();
  return /^final(\s*[-–]?\s*[a-z0-9]+)?$/i.test(n) || /^F\d*$/.test(n);
}

/** Runde, aus der man in das Finale kommt, z. B. "Semifinal - Heat", "Round 1 - Heat". */
function isPrelimRoundName(name: string) {
  return !isFinalRaceName(name) && !/combined|group|qualification/i.test(name) && name.trim() !== "";
}

/** Rang einer Vorrunde am selben Tag: Halbfinale > Viertelfinale > Runde n */
function stage(name: string) {
  if (/semi/i.test(name)) return 30;
  if (/quarter/i.test(name)) return 20;
  const n = name.match(/round\s*(\d+)/i);
  return n ? 10 + Number(n[1]) : 0;
}

/** "Hannes  BURGER" -> "hannes burger" */
export function normalizeName(name: string) {
  return name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

function findEntry(entries: RaceEntry[], athlete: Athlete) {
  const target = athlete.name ? normalizeName(athlete.name) : null;
  return entries.find((e) => athlete.id && e.athleteId === athlete.id)
    ?? (target ? entries.find((e) => normalizeName(e.name) === target) : undefined);
}

const finalsOf = (competitions: Race[]) => competitions.filter((r) => isFinalRaceName(r.name));

/**
 * Kombinierter Finalplatz = 1 + Anzahl der Athleten aller Finalläufe mit besserer Leistung (Sprung/Wurf: weiter, siehe markCost)
 * (gleiche Zeit = gleicher Platz). Athlet über ID oder Namen, ersatzweise über seine Zeit.
 */
export function combinedPlace(competitions: Race[], mark: string | null, athlete: Athlete = {}, discipline = ""): number | null {
  const finals = finalsOf(competitions);
  const entries = finals.flatMap((r) => r.entries);
  const own = findEntry(entries, athlete);
  if (finals.length === 1) return own?.place ?? null; // nur ein Finallauf gelistet
  if (finals.length < 2) return null;
  const mine = markCost(discipline, own?.mark ?? mark);
  if (mine === null) return null;
  const times = entries.map((e) => markCost(discipline, e.mark)).filter((t): t is number => t !== null);
  if (!own && !times.some((t) => t === mine)) return null; // Athlet nicht gefunden -> Daten passen nicht
  return 1 + times.filter((t) => t < mine).length;
}

export type PrelimPlacing = { round: "P9" | "P10"; place: number };

/**
 * Wertung in der letzten Runde vor dem Finale. null, wenn der Athlet nicht in dieser Runde
 * lief (z. B. nur im Vorlauf vor einem Halbfinale) oder die Daten nicht passen.
 */
export function prelimPlacing(competitions: Race[], athlete: Athlete, discipline = ""): PrelimPlacing | null {
  const finals = finalsOf(competitions);
  const finalists = finals.flatMap((r) => r.entries);
  if (!finalists.length) return null;

  // Runden in Reihenfolge des letzten Datums (am selben Tag Halbfinale nach Viertelfinale nach Vorlauf);
  // die späteste vor dem Finale zählt.
  const rounds = new Map<string, Race[]>();
  for (const r of competitions.filter((r) => isPrelimRoundName(r.name))) {
    rounds.set(r.name, [...(rounds.get(r.name) ?? []), r]);
  }
  const lastDate = (rs: Race[]) => rs.map((r) => r.date ?? "").sort().at(-1) ?? "";
  const last = [...rounds.values()].sort((a, b) => lastDate(b).localeCompare(lastDate(a)) || stage(b[0].name) - stage(a[0].name))[0];
  if (!last) return null;

  const entries = last.flatMap((r) => r.entries);
  const own = findEntry(entries, athlete);
  if (!own) return null;

  const inFinal = (e: RaceEntry) => e.qualified || !!findEntry(finalists, { id: e.athleteId ?? undefined, name: e.name });
  const round = finalists.length <= 9 ? "P9" : "P10";
  if (inFinal(own)) return { round, place: 0 };

  const mine = markCost(discipline, own.mark);
  if (mine === null) return null; // DNF/DNS/DQ
  const qualifiedCount = entries.filter(inFinal).length;
  const fasterOut = entries.filter((e) => !inFinal(e)).map((e) => markCost(discipline, e.mark))
    .filter((t): t is number => t !== null && t < mine).length;
  return { round, place: qualifiedCount + 1 + fasterOut };
}

// ---------------------------------------------------------------------------
// Ergebnisse eines Wettkampftags (Server-Aktion getCompetitionResultsView der WA-Website)
// ---------------------------------------------------------------------------

export type SiteRow = { rank?: string | null; result?: string | null; qualified?: string | null;
  athlete?: { id?: number | null; firstName?: string | null; lastName?: string | null } | null };
export type SiteRace = { roundLabel?: string | null; heatNumber?: string | null; rows?: SiteRow[] | null };
/** Ein Tag: Blöcke (`groups`) mit Überschrift wie „Dutch 10km Ch. - B“ (Hauptwertung ohne), darin Disziplinen und Läufe */
export type SiteDayView = {
  dayOptions?: { value: string; label: string }[]; selectedDay?: string | null;
  groups?: { heading?: string | null; disciplines?: { id: string | number; races?: SiteRace[] | null }[] | null }[] | null;
} | null;

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "13 SEP 2025" -> "2025-09-13" */
function isoDay(label: string | undefined): string | null {
  const m = label?.trim().match(/^(\d{1,2}) ([A-Z]{3}) (\d{4})$/i);
  const mon = m ? MONTHS.indexOf(m[2].toUpperCase()) + 1 : 0;
  return m && mon ? `${m[3]}-${String(mon).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** "FINAL" -> "Final", "SEMIFINAL - HEAT" -> "Semifinal - Heat" */
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/** Überschrift eines Blocks: "Dutch 10km Ch. - B" -> Titel und Kategorie; ohne Überschrift = Hauptwertung */
function headingParts(heading: string | null | undefined): { title: string | null; category: string | null } {
  const h = heading?.trim();
  if (!h) return { title: null, category: null };
  const m = h.match(/^(.*\S)\s+-\s+([A-Z]{1,2})$/);
  return m ? { title: m[1], category: m[2] } : { title: h, category: null };
}

/** Alle Läufe einer Disziplin aus den Tagesansichten eines Wettkampfs, nach Blöcken (Wertungen) getrennt. */
export function blocksFromDays(days: SiteDayView[], disciplineId: number): EventBlock[] {
  const blocks = new Map<string, EventBlock>();
  for (const day of days) {
    const date = isoDay(day?.dayOptions?.find((o) => o.value === day.selectedDay)?.label);
    for (const g of day?.groups ?? []) {
      const { title, category } = headingParts(g.heading);
      const races = (g.disciplines ?? []).filter((d) => Number(d.id) === disciplineId).flatMap((d) => d.races ?? []);
      if (!races.length) continue;
      const key = `${title ?? ""}|${category ?? ""}`;
      if (!blocks.has(key)) blocks.set(key, { category, title, races: [] });
      blocks.get(key)!.races.push(...races.map((r) => ({
        name: titleCase(r.roundLabel ?? ""), number: r.heatNumber ? Number(r.heatNumber) : null, date,
        entries: (r.rows ?? []).map((e) => ({
          athleteId: e.athlete?.id ? Number(e.athlete.id) : null,
          name: [e.athlete?.firstName, e.athlete?.lastName].filter(Boolean).join(" "),
          mark: String(e.result ?? ""),
          place: Number.parseInt(String(e.rank ?? ""), 10) || null,
          qualified: /^q$/i.test(String(e.qualified ?? "")),
        })),
      })));
    }
  }
  // Hauptwertung zuerst
  return [...blocks.values()].sort((a, b) => Number(!!a.title) - Number(!!b.title));
}

// Ein Event kann in mehreren Wertungen stehen: offenes Rennen (ohne Titel) und eine eingebettete Meisterschaft
// (Titel „German Marathon Ch.“, Kategorie B) mit eigener Platzierung. Die Kategorie der Hauptwertung nennt die Seite nicht.
export type EventBlock = { category: string | null; title: string | null; races: Race[] };

/** Läufe der Hauptwertung (offenes Rennen; ohne eingebettete Meisterschaft). */
export function mainRaces(blocks: EventBlock[]): Race[] {
  const main = blocks.filter((b) => !b.title);
  return (main.length ? main : blocks.slice(0, 1)).flatMap((b) => b.races);
}

/**
 * Läufe, in denen der Athlet gewertet wird: Gehört sein Ergebnis zu einem eigenen Block, der keine Meisterschaft ist
 * (WA hängt den Titel an den Wettkampfnamen, z. B. „… - Invitational Events“), zählt nur dieser Block; sonst die Hauptwertung.
 */
export function racesForCompetition(blocks: EventBlock[], competition: string): Race[] {
  const own = blocks.find((b) => b.title && !/\bCh\.|Championships?/i.test(b.title) && competition.endsWith(` - ${b.title}`));
  return own ? own.races : mainRaces(blocks);
}

/** Disziplinen, deren Strecke nur in der Überschrift des Wettkampfteils steht: Cross (auch „Long/Short Race“, ohne Staffel)
 *  und Straßenlauf mit krummer Distanz */
export const distanceInPartTitle = (discipline: string) => /^(Cross Country(?! Relay)( .+)?|Road Race)$/i.test(discipline);

/** Titel des Wettkampfteils, in dem der Athlet läuft (z. B. „XC 7.5km“ bei Crossläufen mit mehreren Strecken); Meisterschaften
 *  und die Hauptwertung zählen nicht */
export function partTitle(blocks: EventBlock[], athlete: Athlete): string | null {
  const own = blocks.filter((b) => b.title && !/\bCh\.|Championships?/i.test(b.title))
    .find((b) => findEntry(b.races.flatMap((r) => r.entries), athlete));
  return own?.title ?? null;
}

/**
 * Eingebettete Meisterschaft: Platz des Athleten im Finale eines Blocks mit eigenem Titel (über alle Finalläufe des Blocks),
 * wenn es daneben die Hauptwertung gibt. Die Kategorie der Hauptwertung muss der Aufrufer ergänzen (WA nennt beim
 * Athleten die der Meisterschaft).
 */
export function championshipPlacing(blocks: EventBlock[], athlete: Athlete, discipline = ""):
  { place: number; category: string | null; title: string } | null {
  if (!blocks.some((b) => !b.title)) return null;
  for (const b of blocks.filter((x) => x.title && /\bCh\.|Championships?/i.test(x.title))) {
    if (!findEntry(finalsOf(b.races).flatMap((r) => r.entries), athlete)) continue;
    const place = combinedPlace(b.races, null, athlete, discipline);
    if (place) return { place, category: b.category, title: b.title! };
  }
  return null;
}
