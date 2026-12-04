import { describe, expect, it } from "vitest";
import { groupEntries, type QuarterSpan } from "./ledger-group";
import { splitByQuarter } from "./ledger-eras";
import type { LedgerEntry } from "./types";

let n = 0;
const entry = (p: Partial<LedgerEntry>): LedgerEntry => ({
  id: `e${++n}`, date: "2026-10-17", type: "income", pool: "unofficial", to_pool: null, amount: 40, fronted_by: null,
  counterparty_member_id: null, counterparty_name: null, method: null, category: null, description: `Thing ${n}`,
  voided_at: null, created_at: "2026-10-17T00:00:00Z", ...p,
});
const quarters: QuarterSpan[] = [
  { id: "s25", name: "Spring 2025", start: "2025-03-28", end: "2025-06-10" },
  { id: "f25", name: "Fall 2025", start: "2025-09-20", end: "2025-12-12" },
  { id: "f26", name: "Fall 2026", start: "2026-09-20", end: "2026-12-12" },
];

describe("splitByQuarter", () => {
  const rows = [
    entry({ date: "2026-10-17" }),
    entry({ date: "2025-10-01", amount: 100 }),
    entry({ date: "2025-11-01", type: "expense", amount: 30 }),
    entry({ date: "2025-11-02", type: "expense", amount: 5, voided_at: "2025-11-03T00:00:00Z" }),
    entry({ date: "2025-04-01", amount: 7 }),
  ];
  it("keeps this quarter up front and folds older ones, newest first, with counts and net", () => {
    const { current, older } = splitByQuarter(groupEntries(rows, quarters), quarters, "2026-09-20");
    expect(current).toHaveLength(1);
    expect(older.map((o) => o.name)).toEqual(["Fall 2025", "Spring 2025"]);
    expect(older[0]).toMatchObject({ count: 3, netCents: 7000 }); // voided entry ignored in the net
    expect(older[1]).toMatchObject({ count: 1, netCents: 700 });
  });
  it("folds nothing when there is no current quarter", () => {
    const items = groupEntries(rows, quarters);
    expect(splitByQuarter(items, quarters, null)).toEqual({ current: items, older: [] });
  });
});
