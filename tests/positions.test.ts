// Hinweis auf unbesetzbare Positionen der Aufstellung (web/sport/lib.js: unfilledPositions)
import { describe, expect, it, vi } from "vitest";
// web/lib.js braucht die Browser-Umgebung (config.js, Supabase) – für die reine Positionslogik genügen Platzhalter
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}) }));
// @ts-expect-error – reines JavaScript der App
import { unfilledPositions } from "../web/sport/lib.js";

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
