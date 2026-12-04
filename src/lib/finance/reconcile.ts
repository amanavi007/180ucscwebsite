import { toCents } from "./money";
import type { Pool, PoolConfig } from "./types";

/** A check of the tracker against the real balance (Venmo/Zelle, or the SOMeCA ledger). Past checks are never edited. */
export interface Reconciliation {
  id: string;
  pool: Pool;
  as_of: string;
  actual_balance: number;
  computed_balance: number;
  difference: number;
  note: string | null;
  reconciled_by: string | null;
  signed_off_by: string | null;
  signed_off_at: string | null;
  created_at: string;
}

const DAY_MS = 86_400_000;
const day = (s: string) => new Date(`${s}T00:00:00Z`).getTime();

export function checkReconcileInput(args: {
  config: PoolConfig | undefined;
  asOf: string;
  today: string;
  actual: number;
}): { ok: true } | { ok: false; error: string } {
  if (!args.config) return { ok: false, error: "Set that pool up first." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.asOf) || Number.isNaN(day(args.asOf))) return { ok: false, error: "Pick a valid date." };
  if (args.asOf < args.config.counts_from) return { ok: false, error: `That's before the pool opened (${args.config.counts_from}).` };
  if (args.asOf > args.today) return { ok: false, error: "That date hasn't happened yet." };
  if (!Number.isFinite(args.actual) || toCents(args.actual) / 100 !== args.actual) {
    return { ok: false, error: "Enter the real balance as dollars and cents." };
  }
  return { ok: true };
}

/** Days since the pool was last checked (or since it opened, when it never was). */
export function daysSinceReconciled(config: PoolConfig, recs: Reconciliation[], today: string): number {
  const newest = recs.filter((r) => r.pool === config.pool).map((r) => r.as_of).sort().pop() ?? config.counts_from;
  return Math.round((day(today) - day(newest)) / DAY_MS);
}

/** A check needs a second pair of eyes: anyone but the person holding the pool's money, and only once. */
export function canSignOff(args: {
  signerId: string;
  holderId: string | null;
  rec: Reconciliation;
}): { ok: true } | { ok: false; error: string } {
  if (args.rec.signed_off_by) return { ok: false, error: "That check was already signed off." };
  if (args.holderId && args.signerId === args.holderId) {
    return { ok: false, error: "The person holding the money can't sign off their own check. Ask another exec." };
  }
  return { ok: true };
}
