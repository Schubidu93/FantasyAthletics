// Neue WA-Website (seit 14.12.2026): Ergebnisse aus dem eingebetteten JSON der Profilseite – mit echten Daten
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adoptKnown, competitionLabel, countChanges, disciplineName, jsonAfter, pageData, seasonResults, type SiteResult } from "../importer/wa-site";
import { athletePage } from "./wa-page";

const fixture = (id: number) => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", `wa-site-results-${id}.json`), "utf8")).rows as SiteResult[];

describe("Seitendaten", () => {
  it("setzt die React-Daten aus mehreren Stücken zusammen und liest JSON-Werte", () => {
    const html = athletePage({ 2026: [{ a: 1, b: "x]}\"" }] });
    const data = pageData(html);
    expect(jsonAfter(data, "selectedSeason")).toBe("2026");
    expect(jsonAfter(data, "activeSeasons")).toEqual(["2026"]);
    expect(jsonAfter(data, "rowsBySeason")).toEqual({ 2026: [{ a: 1, b: "x]}\"" }] });
    expect(jsonAfter(data, "fehlt")).toBeUndefined();
  });
});

describe("Ergebnisse der Profilseite (echte Daten: Zehnkämpfer, Crossläufer 2026)", () => {
  it("Mehrkampf: Teile mit „ - Combined Events“, Gesamtergebnis mit Platz, Disziplinnamen wie bisher", () => {
    const rows = seasonResults(athletePage({ 2026: fixture(14854181) }), 2026)!;
    expect(rows).toHaveLength(15);
    const dec = rows.find((r) => r.discipline === "Decathlon")!;
    expect(dec).toMatchObject({ competition: "German Combined Events Championships, Erika-Fisch-Stadion, Hannover", place: 6,
      mark: "7021", resultScore: 976, category: "B", race: "F", competitionId: 7243552, eventId: 10229629, date: "2026-08-30" });
    expect(rows.find((r) => r.discipline === "Pole Vault")).toMatchObject({
      competition: "German Combined Events Championships, Erika-Fisch-Stadion, Hannover - Combined Events", race: "CE", place: null });
    // „60H“ (Kürzel) → bisheriger Name über die WA-Kennung
    expect(rows.filter((r) => r.discipline === "60 Metres Hurdles").map((r) => [r.race, r.place, r.mark])).toEqual([["F", 7, "8.97"], ["H2", 5, "8.87"]]);
    expect(rows.find((r) => r.race === "F2")).toMatchObject({ discipline: "High Jump",
      competition: "SPAR Competitie 1e - 2e Divisie Promotie/Degradatie, Sportcomplex Keizerslanden, Deventer", place: 1 });
  });

  it("Cross: „XCC“ und U23-Rennen", () => {
    const rows = seasonResults(athletePage({ 2026: fixture(15071340) }), 2026)!;
    expect(rows.map((r) => r.discipline)).toEqual(["Cross Country U23 Race", "Cross Country", "Cross Country", "3000 Metres", "1500 Metres",
      "1500 Metres", "10 Kilometres Road"]);
    expect(rows[2]).toMatchObject({ competition: "Sparkassen Cross Pforzheim, Pforzheim", venue: "Pforzheim (GER)", country: "GER",
      category: "GL", place: 12, resultScore: 0 });
  });

  it("andere Saisons: neues Jahr ohne Ergebnisse = leer, ältere Jahre und leere Seiten = unbekannt", () => {
    const html = athletePage({ 2026: fixture(15071340), 2025: [] });
    expect(seasonResults(html, 2027)).toEqual([]);
    expect(seasonResults(html, 2025)).toBeNull();
    expect(seasonResults(athletePage({}), 2026)).toBeNull();
    expect(() => seasonResults("<html>Wartung</html>", 2026)).toThrow(/ohne Ergebnisdaten/);
  });
});

describe("Namen", () => {
  it("Disziplin: bekannte Kennung, sonst aus dem neuen Namen", () => {
    expect(disciplineName("XCC", 10229623)).toBe("Cross Country");
    expect(disciplineName("Women's 3000 metres steeplechase", null)).toBe("3000 Metres Steeplechase");
    expect(disciplineName("Men's Cross country U23 race", 99)).toBe("Cross Country U23 Race");
    expect(disciplineName("Mixed 4x400 metres relay short track", null)).toBe("4x400 Metres Relay Short Track Mixed");
    expect(disciplineName("Women's Shot put (3kg)", null)).toBe("Shot Put (3kg)");
  });
  it("Wettkampf: Name und Ort ohne Land", () => {
    expect(competitionLabel({ competitionName: "Garmin Zevenheuvelenloop", venueDisplayName: "Nijmegen (NED)", race: "F" }))
      .toBe("Garmin Zevenheuvelenloop, Nijmegen");
  });
});

describe("Übergang alte → neue Daten", () => {
  const row = (o: Record<string, unknown>) => ({ athlete_id: "wa-1", date: "2026-11-14", wa_event_id: 10229623, wa_race: "F", mark: "19:54",
    not_legal: false, competition: "Sparkassen Cross Pforzheim, Pforzheim", discipline: "Cross Country", venue: "Pforzheim (GER)", wind: null,
    result_score: 0, wa_place: 12, category: "GL", remark: null, ...o });
  it("übernimmt Wettkampfname mit Cross-Distanz und Wind; sonst keine Änderung", () => {
    const old = row({ competition: "Sparkassen Cross Pforzheim, Pforzheim - XC 7.5km", wind: "+0.3" });
    const now = [row({})];
    expect(countChanges(now, [old])).toBe(2);
    expect(adoptKnown(now, [old])).toBe(1);
    expect(now[0]).toMatchObject({ competition: "Sparkassen Cross Pforzheim, Pforzheim - XC 7.5km", wind: "+0.3" });
    expect(countChanges(now, [old])).toBe(0);
  });
  it("andere Leistung = neues Ergebnis", () => {
    const now = [row({ mark: "19:55" })];
    expect(adoptKnown(now, [row({ competition: "alt" })])).toBe(0);
    expect(countChanges(now, [row({ competition: "alt" })])).toBe(2);
  });
});
