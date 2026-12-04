import { describe, expect, it } from "vitest";
import { computePoolBalance, computeUnassignedIncome, computeUnassignedSpend } from "./balances";
import type { LedgerEntry, PoolConfig } from "./types";

const unofficial: PoolConfig = { pool: "unofficial", opening_balance: 1981, counts_from: "2026-12-03" };
const official: PoolConfig = { pool: "official", opening_balance: 0, counts_from: "2026-12-03" };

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

describe("computePoolBalance", () => {
  it("is the opening balance with no entries", () => {
    expect(computePoolBalance("unofficial", unofficial, [])).toBe(198100);
  });

  it("counts a hand-entered entry whatever its date, but not imported history", () => {
    const early = entry({ type: "income", amount: 1400, date: "2026-11-20" });
    const history = entry({ type: "income", amount: 40, date: "2026-11-20", is_history: true });
    expect(computePoolBalance("unofficial", unofficial, [early])).toBe(198100 + 140000);
    expect(computePoolBalance("unofficial", unofficial, [history])).toBe(198100);
  });

  it("ignores voided entries", () => {
    const e = entry({ amount: 50, voided_at: "2026-12-06T00:00:00Z" });
    expect(computePoolBalance("unofficial", unofficial, [e])).toBe(198100);
  });

  it("does not move for a fronted expense until it is paid back", () => {
    const exp = entry({ amount: 86.4, fronted_by: "priya", pool: null });
    expect(computePoolBalance("unofficial", unofficial, [exp])).toBe(198100);
    const pay = entry({ type: "payback", amount: 86.4 });
    expect(computePoolBalance("unofficial", unofficial, [exp, pay])).toBe(198100 - 8640);
  });

  it("moves a transfer between pools without changing the combined total", () => {
    const t = entry({ type: "transfer", pool: "unofficial", to_pool: "official", amount: 100 });
    const u = computePoolBalance("unofficial", unofficial, [t]);
    const o = computePoolBalance("official", official, [t]);
    expect(u).toBe(198100 - 10000);
    expect(o).toBe(10000);
    expect(u + o).toBe(198100);
  });

  it("leaves a not-sure expense out of both balances", () => {
    const e = entry({ pool: null, amount: 30 });
    expect(computePoolBalance("unofficial", unofficial, [e])).toBe(198100);
    expect(computePoolBalance("official", official, [e])).toBe(0);
    expect(computeUnassignedSpend([e])).toBe(3000);
  });
});

describe("computeUnassignedIncome", () => {
  it("adds up live income that has no pool and nothing else", () => {
    const base = { date: "2026-12-05", to_pool: null, fronted_by: null, counterparty_member_id: null, counterparty_name: null, method: null, category: null, description: "x", voided_at: null, created_at: "2026-12-05T00:00:00Z" } as const;
    const entries = [
      { ...base, id: "a", type: "income", pool: null, amount: 40 },
      { ...base, id: "b", type: "income", pool: "unofficial", amount: 10 },
      { ...base, id: "c", type: "expense", pool: null, amount: 5 },
      { ...base, id: "d", type: "income", pool: null, amount: 7, voided_at: "2026-12-06T00:00:00Z" },
    ] as const;
    expect(computeUnassignedIncome([...entries] as never)).toBe(4000);
  });
});
