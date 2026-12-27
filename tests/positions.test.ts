// Hinweis auf unbesetzbare Positionen der Aufstellung (web/sport/lib.js: unfilledPositions)
import { describe, expect, it, vi } from "vitest";
// web/lib.js braucht die Browser-Umgebung (config.js, Supabase) – für die reine Positionslogik genügen Platzhalter
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}), normName: (x: string) => x, useSaved: () => [] }));
// @ts-expect-error – reines JavaScript der App
import { unfilledPositions } from "../web/sport/lib.js";
// @ts-expect-error – reines JavaScript der App
import { draftGap } from "../web/sport/index.js";

const a = (event_group: string, gender = "men") => ({ event_group, gender });

describe("unfilledPositions", () => {
  it("weicht aus: 1500-m-Läufer auf Mittelstrecke, 800-m-Läuferin dann auf 800 m", () => {
    const l = { lineup_groups: ["Mittel", "800"], wildcards: 0 };
    expect(unfilledPositions(l, [a("800"), a("1500")])).toEqual([]);
  });
  it("meldet fehlende Positionen und Wildcards", () => {
    const l = { lineup_groups: ["800", "Wurf"], wildcards: 1 };
    expect(unfilledPositions(l, [a("800")])).toEqual(["Wurf", "WC1"]);
    expect(unfilledPositions(l, [a("800"), a("1500")])).toEqual(["Wurf"]);
  });
  it("beachtet Männer/Frauen-Positionen", () => {
    const l = { lineup_mode: "mf", lineup_groups: ["800"], wildcards: 0 };
    expect(unfilledPositions(l, [a("800"), a("800")])).toEqual(["800:W"]);
  });
});

// Draft: Hinweis, wenn ein Pick auf keine offene Position mehr passt und am Ende eine Position leer bliebe
describe("draftGap", () => {
  const people: Record<string, object> = { s1: { id: "s1", ...a("100") }, s2: { id: "s2", ...a("200") }, w1: { id: "w1", ...a("Diskus") } };
  const league = { scoring_mode: "lineup", lineup_groups: ["Sprint", "Wurf"], wildcards: 0, roster_size: 3 };
  const c = (ids: string[], l = league) => ({ league: l, riderMap: people, active: ids.map((athlete_id) => ({ manager_id: "m", athlete_id })) });
  it("warnt, wenn der letzte freie Pick die offene Position nicht füllt", () => {
    expect(draftGap(c(["s1"]), "m", people.s2)).toBeNull();                 // ein Pick bleibt noch für Wurf
    expect(draftGap(c(["s1", "s2"]), "m", { id: "s3", ...a("400") })).toEqual(["Wurf"]);
    expect(draftGap(c(["s1", "s2"]), "m", people.w1)).toBeNull();          // füllt die offene Position
  });
  it("Reserve: bei voller Aufstellung nie ein Hinweis, ohne Aufstellung auch nicht", () => {
    expect(draftGap(c(["s1", "w1"]), "m", people.s2)).toBeNull();
    expect(draftGap(c(["s1", "s2"], { ...league, scoring_mode: "total" }), "m", people.s2)).toBeNull();
  });
});
