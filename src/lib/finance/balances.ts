import { toCents } from "./money";
import type { LedgerEntry, Pool, PoolConfig } from "./types";

/** Every live entry counts, whatever its date, except imported history (already inside the opening balance). */
function counts(e: LedgerEntry): boolean {
  return !e.voided_at && !e.is_history;
}

/** Cents the entry adds to (+) or takes from (-) `pool`. Zero when it does not touch that pool. */
function effectOn(pool: Pool, e: LedgerEntry): number {
  const cents = toCents(e.amount);
  switch (e.type) {
    case "income":
      return e.pool === pool ? cents : 0;
    case "expense":
      // A fronted expense costs the club nothing until it is paid back.
      return e.fronted_by === null && e.pool === pool ? -cents : 0;
    case "payback":
      return e.pool === pool ? -cents : 0;
    case "transfer":
      return (e.pool === pool ? -cents : 0) + (e.to_pool === pool ? cents : 0);
  }
}

/**
 * A pool's balance in cents: the opening balance plus everything entered since (imported history excluded, any date). Never typed in by hand.
 * With `asOf` (YYYY-MM-DD) only entries dated on or before that day count, which is how a reconciliation is compared.
 */
export function computePoolBalance(pool: Pool, config: PoolConfig, entries: LedgerEntry[], asOf?: string): number {
  let cents = toCents(config.opening_balance);
  for (const e of entries) {
    if (asOf && e.date > asOf) continue;
    if (counts(e)) cents += effectOn(pool, e);
  }
  return cents;
}

/** Cents of club-paid spending (expenses and paybacks) that has no pool yet ("Not sure"). */
export function computeUnassignedSpend(entries: LedgerEntry[]): number {
  let cents = 0;
  for (const e of entries) {
    if (!counts(e) || e.pool !== null) continue;
    if ((e.type === "expense" && e.fronted_by === null) || e.type === "payback") cents += toCents(e.amount);
  }
  return cents;
}

/** Cents of income recorded as "Not sure" that has no pool yet: received, but not in either balance. */
export function computeUnassignedIncome(entries: LedgerEntry[]): number {
  let cents = 0;
  for (const e of entries) {
    if (counts(e) && e.pool === null && e.type === "income") cents += toCents(e.amount);
  }
  return cents;
}
