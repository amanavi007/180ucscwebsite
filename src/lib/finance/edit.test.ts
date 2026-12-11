import { describe, expect, it } from "vitest";
import { planEntryEdit } from "./edit";
import type { LedgerEntry } from "./types";

const entry = (over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "e1", date: "2026-12-01", type: "expense", pool: null, to_pool: null, amount: 20, fronted_by: null,
  counterparty_member_id: null, counterparty_name: "Costco", method: null, category: "Food", description: "Pizza", voided_at: null, created_at: "2026-12-01T00:00:00Z", ...over,
});

describe("planEntryEdit", () => {
  it("returns only what changed, with a readable summary", () => {
    const r = planEntryEdit(entry(), { pool: "unofficial", category: "Food", description: "Pizza" });
    expect(r).toEqual({ ok: true, changes: { pool: "unofficial" }, summary: "pool Not sure → Unofficial" });
  });
  it("refuses an edit that changes nothing", () => {
    expect(planEntryEdit(entry(), { category: "Food" })).toEqual({ ok: false, error: "Nothing changed." });
  });
  it("refuses voided entries, transfers' pools and out-of-pocket pools", () => {
    expect(planEntryEdit(entry({ voided_at: "2026-12-02T00:00:00Z" }), { category: "Fees" })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry({ type: "transfer", pool: "unofficial", to_pool: "official" }), { pool: "official" })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry({ fronted_by: "p" }), { pool: "unofficial" })).toMatchObject({ ok: false });
  });
  it("validates date, category, method and a required description", () => {
    expect(planEntryEdit(entry(), { date: "2026-02-31" })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry(), { category: "Nonsense" })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry(), { method: "paypal" as never })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry(), { description: "   " })).toMatchObject({ ok: false });
  });
  it("lets the pool go back to Not sure", () => {
    expect(planEntryEdit(entry({ pool: "official" }), { pool: null })).toMatchObject({ ok: true, changes: { pool: null } });
  });
  it("changes who paid: a member means no pool, the club needs a pool", () => {
    expect(planEntryEdit(entry({ pool: "unofficial" }), { fronted_by: "m1" })).toMatchObject({ ok: true, changes: { fronted_by: "m1", pool: null } });
    expect(planEntryEdit(entry({ pool: null, fronted_by: "m1" }), { fronted_by: null })).toMatchObject({ ok: true, changes: { fronted_by: null, pool: "unofficial" } });
    expect(planEntryEdit(entry({ pool: null, fronted_by: "m1" }), { fronted_by: null, pool: "official" })).toMatchObject({ ok: true, changes: { fronted_by: null, pool: "official" } });
  });
  it("only lets an expense change who paid, and ignores a payer that is the same", () => {
    expect(planEntryEdit(entry({ type: "income" }), { fronted_by: "m1" })).toMatchObject({ ok: false });
    expect(planEntryEdit(entry({ pool: null, fronted_by: "m1" }), { fronted_by: "m1" })).toEqual({ ok: false, error: "Nothing changed." });
  });
});
