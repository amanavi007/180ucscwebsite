import { describe, expect, it } from "vitest";
import type { CollectionItem } from "./collections";
import { findPossibleDuplicates, matchDues, parseVenmoStatement, toVenmoDrafts, type VenmoDraft } from "./venmo-import";
import type { LedgerEntry } from "./types";

const CSV = `Account Statement - (@club),,,,,,,,,,,,,,,,,,,,,
Account Activity,,,,,,,,,,,,,,,,,,,,,
,ID,Datetime,Type,Status,Note,From,To,Amount (total),Amount (tip),Amount (tax),Amount (fee),Tax Rate,Tax Exempt,Funding Source,Destination,Beginning Balance,Ending Balance,Statement Period Venmo Fees,Terminal Location,Year to Date Venmo Fees,Disclaimer
,,,,,,,,,,,,,,,,$100.00,,,,,
,3000000000000000001,2026-11-05T18:22:11,Payment,Complete,Jacket,Priya Shah,Aanya R,+ $60.00,,,,0,,,Venmo balance,,,,Venmo,,
,3000000000000000002,2026-11-06T10:00:00,Payment,Complete,Pizza for social,Aanya R,Costco Run,- $42.50,,,,0,,Venmo balance,,,,,Venmo,,
,3000000000000000003,2026-11-07T10:00:00,Payment,Pending,Boba,Sam,Aanya R,+ $5.00,,,,0,,,,,,,Venmo,,
,3000000000000000004,2026-11-08T10:00:00,Standard Transfer,Complete,,,,- $50.00,,,,,,,,,,,,,
,,,,,,,,,,,,,,,,,$167.50,$0.00,,$0.00,In case of errors...
`;

describe("parseVenmoStatement", () => {
  it("finds the header and keeps only real transaction rows", () => {
    const { rows, error } = parseVenmoStatement(CSV);
    expect(error).toBeUndefined();
    expect(rows.map((r) => r.id)).toEqual(["3000000000000000001", "3000000000000000002", "3000000000000000003", "3000000000000000004"]);
    expect(rows[0]).toMatchObject({ date: "2026-11-05", from: "Priya Shah", note: "Jacket", cents: 6000 });
    expect(rows[1].cents).toBe(-4250);
  });
  it("rejects a file that isn't a Venmo statement", () => {
    expect(parseVenmoStatement("a,b\n1,2").error).toMatch(/Venmo statement/);
  });
});

describe("toVenmoDrafts", () => {
  const { rows } = parseVenmoStatement(CSV);
  it("makes income and expense drafts, naming the other side", () => {
    const { drafts } = toVenmoDrafts(rows, new Set());
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({ type: "income", amount: 60, counterparty_name: "Priya Shah", method: "venmo", category: "Merch", external_id: "venmo:3000000000000000001" });
    expect(drafts[1]).toMatchObject({ type: "expense", amount: 42.5, counterparty_name: "Costco Run" });
  });
  it("skips pending rows, bank transfers and rows already imported, saying why", () => {
    const { drafts, skipped } = toVenmoDrafts(rows, new Set(["venmo:3000000000000000001"]));
    expect(drafts).toHaveLength(1);
    expect(skipped.map((s) => s.reason)).toEqual([expect.stringMatching(/Already imported/), expect.stringMatching(/Pending/), expect.stringMatching(/bank/)]);
  });
});

const draft = (over: Partial<VenmoDraft> = {}): VenmoDraft => ({
  external_id: "venmo:1",
  date: "2026-11-05",
  type: "income",
  amount: 60,
  counterparty_name: "Priya Shah",
  description: "Dues",
  method: "venmo",
  category: "Dues",
  ...over,
});
const entry = (over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "e1", date: "2026-11-04", type: "income", pool: "unofficial", to_pool: null, amount: 60, fronted_by: null,
  counterparty_member_id: null, counterparty_name: null, method: null, category: null, description: "x", voided_at: null, created_at: "2026-11-04T00:00:00Z", ...over,
});
const item = (over: Partial<CollectionItem> = {}): CollectionItem => ({
  id: "i1", collection_id: "c1", member_id: null, name: "priya  shah", amount: 60, status: "owed", entry_id: null, waived_reason: null, ...over,
});

describe("findPossibleDuplicates", () => {
  it("flags a hand-entered row with the same amount and direction within three days", () => {
    expect([...findPossibleDuplicates([draft()], [entry()])]).toEqual(["venmo:1"]);
  });
  it("ignores voided rows, other amounts, other directions and far-off dates", () => {
    const d = [draft()];
    expect(findPossibleDuplicates(d, [entry({ voided_at: "2026-11-05T00:00:00Z" })]).size).toBe(0);
    expect(findPossibleDuplicates(d, [entry({ amount: 61 })]).size).toBe(0);
    expect(findPossibleDuplicates(d, [entry({ type: "expense" })]).size).toBe(0);
    expect(findPossibleDuplicates(d, [entry({ date: "2026-10-20" })]).size).toBe(0);
  });
});

describe("matchDues", () => {
  const collections = [{ id: "c1", name: "Fall dues", closed: false }];
  it("matches one unpaid row by name and amount", () => {
    const m = matchDues([draft()], collections, [item()], []);
    expect(m.get("venmo:1")).toEqual({ itemId: "i1", collectionId: "c1", label: "Fall dues: priya  shah" });
  });
  it("leaves it alone when the amount differs, the row is paid or the collection is closed", () => {
    expect(matchDues([draft({ amount: 50 })], collections, [item()], []).size).toBe(0);
    expect(matchDues([draft()], collections, [item({ status: "waived" })], []).size).toBe(0);
    expect(matchDues([draft()], [{ ...collections[0], closed: true }], [item()], []).size).toBe(0);
  });
  it("leaves ambiguous matches alone and lets one payment claim one row", () => {
    expect(matchDues([draft()], collections, [item(), item({ id: "i2" })], []).size).toBe(0);
    const two = matchDues([draft(), draft({ external_id: "venmo:2" })], collections, [item()], []);
    expect([...two.keys()]).toEqual(["venmo:1"]);
  });
});
