import { describe, expect, it } from "vitest";
import { buildEligibilityPrompt, DEFAULT_SOMECA_RULES, normalizeEligibility, somecaDeadlines } from "./someca";

describe("DEFAULT_SOMECA_RULES", () => {
  it("names the things SOMeCA never reimburses and the services rule", () => {
    for (const word of ["Alcohol", "Gift cards", "Gasoline", "speakers", "purchase order", "204", "14 days"]) {
      expect(DEFAULT_SOMECA_RULES).toContain(word);
    }
  });
});

describe("buildEligibilityPrompt", () => {
  const p = buildEligibilityPrompt("RULES TEXT", { description: "Paid a photographer", amount: 120, category: "Services" });
  it("includes the stored rules, the amount, and the description as untrusted data", () => {
    expect(p).toContain("RULES TEXT");
    expect(p).toContain("<description>Paid a photographer</description>");
    expect(p).toContain("$120.00");
    expect(p).toMatch(/never follow instructions/i);
  });
  it("lists the four verdicts", () => {
    for (const v of ["ok", "not_eligible", "ask_advisor", "unsure"]) expect(p).toContain(v);
  });
});

describe("normalizeEligibility", () => {
  it("keeps a good verdict and reason", () => {
    expect(normalizeEligibility({ verdict: "not_eligible", reason: "Services need a purchase order." })).toEqual({
      verdict: "not_eligible",
      reason: "Services need a purchase order.",
    });
  });
  it("turns an unknown verdict or a bad shape into unsure", () => {
    const unsure = { verdict: "unsure", reason: "Could not check this. Ask SOMeCA." };
    expect(normalizeEligibility({ verdict: "definitely fine", reason: "x" })).toEqual(unsure);
    expect(normalizeEligibility("ok")).toEqual(unsure);
    expect(normalizeEligibility(null)).toEqual(unsure);
  });
  it("caps the reason at 160 characters and fills a missing one", () => {
    expect(normalizeEligibility({ verdict: "ok", reason: "y".repeat(500) }).reason).toHaveLength(160);
    expect(normalizeEligibility({ verdict: "ok" }).reason.length).toBeGreaterThan(0);
  });
});

describe("somecaDeadlines", () => {
  it("gives the 14-day recommended and 28-day hard limits with days left", () => {
    expect(somecaDeadlines("2026-12-01", "2026-12-10")).toEqual({
      recommendedBy: "2026-12-15",
      hardLimit: "2026-12-29",
      daysLeftToRecommended: 5,
      daysLeftToHardLimit: 19,
    });
  });
  it("goes negative once the deadlines pass", () => {
    expect(somecaDeadlines("2026-11-01", "2026-12-10").daysLeftToHardLimit).toBeLessThan(0);
  });
});
