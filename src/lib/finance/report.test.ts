import { describe, expect, it } from "vitest";
import { budgetProgress, ledgerCsvRows, monthlyReport } from "./report";
import type { LedgerEntry, PoolConfig } from "./types";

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
    category: "Food",
    description: "x",
    voided_at: null,
    created_at: "2026-12-05T00:00:00Z",
    ...p,
  };
}
const config: PoolConfig = { pool: "unofficial", opening_balance: 1000, counts_from: "2026-11-01" };

describe("monthlyReport", () => {
  const entries = [
    entry({ type: "income", amount: 500, category: "Dues", date: "2026-11-10" }),
    entry({ amount: 100, category: "Food", date: "2026-12-02" }),
    entry({ amount: 40, category: "Printing", date: "2026-12-03" }),
    entry({ type: "income", amount: 200, category: "Merch", date: "2026-12-04" }),
    entry({ type: "payback", amount: 30, category: null, date: "2026-12-06" }),
    entry({ type: "transfer", amount: 150, pool: "unofficial", to_pool: "official", date: "2026-12-07" }),
    entry({ amount: 999, voided_at: "2026-12-08T00:00:00Z", date: "2026-12-08" }),
    entry({ amount: 25, date: "2027-01-02" }),
  ];
  const r = monthlyReport({ pool: "unofficial", config, entries, month: "2026-12" });

  it("reports start, end and the month's movements in cents", () => {
    expect(r.startCents).toBe(150000);
    expect(r.incomeCents).toBe(20000);
    expect(r.spentCents).toBe(14000);
    expect(r.paybackCents).toBe(3000);
    expect(r.transferOutCents).toBe(15000);
    expect(r.transferInCents).toBe(0);
    expect(r.endCents).toBe(150000 + 20000 - 14000 - 3000 - 15000);
  });
  it("always balances: start + in - out = end", () => {
    expect(r.startCents + r.incomeCents - r.spentCents - r.paybackCents + r.transferInCents - r.transferOutCents).toBe(r.endCents);
  });
  it("breaks spending down by category, biggest first", () => {
    expect(r.byCategory).toEqual([
      { category: "Food", cents: 10000 },
      { category: "Printing", cents: 4000 },
    ]);
  });
  it("is all zero movements for a quiet month", () => {
    const q = monthlyReport({ pool: "unofficial", config, entries, month: "2026-10" });
    expect(q).toMatchObject({ incomeCents: 0, spentCents: 0, startCents: 100000, endCents: 100000 });
  });
});

describe("budgetProgress", () => {
  const entries = [
    entry({ amount: 80, category: "Food", date: "2026-10-05" }),
    entry({ amount: 30, category: "Food", fronted_by: "priya", pool: null, date: "2026-10-06" }),
    entry({ amount: 50, category: "Gifts", date: "2026-10-07" }),
    entry({ amount: 70, category: "Food", date: "2026-12-30" }),
    entry({ type: "income", amount: 900, category: "Food", date: "2026-10-08" }),
    entry({ amount: 15, category: "Food", date: "2026-10-09", voided_at: "2026-10-10T00:00:00Z" }),
  ];
  const rows = budgetProgress({
    budgets: [{ category: "Food", amount: 150 }, { category: "Merch", amount: 25 }],
    entries,
    start: "2026-09-21",
    end: "2026-12-12",
  });
  it("counts expenses (club-paid or fronted) in range against their category", () => {
    expect(rows.find((r) => r.category === "Food")).toEqual({ category: "Food", budgetCents: 15000, actualCents: 11000, remainingCents: 4000 });
  });
  it("includes budgeted categories with no spending and spending with no budget, sorted", () => {
    expect(rows.map((r) => r.category)).toEqual(["Food", "Gifts", "Merch"]);
    expect(rows.find((r) => r.category === "Merch")).toMatchObject({ actualCents: 0, remainingCents: 2500 });
    expect(rows.find((r) => r.category === "Gifts")).toMatchObject({ budgetCents: 0, actualCents: 5000, remainingCents: -5000 });
  });
  it("is empty with no budgets and no spending", () => {
    expect(budgetProgress({ budgets: [], entries: [], start: "2026-09-21", end: "2026-12-12" })).toEqual([]);
  });
});

describe("ledgerCsvRows", () => {
  it("lists every entry with names, oldest first, voided marked", () => {
    const e = [
      entry({ id: "b", date: "2026-12-06", description: "Pizza, large", fronted_by: "priya", pool: null }),
      entry({ id: "a", date: "2026-12-01", type: "income", amount: 40, voided_at: "2026-12-02T00:00:00Z" }),
    ];
    const { headers, rows } = ledgerCsvRows(e, (id) => (id === "priya" ? "Priya" : null));
    expect(headers).toEqual(["Date", "Type", "Amount", "Pool", "Paid out of pocket by", "Counterparty", "Category", "Description", "Voided"]);
    expect(rows[0][0]).toBe("2026-12-01");
    expect(rows[0][8]).toBe("Yes");
    expect(rows[1].slice(1, 5)).toEqual(["expense", 10, "", "Priya"]);
  });
});
