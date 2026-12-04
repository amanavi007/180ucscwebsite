import { describe, expect, it } from "vitest";
import { canConvert, plannedTotalCents, projectSummary, type PlannedItem } from "./planned";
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
    project_id: "boba",
    ...p,
  };
}

describe("projectSummary", () => {
  it("counts income as revenue and fronted and club-paid expenses as cost, without double-counting paybacks", () => {
    const entries = [
      entry({ type: "income", amount: 1169 }),
      entry({ amount: 400, fronted_by: "karan", pool: null }),
      entry({ amount: 253.5 }),
      entry({ type: "payback", amount: 400, counterparty_member_id: "karan" }),
    ];
    expect(projectSummary(entries, "boba")).toEqual({ revenueCents: 116900, costCents: 65350, profitCents: 51550 });
  });
  it("handles a project with only costs and ignores voided and other projects", () => {
    const entries = [
      entry({ amount: 50 }),
      entry({ amount: 99, voided_at: "2026-12-06T00:00:00Z" }),
      entry({ amount: 70, project_id: "other" }),
    ];
    expect(projectSummary(entries, "boba")).toEqual({ revenueCents: 0, costCents: 5000, profitCents: -5000 });
  });
  it("is all zero for a project with no entries", () => {
    expect(projectSummary([], "boba")).toEqual({ revenueCents: 0, costCents: 0, profitCents: 0 });
  });
});

describe("planned", () => {
  const plan = (p: Partial<PlannedItem>): PlannedItem => ({
    id: "p",
    description: "Speaker gift",
    amount: 200,
    target_date: null,
    pool: "unofficial",
    project_id: null,
    status: "planned",
    converted_entry_id: null,
    ...p,
  });
  it("totals only still-planned items for the pool", () => {
    const items = [plan({}), plan({ id: "q", amount: 50.5 }), plan({ id: "r", status: "done" }), plan({ id: "s", status: "dropped" }), plan({ id: "t", pool: "official" })];
    expect(plannedTotalCents(items, "unofficial")).toBe(25050);
    expect(plannedTotalCents(items, "official")).toBe(20000);
  });
  it("only a planned item can be converted", () => {
    expect(canConvert(plan({}))).toBe(true);
    expect(canConvert(plan({ status: "done" }))).toBe(false);
    expect(canConvert(plan({ status: "dropped" }))).toBe(false);
  });
});
