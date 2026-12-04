import { describe, expect, it } from "vitest";
import { formatMoney, fromCents, parseMoney, toCents } from "./money";

describe("parseMoney", () => {
  it("handles dollar signs and thousands separators", () => {
    expect(parseMoney("$1,169.00")).toBe(116900);
  });
  it("handles negatives", () => {
    expect(parseMoney("-$22.63")).toBe(-2263);
    expect(parseMoney("(25.00)")).toBe(-2500);
  });
  it("returns null for blanks and N/A", () => {
    expect(parseMoney("N/A")).toBeNull();
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("  ")).toBeNull();
  });
});

describe("cents math", () => {
  it("avoids float drift", () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(fromCents(2263)).toBe(22.63);
  });
});

describe("formatMoney", () => {
  it("formats positive and negative cents", () => {
    expect(formatMoney(198100)).toBe("$1,981.00");
    expect(formatMoney(-2263)).toBe("-$22.63");
    expect(formatMoney(0)).toBe("$0.00");
  });
});
