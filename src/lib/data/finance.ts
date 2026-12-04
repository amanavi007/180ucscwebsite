import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/paginate";
import { isNeedsPool } from "@/lib/finance/ledger-filter";
import { computeOwed } from "@/lib/finance/owed";
import type { Allocation, LedgerEntry, Pool, PoolConfig } from "@/lib/finance/types";
import type { PlannedItem } from "@/lib/finance/planned";
import { DEFAULT_SOMECA_RULES } from "@/lib/finance/someca";
import { collectionStats, type CollectionItem, type CollectionKind } from "@/lib/finance/collections";
import { daysSinceReconciled, type Reconciliation } from "@/lib/finance/reconcile";
import type { CloseSnapshot, QuarterClose } from "@/lib/finance/close";
import { getOrgTodayDateString } from "@/lib/date";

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
  projects: FinanceProject[];
  planned: PlannedItem[];
  /** The SOMeCA rules exec has saved, or the built-in default. */
  rules: string;
  /** Receipt files attached, by entry id. */
  receiptCounts: Record<string, number>;
  collections: FinanceCollection[];
  collectionItems: CollectionItem[];
  /** Newest first. */
  reconciliations: Reconciliation[];
  budgets: { quarter_id: string; category: string; amount: number }[];
  /** Every quarter close, newest first. A close with no reopened_at is locking its quarter. */
  closes: QuarterClose[];
}

export interface FinanceCollection {
  id: string;
  name: string;
  kind: CollectionKind;
  amount: number;
  quarter_id: string | null;
  pool: Pool | null;
  closed: boolean;
}

export interface FinanceProject {
  id: string;
  name: string;
  kind: "fundraiser" | "event" | "client" | "other";
  event_date: string | null;
  closed: boolean;
}

export const SOMECA_RULES_KEY = "finance_someca_rules";

/** The whole finance picture. A club ledger is small (hundreds of rows), so pages read it all and compute in code. */
export async function getFinanceSnapshot(): Promise<FinanceSnapshot> {
  const supabase = await createClient();
  const [configs, entries, allocations, custody, people, projects, planned, rules, receipts, collections, collectionItems, reconciliations, budgets, closes, quarters] = await Promise.all([
    supabase.from("finance_pools").select("pool, opening_balance, counts_from"),
    fetchAllPages<LedgerEntry>((from, to) =>
      supabase
        .from("finance_entries")
        .select(
          "id, date, type, pool, to_pool, amount, fronted_by, counterparty_member_id, counterparty_name, method, category, description, voided_at, is_history, void_reason, project_id, someca_verdict, someca_reason, someca_override, created_at",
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
    supabase.from("finance_projects").select("id, name, kind, event_date, closed").order("created_at", { ascending: false }),
    supabase
      .from("finance_planned")
      .select("id, description, amount, target_date, pool, project_id, status, converted_entry_id")
      .order("target_date", { ascending: true, nullsFirst: false }),
    supabase.from("org_settings").select("value").eq("key", SOMECA_RULES_KEY).maybeSingle(),
    fetchAllPages<{ entry_id: string }>((from, to) =>
      supabase.from("finance_receipts").select("entry_id").order("id").range(from, to),
    ),
    supabase.from("finance_collections").select("id, name, kind, amount, quarter_id, pool, closed").order("created_at", { ascending: false }),
    fetchAllPages<CollectionItem>((from, to) =>
      supabase
        .from("finance_collection_items")
        .select("id, collection_id, member_id, name, amount, status, entry_id, waived_reason")
        .order("name")
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("finance_reconciliations")
      .select("id, pool, as_of, actual_balance, computed_balance, difference, note, reconciled_by, signed_off_by, signed_off_at, created_at")
      .order("as_of", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("finance_budgets").select("quarter_id, category, amount"),
    supabase
      .from("finance_quarter_closes")
      .select("id, quarter_id, closed_at, closed_by, note, snapshot, reopened_at, reopened_by, reopen_reason")
      .order("closed_at", { ascending: false }),
    supabase.from("quarters").select("id, name, start_date, end_date"),
  ]);
  if (configs.error) throw configs.error;
  if (custody.error) throw custody.error;
  if (people.error) throw people.error;
  if (projects.error) throw projects.error;
  if (planned.error) throw planned.error;
  if (collections.error) throw collections.error;
  if (reconciliations.error) throw reconciliations.error;
  if (budgets.error) throw budgets.error;
  if (closes.error) throw closes.error;
  if (quarters.error) throw quarters.error;

  const names = new Map(people.data.map((p) => [p.id, p.name]));
  return {
    configs: configs.data,
    entries,
    allocations,
    custody: custody.data.map((c) => ({ ...c, holder_name: names.get(c.holder_id) ?? "Unknown" })),
    people: people.data.map((p) => ({ id: p.id, name: p.name, archived: p.archived_at !== null })),
    projects: projects.data,
    planned: planned.data,
    rules: rules.data?.value?.trim() ? rules.data.value : DEFAULT_SOMECA_RULES,
    receiptCounts: receipts.reduce<Record<string, number>>((acc, r) => {
      acc[r.entry_id] = (acc[r.entry_id] ?? 0) + 1;
      return acc;
    }, {}),
    collections: collections.data,
    collectionItems,
    reconciliations: reconciliations.data,
    budgets: budgets.data,
    closes: closes.data.flatMap((c) => {
      const q = quarters.data.find((x) => x.id === c.quarter_id);
      return q ? [{ ...c, quarter_name: q.name, start_date: q.start_date, end_date: q.end_date, snapshot: c.snapshot as CloseSnapshot }] : [];
    }),
  };
}

/** The current holder of a pool: the most recent custody record, or null when none was ever recorded. */
export function currentHolder(custody: CustodyRecord[], pool: Pool): CustodyRecord | null {
  return custody.find((c) => c.pool === pool) ?? null;
}

const OLD_OWED_DAYS = 14;
const STALE_RECONCILE_DAYS = 30;

type AttentionCounts = {
  financeNeedsPool: number;
  financeOwedOld: number;
  financeStale: number;
  financeUnsigned: number;
  financeUnpaid: number;
};

/**
 * Counts for the admin "needs attention" list. The database counts them (one cheap query). Until the
 * finance_attention_counts migration is applied, falls back to counting in code from the whole ledger.
 */
export async function getFinanceAttentionCounts(): Promise<AttentionCounts> {
  const today = getOrgTodayDateString();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finance_attention_counts", {
    p_today: today,
    p_owed_days: OLD_OWED_DAYS,
    p_stale_days: STALE_RECONCILE_DAYS,
  });
  if (!error && data && typeof data === "object" && !Array.isArray(data)) {
    const n = (key: string) => Number((data as Record<string, unknown>)[key] ?? 0) || 0;
    return { financeNeedsPool: n("needs_pool"), financeOwedOld: n("owed_old"), financeStale: n("stale"), financeUnsigned: n("unsigned"), financeUnpaid: n("unpaid") };
  }
  return countAttentionInCode(await getFinanceSnapshot(), today);
}

function countAttentionInCode(snap: FinanceSnapshot, today: string): AttentionCounts {
  const { entries, allocations } = snap;
  const financeNeedsPool = entries.filter(isNeedsPool).length;
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - OLD_OWED_DAYS * 86_400_000).toISOString().slice(0, 10);
  let financeOwedOld = 0;
  for (const list of computeOwed(entries, allocations).values()) {
    financeOwedOld += list.filter((o) => o.expense.date < cutoff).length;
  }
  const financeStale = snap.configs.filter((c) => daysSinceReconciled(c, snap.reconciliations, today) > STALE_RECONCILE_DAYS).length;
  const financeUnsigned = snap.reconciliations.filter((r) => !r.signed_off_by).length;
  let financeUnpaid = 0;
  for (const c of snap.collections.filter((x) => !x.closed)) {
    financeUnpaid += collectionStats(snap.collectionItems.filter((i) => i.collection_id === c.id), entries).owedCount;
  }
  return { financeNeedsPool, financeOwedOld, financeStale, financeUnsigned, financeUnpaid };
}

/** Pools whose newest check no longer matches what the ledger adds up to as of that check's date. Empty when all is well. */
export async function getLedgerDrift() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finance_ledger_drift");
  if (error || !data) return [];
  return data.map((d) => ({ pool: d.pool, as_of: d.as_of, recorded: Number(d.recorded), now_computed: Number(d.now_computed) }));
}
