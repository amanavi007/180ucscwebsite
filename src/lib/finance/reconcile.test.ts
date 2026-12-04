import { describe, expect, it } from "vitest";
import { computePoolBalance } from "./balances";
import { canSignOff, checkReconcileInput, daysSinceReconciled, type Reconciliation } from "./reconcile";
import type { LedgerEntry, PoolConfig } from "./types";

const config: PoolConfig = { pool: "unofficial", opening_balance: 1981, counts_from: "2026-12-03" };
const income = (date: string, amount: number): LedgerEntry => ({
  id: date,
  date,
  type: "income",
  pool: "unofficial",
  to_pool: null,
  amount,
  fronted_by: null,
  counterparty_member_id: null,
  counterparty_name: null,
  method: null,
  category: null,
  description: "x",
  voided_at: null,
  created_at: `${date}T00:00:00Z`,
});

describe("computePoolBalance as of a date", () => {
  const entries = [income("2026-12-05", 40), income("2026-12-10", 60)];
  it("includes entries on the as-of date and excludes later ones", () => {
    expect(computePoolBalance("unofficial", config, entries, "2026-12-05")).toBe(198100 + 4000);
    expect(computePoolBalance("unofficial", config, entries, "2026-12-04")).toBe(198100);
    expect(computePoolBalance("unofficial", config, entries)).toBe(198100 + 10000);
  });
});

describe("checkReconcileInput", () => {
  const ok = { config, asOf: "2026-12-10", today: "2026-12-12", actual: 2021 };
  it("accepts a normal check", () => expect(checkReconcileInput(ok)).toEqual({ ok: true }));
  it("refuses a pool that was never set up", () => {
    expect(checkReconcileInput({ ...ok, config: undefined })).toMatchObject({ ok: false });
  });
  it("refuses a date before the pool opened or in the future", () => {
    expect(checkReconcileInput({ ...ok, asOf: "2026-12-02" })).toMatchObject({ ok: false });
    expect(checkReconcileInput({ ...ok, asOf: "2026-12-13" })).toMatchObject({ ok: false });
  });
  it("refuses amounts that are not real money", () => {
    for (const actual of [NaN, Infinity, 12.345]) expect(checkReconcileInput({ ...ok, actual })).toMatchObject({ ok: false });
    expect(checkReconcileInput({ ...ok, actual: -5 })).toEqual({ ok: true }); // an overdrawn account is still a real number
  });
});

const rec = (p: Partial<Reconciliation>): Reconciliation => ({
  id: "r",
  pool: "unofficial",
  as_of: "2026-12-10",
  actual_balance: 2021,
  computed_balance: 2021,
  difference: 0,
  note: null,
  reconciled_by: "aanya",
  signed_off_by: null,
  signed_off_at: null,
  created_at: "2026-12-10T00:00:00Z",
  ...p,
});

describe("daysSinceReconciled", () => {
  it("counts from the newest as-of date", () => {
    expect(daysSinceReconciled(config, [rec({ as_of: "2026-12-10" }), rec({ as_of: "2026-12-05" })], "2026-12-20")).toBe(10);
  });
  it("counts from the pool's opening date when it was never reconciled", () => {
    expect(daysSinceReconciled(config, [], "2027-01-02")).toBe(30);
  });
});

describe("canSignOff", () => {
  it("refuses the current holder", () => {
    expect(canSignOff({ signerId: "aanya", holderId: "aanya", rec: rec({}) })).toMatchObject({ ok: false });
  });
  it("refuses a record that is already signed", () => {
    expect(canSignOff({ signerId: "priya", holderId: "aanya", rec: rec({ signed_off_by: "karan", signed_off_at: "2026-12-11T00:00:00Z" }) })).toMatchObject({ ok: false });
  });
  it("allows another exec, and any exec when no holder is recorded", () => {
    expect(canSignOff({ signerId: "priya", holderId: "aanya", rec: rec({}) })).toEqual({ ok: true });
    expect(canSignOff({ signerId: "priya", holderId: null, rec: rec({}) })).toEqual({ ok: true });
  });
});
