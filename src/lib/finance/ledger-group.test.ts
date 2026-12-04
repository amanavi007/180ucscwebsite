import { describe, expect, it } from "vitest";
import { groupEntries, type QuarterSpan } from "./ledger-group";
import type { LedgerEntry } from "./types";

let n = 0;
const entry = (p: Partial<LedgerEntry>): LedgerEntry => ({
  id: `e${++n}`,
  date: "2026-10-17",
  type: "income",
  pool: "unofficial",
  to_pool: null,
  amount: 40,
  fronted_by: null,
  counterparty_member_id: null,
  counterparty_name: "Saif",
  method: null,
  category: "Merch",
  description: "Venmo Jacket",
  voided_at: null,
  created_at: "2026-10-17T00:00:00Z",
  ...p,
});
const quarters: QuarterSpan[] = [
  { id: "f25", name: "Fall 2025", start: "2025-09-20", end: "2025-12-12" },
  { id: "f26", name: "Fall 2026", start: "2026-09-20", end: "2026-12-12" },
];

describe("groupEntries", () => {
  it("groups the same thing in the same quarter, ignoring the Venmo/Zelle word", () => {
    const items = groupEntries(
      [entry({ description: "Venmo Jacket" }), entry({ description: "Zelle Jacket" }), entry({ description: "Jacket" })],
      quarters,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "group", label: "Jacket", quarterName: "Fall 2026", totalCents: 12000 });
    expect(items[0].kind === "group" && items[0].entries).toHaveLength(3);
  });

  it("keeps the same thing in different quarters separate", () => {
    const items = groupEntries(
      [entry({}), entry({}), entry({ date: "2025-10-20" }), entry({ date: "2025-10-21" })],
      quarters,
    );
    expect(items.map((i) => i.kind === "group" && i.quarterName)).toEqual(["Fall 2026", "Fall 2025"]);
  });

  it("leaves a lone entry alone", () => {
    const e = entry({});
    expect(groupEntries([e], quarters)).toEqual([{ kind: "entry", entry: e }]);
  });

  it("never groups different types or pools together", () => {
    const items = groupEntries([entry({}), entry({ pool: "official" }), entry({ type: "expense" })], quarters);
    expect(items.every((i) => i.kind === "entry")).toBe(true);
  });

  it("leaves voided, fronted, payback and transfer entries as individual rows", () => {
    const items = groupEntries(
      [
        entry({ voided_at: "2026-10-18T00:00:00Z" }),
        entry({ voided_at: "2026-10-18T00:00:00Z" }),
        entry({ type: "expense", fronted_by: "p" }),
        entry({ type: "expense", fronted_by: "p" }),
        entry({ type: "payback" }),
        entry({ type: "payback" }),
        entry({ type: "transfer", to_pool: "official" }),
        entry({ type: "transfer", to_pool: "official" }),
      ],
      quarters,
    );
    expect(items).toHaveLength(8);
  });

  it("falls back to a calendar term when no quarter covers the date, and still separates years", () => {
    const items = groupEntries(
      [entry({ date: "2024-10-05" }), entry({ date: "2024-10-06" }), entry({ date: "2023-10-05" }), entry({ date: "2023-10-06" })],
      quarters,
    );
    expect(items.map((i) => i.kind === "group" && i.quarterName)).toEqual(["Fall 2024", "Fall 2023"]);
  });

  it("keeps order: a group sits where its newest entry would, and reports the date range and who paid", () => {
    const a = entry({ date: "2026-10-19", counterparty_name: "Karan" });
    const mid = entry({ date: "2026-10-18", description: "Pizza", counterparty_name: "x", type: "expense" });
    const b = entry({ date: "2026-10-06", counterparty_name: "Kai" });
    const items = groupEntries([a, mid, b], quarters);
    expect(items.map((i) => i.kind)).toEqual(["group", "entry"]);
    const g = items[0];
    expect(g.kind === "group" && [g.firstDate, g.lastDate, g.people]).toEqual(["2026-10-06", "2026-10-19", ["Karan", "Kai"]]);
  });

  it("does not group entries whose description is empty", () => {
    expect(groupEntries([entry({ description: "" }), entry({ description: "" })], quarters)).toHaveLength(2);
  });
});
