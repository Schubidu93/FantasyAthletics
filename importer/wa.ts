// Gemeinsame Typen und Helfer für die WA-Daten (Abruf der Website: wa-site.ts)

export type Gender = "M" | "W";

export type ToplistRow = {
  athleteId: number;
  name: string;
  birthDate: string | null; // ISO yyyy-mm-dd
  mark: string;
  date?: string | null;     // Datum der Leistung (ISO), falls die Liste es zeigt
  score: number;
};

export type WaResult = {
  date: string; // ISO yyyy-mm-dd
  competition: string;
  venue: string | null;
  discipline: string;
  country: string | null;
  category: string | null;
  race: string;
  place: number | null;
  mark: string | null;
  resultScore: number | null;
  remark: string | null;
  competitionId: number | null;
  eventId: number | null;
  wind: string | null;     // z. B. "+2.5"
  notLegal: boolean;       // Rückenwind über 2,0 m/s: WA führt dann zusätzlich die beste gültige Leistung als eigene Zeile
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MONTHS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
  JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
};

/** Anzeigename wie in den WA-Toplisten: „Yemisi MABRY“ (Nachname groß) – aus Vor- und Nachname des WA-Profils */
export function waName(given: string | null | undefined, family: string | null | undefined): string {
  // „ß“ bleibt erhalten (toUpperCase machte sonst „VOSS“ aus „Voß“) – wie in den Toplisten („Laura VOß“)
  const upper = (family ?? "").trim().split("ß").map((x) => x.toLocaleUpperCase("de-DE")).join("ß");
  return `${(given ?? "").trim()} ${upper}`.trim();
}

/** "18 OCT 2026" -> "2026-10-18" */
export function parseWaDate(s: string): string | null {
  const m = s?.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})$/);
  if (!m) return null;
  const month = MONTHS[m[2].toUpperCase()];
  return month ? `${m[3]}-${month}-${m[1].padStart(2, "0")}` : null;
}

/** "12." -> 12, "" / "DNF" -> null */
export function parsePlace(s: string | null | undefined): number | null {
  const m = String(s ?? "").match(/^\s*(\d+)\.?\s*$/);
  return m ? Number(m[1]) : null;
}

/** Fehlermeldung mit Grund: „fetch failed“ allein sagt nicht, ob Zeitüberschreitung, Verbindungsabbruch oder Sperre */
export function errorText(e: unknown): string {
  const err = e as Error & { cause?: { code?: string; message?: string } };
  const cause = err.cause ? err.cause.code || err.cause.message : "";
  return cause ? `${err.message} (${cause})` : err.message;
}

export class RateLimitError extends Error {}
