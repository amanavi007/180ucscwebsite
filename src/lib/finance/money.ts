/** Money is handled in integer cents everywhere in the finance code, so 0.1 + 0.2 is exactly 30. */

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Parses "$1,169.00", "-$22.63", "(25.00)". Blank, "N/A" or anything unreadable gives null. */
export function parseMoney(input: string): number | null {
  const s = input.trim();
  if (!s || s.toUpperCase() === "N/A") return null;
  const negative = s.startsWith("-") || (s.startsWith("(") && s.endsWith(")"));
  const digits = s.replace(/[^0-9.]/g, "");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(digits)) return null;
  const cents = Math.round(parseFloat(digits) * 100);
  return negative ? -cents : cents;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatMoney(cents: number): string {
  return usd.format(cents / 100);
}
