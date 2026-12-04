import { toCents } from "./money";
import type { LedgerEntry, Pool, PoolConfig } from "./types";

function counts(e: LedgerEntry, countsFrom: string): boolean {
  return !e.voided_at && e.date >= countsFrom;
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
 * A pool's balance in cents: the opening balance plus everything dated on or after `counts_from`. Never typed in by hand.
 * With `asOf` (YYYY-MM-DD) only entries dated on or before that day count, which is how a reconciliation is compared.
 */
export function computePoolBalance(pool: Pool, config: PoolConfig, entries: LedgerEntry[], asOf?: string): number {
  let cents = toCents(config.opening_balance);
  for (const e of entries) {
    if (asOf && e.date > asOf) continue;
    if (counts(e, config.counts_from)) cents += effectOn(pool, e);
  }
  return cents;
}

/** Cents of club-paid spending (expenses and paybacks) that has no pool yet ("Not sure"). */
export function computeUnassignedSpend(entries: LedgerEntry[], countsFrom: string): number {
  let cents = 0;
  for (const e of entries) {
    if (!counts(e, countsFrom) || e.pool !== null) continue;
    if ((e.type === "expense" && e.fronted_by === null) || e.type === "payback") cents += toCents(e.amount);
  }
  return cents;
}
