import type { Metadata } from "next";
import { getCurrentProfile } from "@/lib/data/profile";
import { getQuarters } from "@/lib/data/quarters";
import { currentHolder, getFinanceSnapshot } from "@/lib/data/finance";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { getOrgTodayDateString } from "@/lib/date";
import { computePoolBalance } from "@/lib/finance/balances";
import { daysSinceReconciled } from "@/lib/finance/reconcile";
import { getCloseChecklist } from "@/actions/finance";
import { ReportsView } from "./reports-view";

export const metadata: Metadata = { title: "Finance reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const [{ quarter }, quarters, snap, me] = await Promise.all([searchParams, getQuarters(), getFinanceSnapshot(), getCurrentProfile()]);
  const quarterId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));
  const q = quarters.find((x) => x.id === quarterId) ?? null;
  const today = getOrgTodayDateString();
  const checklist = q ? await getCloseChecklist(q.id) : null;
  const names = Object.fromEntries(snap.people.map((p) => [p.id, p.name]));

  const pools = (["unofficial", "official"] as const).map((pool) => {
    const config = snap.configs.find((c) => c.pool === pool) ?? null;
    const holder = currentHolder(snap.custody, pool);
    return {
      pool,
      config,
      balanceCents: config ? computePoolBalance(pool, config, snap.entries) : null,
      daysSince: config ? daysSinceReconciled(config, snap.reconciliations, today) : null,
      holderId: holder?.holder_id ?? null,
      holderName: holder?.holder_name ?? null,
    };
  });

  return (
    <ReportsView
      pools={pools}
      reconciliations={snap.reconciliations}
      entries={snap.entries}
      names={names}
      meId={me.id}
      today={today}
      quarter={q ? { id: q.id, name: q.name, start: q.start_date, end: q.end_date } : null}
      checklist={checklist && "items" in checklist ? (checklist.items ?? null) : null}
      closes={snap.closes.filter((c) => c.quarter_id === quarterId)}
      budgets={snap.budgets.filter((b) => b.quarter_id === quarterId).map((b) => ({ category: b.category, amount: b.amount }))}
    />
  );
}
