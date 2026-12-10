// Disziplin-Auswahl: Bereiche der Liga oben, alles andere unter „Sonstige“ (web/sport/lib.js: discFilterSections)
import { describe, expect, it, vi } from "vitest";
vi.mock("../web/lib.js", () => ({ openRider: () => {}, q: () => {}, sb: {}, useLoad: () => ({}) }));
// @ts-expect-error – reines JavaScript der App
import { discFilterSections } from "../web/sport/lib.js";

const groupOf = { "100 Metres": "100", "1500 Metres": "1500", "5000 Metres": "5000", "Long Jump": "Weitsprung", "4x100 Metres Relay": null, "Marathon": "Marathon", "Road Race": null };
const names = Object.keys(groupOf);

describe("discFilterSections", () => {
  it("reine Laufliga: Lauf oben (auch Straße ohne Gruppe), Sprint, Sprung und Staffeln unter Sonstige", () => {
    const s = discFilterSections(names, groupOf, ["Lauf"]);
    expect(s.map((x: { area: string }) => x.area)).toEqual(["Lauf", "Sonstige"]);
    expect(s[0].discs).toEqual(["1500 Metres", "5000 Metres", "Marathon", "Road Race"]);
    expect(s[1].discs).toEqual(["100 Metres", "Long Jump", "4x100 Metres Relay"]);
  });
  it("Liga mit Sprint und Sprung: beide Bereiche oben", () => {
    const s = discFilterSections(names, groupOf, ["Sprint", "Sprung"]);
    expect(s.map((x: { area: string }) => x.area)).toEqual(["Sprint", "Sprung", "Sonstige"]);
  });
});
