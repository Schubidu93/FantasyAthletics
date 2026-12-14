// Nachbau einer WA-Profilseite „Results“ wie die echte (seit 14.12.2026): Daten als eingebettetes JSON in mehreren
// self.__next_f-Stücken; die Seite enthält nur die ausgewählte (neueste) Saison.
export function athletePage(seasons: Record<string, object[]>): string {
  const active = Object.keys(seasons).sort().reverse();
  const sel = active[0] ?? "";
  const data = `2e:["$","$L2d",null,{"athleteId":"1","labels":{"result":"Result","place":"Place"},"colorSchemaKey":"light",` +
    `"activeSeasons":${JSON.stringify(active)},"selectedSeason":${JSON.stringify(sel)},` +
    `"rowsBySeason":${JSON.stringify(sel ? { [sel]: seasons[sel] } : {})},"eventGroupsBySeason":{},"children":"$L2f"}]\n`;
  const half = Math.floor(data.length / 2);
  const push = (s: string) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
  return `<!DOCTYPE html><html><head></head><body><main>…</main>${push("0:[\"$\",\"div\"]\n")}${push(data.slice(0, half))}` +
    `${push(data.slice(half))}</body></html>`;
}
