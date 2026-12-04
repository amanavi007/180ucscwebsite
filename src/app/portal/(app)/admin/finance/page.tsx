import type { Metadata } from "next";
import Link from "next/link";
import { getFinanceSnapshot, getLedgerDrift } from "@/lib/data/finance";
import { computePoolBalance, computeUnassignedIncome, computeUnassignedSpend } from "@/lib/finance/balances";
import { computeOwed } from "@/lib/finance/owed";
import { daysSinceReconciled } from "@/lib/finance/reconcile";
import { getOrgTodayDateString } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { plannedTotalCents, projectSummary } from "@/lib/finance/planned";
import { buildTodo } from "@/lib/finance/todo";
import { PoolCard } from "./pool-card";
import { TodoList } from "./todo-list";
import { ProjectsSection } from "./projects-section";
import { RulesPanel } from "./rules-panel";

export const metadata: Metadata = { title: "Finance" };

export default async function FinanceOverviewPage() {
  const [{ configs, entries, allocations, custody, people, projects, planned, rules, reconciliations, collections, collectionItems, receiptCounts }, drift] = await Promise.all([getFinanceSnapshot(), getLedgerDrift()]);
  const todo = buildTodo({ today: getOrgTodayDateString(), entries, allocations, configs, reconciliations, collections, collectionItems, planned, receiptCounts, people, drift });

  const unofficialConfig = configs.find((c) => c.pool === "unofficial");
  const officialConfig = configs.find((c) => c.pool === "official");
  const unassigned = computeUnassignedSpend(entries);

  let owedCents = 0;
  for (const list of computeOwed(entries, allocations).values()) {
    owedCents += list.reduce((sum, o) => sum + o.owedCents, 0);
  }

  const active = people.filter((p) => !p.archived);
  const projectRows = projects.map((p) => ({
    ...p,
    ...projectSummary(entries, p.id),
    entries: entries
      .filter((e) => e.project_id === p.id && !e.voided_at && (e.type === "income" || e.type === "expense"))
      .map((e) => ({ id: e.id, date: e.date, description: e.description, type: e.type, amount: e.amount })),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance"
        description="Where the club's money is, and who is owed."
        actions={
          <>
            <RulesPanel rules={rules} />
            <Button nativeButton={false} render={<Link href="/portal/admin/finance/ledger?new=1">Add entry</Link>} />
          </>
        }
      />
      <TodoList items={todo} />
      <div className="grid gap-5 lg:grid-cols-2">
        <PoolCard
          pool="unofficial"
          title="Unofficial"
          blurb="Venmo and Zelle money held by an officer."
          balanceCents={unofficialConfig ? computePoolBalance("unofficial", unofficialConfig, entries) : null}
          owedCents={owedCents}
          plannedCents={plannedTotalCents(planned, "unofficial")}
          unassignedCents={unassigned}
          unassignedIncomeCents={computeUnassignedIncome(entries)}
          daysSinceChecked={unofficialConfig ? daysSinceReconciled(unofficialConfig, reconciliations, getOrgTodayDateString()) : null}
          custody={custody.filter((c) => c.pool === "unofficial")}
          people={active}
        />
        <PoolCard
          pool="official"
          title="Official (SOMeCA)"
          blurb="The club account held by the school."
          balanceCents={officialConfig ? computePoolBalance("official", officialConfig, entries) : null}
          owedCents={null}
          plannedCents={plannedTotalCents(planned, "official")}
          unassignedCents={0}
          unassignedIncomeCents={0}
          daysSinceChecked={officialConfig ? daysSinceReconciled(officialConfig, reconciliations, getOrgTodayDateString()) : null}
          custody={custody.filter((c) => c.pool === "official")}
          people={active}
        />
      </div>
      <ProjectsSection projects={projectRows} />
    </div>
  );
}
