import { toCents } from "./money";
import type { EntryType, Pool } from "./types";

export interface EntryInput {
  type: EntryType;
  date: string;
  amount: number;
  pool: Pool | null;
  to_pool: Pool | null;
  fronted_by: string | null;
  counterparty_name: string | null;
  method: string | null;
  category: string | null;
  description: string;
}

const METHODS = ["venmo", "zelle", "cash", "other"];

function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Plain-language checks shared by the add-entry dialog and the server action. The database enforces the same shape again. */
export function validateEntryInput(input: EntryInput): { ok: true; value: EntryInput } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false, error }) as const;
  if (!Number.isFinite(input.amount) || input.amount <= 0) return fail("Enter an amount above $0.");
  if (toCents(input.amount) / 100 !== input.amount) return fail("Amounts can only have cents (two decimals).");
  if (!isRealDate(input.date)) return fail("Pick a valid date.");
  if (input.method && !METHODS.includes(input.method)) return fail("Pick Venmo, Zelle, cash or other.");
  if (input.type === "transfer") {
    if (!input.pool || !input.to_pool) return fail("Pick both pools for a transfer.");
    if (input.pool === input.to_pool) return fail("A transfer needs two different pools.");
    if (input.fronted_by) return fail("A transfer can't be paid out of pocket.");
    return { ok: true, value: input };
  }
  if (input.to_pool) return fail("Only a transfer has a second pool.");
  if (input.fronted_by) {
    if (input.type !== "expense") return fail("Only an expense can be paid out of pocket.");
    if (input.pool) return fail("An out-of-pocket expense gets its pool when it is paid back.");
  }
  if ((input.type === "expense" || input.type === "income") && !input.description.trim()) {
    return fail("Add a short description.");
  }
  return { ok: true, value: input };
}
