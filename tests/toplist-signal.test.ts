// Toplisten als zweites Signal: fehlt eine Toplisten-Leistung in wa_results, wird der Athlet nachgeladen –
// bis 3 Tage nach der Leistung, dann gibt der Importer auf (WA liefert das Ergebnis evtl. nie im Einzelabruf).
import { describe, expect, it } from "vitest";
import { toplistMisses } from "../importer/toplist-signal";

const today = "2026-12-08";

describe("toplistMisses", () => {
  it("lädt Athleten mit fehlender Toplisten-Leistung der letzten 14 Tage nach", () => {
    const entries = [
      { athlete_id: "wa-1", date: "2026-12-05" },   // fehlt → laden
      { athlete_id: "wa-1", date: "2026-12-06" },   // gleicher Athlet, gleiches Jahr → nur einmal
      { athlete_id: "wa-2", date: "2026-12-05" },   // schon da
      { athlete_id: "wa-3", date: "2026-11-20" },   // älter als 14 Tage
      { athlete_id: "wa-4", date: "2026-12-09" },   // in der Zukunft (Datenfehler)
    ];
    const have = new Set(["wa-2|2026-12-05"]);
    expect(toplistMisses(entries, have, new Map(), today)).toEqual([{ athlete_id: "wa-1", year: 2026 }]);
  });

  it("gibt nach 3 Tagen auf, wenn der Athlet danach geladen wurde", () => {
    const entries = [{ athlete_id: "wa-1", date: "2026-12-01" }];
    // zuletzt geladen 2 Tage nach der Leistung → weiter versuchen
    expect(toplistMisses(entries, new Set(), new Map([["wa-1|2026", "2026-12-03T10:00:00Z"]]), today)).toHaveLength(1);
    // zuletzt geladen 4 Tage danach → aufgeben
    expect(toplistMisses(entries, new Set(), new Map([["wa-1|2026", "2026-12-05T10:00:00Z"]]), today)).toEqual([]);
  });
});
