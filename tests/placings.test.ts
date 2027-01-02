import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  blocksFromDays, championshipPlacing, combinedPlace, distanceInPartTitle, partTitle, isFinalRaceName, isPrelimRace, isSplitFinal, mainRaces,
  parseMark, prelimPlacing, type Race, type RaceEntry, type SiteDayView,
} from "../importer/placings";

const entry = (mark: string, name = "x", extra: Partial<RaceEntry> = {}): RaceEntry =>
  ({ athleteId: null, name, mark, place: null, qualified: false, ...extra });
const race = (name: string, entries: RaceEntry[], date: string | null = null): Race => ({ name, number: null, date, entries });

/** Echte Tagesansichten der WA-Website (getCompetitionResultsView, gekürzt), wie sie fetchCompetitionDays lädt */
const days = (id: number): SiteDayView[] => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", `wa-site-days-${id}.json`), "utf8"));
/** Läufe der Hauptwertung einer Disziplin */
const waEvent = (competition: number, discipline: number) => mainRaces(blocksFromDays(days(competition), discipline));

describe("Hilfsfunktionen", () => {
  it("parst Zeiten", () => {
    expect(parseMark("46.12")).toBe(46.12);
    expect(parseMark("1:46.60")).toBeCloseTo(106.6);
    expect(parseMark("13:45.23")).toBeCloseTo(825.23);
    expect(parseMark("2:10:33")).toBe(7833);
    expect(parseMark("13:45.23 PB")).toBeCloseTo(825.23);
    expect(parseMark("DNF")).toBeNull();
  });

  it("erkennt Läufe", () => {
    expect(isSplitFinal("F1")).toBe(true);
    expect(isSplitFinal("F")).toBe(false);
    expect(["H1", "SF2", "QF3", "SF"].every(isPrelimRace)).toBe(true);
    expect(["F", "F1"].some(isPrelimRace)).toBe(false);
    expect(["Final 1", "Final A", "F2", "Final"].every(isFinalRaceName)).toBe(true);
    expect(["Semifinal - Heat", "Round 1 - Heat"].some(isFinalRaceName)).toBe(false);
  });
});

describe("geteilte Finals", () => {
  it("Beispiel: Platz 5 in F1, zwei Schnellere in F2 -> Platz 7", () => {
    const competitions = [
      race("Heat 1", [entry("13:20.00")]),
      race("Final 1", ["13:40.00", "13:41.00", "13:42.00", "13:43.00", "13:44.00", "13:50.00", "DNF"].map((m) => entry(m))),
      race("Final 2", ["13:38.00", "13:43.50", "13:46.00", "14:10.00"].map((m) => entry(m))),
    ];
    expect(combinedPlace(competitions, "13:44.00")).toBe(7);
    expect(combinedPlace([...competitions, race("Final 3", [entry("13:44.00")])], "13:44.00")).toBe(7); // gleiche Zeit
  });

  it("findet den Athleten über ID oder Namen", () => {
    const competitions = [
      race("Final 1", [entry("3:40.00", "Hannes BURGER", { athleteId: 14000001 }), entry("3:41.00")]),
      race("Final 2", [entry("3:39.00"), entry("3:39.50")]),
    ];
    expect(combinedPlace(competitions, "3:40.01", { name: "hannes  burger" })).toBe(3);
    expect(combinedPlace(competitions, "3:40.01", { id: 14000001 })).toBe(3);
    expect(combinedPlace(competitions, "3:40.01")).toBeNull();
  });

  it("nur ein Finallauf gelistet: Platz daraus", () => {
    expect(combinedPlace([race("Final", [entry("1:00.00", "A", { place: 4 })])], null, { name: "A" })).toBe(4);
  });
});

describe("letzte Runde vor dem Finale (echte Daten WM Tokio 2025)", () => {
  const m800 = waEvent(7190593, 10229501);   // Vorlauf, Halbfinale, Finale mit 8
  const m1500 = waEvent(7190593, 10229502);  // Halbfinale, Finale mit 14 (und 1500 m des Zehnkampfs)
  const w5000 = waEvent(7190593, 10229514);  // Vorlauf, Finale mit 16

  it("liest Q/q aus dem qualified-Feld", () => {
    const sf = m800.filter((r) => r.name.startsWith("Semifinal")).flatMap((r) => r.entries);
    expect(sf.filter((e) => e.qualified)).toHaveLength(8);
  });

  it("800 m: Qualifizierte -> Q/q-Wert, Ausgeschiedene -> Gesamtplatz nach Zeit ab 9", () => {
    expect(prelimPlacing(m800, { name: "Marco AROP" })).toEqual({ round: "P9", place: 0 });       // Q
    expect(prelimPlacing(m800, { name: "Navasky ANDERSON" })).toEqual({ round: "P9", place: 0 }); // q
    expect(prelimPlacing(m800, { name: "Donavan BRAZIER" })).toEqual({ round: "P9", place: 9 });  // schnellster Ausgeschiedener
    expect(prelimPlacing(m800, { name: "Mark ENGLISH" })).toEqual({ round: "P9", place: 18 });   // 3. im HF 1, aber langsam
  });

  it("Vorlauf vor einem Halbfinale zählt nicht", () => {
    const heatOnly = m800.filter((r) => r.name.startsWith("Round 1")).flatMap((r) => r.entries)
      .find((e) => !m800.filter((r) => r.name.startsWith("Semifinal")).flatMap((r) => r.entries).some((s) => s.name === e.name))!;
    expect(prelimPlacing(m800, { name: heatOnly.name })).toBeNull();
  });

  it("1500 m mit 14 Finalisten -> Tabelle für Finals ab 10 Athleten", () => {
    const sf = m1500.filter((r) => r.name.startsWith("Semifinal")).flatMap((r) => r.entries);
    const q = sf.find((e) => e.qualified)!;
    const out = sf.filter((e) => !e.qualified && parseMark(e.mark) !== null)
      .sort((a, b) => parseMark(a.mark)! - parseMark(b.mark)!)[0];
    expect(prelimPlacing(m1500, { name: q.name })).toEqual({ round: "P10", place: 0 });
    expect(prelimPlacing(m1500, { name: out.name })).toEqual({ round: "P10", place: 15 });
  });

  it("5000 m ohne Halbfinale: Vorlauf ist die Runde vor dem Finale", () => {
    const heats = w5000.filter((r) => r.name.startsWith("Round 1")).flatMap((r) => r.entries);
    expect(prelimPlacing(w5000, { name: heats.find((e) => e.qualified)!.name })).toEqual({ round: "P10", place: 0 });
    const out = heats.filter((e) => !e.qualified && parseMark(e.mark) !== null)
      .sort((a, b) => parseMark(a.mark)! - parseMark(b.mark)!)[0];
    expect(prelimPlacing(w5000, { name: out.name })).toEqual({ round: "P10", place: 17 });
  });
});

describe("Tagesansichten der WA-Website", () => {
  it("liest Läufe mit Runde, Lauf, Datum und Q/q", () => {
    const races = waEvent(7190593, 10229501);
    expect(races.map((r) => `${r.date} ${r.name} ${r.number ?? ""}`.trim())).toEqual([
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `2025-09-16 Round 1 - Heat ${n}`),
      ...[1, 2, 3].map((n) => `2025-09-18 Semifinal - Heat ${n}`),
      "2025-09-20 Final",
    ]);
    expect(races.at(-1)!.entries[0]).toMatchObject({ athleteId: expect.any(Number), place: 1, qualified: false });
    expect(races.at(-1)!.entries[0].name).toMatch(/^\S+ [A-Z]/);
  });

  it("geteiltes Finale beim Adventscup Dortmund 2026: Platz über alle Finalläufe", () => {
    const races = waEvent(7246754, 10229683);
    const finals = races.filter((r) => isFinalRaceName(r.name));
    expect(finals).toHaveLength(3);
    const second = finals[1].entries[0];   // Sieger des zweiten Finallaufs
    const faster = finals.flatMap((r) => r.entries).filter((e) => parseMark(e.mark)! < parseMark(second.mark)!).length;
    expect(combinedPlace(races, second.mark, { id: second.athleteId! }, "60 Metres")).toBe(faster + 1);
  });

  it("Zehnkampf-1500 m (gleiche Disziplin-Kennung) steht in einem eigenen Block", async () => {
    const { racesForCompetition } = await import("../importer/placings");
    const blocks = blocksFromDays(days(7190593), 10229502);
    expect(blocks.map((b) => [b.title, b.category])).toEqual([[null, null], ["Combined Events", "OW"]]);
    expect(mainRaces(blocks).some((r) => /combined/i.test(r.name))).toBe(false);
    const comp = "World Athletics Championships Tokyo 2025, National Stadium, Tokyo";
    expect(racesForCompetition(blocks, `${comp} - Combined Events`).map((r) => r.name)).toEqual(["Combined - Group"]);
    const sf = mainRaces(blocks).filter((r) => r.name.startsWith("Semifinal")).flatMap((r) => r.entries);
    expect(prelimPlacing(mainRaces(blocks), { id: sf.find((e) => e.qualified)!.athleteId! })?.place).toBe(0);
  });
});

describe("Cross: Strecke aus der Überschrift des Wettkampfteils", () => {
  it("Sparkassen Cross Pforzheim 2026 (echte Daten): 7,5 km und 1,5 km", () => {
    const men = blocksFromDays(days(7235470), 10229623);
    expect(men.map((b) => [b.title, b.category])).toEqual([["XC 7.5km", "GL"], ["XC 1.5km", "GL"]]);
    expect(partTitle(men, { id: 14987250 })).toBe("XC 7.5km");
    expect(partTitle(men, { id: 14931744 })).toBe("XC 1.5km");
    // Sylvestercross Soest: „XC 7km - B“ (Long Race) und „XC 2.1km - B“ (Short Race)
    expect(["Cross Country", "Cross Country Long Race", "Cross Country Short Race", "Cross Country U20 Race", "Road Race"].every(distanceInPartTitle)).toBe(true);
    expect(["Cross Country Relay", "10 Kilometres Road", "Cross Short"].some(distanceInPartTitle)).toBe(false);
    expect(partTitle(blocksFromDays(days(7235470), 10229544), { id: 14803459 })).toBe("XC 1.5km");
    expect(partTitle(men, { id: 1 })).toBeNull();
    // Meisterschaft ist kein Wettkampfteil
    expect(partTitle(blocksFromDays(days(7240531), 10229507), { id: 14548039 })).toBeNull();
  });
});

describe("Meisterschaft im offenen Rennen", () => {
  it("NK 10 km im BIG10 Rotterdam 2026 (echte Daten): eigener Block mit Titel und Kategorie", () => {
    const men = blocksFromDays(days(7240531), 10229507);
    expect(men.map((b) => [b.title, b.category])).toEqual([[null, null], ["Dutch 10km Ch.", "B"]]);
    expect(championshipPlacing(men, { id: 14548039 }, "10 Kilometres Road")).toEqual({ place: 1, category: "B", title: "Dutch 10km Ch." });
    // über beide Läufe der Meisterschaft; im offenen Rennen Platz 6
    expect(championshipPlacing(men, { id: 14759519 }, "10 Kilometres Road")?.place).toBe(3);
    expect(combinedPlace(mainRaces(men), null, { id: 14759519 }, "10 Kilometres Road")).toBe(6);
    const women = blocksFromDays(days(7240531), 10229537);
    expect(championshipPlacing(women, { id: 14911316 }, "10 Kilometres Road")?.place).toBe(1);
    expect(combinedPlace(mainRaces(women), null, { id: 14911316 }, "10 Kilometres Road")).toBe(3);
  });

  it("keine Meisterschaft: Block wie „U20 Events“ (Adventscup) oder nur eine Wertung", () => {
    expect(championshipPlacing(blocksFromDays(days(7246754), 10229529), { id: 1 })).toBeNull();
    expect(championshipPlacing(blocksFromDays(days(7190593), 10229501), { id: 1 })).toBeNull();
  });
});

describe("eigener Block ohne Meisterschaft (z. B. „Invitational Events“)", () => {
  it("Platz nur über die Läufe dieses Blocks (Boston-Meeting 2026)", async () => {
    const { combinedPlace, racesForCompetition } = await import("../importer/placings");
    const e = (id: number, mark: string, place: number) => ({ athleteId: id, name: `A${id}`, mark, place, qualified: false });
    const r = (name: string, entries: RaceEntry[]) => ({ name, number: null, date: null, entries });
    const blocks = [
      { category: "F", title: null, races: [r("Final 1", [e(1, "13:50.00", 1)]), r("Final 2", [e(2, "14:05.00", 1)])] },
      { category: "F", title: "Invitational Events", races: [r("Final 1", [e(3, "13:20.00", 1), e(4, "13:25.00", 2)]),
                                                             r("Final 2", [e(5, "13:30.00", 1), e(6, "13:33.79", 2)])] },
      { category: "B", title: "German Ch.", races: [r("Final", [e(1, "13:50.00", 1)])] },
    ];
    const comp = "Boston University Season Opener, Boston, MA (i)";
    const inv = racesForCompetition(blocks, `${comp} - Invitational Events`);
    expect(combinedPlace(inv, "13:33.79", { id: 6 }, "5000 Metres Short Track")).toBe(4);
    expect(combinedPlace(racesForCompetition(blocks, comp), "14:05.00", { id: 2 }, "5000 Metres Short Track")).toBe(2);
    // Meisterschaft im offenen Rennen: Platz weiter aus der Hauptwertung
    expect(racesForCompetition(blocks, `${comp} - German Ch.`)).toEqual(racesForCompetition(blocks, comp));
  });
});

describe("Platz über mehrere Finalgruppen: Sprung/Wurf weiter ist besser", () => {
  it("combinedPlace nach Weite", async () => {
    const { combinedPlace } = await import("../importer/placings");
    const race = (name: string, entries: [number, string][]) =>
      ({ name, number: null, date: null, entries: entries.map(([id, mark], i) => ({ athleteId: id, name: `A${id}`, mark, place: i + 1, qualified: false })) });
    const finals = [race("Final 1", [[1, "8.10"], [2, "7.90"]]), race("Final 2", [[3, "8.00"], [4, "7.50"]])];
    expect(combinedPlace(finals, null, { id: 3 }, "Long Jump")).toBe(2);
    expect(combinedPlace(finals, null, { id: 3 }, "1500 Metres")).toBe(3);   // Zeiten: kleiner ist besser
  });
});
