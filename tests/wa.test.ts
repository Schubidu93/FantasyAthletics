import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { errorText, mapResult, parsePlace, parseWaDate } from "../importer/wa";

describe("WA-Parser", () => {
  it("parst Daten, Plätze und IDs", () => {
    expect(parseWaDate("18 OCT 2026")).toBe("2026-10-18");
    expect(parseWaDate("5 Jan 2026")).toBe("2026-01-05");
    expect(parseWaDate("")).toBeNull();
    expect(parsePlace("12.")).toBe(12);
    expect(parsePlace("DNF")).toBeNull();
  });

  it("mappt API-Ergebnisse", () => {
    expect(mapResult({
      date: "20 MAR 2026", competition: "World Indoor", venue: "Toruń (POL) (i)", discipline: "800 Metres Short Track",
      country: "POL", category: "GW", race: "H3", place: "", mark: "1:46.60", resultScore: 1182, remark: "",
      competitionId: 7190000, eventId: 10229556,
    })).toEqual({
      date: "2026-03-20", competition: "World Indoor", venue: "Toruń (POL) (i)", discipline: "800 Metres Short Track",
      country: "POL", category: "GW", race: "H3", place: null, mark: "1:46.60", resultScore: 1182, remark: null,
      competitionId: 7190000, eventId: 10229556, wind: null, notLegal: false,
    });
  });
});

describe("Rückenwind (echte WA-Daten: Pauline Hondema 2025)", () => {
  it("liefert Wind und notLegal; WA führt die gewertete und die gültige Leistung als zwei Zeilen", () => {
    const raw = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "wa-athlete-hondema-2025.json"), "utf8"));
    const nk = raw.data.getSingleCompetitorResultsDate.resultsByDate.map(mapResult)
      .filter((r: ReturnType<typeof mapResult>) => r?.competition.startsWith("Dutch Championships"));
    expect(nk.map((r: NonNullable<ReturnType<typeof mapResult>>) => [r.mark, r.wind, r.notLegal, r.place, r.resultScore]))
      .toEqual([["6.76", "+2.5", true, 1, 1150], ["6.63", "+1.7", false, null, 1136]]);
  });
});

describe("errorText", () => {
  it("nennt den Grund hinter „fetch failed“", () => {
    expect(errorText(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }))).toBe("fetch failed (ECONNRESET)");
    expect(errorText(new Error("503 Service Unavailable"))).toBe("503 Service Unavailable");
  });
});
