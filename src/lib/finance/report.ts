import { computePoolBalance } from "./balances";
import { toCents } from "./money";
import type { LedgerEntry, Pool, PoolConfig } from "./types";

function lastDayOfMonth(year: number, month1: number): string {
  return new Date(Date.UTC(year, month1, 0)).toISOString().slice(0, 10);
}

/**
 * One month for one pool. Only entries on or after the pool's `counts_from` count, the same rule the balance uses,
 * so start + income - spent - paid back + transfers in - transfers out = end always holds. Spending by category is club-paid
 * expenses from this pool; money paid back to members shows on its own line (its expense was categorized when it was logged).
 */
export function monthlyReport(args: { pool: Pool; config: PoolConfig; entries: LedgerEntry[]; month: string }) {
  const { pool, config, entries, month } = args;
  const [y, m] = month.split("-").map(Number);
  const startCents = computePoolBalance(pool, config, entries, lastDayOfMonth(y, m - 1));
  const endCents = computePoolBalance(pool, config, entries, lastDayOfMonth(y, m));

  let incomeCents = 0;
  let spentCents = 0;
  let paybackCents = 0;
  let transferInCents = 0;
  let transferOutCents = 0;
  const categories = new Map<string, number>();
  for (const e of entries) {
    if (e.voided_at || e.date < config.counts_from || !e.date.startsWith(month)) continue;
    const cents = toCents(e.amount);
    if (e.type === "income" && e.pool === pool) incomeCents += cents;
    else if (e.type === "expense" && e.fronted_by === null && e.pool === pool) {
      spentCents += cents;
      const category = e.category || "Uncategorized";
      categories.set(category, (categories.get(category) ?? 0) + cents);
    } else if (e.type === "payback" && e.pool === pool) paybackCents += cents;
    else if (e.type === "transfer") {
      if (e.pool === pool) transferOutCents += cents;
      if (e.to_pool === pool) transferInCents += cents;
    }
  }
  const byCategory = [...categories.entries()]
    .map(([category, cents]) => ({ category, cents }))
    .sort((a, b) => b.cents - a.cents || a.category.localeCompare(b.category));
  return { startCents, endCents, incomeCents, spentCents, paybackCents, transferInCents, transferOutCents, byCategory };
}

/** Planned against actual per category for a date range (a quarter). Actual is non-voided expenses, club-paid or fronted. */
export function budgetProgress(args: {
  budgets: { category: string; amount: number }[];
  entries: LedgerEntry[];
  start: string;
  end: string;
}) {
  const budget = new Map(args.budgets.map((b) => [b.category, toCents(b.amount)]));
  const actual = new Map<string, number>();
  for (const e of args.entries) {
    if (e.voided_at || e.type !== "expense" || e.date < args.start || e.date > args.end) continue;
    const category = e.category || "Uncategorized";
    actual.set(category, (actual.get(category) ?? 0) + toCents(e.amount));
  }
  const categories = [...new Set([...budget.keys(), ...actual.keys()])].sort((a, b) => a.localeCompare(b));
  return categories.map((category) => {
    const budgetCents = budget.get(category) ?? 0;
    const actualCents = actual.get(category) ?? 0;
    return { category, budgetCents, actualCents, remainingCents: budgetCents - actualCents };
  });
}

export function ledgerCsvRows(entries: LedgerEntry[], names: (id: string | null) => string | null) {
  const rows = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((e) => [
      e.date,
      e.type,
      e.amount,
      e.pool ?? "",
      names(e.fronted_by) ?? "",
      e.counterparty_name ?? names(e.counterparty_member_id) ?? "",
      e.category ?? "",
      e.description,
      e.voided_at ? "Yes" : "",
    ]);
  return {
    headers: ["Date", "Type", "Amount", "Pool", "Paid out of pocket by", "Counterparty", "Category", "Description", "Voided"],
    rows,
  };
}
