import { describe, expect, it } from "vitest";
import { guessCategory } from "./categorize";

describe("guessCategory", () => {
  it.each([
    ["Venmo Jacket", "Merch"],
    ["Zelle Jacket", "Merch"],
    ["senior stoles", "Merch"],
    ["Tpumps Fundraiser", "Fundraiser"],
    ["Boba fundraiser revenue", "Fundraiser"],
    ["Bake Sale", "Fundraiser"],
    ["Reimbursement for Tpumps Order", "Fundraiser"],
    ["fundraiser prizes", "Fundraiser"],
    ["3 Costco Pizzas & 2 Chicken Salads: $48.10\n2 Cases Juice: $44", "Food"],
    ["Repayment for one case of juice", "Food"],
    ["Bonding pizza reimbursement", "Food"],
    ["Bonding groceries reimbursement", "Food"],
    ["Bonfire Supplies", "Supplies"],
    ["Reimbursement for Speech Exercise Materials", "Supplies"],
    ["parking ticket", "Fees"],
    ["Client donation", "Donation"],
    ["Winter dues", "Dues"],
    ["Photographer", "Services"],
  ])("%s is %s", (text, category) => expect(guessCategory(text)).toBe(category));

  it("returns null when nothing matches, so the caller can leave it Other", () => {
    expect(guessCategory("Funds Transfer")).toBeNull();
    expect(guessCategory("")).toBeNull();
  });
  it("matches whole words, so 'dues' doesn't fire inside another word", () => {
    expect(guessCategory("Subdues the crowd")).toBeNull();
  });
});
