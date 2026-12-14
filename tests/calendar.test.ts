// Kalender: Bereiche im Wettkampfprogramm erkennen (Beispiele aus echten WA-Programmen)
import { describe, expect, it } from "vitest";
import { calendarAreas, codeEvent, eventArea, irrelevantChampionship, nameAreas, programme, runningEvents, seniorEvents } from "../importer/calendar-filter";
import { AREAS, discArea, eventGroup } from "../web/sport/groups.js";

describe("Kalender", () => {
  it("erkennt Laufdisziplinen ab 800 m im Programm", () => {
    expect(runningEvents(["100m", "400m", "1500m", "400mH", "3000mSC", "Long Jump", "Discus Throw"])).toEqual(["1500m", "3000mSC"]);
    expect(runningEvents(["100m", "200m", "800m U20", "4x100m U20", "800m U16", "Hammer Throw"])).toEqual([]);
    expect(runningEvents(["5 km Road"])).toEqual(["5 km Road"]);
    expect(runningEvents(["Half Marathon", "Marathon", "10 km Road", "10 Kilometres Road"])).toHaveLength(4);
    expect(runningEvents(["Decathlon", "Heptathlon", "Pole Vault"])).toEqual([]);
    expect(runningEvents(["800m", "Mile", "5000m", "10,000m", "4x800m", "20 km Race Walk"])).toEqual(["800m", "Mile", "5000m", "10,000m"]);
    expect(runningEvents(["Cross Country 10km", "Senior Race"])).toEqual(["Cross Country 10km"]);
  });
  it("ordnet jede Disziplin für Erwachsene einem Bereich zu", () => {
    expect(["100m", "400mH", "110mH", "1500m", "3000mSC", "Long Jump", "Pole Vault", "Shot Put", "Hammer Throw", "Decathlon",
      "20 km Race Walk", "Mile", "60m", "Half Marathon"].map(eventArea))
      .toEqual(["Sprint", "Hürden", "Hürden", "Lauf", "Lauf", "Sprung", "Sprung", "Wurf", "Wurf", "Mehrkampf", "Gehen", "Lauf", "Sprint", "Lauf"]);
    expect(seniorEvents(["100m U20", "4x100m", "Long Jump", "Masters 800m", "Senior Race"])).toEqual(["Long Jump"]);
  });
  it("Reihenfolge der Bereiche und Bereich je Disziplinname (Sortierung aller Listen)", () => {
    expect(AREAS).toEqual(["Sprint", "Hürden", "Lauf", "Sprung", "Wurf", "Mehrkampf", "Gehen"]);
    expect(["400 Metres", "800 Metres", "110 Metres Hurdles", "3000 Metres Steeplechase", "Pole Vault", "Shot Put", "Heptathlon",
      "20 Kilometres Race Walk", "Half Marathon", "4x100 Metres Relay", "100 m Hürden", "Kugelstoßen", "200 m (Halle)"].map(discArea))
      .toEqual(["Sprint", "Lauf", "Hürden", "Lauf", "Sprung", "Wurf", "Mehrkampf", "Gehen", "Lauf", null, "Hürden", "Wurf", "Sprint"]);
  });

  it("ordnet Programm-Disziplinen den Schwerpunkt-Disziplinen zu (Disziplin-Filter im Kalender)", () => {
    expect(["60m", "300m", "110mH", "400mH", "1000m", "Mile", "3000m", "3000mSC", "10,000m", "5 km Road", "Half Marathon",
      "Cross Country", "High Jump", "Shot Put", "Heptathlon", "Half Marathon Race Walk"].map(eventGroup))
      .toEqual(["100", "400", "Kurzhürden", "Langhürden", "800", "1500", "5000", "Hindernis", "10000", "5000", "Marathon",
        "10000", "Hochsprung", "Kugel", "Mehrkampf", "Gehen"]);
  });

  it("Bereiche eines Wettkampfs: Programm, sonst Art und Name", () => {
    expect(calendarAreas([{ events: ["1500m", "Long Jump"] }, { events: ["Javelin Throw", "100m"] }], ["track"], "Meeting"))
      .toEqual(["Sprint", "Lauf", "Sprung", "Wurf"]);
    expect(calendarAreas(null, ["road"], "Berlin-Marathon")).toEqual(["Lauf"]);
    expect(calendarAreas(null, ["track"], "Hylo Javelin Meeting")).toEqual(["Wurf"]);
    expect(calendarAreas(null, ["track"], "Night of Hasbergen")).toBeNull();   // Name verrät nichts → unbekannt
    expect(nameAreas("2. LTR Wurf-Festival")).toEqual(["Wurf"]);
    expect(nameAreas("German Combined Events Championships")).toEqual(["Mehrkampf"]);
  });

  it("lässt Meisterschaften anderer Kontinente und Länder weg", () => {
    expect(irrelevantChampionship({ name: "Asian Athletics Championships", area: "Asia", country: "KOR" })).toBe(true);
    expect(irrelevantChampionship({ name: "Oceania Championships", area: "Oceania", country: "AUS" })).toBe(true);
    expect(irrelevantChampionship({ name: "Campeonato", area: "South America", country: "BRA", competitionGroup: "Area Senior Outdoor Championships" })).toBe(true);
    expect(irrelevantChampionship({ name: "USATF Championships", area: "North and Central America", country: "USA", competitionGroup: "National Senior Championships" })).toBe(true);
    expect(irrelevantChampionship({ name: "European Athletics Championships", area: "Europe", country: "GBR", competitionGroup: "Area Senior Outdoor Championships" })).toBe(false);
    expect(irrelevantChampionship({ name: "German Championships", area: "Europe", country: "GER", competitionGroup: "National Senior Championships" })).toBe(false);
    expect(irrelevantChampionship({ name: "NK Atletiek", area: "Europe", country: "NED", competitionGroup: "National Senior Championships" }, ["GER", "NED"])).toBe(false);
    expect(irrelevantChampionship({ name: "NK Atletiek", area: "Europe", country: "NED", competitionGroup: "National Senior Championships" })).toBe(true);
    expect(irrelevantChampionship({ name: "World Athletics Championships", area: "Asia", country: "CHN", competitionGroup: "World Athletics Championships" })).toBe(false);
    expect(irrelevantChampionship({ name: "Wanda Diamond League", area: "Asia", country: "CHN", competitionGroup: "Wanda Diamond League" })).toBe(false);
  });
});

describe("Programm aus der neuen WA-Website (Disziplin-Kürzel)", () => {
  it("übersetzt Kürzel wie das bisherige Programm und erkennt Jugend und Staffeln", () => {
    expect(["60", "200sh", "800sh", "3000SC", "400H", "60H", "PV", "LJ", "SP", "DT", "HT", "JT", "TJ", "HJ", "DEC", "HEP", "PENsh", "HMAR", "MAR", "XSE", "10K", "20KW"]
      .map((c) => codeEvent(c))).toEqual(["60m", "200m", "800m", "3000mSC", "400mH", "60mH", "Pole Vault", "Long Jump", "Shot Put", "Discus Throw",
      "Hammer Throw", "Javelin Throw", "Triple Jump", "High Jump", "Decathlon", "Heptathlon", "Pentathlon", "Half Marathon", "Marathon",
      "Cross Country", "10 km Road", "20 km Race Walk"]);
    expect(["SPYG", "SPY", "110HY", "DECY", "XJ", "XU23", "XU20", "4X1", "4X2sh"].map((c) => codeEvent(c))).toEqual(Array(9).fill(null));
    expect(codeEvent("ZZZ")).toBeUndefined();
    // Kürzel aus dem ersten echten Abruf
    expect(["3KSC", "2KSC", "10RR", "5RR", "HMW", "MARW"].map((c) => codeEvent(c)))
      .toEqual(["3000mSC", "2000mSC", "10 km Road", "5 km Road", "Half Marathon Race Walk", "Marathon Race Walk"]);
    expect(["3000mSC", "10 km Road", "Half Marathon Race Walk"].map((e) => eventGroup(e))).toEqual(["Hindernis", "10000", "Gehen"]);
    // gemischtes Rennen der Straßenlauf-WM (Geschlecht „x“): kein Einzelrennen, nicht unbekannt
    expect(codeEvent("HMARBC")).toBeNull();
  });

  it("baut das Programm je Geschlecht und daraus die Bereiche (echte Daten: Xmas-Cup Dortmund 2026, Cross Venta de Baños)", () => {
    const unknown = new Set<string>();
    const xmas = programme({ Disciplines: [["60", "m"], ["200sh", "m"], ["800sh", "m"], ["3000sh", "m"], ["PV", "m"], ["LJ", "m"], ["SP", "m"],
      ["60", "w"], ["200sh", "w"], ["800sh", "w"], ["2000sh", "w"], ["3000sh", "w"], ["PV", "w"], ["LJ", "w"], ["SP", "w"], ["SPYG", "w"]]
      .map(([Code, GenderCode]) => ({ Code, GenderCode })) }, unknown);
    expect(xmas).toEqual([{ gender: "M", events: ["60m", "200m", "800m", "3000m", "Pole Vault", "Long Jump", "Shot Put"] },
      { gender: "W", events: ["60m", "200m", "800m", "2000m", "3000m", "Pole Vault", "Long Jump", "Shot Put"] }]);
    expect(calendarAreas(xmas, ["track"], "Xmas-Cup")).toEqual(["Sprint", "Lauf", "Sprung", "Wurf"]);
    const cross = programme({ Disciplines: [["XSE", "m"], ["XSE", "w"], ["XJ", "m"], ["XU23", "w"]].map(([Code, GenderCode]) => ({ Code, GenderCode })) }, unknown);
    expect(cross).toEqual([{ gender: "M", events: ["Cross Country"] }, { gender: "W", events: ["Cross Country"] }]);
    expect(calendarAreas(cross, ["cross"], "Cross Internacional")).toEqual(["Lauf"]);
    expect(unknown.size).toBe(0);
    expect(programme({ Disciplines: [] }, unknown)).toBeNull();
  });
});
