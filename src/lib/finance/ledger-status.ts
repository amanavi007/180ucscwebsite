import { toCents } from "./money";
import { isNeedsPool } from "./ledger-filter";
import type { LedgerEntry } from "./types";

export interface LedgerStatus {
  /** The one word (or short phrase) shown in the Status column. */
  label: string;
  /** "calm" settled states are quiet text with a check. "warn" and "muted" are chips. */
  tone: "calm" | "warn" | "muted";
  /** True when a member fronted this and is still waiting to be paid back. */
  owed: boolean;
}

const firstName = (name: string | null) => (name ? name.trim().split(/\s+/)[0] : null);

/**
 * The one status word for a ledger row. It never repeats the amount: the Amount column already has it.
 * `owedCents` is what is still unpaid on a fronted expense; `fronterName` is the member who paid.
 */
export function ledgerStatus(e: LedgerEntry, owedCents: number, fronterName: string | null): LedgerStatus {
  if (e.voided_at) return { label: "Voided", tone: "muted", owed: false };
  if (e.type === "transfer") return { label: "Moved", tone: "muted", owed: false };
  if (e.type === "income") return isNeedsPool(e) ? { label: "Needs a pool", tone: "warn", owed: false } : { label: "Received", tone: "calm", owed: false };
  if (e.type === "payback") return { label: "Paid back", tone: "calm", owed: false };
  const who = firstName(fronterName) ?? "member";
  if (e.fronted_by) {
    return owedCents > 0
      ? { label: `Owed to ${who}`, tone: "warn", owed: true }
      : { label: `Paid back to ${who}`, tone: "calm", owed: false };
  }
  if (isNeedsPool(e)) return { label: "Needs a pool", tone: "warn", owed: false };
  return { label: "Paid", tone: "calm", owed: false };
}

/** An expense with no receipt on file. Old spreadsheet history never had receipts, so it is left out. */
export function missingReceipt(e: LedgerEntry, receiptCount: number): boolean {
  return e.type === "expense" && !e.voided_at && !receiptCount && !e.is_history;
}

export interface LedgerTotals {
  receivedCents: number;
  spentCents: number;
  netCents: number;
  owedCents: number;
  owedCount: number;
  noReceiptCount: number;
}

/** What the strip above the ledger shows: this quarter's money in, out, still owed to members, and receipts missing. */
export function ledgerTotals(entries: LedgerEntry[], from: string | null, owedByExpense: Record<string, number>, receiptCounts: Record<string, number>): LedgerTotals {
  const t: LedgerTotals = { receivedCents: 0, spentCents: 0, netCents: 0, owedCents: 0, owedCount: 0, noReceiptCount: 0 };
  for (const e of entries) {
    if (e.voided_at || (from && e.date < from)) continue;
    if (e.type === "income") t.receivedCents += toCents(e.amount);
    else if (e.type === "expense") t.spentCents += toCents(e.amount);
    const owed = owedByExpense[e.id] ?? 0;
    if (e.fronted_by && owed > 0) {
      t.owedCents += owed;
      t.owedCount += 1;
    }
    if (missingReceipt(e, receiptCounts[e.id] ?? 0)) t.noReceiptCount += 1;
  }
  t.netCents = t.receivedCents - t.spentCents;
  return t;
}

export interface OwedPerson {
  memberId: string;
  cents: number;
  count: number;
}

/** What each member is still owed on expenses dated from `from` on, biggest first. */
export function owedByPerson(entries: LedgerEntry[], from: string | null, owedByExpense: Record<string, number>): OwedPerson[] {
  const by = new Map<string, OwedPerson>();
  for (const e of entries) {
    if (e.voided_at || !e.fronted_by || (from && e.date < from)) continue;
    const owed = owedByExpense[e.id] ?? 0;
    if (owed <= 0) continue;
    const p = by.get(e.fronted_by) ?? { memberId: e.fronted_by, cents: 0, count: 0 };
    p.cents += owed;
    p.count += 1;
    by.set(e.fronted_by, p);
  }
  return [...by.values()].sort((a, b) => b.cents - a.cents);
}
