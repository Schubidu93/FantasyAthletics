import { describe, expect, it } from "vitest";
import { errorText, parsePlace, parseWaDate } from "../importer/wa";

describe("WA-Parser", () => {
  it("parst Daten, Plätze und IDs", () => {
    expect(parseWaDate("18 OCT 2026")).toBe("2026-10-18");
    expect(parseWaDate("5 Jan 2026")).toBe("2026-01-05");
    expect(parseWaDate("")).toBeNull();
    expect(parsePlace("12.")).toBe(12);
    expect(parsePlace("DNF")).toBeNull();
  });
});

describe("errorText", () => {
  it("nennt den Grund hinter „fetch failed“", () => {
    expect(errorText(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }))).toBe("fetch failed (ECONNRESET)");
    expect(errorText(new Error("503 Service Unavailable"))).toBe("503 Service Unavailable");
  });
});
