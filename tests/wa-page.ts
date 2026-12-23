// Nachbau einer WA-Profilseite „Results“ wie die echte (seit 14.12.2026): Daten als eingebettetes JSON in mehreren
// self.__next_f-Stücken; die Seite enthält nur die ausgewählte (neueste) Saison.
const push = (s: string) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
const page = (data: string, head = "") => {
  const half = Math.floor(data.length / 2);
  return `<!DOCTYPE html><html><head>${head}</head><body><main>…</main>${push("0:[\"$\",\"div\"]\n")}${push(data.slice(0, half))}` +
    `${push(data.slice(half))}</body></html>`;
};

/** Skript der Seite mit der Server-Aktion der Jahresauswahl (Kennung wie im echten JavaScript) */
export const ACTIONS_SCRIPT = "/en/_next/static/chunks/results.js";
export const RESULTS_ACTION = "6042ffb037cac546a5e199a9302694ce94d06003ce";
export const COMPETITION_ACTION = "40c1e2f0a9b8d7c6e5f4a3b2c1d0e9f8a7b6c5d4e3";
export const actionsScript = () =>
  `let f=(0,g.createServerReference)("${RESULTS_ACTION}",g.callServer,void 0,g.findSourceMapURL,"fetchResultsData");` +
  `let h=(0,g.createServerReference)("${COMPETITION_ACTION}",g.callServer,void 0,g.findSourceMapURL,"getCompetitionResultsView");`;

/** Seite „Results“ eines Wettkampfs (Daten kommen über die Server-Aktion getCompetitionResultsView) */
export const competitionPage = () => page("", `<script src="${ACTIONS_SCRIPT}" async=""></script>`);

/** Profilseite „Results“: alle Saisons in der Jahresauswahl, Ergebnisse nur der neuesten (ältere über fetchResultsData) */
export function athletePage(seasons: Record<string, object[]>): string {
  const active = Object.keys(seasons).sort().reverse();
  const sel = active[0] ?? "";
  const data = `2e:["$","$L2d",null,{"athleteId":"1","labels":{"result":"Result","place":"Place"},"colorSchemaKey":"light",` +
    `"activeSeasons":${JSON.stringify(active)},"selectedSeason":${JSON.stringify(sel)},` +
    `"rowsBySeason":${JSON.stringify(sel ? { [sel]: seasons[sel] } : {})},"eventGroupsBySeason":{},"children":"$L2f"}]\n`;
  return page(data, `<script src="${ACTIONS_SCRIPT}" async=""></script>`);
}

/** Profilseite „Progression“: Kopf (Name, Land; aus der echten Seite) und Saisonbestleistungen je Disziplin */
export function progressionPage(header: string, progression: object[] | null): string {
  const section = progression === null
    ? `["$","p",null,{"children":"No progression information is available for this athlete."}]`
    : `["$","h2",null,{"className":"d3-ty-section-title","children":"Progression"}],["$","$L3c",null,{"data":${JSON.stringify(progression)},"labels":{}}]`;
  return page(`1:{"progression-no-data-message":{"standard":"No progression information","short":""}}\n53:${header}\n5f:[${section}]\n`);
}
