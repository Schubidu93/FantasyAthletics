/** Toplisten-Signal: Leistungen der letzten TOPLIST_DAYS Tage laut Topliste, die in wa_results fehlen → Athlet nachladen.
 *  WA führt manche Ergebnisse nicht im Sammelabruf (z. B. US-College-Meetings) oder trägt sie erst Tage später im Profil ein.
 *  Bis TOPLIST_PATIENCE Tage nach der Leistung stündlich, danach nur noch einmal am Tag (bis TOPLIST_DAYS). */
export const TOPLIST_DAYS = 14;
const TOPLIST_PATIENCE = 3;
export function toplistMisses(entries: { athlete_id: string; date: string }[], have: Set<string>, checked: Map<string, string>,
                              now: string): { athlete_id: string; year: number }[] {
  const today = now.slice(0, 10);
  const dayAgo = new Date(Date.parse(now) - 864e5).toISOString();
  const since = new Date(Date.parse(today) - TOPLIST_DAYS * 864e5).toISOString().slice(0, 10);
  const out = new Map<string, { athlete_id: string; year: number }>();
  for (const e of entries) {
    if (!e.date || e.date < since || e.date > today || have.has(`${e.athlete_id}|${e.date}`)) continue;
    const year = Number(e.date.slice(0, 4));
    const last = checked.get(`${e.athlete_id}|${year}`);
    const giveUp = new Date(Date.parse(e.date) + TOPLIST_PATIENCE * 864e5).toISOString();
    if (last && last >= giveUp && last >= dayAgo) continue;   // nach der Geduld: höchstens alle 24 Stunden
    out.set(`${e.athlete_id}|${year}`, { athlete_id: e.athlete_id, year });
  }
  return [...out.values()];
}
