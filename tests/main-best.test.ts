// Bestleistung im Profil: nur Hauptdisziplinen (web/sport/lib.js: MAIN_DISCIPLINES, mainBest)
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}) }));
// @ts-expect-error – reines JavaScript der App
import { MAIN_DISCIPLINES, mainBest } from "../web/sport/lib.js";

describe("Bestleistung der Hauptdisziplin", () => {
  it("nimmt die beste Hauptdisziplin, nicht Meile, Halle oder 2000 m", () => {
    const pbs = [
      { discipline: "Mile Short Track", mark: "3:49.45", result_score: 1250 },
      { discipline: "2000 Metres", mark: "4:52.10", result_score: 1240 },
      { discipline: "1500 Metres", mark: "3:30.80", result_score: 1233 },
      { discipline: "5000 Metres", mark: "13:20.00", result_score: 1180 },
    ];
    expect(mainBest(pbs)?.discipline).toBe("1500 Metres");
    expect(mainBest([{ discipline: "Mile", mark: "3:50", result_score: 1200 }])).toBe(null);
  });
  it("jede Hauptdisziplin gibt es in research/disciplines.txt", () => {
    const known = new Set(readFileSync("research/disciplines.txt", "utf8").split("\n").map((l) => l.split("|")[0]));
    expect([...MAIN_DISCIPLINES].filter((d) => !known.has(d))).toEqual([]);
  });
});
