import { describe, expect, it } from "vitest";
import { buildTodo, type TodoInput } from "./todo";
import type { LedgerEntry } from "./types";

const entry = (id: string, over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id, date: "2026-12-01", type: "expense", pool: "unofficial", to_pool: null, amount: 20, fronted_by: null, counterparty_member_id: null,
  counterparty_name: null, method: null, category: null, description: id, voided_at: null, created_at: "2026-12-01T00:00:00Z", ...over,
});
const base = (over: Partial<TodoInput> = {}): TodoInput => ({
  today: "2026-12-04", entries: [], allocations: [], configs: [], reconciliations: [], collections: [], collectionItems: [], planned: [], receiptCounts: {}, people: [], ...over,
});

describe("buildTodo", () => {
  it("is empty when nothing needs doing", () => {
    expect(buildTodo(base({ entries: [entry("a")], receiptCounts: { a: 1 } }))).toEqual([]);
  });
  it("lists who to pay back, biggest first, and flags old ones", () => {
    const items = buildTodo(base({
      entries: [entry("a", { fronted_by: "p1", pool: null, amount: 30, date: "2026-11-01" }), entry("b", { fronted_by: "p2", pool: null, amount: 80 })],
      receiptCounts: { a: 1, b: 1 },
      people: [{ id: "p1", name: "Priya" }, { id: "p2", name: "Sam" }],
    }));
    expect(items[0]).toMatchObject({ key: "owed", tone: "bad", title: "Pay back 2 people, $110.00 in all" });
    expect(items[0].detail).toContain("Sam $80.00, Priya $30.00");
  });
  it("flags entries with no pool, missing receipts, stale checks and unpaid dues", () => {
    const items = buildTodo(base({
      entries: [entry("a", { pool: null })],
      configs: [{ pool: "unofficial", opening_balance: 0, counts_from: "2026-10-01" }],
      collections: [{ id: "c", name: "Winter dues", closed: false }],
      collectionItems: [{ id: "i", collection_id: "c", member_id: null, name: "Zoe", amount: 25, status: "owed", entry_id: null, waived_reason: null }],
    }));
    expect(items.map((i) => i.key)).toEqual(["pool", "dues-c", "check-unofficial", "receipts"]);
  });
  it("includes planned expenses due within a week only", () => {
    const planned = (id: string, target_date: string) => ({ id, description: id, amount: 5, target_date, pool: null, project_id: null, status: "planned" as const, converted_entry_id: null });
    const items = buildTodo(base({ planned: [planned("soon", "2026-12-08"), planned("later", "2026-12-20")] }));
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("1 planned expense due within a week");
  });

  it("puts a drifted check first and says by how much", () => {
    const items = buildTodo(base({ drift: [{ pool: "unofficial", as_of: "2026-11-30", recorded: 2000, now_computed: 1987.5 }] }));
    expect(items[0]).toMatchObject({ key: "drift-unofficial", tone: "bad", action: "Record a new check" });
    expect(items[0].detail).toContain("$2,000.00");
    expect(items[0].detail).toContain("$1,987.50");
  });
});
