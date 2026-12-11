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
