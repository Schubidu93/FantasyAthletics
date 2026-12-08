/** Toplisten-Signal: Leistungen der letzten TOPLIST_DAYS Tage laut Topliste, die in wa_results fehlen → Athlet nachladen.
 *  WA führt manche Ergebnisse nicht im Sammelabruf (z. B. US-College-Meetings). Nach TOPLIST_PATIENCE Tagen ab der Leistung
 *  wird nicht mehr nachgeladen, wenn der Athlet seitdem schon einmal geladen wurde (sonst stündlich bis dahin). */
export const TOPLIST_DAYS = 14;
const TOPLIST_PATIENCE = 3;
export function toplistMisses(entries: { athlete_id: string; date: string }[], have: Set<string>, checked: Map<string, string>,
                              today: string): { athlete_id: string; year: number }[] {
  const since = new Date(Date.parse(today) - TOPLIST_DAYS * 864e5).toISOString().slice(0, 10);
  const out = new Map<string, { athlete_id: string; year: number }>();
  for (const e of entries) {
    if (!e.date || e.date < since || e.date > today || have.has(`${e.athlete_id}|${e.date}`)) continue;
    const year = Number(e.date.slice(0, 4));
    const last = checked.get(`${e.athlete_id}|${year}`);
    const giveUp = new Date(Date.parse(e.date) + TOPLIST_PATIENCE * 864e5).toISOString();
    if (last && last >= giveUp) continue;
    out.set(`${e.athlete_id}|${year}`, { athlete_id: e.athlete_id, year });
  }
  return [...out.values()];
}
