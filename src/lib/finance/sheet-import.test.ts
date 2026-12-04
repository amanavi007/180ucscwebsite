import { describe, expect, it } from "vitest";
import { inferYears, parseSheet, toDrafts } from "./sheet-import";

const CSV = `Date,To/From:,Transaction Amount,Transaction Details,Ending Amount
N/A,Kai Hay,$128.25,Bake Sale,$82.25
N/A,Kai Hay,-$22.63,Bonfire Supplies,$59.62
,,,,$64.72
10/6,Aimee Olguin,$40.00,Venmo Jacket,$104.72
10/9,Ananda Mayuri,$40.00,Zelle Jacket,$184.72
10/19,Costco,-$92.10,"3 Costco Pizzas & 2 Chicken Salads: $48.10
2 Cases Juice: $44",$452.62
11/6,Karan,$212.00,Tpumps Fundraiser,$514.62
03/04,Amani Sharma,-$25.00,Reimbursement for Speech Exercise Materials,$668.12
06/04,Karan,"$1,169.00",Boba fundraiser revenue,"$1,837.12"
06/05,,,Funds Transfer: Natalie to Harshi,"$1,083.62"
10/06,harshi,-$715.00,boba fundraiser,$301.62
01/27,harshi,-$28.90,fundraiser prizes,"$1,306.64"
5/23,harshi,"$1,035.00",venmo jacket,"$1,981.00"
11/6,,,Funds Transfer: Harshi to Aanya,"$1,981.00"
`;

describe("parseSheet", () => {
  it("keeps a multi-line quoted cell and reads the amount in cents", () => {
    const rows = parseSheet(CSV);
    const costco = rows.find((r) => r.who === "Costco")!;
    expect(costco.cents).toBe(-9210);
    expect(costco.details).toBe("3 Costco Pizzas & 2 Chicken Salads: $48.10\n2 Cases Juice: $44");
  });

  it("returns nothing for empty input without throwing", () => {
    expect(parseSheet("")).toEqual([]);
    expect(inferYears([], 2026)).toEqual([]);
    expect(toDrafts([], [])).toEqual({ drafts: [], skipped: [] });
  });
});

describe("inferYears", () => {
  const rows = parseSheet(CSV);
  const dates = inferYears(rows, 2026);
  const at = (who: string, details?: string) =>
    dates[rows.findIndex((r) => r.who === who && (!details || r.details === details))];

  it("works backward from the last row, stepping a year back each time the date jumps forward", () => {
    expect(dates[dates.length - 1]).toBe("2026-11-06"); // final transfer row
    expect(at("harshi", "venmo jacket")).toBe("2026-05-23");
    expect(at("harshi", "fundraiser prizes")).toBe("2026-01-27");
    expect(at("harshi", "boba fundraiser")).toBe("2025-10-06");
    expect(at("Amani Sharma")).toBe("2025-03-04");
    expect(at("Aimee Olguin")).toBe("2024-10-06");
  });

  it("gives N/A rows the first dated row's date and leaves blank rows null", () => {
    expect(dates[0]).toBe("2024-10-06");
    expect(dates[1]).toBe("2024-10-06");
    expect(dates[2]).toBeNull();
  });
});

describe("toDrafts", () => {
  const rows = parseSheet(CSV);
  const { drafts, skipped } = toDrafts(rows, inferYears(rows, 2026));

  it("turns positive amounts into income and negative into expenses, in dollars", () => {
    const boba = drafts.find((d) => d.description === "Boba fundraiser revenue")!;
    expect(boba).toMatchObject({ type: "income", amount: 1169, date: "2025-06-04" });
    const bonfire = drafts.find((d) => d.description === "Bonfire Supplies")!;
    expect(bonfire).toMatchObject({ type: "expense", amount: 22.63 });
  });

  it("detects Venmo and Zelle", () => {
    expect(drafts.find((d) => d.counterparty_name === "Aimee Olguin")!.method).toBe("venmo");
    expect(drafts.find((d) => d.counterparty_name === "Ananda Mayuri")!.method).toBe("zelle");
  });

  it("skips rows with no amount instead of inventing entries, keeping the transfer text", () => {
    expect(drafts).toHaveLength(rows.length - 3);
    expect(skipped).toHaveLength(3);
    expect(skipped.some((s) => s.reason.includes("Funds Transfer: Natalie to Harshi"))).toBe(true);
  });
});
