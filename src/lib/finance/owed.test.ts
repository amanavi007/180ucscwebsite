import { describe, expect, it } from "vitest";
import { allocatePayback, computeOwed } from "./owed";
import type { Allocation, LedgerEntry } from "./types";

let n = 0;
function entry(p: Partial<LedgerEntry>): LedgerEntry {
  return {
    id: `e${++n}`,
    date: "2026-12-05",
    type: "expense",
    pool: null,
    to_pool: null,
    amount: 10,
    fronted_by: "priya",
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

describe("computeOwed", () => {
  it("shows the full amount when nothing has been paid back", () => {
    const e = entry({ id: "a", amount: 86.4 });
    const owed = computeOwed([e], []);
    expect(owed.get("priya")).toEqual([{ expense: e, owedCents: 8640 }]);
  });

  it("subtracts live allocations and restores the amount when the payback is voided", () => {
    const e = entry({ id: "a", amount: 86.4 });
    const pay = entry({ id: "p", type: "payback", fronted_by: null, pool: "unofficial", amount: 50 });
    const alloc: Allocation[] = [{ payback_id: "p", expense_id: "a", amount: 50 }];
    expect(computeOwed([e, pay], alloc).get("priya")![0].owedCents).toBe(3640);
    const voided = { ...pay, voided_at: "2026-12-06T00:00:00Z" };
    expect(computeOwed([e, voided], alloc).get("priya")![0].owedCents).toBe(8640);
  });

  it("drops fully paid and voided expenses, and club-paid ones", () => {
    const paid = entry({ id: "a", amount: 20 });
    const pay = entry({ id: "p", type: "payback", fronted_by: null, pool: "unofficial", amount: 20 });
    const voided = entry({ id: "v", voided_at: "2026-12-06T00:00:00Z" });
    const club = entry({ id: "c", fronted_by: null, pool: "unofficial" });
    const owed = computeOwed([paid, pay, voided, club], [{ payback_id: "p", expense_id: "a", amount: 20 }]);
    expect(owed.size).toBe(0);
  });

  it("orders each person's expenses oldest first", () => {
    const newer = entry({ id: "n", date: "2026-12-10" });
    const older = entry({ id: "o", date: "2026-12-01" });
    expect(computeOwed([newer, older], []).get("priya")!.map((x) => x.expense.id)).toEqual(["o", "n"]);
  });
});

describe("allocatePayback", () => {
  const older = entry({ id: "o", date: "2026-12-01", amount: 86.4 });
  const newer = entry({ id: "n", date: "2026-12-02", amount: 22 });
  const owed = [
    { expense: older, owedCents: 8640 },
    { expense: newer, owedCents: 2200 },
  ];

  it("pays oldest first and allows partial settlement", () => {
    expect(allocatePayback(owed, 10000)).toEqual({
      allocations: [
        { expense_id: "o", amount: 86.4 },
        { expense_id: "n", amount: 13.6 },
      ],
    });
  });

  it("settles exactly the total", () => {
    const r = allocatePayback(owed, 10840);
    expect("allocations" in r && r.allocations.reduce((s, a) => s + Math.round(a.amount * 100), 0)).toBe(10840);
  });

  it("rejects more than is owed and non-positive amounts", () => {
    expect(allocatePayback(owed, 10841)).toHaveProperty("error");
    expect(allocatePayback(owed, 0)).toHaveProperty("error");
    expect(allocatePayback(owed, -5)).toHaveProperty("error");
  });
});
