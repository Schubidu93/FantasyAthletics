// Wettkampf-Signal: Die Ergebnisseite eines Wettkampfs (getCompetitionResultsView) zeigt alle Teilnehmer. Bis SIGNAL_DAYS
// Tage nach dem Wettkampf prüft jeder Abruf sie; wer davon im Pool ist und das Ergebnis noch nicht hat, wird im selben Lauf
// nachgeladen – sonst kämen die übrigen Ergebnisse erst, wenn die Athleten reihum wieder dran sind (alle paar Tage).
import type { SiteDayView } from "./placings";

/** Wettkämpfe, die vor höchstens so vielen Tagen zu Ende gingen (WA trägt Ergebnisse oft erst Tage später nach) */
export const SIGNAL_DAYS = 5;
/** höchstens so viele Ergebnisseiten je Lauf (jede kostet eine Abfrage je Wettkampftag), neueste zuerst */
export const SIGNAL_MAX = 80;

/** WA-IDs aller Athleten auf den Ergebnisseiten eines Wettkampfs */
export function competitionAthletes(days: SiteDayView[]): number[] {
  const ids = new Set<number>();
  for (const d of days) for (const g of d?.groups ?? []) for (const di of g.disciplines ?? []) for (const r of di.races ?? [])
    for (const row of r.rows ?? []) if (row.athlete?.id) ids.add(Number(row.athlete.id));
  return [...ids];
}

/** Athleten (`wa-<ID>`) des Pools, die laut Ergebnisseite am Wettkampf teilgenommen haben, aber noch kein Ergebnis davon haben
 *  (`have`: „wa-<ID>|<Wettkampf>“) */
export function competitionMisses(days: SiteDayView[], competitionId: number, known: Set<string>, have: Set<string>): string[] {
  return competitionAthletes(days).map((id) => `wa-${id}`)
    .filter((slug) => known.has(slug) && !have.has(`${slug}|${competitionId}`));
}
