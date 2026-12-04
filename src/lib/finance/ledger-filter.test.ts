import { describe, expect, it } from "vitest";
import { filterEntries, isNeedsPool } from "./ledger-filter";
import type { LedgerEntry } from "./types";

let n = 0;
function entry(p: Partial<LedgerEntry>): LedgerEntry {
  return {
    id: `e${++n}`,
    date: "2026-12-05",
    type: "expense",
    pool: "unofficial",
    to_pool: null,
    amount: 10,
    fronted_by: null,
    counterparty_member_id: null,
    counterparty_name: null,
    method: null,
    category: null,
    description: "x",
    voided_at: null,
    created_at: "2026-12-05T00:00:00Z",
    ...p,
  };
}

describe("isNeedsPool", () => {
  it("is true for club-paid spending or income with no pool", () => {
    expect(isNeedsPool(entry({ pool: null }))).toBe(true);
    expect(isNeedsPool(entry({ type: "income", pool: null }))).toBe(true);
  });
  it("is false for fronted expenses, assigned pools and voided entries", () => {
    expect(isNeedsPool(entry({ pool: null, fronted_by: "priya" }))).toBe(false);
    expect(isNeedsPool(entry({ pool: "official" }))).toBe(false);
    expect(isNeedsPool(entry({ pool: null, voided_at: "2026-12-06T00:00:00Z" }))).toBe(false);
  });
});

describe("filterEntries", () => {
  const all = [
    entry({ id: "a", description: "Boba fundraiser", type: "income", pool: "unofficial" }),
    entry({ id: "b", description: "Poster printing", pool: "official", counterparty_name: "Staples" }),
    entry({ id: "c", description: "Mystery", pool: null }),
    entry({ id: "d", description: "Old", voided_at: "2026-12-06T00:00:00Z" }),
    entry({ id: "t", description: "Move money", type: "transfer", pool: "unofficial", to_pool: "official" }),
  ];
  const ids = (r: LedgerEntry[]) => r.map((e) => e.id);
  const base = { pool: "all", type: "all", q: "", showVoided: false } as const;

  it("hides voided entries unless asked", () => {
    expect(ids(filterEntries(all, base))).toEqual(["a", "b", "c", "t"]);
    expect(ids(filterEntries(all, { ...base, showVoided: true }))).toContain("d");
  });
  it("filters by pool, counting a transfer on both sides", () => {
    expect(ids(filterEntries(all, { ...base, pool: "official" }))).toEqual(["b", "t"]);
    expect(ids(filterEntries(all, { ...base, pool: "unofficial" }))).toEqual(["a", "t"]);
    expect(ids(filterEntries(all, { ...base, pool: "needs-pool" }))).toEqual(["c"]);
  });
  it("filters by type and by text across description and counterparty", () => {
    expect(ids(filterEntries(all, { ...base, type: "income" }))).toEqual(["a"]);
    expect(ids(filterEntries(all, { ...base, q: "staples" }))).toEqual(["b"]);
    expect(ids(filterEntries(all, { ...base, q: "BOBA" }))).toEqual(["a"]);
  });
});

describe("filterEntries by project", () => {
  const base = { type: "all", pool: "all", q: "", showVoided: false };
  const a = entry({ project_id: "ditto" });
  const b = entry({ project_id: "boba" });
  const c = entry({ project_id: null });
  it("keeps one project's entries, or only the unfiled ones", () => {
    expect(filterEntries([a, b, c], { ...base, project: "ditto" })).toEqual([a]);
    expect(filterEntries([a, b, c], { ...base, project: "none" })).toEqual([c]);
  });
  it("shows everything when no project is chosen", () => {
    expect(filterEntries([a, b, c], base)).toHaveLength(3);
    expect(filterEntries([a, b, c], { ...base, project: "all" })).toHaveLength(3);
  });
});
