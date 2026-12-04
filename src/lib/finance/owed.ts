import { fromCents, toCents } from "./money";
import type { Allocation, LedgerEntry } from "./types";

export interface OwedExpense {
  expense: LedgerEntry;
  owedCents: number;
}

/**
 * What the club still owes each member who paid out of pocket, oldest expense first.
 * An allocation only counts while its payback is live, so voiding a payback re-opens the expenses it settled.
 */
export function computeOwed(entries: LedgerEntry[], allocations: Allocation[]): Map<string, OwedExpense[]> {
  const livePaybacks = new Set(entries.filter((e) => e.type === "payback" && !e.voided_at).map((e) => e.id));
  const paidCents = new Map<string, number>();
  for (const a of allocations) {
    if (!livePaybacks.has(a.payback_id)) continue;
    paidCents.set(a.expense_id, (paidCents.get(a.expense_id) ?? 0) + toCents(a.amount));
  }

  const byMember = new Map<string, OwedExpense[]>();
  const fronted = entries
    .filter((e) => e.type === "expense" && !e.voided_at && e.fronted_by !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  for (const e of fronted) {
    const owedCents = toCents(e.amount) - (paidCents.get(e.id) ?? 0);
    if (owedCents <= 0) continue;
    const list = byMember.get(e.fronted_by!) ?? [];
    list.push({ expense: e, owedCents });
    byMember.set(e.fronted_by!, list);
  }
  return byMember;
}

/** Splits a payback across one person's owed expenses, oldest first. Partial payment is fine; overpaying is not. */
export function allocatePayback(
  owed: OwedExpense[],
  amountCents: number,
): { allocations: { expense_id: string; amount: number }[] } | { error: string } {
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { error: "Enter an amount above $0." };
  const total = owed.reduce((s, o) => s + o.owedCents, 0);
  if (amountCents > total) return { error: "That's more than is owed." };

  const allocations: { expense_id: string; amount: number }[] = [];
  let left = amountCents;
  for (const o of owed) {
    if (left <= 0) break;
    const take = Math.min(left, o.owedCents);
    allocations.push({ expense_id: o.expense.id, amount: fromCents(take) });
    left -= take;
  }
  return { allocations };
}
