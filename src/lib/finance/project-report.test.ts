import { describe, expect, it } from "vitest";
import { projectCsvRows, projectSummaryText } from "./project-report";
import type { LedgerEntry } from "./types";

let n = 0;
const e = (id: string, over: Partial<LedgerEntry>): LedgerEntry => ({
  id, date: "2026-12-01", type: "expense", pool: "unofficial", to_pool: null, amount: 10, fronted_by: null, counterparty_member_id: null,
  counterparty_name: null, method: null, category: "Food", description: id, voided_at: null, project_id: "p", created_at: `2026-12-01T00:00:${String(++n).padStart(2, "0")}Z`, ...over,
});

describe("project summary", () => {
  const entries = [
    e("Donation", { type: "income", amount: 500, category: "Donation" }),
    e("Pizza", { amount: 40 }),
    e("Printing", { amount: 25.5, category: "Printing", date: "2026-12-03" }),
    e("Voided", { voided_at: "2026-12-02T00:00:00Z", amount: 999 }),
    e("Other project", { project_id: "x", amount: 7 }),
    e("Payback", { type: "payback", amount: 40 }),
  ];
  it("totals only this project's live income and costs", () => {
    const text = projectSummaryText({ id: "p", name: "Ditto", kind: "client" }, entries, "2026-12-04");
    expect(text).toContain("Ditto (Client), as of 2026-12-04");
    expect(text).toContain("Came in: $500.00");
    expect(text).toContain("Cost to run: $65.50");
    expect(text).toContain("Left over: $434.50");
    expect(text).not.toContain("999");
    expect(text).toContain("- Printing: $25.50");
  });
  it("says so when nothing is filed", () => {
    expect(projectSummaryText({ id: "none", name: "Empty", kind: "event" }, entries, "2026-12-04")).toContain("Nothing is filed");
  });
  it("exports one csv row per entry, oldest first", () => {
    const { rows } = projectCsvRows("p", entries);
    expect(rows.map((r) => r[5])).toEqual(["Donation", "Pizza", "Printing"]);
  });
});
