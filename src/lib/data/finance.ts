import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/paginate";
import { computeOwed } from "@/lib/finance/owed";
import type { Allocation, LedgerEntry, Pool, PoolConfig } from "@/lib/finance/types";

export interface CustodyRecord {
  id: string;
  pool: Pool;
  holder_id: string;
  holder_name: string;
  from_date: string;
  note: string | null;
}

export interface FinanceSnapshot {
  configs: PoolConfig[];
  entries: LedgerEntry[];
  allocations: Allocation[];
  /** Newest first. */
  custody: CustodyRecord[];
  /** Everyone who could be named on an entry (archived members included, so old rows keep their names). */
  people: { id: string; name: string; archived: boolean }[];
}

/** The whole finance picture. A club ledger is small (hundreds of rows), so pages read it all and compute in code. */
export async function getFinanceSnapshot(): Promise<FinanceSnapshot> {
  const supabase = await createClient();
  const [configs, entries, allocations, custody, people] = await Promise.all([
    supabase.from("finance_pools").select("pool, opening_balance, counts_from"),
    fetchAllPages<LedgerEntry>((from, to) =>
      supabase
        .from("finance_entries")
        .select(
          "id, date, type, pool, to_pool, amount, fronted_by, counterparty_member_id, counterparty_name, method, category, description, voided_at, created_at",
        )
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    fetchAllPages<Allocation>((from, to) =>
      supabase
        .from("finance_payback_allocations")
        .select("payback_id, expense_id, amount")
        .order("payback_id")
        .order("expense_id")
        .range(from, to),
    ),
    supabase
      .from("finance_custody")
      .select("id, pool, holder_id, from_date, note")
      .order("from_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, name, archived_at").order("name", { ascending: true }),
  ]);
  if (configs.error) throw configs.error;
  if (custody.error) throw custody.error;
  if (people.error) throw people.error;

  const names = new Map(people.data.map((p) => [p.id, p.name]));
  return {
    configs: configs.data,
    entries,
    allocations,
    custody: custody.data.map((c) => ({ ...c, holder_name: names.get(c.holder_id) ?? "Unknown" })),
    people: people.data.map((p) => ({ id: p.id, name: p.name, archived: p.archived_at !== null })),
  };
}

/** The current holder of a pool: the most recent custody record, or null when none was ever recorded. */
export function currentHolder(custody: CustodyRecord[], pool: Pool): CustodyRecord | null {
  return custody.find((c) => c.pool === pool) ?? null;
}

const OLD_OWED_DAYS = 14;

/** Counts for the admin "needs attention" list. */
export async function getFinanceAttentionCounts(): Promise<{ financeNeedsPool: number; financeOwedOld: number }> {
  const { entries, allocations } = await getFinanceSnapshot();
  const financeNeedsPool = entries.filter(
    (e) => !e.voided_at && e.pool === null && e.type !== "transfer" && e.fronted_by === null,
  ).length;
  const cutoff = new Date(Date.now() - OLD_OWED_DAYS * 86_400_000).toISOString().slice(0, 10);
  let financeOwedOld = 0;
  for (const list of computeOwed(entries, allocations).values()) {
    financeOwedOld += list.filter((o) => o.expense.date < cutoff).length;
  }
  return { financeNeedsPool, financeOwedOld };
}
