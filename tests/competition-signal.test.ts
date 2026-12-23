// Wettkampf-Signal: wer laut Ergebnisseite eines Wettkampfs teilgenommen hat und im Pool ist, aber das Ergebnis noch nicht hat.
import { describe, expect, it } from "vitest";
import { competitionAthletes, competitionMisses } from "../importer/competition-signal";
import type { SiteDayView } from "../importer/placings";

const row = (id: number | null, rank = "1") => ({ rank, result: "19.05", athlete: id ? { id, firstName: "", lastName: "" } : null });
const days: SiteDayView[] = [
  { groups: [{ heading: null, disciplines: [{ id: 1, races: [{ roundLabel: "Final", rows: [row(11), row(12, "2"), row(null)] }] }] }] },
  { groups: [{ heading: "U20 Events - F", disciplines: [{ id: 2, races: [{ rows: [row(13), row(11)] }, { rows: null }] }] }] },
  null,
];

describe("Wettkampf-Signal", () => {
  it("alle Athleten aller Tage, Blöcke und Läufe, jeder einmal", () => {
    expect(competitionAthletes(days).sort()).toEqual([11, 12, 13]);
  });
  it("nur Pool-Athleten ohne Ergebnis aus diesem Wettkampf", () => {
    const known = new Set(["wa-11", "wa-12", "wa-99"]);
    expect(competitionMisses(days, 7, known, new Set(["wa-11|7", "wa-12|8"]))).toEqual(["wa-12"]);
    expect(competitionMisses(days, 7, known, new Set(["wa-11|7", "wa-12|7"]))).toEqual([]);
  });
});
