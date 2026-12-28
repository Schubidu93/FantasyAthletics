// Wettkampfname ohne doppelten Ort (web/sport/lib.js: compTitle, venueText)
import { expect, it, vi } from "vitest";
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}), normName: (x: string) => x, useSaved: () => [] }));
// @ts-expect-error – reines JavaScript der App
import { compTitle, venueText } from "../web/sport/lib.js";

it("Ort, der darunter steht, fällt aus dem Namen", () => {
  expect(compTitle("Adventscup, Helmut-Körnig-Halle, Dortmund", "Helmut-Körnig-Halle, Dortmund (GER) (i)")).toBe("Adventscup");
  expect(compTitle("Meeting régional indoor RCN, Stadium Pierre-Quinon, Nantes (i)", "Stadium Pierre-Quinon, Nantes (FRA) (i)")).toBe("Meeting régional indoor RCN");
  expect(compTitle("32nd SPAR European Cross Country Championships, Park of Friendship, Beograd", "Park of Friendship, Beograd"))
    .toBe("32nd SPAR European Cross Country Championships");
  expect(compTitle("ADNOC Abu Dhabi Marathon, Abu Dhabi", "Abu Dhabi")).toBe("ADNOC Abu Dhabi Marathon");
  expect(compTitle("Testmeeting, Stadion, Berlin", "Olympiastadion, Berlin (GER)")).toBe("Testmeeting, Stadion");
});

it("sonst bleibt der Name, nie leer", () => {
  expect(compTitle("43. Rheinzaberner Winterlaufserie", "Rheinzabern")).toBe("43. Rheinzaberner Winterlaufserie");
  expect(compTitle("Dortmund", "Dortmund")).toBe("Dortmund");
  expect(compTitle("Pforzheim Cross - XC 7.5km", "")).toBe("Pforzheim Cross");
  expect(compTitle(null, null)).toBe("");
  expect(venueText("Helmut-Körnig-Halle, Dortmund (GER) (i)")).toBe("Helmut-Körnig-Halle, Dortmund (i)");
});
