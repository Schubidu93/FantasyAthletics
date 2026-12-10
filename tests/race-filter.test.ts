// Wettkämpfe → Ergebnisse: Kategorie-Filter „von … bis …“ (web/sport/races.js: matchCat)
import { expect, it, vi } from "vitest";
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}) }));
// @ts-expect-error – reines JavaScript der App
import { matchCat } from "../web/sport/races.js";

const cats = ["OW", "DF", "GW", "GL", "A", "B", "C", "D", "E", "F", null];
const pick = (from: string, to: string) => cats.filter((category) => matchCat({ category }, from, to));
it("Kategorie von … bis …", () => {
  expect(pick("", "")).toEqual(cats);
  expect(pick("GL", "C")).toEqual(["GL", "A", "B", "C"]);
  expect(pick("C", "GL")).toEqual(["GL", "A", "B", "C"]);   // vertauscht
  expect(pick("B", "B")).toEqual(["B"]);
  expect(pick("", "GL")).toEqual(["OW", "DF", "GW", "GL"]);
  expect(pick("E", "")).toEqual(["E", "F"]);
});
