import { formatMoney } from "./money";
import { isNeedsPool } from "./ledger-filter";
import { collectionStats, type CollectionItem } from "./collections";
import { computeOwed } from "./owed";
import { daysSinceReconciled, type Reconciliation } from "./reconcile";
import { POOL_LABELS, type Allocation, type LedgerEntry, type Pool, type PoolConfig } from "./types";
import type { PlannedItem } from "./planned";

export interface TodoItem {
  key: string;
  title: string;
  detail: string;
  href: string;
  tone: "warn" | "bad" | "info";
  /** Label of the link, a short verb. */
  action: string;
}

export interface TodoInput {
  today: string;
  entries: LedgerEntry[];
  allocations: Allocation[];
  configs: PoolConfig[];
  reconciliations: Reconciliation[];
  collections: { id: string; name: string; closed: boolean }[];
  collectionItems: CollectionItem[];
  planned: PlannedItem[];
  receiptCounts: Record<string, number>;
  people: { id: string; name: string }[];
  /** Pools whose newest check no longer matches the ledger (something dated before it changed). From finance_ledger_drift(). */
  drift?: { pool: Pool; as_of: string; recorded: number; now_computed: number }[];
}

const BASE = "/portal/admin/finance";
const STALE_DAYS = 30;
const SOON_DAYS = 7;
const OLD_OWED_DAYS = 14;
const DAY_MS = 86_400_000;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const addDays = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** What needs an exec today, most urgent first. Empty means all clear. */
export function buildTodo(input: TodoInput): TodoItem[] {
  const out: TodoItem[] = [];
  const { entries, today } = input;
  const names = new Map(input.people.map((p) => [p.id, p.name]));

  for (const d of input.drift ?? []) {
    out.push({
      key: `drift-${d.pool}`,
      title: `${POOL_LABELS[d.pool]} no longer matches its ${d.as_of} check`,
      detail: `The check recorded ${formatMoney(Math.round(d.recorded * 100))}, but the ledger now adds up to ${formatMoney(Math.round(d.now_computed * 100))} as of that day. Something dated before it was changed.`,
      href: `${BASE}/reports`,
      tone: "bad",
      action: "Record a new check",
    });
  }

  const owed = [...computeOwed(entries, input.allocations)].map(([id, list]) => ({
    name: names.get(id) ?? "Someone",
    cents: list.reduce((s, o) => s + o.owedCents, 0),
    oldest: list[0].expense.date,
  }));
  if (owed.length > 0) {
    owed.sort((a, b) => b.cents - a.cents);
    const total = owed.reduce((s, o) => s + o.cents, 0);
    const old = owed.filter((o) => o.oldest < addDays(today, -OLD_OWED_DAYS)).length;
    out.push({
      key: "owed",
      title: `Pay back ${plural(owed.length, "person", "people")}, ${formatMoney(total)} in all`,
      detail: owed.slice(0, 3).map((o) => `${o.name} ${formatMoney(o.cents)}`).join(", ") + (owed.length > 3 ? ` and ${owed.length - 3} more` : "") + (old ? `. ${old} waiting over ${OLD_OWED_DAYS} days.` : ""),
      href: `${BASE}/reimbursements`,
      tone: old > 0 ? "bad" : "warn",
      action: "Pay back",
    });
  }

  const needsPool = entries.filter(isNeedsPool).length;
  if (needsPool > 0) {
    out.push({ key: "pool", title: `${plural(needsPool, "entry", "entries")} still ${needsPool === 1 ? "needs" : "need"} a pool`, detail: "They aren't counted in either balance until you pick one.", href: `${BASE}/ledger?pool=needs-pool`, tone: "warn", action: "Pick pools" });
  }

  for (const c of input.collections.filter((x) => !x.closed)) {
    const stats = collectionStats(input.collectionItems.filter((i) => i.collection_id === c.id), entries);
    if (stats.owedCount > 0) {
      out.push({ key: `dues-${c.id}`, title: `${c.name}: ${stats.owedCount} still ${stats.owedCount === 1 ? "owes" : "owe"}`, detail: `${formatMoney(stats.outstandingCents)} to collect.`, href: `${BASE}/collections`, tone: "info", action: "Send reminder" });
    }
  }

  for (const config of input.configs) {
    const days = daysSinceReconciled(config, input.reconciliations, today);
    if (days > STALE_DAYS) {
      out.push({ key: `check-${config.pool}`, title: `Check ${POOL_LABELS[config.pool]} against the real balance`, detail: `Last checked ${days} days ago.`, href: `${BASE}/reports`, tone: "warn", action: "Run the check" });
    }
  }

  const unsigned = input.reconciliations.filter((r) => !r.signed_off_by).length;
  if (unsigned > 0) {
    out.push({ key: "signoff", title: `${plural(unsigned, "check")} waiting for a second exec's sign-off`, detail: "Someone other than the person holding the money signs it.", href: `${BASE}/reports`, tone: "info", action: "Review" });
  }

  const noReceipt = entries.filter((e) => e.type === "expense" && !e.voided_at && !e.is_history && !input.receiptCounts[e.id]).length;
  if (noReceipt > 0) {
    out.push({ key: "receipts", title: `${plural(noReceipt, "expense")} ${noReceipt === 1 ? "has" : "have"} no receipt`, detail: "Open one and add the photo.", href: `${BASE}/ledger?receipts=missing`, tone: "info", action: "Add receipts" });
  }

  const soon = input.planned.filter((p) => p.status === "planned" && p.target_date && p.target_date <= addDays(today, SOON_DAYS)).length;
  if (soon > 0) {
    out.push({ key: "planned", title: `${plural(soon, "planned expense")} due within a week`, detail: "Turn them into real expenses once paid.", href: `${BASE}/planned`, tone: "info", action: "Open planned" });
  }
  return out;
}
