import type { FINANCE_CATEGORIES } from "./types";

type Category = (typeof FINANCE_CATEGORIES)[number];

/** Checked in order: the first rule with a matching whole word wins, so "tpumps order" is a Fundraiser, not Supplies. */
const RULES: [Category, RegExp][] = [
  ["Donation", /\b(donation|donated|donor|sponsor|sponsorship|grant)\b/],
  ["Dues", /\b(dues|membership)\b/],
  ["Merch", /\b(jackets?|stoles?|hoodies?|shirts?|tshirts?|sweatshirts?|merch|apparel|stickers?)\b/],
  ["Fundraiser", /\b(fundraisers?|fundraising|boba|tpumps|bake sale|raffle|prizes?)\b/],
  ["Food", /\b(pizzas?|costco|juice|food|groceries|grocery|snacks?|lunch|dinner|breakfast|drinks?|coffee|catering|chicken|salads?|cookies?|donuts?|restaurant)\b/],
  ["Printing", /\b(print|printing|prints|copies|copy|posters?|flyers?)\b/],
  ["Fees", /\b(parking|tickets?|fees?|fine|registration|booking)\b/],
  ["Services", /\b(photographers?|dj|speakers?|performers?|facilitators?|services?)\b/],
  ["Gifts", /\b(gifts?|flowers?|thank you cards?)\b/],
  ["Supplies", /\b(supplies|supply|materials?|equipment|decorations?|tape|markers?|poster ?board|bonfire)\b/],
];

/** A best guess at the category from what the entry says it was for. null = no idea, leave it as Other. */
export function guessCategory(text: string): Category | null {
  const t = text.toLowerCase();
  for (const [category, pattern] of RULES) if (pattern.test(t)) return category;
  return null;
}
