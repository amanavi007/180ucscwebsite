import { describe, expect, it } from "vitest";
import { ledgerStatus, ledgerTotals, missingReceipt } from "./ledger-status";
import type { LedgerEntry } from "./types";

function entry(p: Partial<LedgerEntry>): LedgerEntry {
  return {
    id: "e1",
    date: "2026-12-05",
    type: "expense",
    pool: "unofficial",
    to_pool: null,
    amount: 41,
    fronted_by: null,
    counterparty_member_id: null,
    counterparty_name: null,
    method: null,
    category: null,
    description: "x",
    voided_at: null,
    created_at: "2026-12-05T00:00:00Z",
    ...p,
  } as LedgerEntry;
}

describe("ledgerStatus", () => {
  it("names who is owed and never includes a dollar amount", () => {
    const s = ledgerStatus(entry({ fronted_by: "m1" }), 4100, "Devarsh Jayakrishnan");
    expect(s).toEqual({ label: "Owed to Devarsh", tone: "warn", owed: true });
    expect(s.label).not.toMatch(/\$/);
  });
  it("says paid back once nothing is owed", () => {
    expect(ledgerStatus(entry({ fronted_by: "m1" }), 0, "Maya Lin").label).toBe("Paid back to Maya");
  });
  it("says Paid for club-paid spending", () => {
    expect(ledgerStatus(entry({}), 0, null)).toEqual({ label: "Paid", tone: "calm", owed: false });
  });
  it("covers income, transfers, paybacks and voided entries", () => {
    expect(ledgerStatus(entry({ type: "income" }), 0, null).label).toBe("Received");
    expect(ledgerStatus(entry({ type: "transfer" }), 0, null).label).toBe("Moved");
    expect(ledgerStatus(entry({ type: "payback" }), 0, null).label).toBe("Paid back");
    expect(ledgerStatus(entry({ voided_at: "2026-12-06T00:00:00Z", fronted_by: "m1" }), 100, "A").label).toBe("Voided");
  });
});

describe("missingReceipt", () => {
  it("only flags live expenses with no receipt and no history flag", () => {
    expect(missingReceipt(entry({}), 0)).toBe(true);
    expect(missingReceipt(entry({}), 1)).toBe(false);
    expect(missingReceipt(entry({ type: "income" }), 0)).toBe(false);
    expect(missingReceipt(entry({ is_history: true }), 0)).toBe(false);
    expect(missingReceipt(entry({ voided_at: "2026-12-06T00:00:00Z" }), 0)).toBe(false);
  });
});

describe("ledgerTotals", () => {
  it("adds up this quarter only, skipping voided entries", () => {
    const list = [
      entry({ id: "a", type: "income", amount: 1400 }),
      entry({ id: "b", amount: 41, fronted_by: "m1" }),
      entry({ id: "c", amount: 200 }),
      entry({ id: "d", amount: 99, voided_at: "2026-12-06T00:00:00Z" }),
      entry({ id: "old", date: "2026-06-01", amount: 500 }),
    ];
    const t = ledgerTotals(list, "2026-09-01", { b: 4100 }, { b: 1 });
    expect(t).toEqual({ receivedCents: 140000, spentCents: 24100, netCents: 115900, owedCents: 4100, owedCount: 1, noReceiptCount: 1 });
  });
});
