import { toCents } from "./money";
import type { LedgerEntry, Pool } from "./types";

export interface PlannedItem {
  id: string;
  description: string;
  amount: number;
  target_date: string | null;
  pool: Pool | null;
  project_id: string | null;
  status: "planned" | "done" | "dropped";
  converted_entry_id: string | null;
}

/**
 * Revenue, cost and profit of a fundraiser or event, in cents. Income is revenue. Every expense is cost, whether the
 * club or a member paid, so a payback is NOT counted again. Voided entries are ignored. Reporting only: the pool's
 * counts_from date does not apply here.
 */
export function projectSummary(entries: LedgerEntry[], projectId: string) {
  let revenueCents = 0;
  let costCents = 0;
  for (const e of entries) {
    if (e.voided_at || e.project_id !== projectId) continue;
    if (e.type === "income") revenueCents += toCents(e.amount);
    else if (e.type === "expense") costCents += toCents(e.amount);
  }
  return { revenueCents, costCents, profitCents: revenueCents - costCents };
}

/** What the club has planned to spend from a pool but has not yet. Never changes a balance. */
export function plannedTotalCents(items: PlannedItem[], pool: Pool): number {
  return items.filter((i) => i.status === "planned" && i.pool === pool).reduce((s, i) => s + toCents(i.amount), 0);
}

export function canConvert(item: PlannedItem): boolean {
  return item.status === "planned";
}
