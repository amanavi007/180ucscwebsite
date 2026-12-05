import type { Metadata } from "next";
import { currentHolder, getFinanceSnapshot } from "@/lib/data/finance";
import { getQuarters } from "@/lib/data/quarters";
import { computeOwed } from "@/lib/finance/owed";
import { LedgerView } from "./ledger-view";
import { PlannedView } from "../planned/planned-view";

export const metadata: Metadata = { title: "Finance Ledger" };

export default async function FinanceLedgerPage() {
  const [{ configs, entries, allocations, custody, people, projects, planned, receiptCounts, collections, collectionItems, closes }, quarters] = await Promise.all([getFinanceSnapshot(), getQuarters()]);

  const owedByExpense: Record<string, number> = {};
  for (const list of computeOwed(entries, allocations).values()) {
    for (const o of list) owedByExpense[o.expense.id] = o.owedCents;
  }
  const byId = new Map(entries.map((e) => [e.id, e]));
  const settledByPayback: Record<string, { description: string; amount: number }[]> = {};
  for (const a of allocations) {
    const expense = byId.get(a.expense_id);
    (settledByPayback[a.payback_id] ??= []).push({ description: expense?.description ?? "An expense", amount: a.amount });
  }

  return (
    <div className="space-y-10">
    <LedgerView
      entries={entries}
      currentQuarterStart={quarters.find((q) => q.is_active)?.start_date ?? null}
      quarters={quarters.map((q) => ({ id: q.id, name: q.name, start: q.start_date, end: q.end_date }))}
      people={people}
      owedByExpense={owedByExpense}
      settledByPayback={settledByPayback}
      countsFrom={configs.find((c) => c.pool === "unofficial")?.counts_from ?? null}
      projects={projects.filter((p) => !p.closed).map((p) => ({ id: p.id, name: p.name, kind: p.kind }))}
      configs={configs}
      collections={collections}
      collectionItems={collectionItems}
      planned={planned}
      receiptCounts={receiptCounts}
      lockedQuarters={closes.filter((c) => !c.reopened_at).map((c) => ({ quarter_name: c.quarter_name, start_date: c.start_date, end_date: c.end_date, reopened_at: null }))}
      unofficialHolderId={currentHolder(custody, "unofficial")?.holder_id ?? null}
    />
    <section id="planned" aria-label="Planned expenses" className="scroll-mt-6">
      <PlannedView embedded planned={planned} projects={projects.filter((p) => !p.closed).map((p) => ({ id: p.id, name: p.name }))} allProjects={projects.map((p) => ({ id: p.id, name: p.name }))} />
    </section>
    </div>
  );
}
