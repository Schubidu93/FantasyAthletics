// Neue WA-Website (seit 14.12.2026): Ergebnisse aus dem eingebetteten JSON der Profilseite – mit echten Daten
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionIdsFromScript, actionResult, adoptKnown, athleteBests, athleteHeader, disciplineById, competitionLabel, countChanges, disciplineName, jsonAfter, mapSiteResult, pageData, resultsPage, seasonResults, toplistRows, type SiteResult, type SiteToplist } from "../importer/wa-site";
import { TOPLIST_DISCIPLINES } from "../importer/disciplines";
import { WA_DISCIPLINES } from "../importer/wa-disciplines";
import { athletePage, progressionPage } from "./wa-page";
import { bestBefore, currentPbs } from "../importer/pbs";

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

  it("Jahresauswahl: alle Saisons der Seite, ältere Jahre über fetchResultsData (echte Antwort 2025)", () => {
    expect(resultsPage(athletePage({ 2026: [], 2024: [], 2025: [] }))).toMatchObject({ seasons: [2026, 2025, 2024],
      api: "https://sdp-wa-proxy.worldathletics.org" });
    const file = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "wa-site-results-by-year-14854181-2025.json"), "utf8"));
    const rows = (file.response.rowsBySeason["2025"] as SiteResult[]).map(mapSiteResult);
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.date.startsWith("2025-"))).toBe(true);
    // Kürzel („1500“, „DEC“) → bisherige Namen über die WA-Kennung
    expect(rows.find((r) => r.mark === "5:00.22")).toMatchObject({ discipline: "1500 Metres", race: "CE", resultScore: 292,
      competition: "Nordrhein Mehrkampfmeisterschaften 2025, Besagroup-Sportpark, Rhede - Combined Events", competitionId: 7219060 });
    expect(rows.filter((r) => r.discipline === "Decathlon").length).toBeGreaterThan(0);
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

describe("Toplisten (Server-Aktion getTopListsData)", () => {
  // Aufbau wie die echte Antwort vom 14.12.2026 (100 m Frauen, GER, 2026)
  const list = {
    pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
    data: {
      listLimitPerformance: null,
      results: [
        { position: 1, race: "F", placement: "1", result: "11.04", resultScore: 1191, ISODate: "2026-06-04T00:00:00", venue: "Rehlingen (GER)", wind: "+1.2", records: [],
          athlete: { id: 14532021, name: "Rebekka  HAASE", nationalityCode: "GER", ISOBirthDate: "1993-01-02T00:00:00", genderCode: "W" } },
        { position: 2, race: "F", placement: "2", result: "", resultScore: 0, ISODate: null, venue: "", wind: null, records: [],
          athlete: { id: null, name: "", nationalityCode: "GER", ISOBirthDate: null, genderCode: "W" } },
      ],
    },
  } as unknown as SiteToplist;

  it("liest Athlet, Leistung, Datum und Punkte und überspringt leere Zeilen", () => {
    expect(toplistRows(list)).toEqual([{ athleteId: 14532021, name: "Rebekka HAASE", birthDate: "1993-01-02", mark: "11.04", date: "2026-06-04", score: 1191 }]);
    expect(toplistRows(null as unknown as SiteToplist)).toEqual([]);
  });

  it("liest die Antwort einer Server-Aktion und meldet Fehler", () => {
    expect(actionResult<{ a: number }>('0:{"a":"$@1","b":"x"}\n1:{"a":5}\n')).toEqual({ a: 5 });
    expect(() => actionResult('0:{}\n1:E{"digest":"123"}')).toThrow(/Fehler der WA-Website/);
    expect(() => actionResult("<html>")).toThrow(/unerwartete Antwort/);
  });

  it("findet die Kennungen der Server-Aktionen im JavaScript der Seite", () => {
    const js = 'x=(0,n.createServerReference)("7f0a1b2c3d4e5f60718293a4b5c6d7e8f9012345",n.callServer,void 0,n.findSourceMapURL,"getTopListsData");'
      + 'y=(0,n.createServerReference)("40aa11bb22cc33dd44ee55ff6677889900aabbcc",n.callServer,void 0,n.findSourceMapURL,"fetchResultsData")';
    expect(actionIdsFromScript(js)).toEqual([["getTopListsData", "7f0a1b2c3d4e5f60718293a4b5c6d7e8f9012345"], ["fetchResultsData", "40aa11bb22cc33dd44ee55ff6677889900aabbcc"]]);
  });

  it("Disziplin-Kennungen der Toplisten passen zu Name und Geschlecht der Ergebnis-Disziplinen", () => {
    const wrong: string[] = [];
    for (const d of TOPLIST_DISCIPLINES) for (const [g, id] of Object.entries(d.ids)) {
      const known = WA_DISCIPLINES[id!];
      if (known && (known[0] !== d.name || known[1] !== g)) wrong.push(`${d.name} ${g} ${id}: ${known.join(" ")}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe("Bestleistungen (Profil → Progression)", () => {
  const fx = (id: number) => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", `wa-site-progression-${id}.json`), "utf8")) as
    { header: string; data: object[] };
  const gina = fx(14450088);

  it("liest Name und Land aus dem Kopf der Profilseite", () => {
    expect(athleteHeader(pageData(progressionPage(gina.header, gina.data)))).toEqual({ name: "Gina LÜCKENKEMPER", nation: "GER", birth: "1996-11-21" });
    expect(athleteHeader("")).toEqual({ name: null, nation: null, birth: null });
  });

  it("Bestleistungen und beste Leistung vor 2025 mit echten Daten (Sprinterin mit Halle, Zehnkämpfer mit Jugendgeräten)", () => {
    const known = new Set(Object.values(WA_DISCIPLINES).map(([n]) => n));
    const g = athleteBests(progressionPage(gina.header, gina.data));
    const pbs = Object.fromEntries(currentPbs("wa-14450088", g.pbs, known).map((p) => [p.discipline, [p.mark, p.date, p.result_score]]));
    expect(pbs["100 Metres"]).toEqual(["10.93", "2024-09-01", 1215]);   // nicht die gleiche Zeit mit +2,5 Rückenwind
    expect(pbs["200 Metres"]?.[0]).toBe("22.67");                          // 22.41 hatte +2,6
    expect(pbs["60 Metres"]).toEqual(["7.11", "2018-01-21", 1182]);
    expect(pbs["200 Metres Short Track"]?.[0]).toBe("23.69");
    const before = Object.fromEntries(bestBefore("wa-14450088", g.progression, 2025, known).map((p) => [p.discipline, p.mark]));
    expect(before["60 Metres"]).toBe("7.11");
    expect(before["100 Metres"]).toBe("10.93");
    expect(before["200 Metres"]).toBe("22.67");

    const d = fx(14854181);
    const dec = athleteBests(progressionPage(gina.header, d.data));
    expect([g.gender, dec.gender]).toEqual(["women", "men"]);   // aus den Disziplinen
    const decPbs = Object.fromEntries(currentPbs("wa-14854181", dec.pbs, known).map((p) => [p.discipline, p.mark]));
    expect(decPbs["Decathlon"]).toBeTruthy();
    expect(decPbs["High Jump"]).toBe("2.00");       // mehr ist besser
    expect(dec.unknown.every((id) => !disciplineById(id))).toBe(true);
    expect(disciplineById(10229540)).toBe("20 Kilometres Road");   // nur als Toplisten-Disziplin bekannt
  });

  it("Athlet ohne Bestleistungen: leer; fehlender Abschnitt: Fehler statt alles zu löschen", () => {
    expect(athleteBests(progressionPage(gina.header, null)).pbs).toEqual([]);
    expect(() => athleteBests(athletePage({}))).toThrow(/Aufbau der WA-Seite/);
  });
});
