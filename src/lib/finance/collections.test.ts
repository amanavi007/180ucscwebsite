import { describe, expect, it } from "vitest";
import { buildRoster, collectionStats, effectiveStatus, incomeFieldsFor, type CollectionItem } from "./collections";
import type { LedgerEntry } from "./types";

function entry(id: string, voided = false): LedgerEntry {
  return {
    id,
    date: "2026-12-05",
    type: "income",
    pool: "unofficial",
    to_pool: null,
    amount: 40,
    fronted_by: null,
    counterparty_member_id: null,
    counterparty_name: null,
    method: null,
    category: null,
    description: "x",
    voided_at: voided ? "2026-12-06T00:00:00Z" : null,
    created_at: "2026-12-05T00:00:00Z",
  };
}
const item = (p: Partial<CollectionItem>): CollectionItem => ({
  id: "i",
  collection_id: "c",
  member_id: null,
  name: "Saif",
  amount: 40,
  status: "owed",
  entry_id: null,
  waived_reason: null,
  ...p,
});

describe("effectiveStatus", () => {
  it("is paid only while its income entry is live", () => {
    expect(effectiveStatus(item({ status: "paid", entry_id: "e1" }), [entry("e1")])).toBe("paid");
    expect(effectiveStatus(item({ status: "paid", entry_id: "e1" }), [entry("e1", true)])).toBe("owed");
    expect(effectiveStatus(item({ status: "paid", entry_id: "gone" }), [])).toBe("owed");
    expect(effectiveStatus(item({ status: "paid", entry_id: null }), [])).toBe("owed");
  });
  it("keeps owed and waived as they are", () => {
    expect(effectiveStatus(item({ status: "owed" }), [])).toBe("owed");
    expect(effectiveStatus(item({ status: "waived" }), [])).toBe("waived");
  });
});

describe("collectionStats", () => {
  it("totals collected and outstanding in cents, ignoring waived rows", () => {
    const items = [
      item({ id: "a", status: "paid", entry_id: "e1" }),
      item({ id: "b", status: "owed" }),
      item({ id: "c", status: "waived" }),
      item({ id: "d", status: "paid", entry_id: "e2" }), // entry voided: owed again
    ];
    expect(collectionStats(items, [entry("e1"), entry("e2", true)])).toEqual({
      paidCount: 1,
      owedCount: 2,
      waivedCount: 1,
      collectedCents: 4000,
      outstandingCents: 8000,
    });
  });
  it("is all zero for an empty collection", () => {
    expect(collectionStats([], [])).toEqual({ paidCount: 0, owedCount: 0, waivedCount: 0, collectedCents: 0, outstandingCents: 0 });
  });
});

describe("buildRoster", () => {
  it("lists members first, then extra names, dropping blanks and case-insensitive duplicates", () => {
    const roster = buildRoster([{ id: "m1", name: "Kai Hay" }], ["  Saif ", "", "kai hay", "SAIF", "Natalie"], 40);
    expect(roster).toEqual([
      { member_id: "m1", name: "Kai Hay", amount: 40 },
      { member_id: null, name: "Saif", amount: 40 },
      { member_id: null, name: "Natalie", amount: 40 },
    ]);
  });
});

describe("incomeFieldsFor", () => {
  it("builds an income entry named for the collection and person", () => {
    const f = incomeFieldsFor(item({ name: "Saif", amount: 40, member_id: "m9" }), { name: "Fall jackets", kind: "merch" }, { date: "2026-12-07", method: "venmo", pool: "unofficial" });
    expect(f).toMatchObject({
      type: "income",
      date: "2026-12-07",
      amount: 40,
      pool: "unofficial",
      method: "venmo",
      category: "Merch",
      description: "Fall jackets: Saif",
      counterparty_name: "Saif",
      fronted_by: null,
      to_pool: null,
    });
  });
  it("uses Dues for dues and Other for anything else", () => {
    const d = incomeFieldsFor(item({}), { name: "Dues", kind: "dues" }, { date: "2026-12-07", method: null, pool: null });
    expect(d.category).toBe("Dues");
    expect(incomeFieldsFor(item({}), { name: "x", kind: "other" }, { date: "2026-12-07", method: null, pool: null }).category).toBe("Other");
  });
});
