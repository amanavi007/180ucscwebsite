import { describe, expect, it } from "vitest";
import { isDestructivePreview, splitPreview } from "./proposal-card";
import { ledgerLine } from "@/lib/assistant/proposal-actions-admin";

describe("splitPreview", () => {
  it("takes the first line as the headline and the rest as items", () => {
    expect(splitPreview("Add 2 entries:\na\n\nb")).toEqual({ headline: "Add 2 entries:", items: ["a", "b"] });
    expect(splitPreview("Delete task X")).toEqual({ headline: "Delete task X", items: [] });
  });
});

describe("isDestructivePreview", () => {
  it("is red only for things that take something away", () => {
    expect(isDestructivePreview("Delete task X from Y")).toBe(true);
    expect(isDestructivePreview("Add 3 entries to the finance ledger:\nVoid this line is an item")).toBe(false);
  });
});

describe("ledgerLine", () => {
  it("is one short readable line", () => {
    expect(ledgerLine({ date: "2026-11-10", type: "expense", amount: 16.42, description: "Heart Glasses", who: "Saumya", paidByName: "Saumya Kundu", projectName: "Ditto" })).toBe(
      "Nov 10 · $16.42 · Heart Glasses · Saumya Kundu paid, owed back · Ditto",
    );
    expect(ledgerLine({ date: "2026-11-15", type: "income", amount: 1400, description: "Donation", who: "Ditto", pool: "unofficial" })).toBe("Nov 15 · +$1400.00 · Donation (Ditto) · Into Unofficial");
  });
});
