"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveBudgets, signOffReconciliation } from "@/actions/finance";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDateLong } from "@/lib/date";
import { formatMoney, parseMoney, toCents } from "@/lib/finance/money";
import { budgetProgress, ledgerCsvRows, monthlyReport } from "@/lib/finance/report";
import { canSignOff, type Reconciliation } from "@/lib/finance/reconcile";
import { FINANCE_CATEGORIES, POOL_LABELS, type LedgerEntry, type Pool, type PoolConfig } from "@/lib/finance/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SimpleSelect } from "../simple-select";
import { ReconcileDialog, SetupPoolDialog } from "./reconcile-dialog";
import { CloseTab } from "./close-tab";
import type { ChecklistItem, QuarterClose } from "@/lib/finance/close";

interface PoolRow {
  pool: Pool;
  config: PoolConfig | null;
  balanceCents: number | null;
  daysSince: number | null;
  holderId: string | null;
  holderName: string | null;
}

export function ReportsView({
  pools,
  reconciliations,
  entries,
  names,
  meId,
  today,
  quarter,
  budgets,
  checklist,
  closes,
}: {
  pools: PoolRow[];
  reconciliations: Reconciliation[];
  entries: LedgerEntry[];
  names: Record<string, string>;
  meId: string;
  today: string;
  quarter: { id: string; name: string; start: string; end: string } | null;
  budgets: { category: string; amount: number }[];
  checklist: ChecklistItem[] | null;
  closes: QuarterClose[];
}) {
  const sections = [
    { id: "check", title: "Monthly check", blurb: "Compare the tracker with the real balance and sign it off." },
    { id: "report", title: "Report", blurb: "One month in and out, ready to export." },
    { id: "budgets", title: "Budgets", blurb: "Plan this quarter's spending by category." },
    { id: "close", title: "Close quarter", blurb: "A checklist the database verifies, then a lock on the quarter." },
  ];
  const body: Record<string, React.ReactNode> = {
    check: <CheckTab pools={pools} reconciliations={reconciliations} names={names} meId={meId} today={today} />,
    report: <ReportTab pools={pools} entries={entries} names={names} today={today} />,
    budgets: <BudgetsTab entries={entries} quarter={quarter} budgets={budgets} />,
    close: <CloseTab quarter={quarter} checklist={checklist} closes={closes} names={names} />,
  };
  return (
    <div className="space-y-10">
      <PageHeader title="Reports" description="Check the tracker against the real balance, see a month, plan the quarter's budget, and close the quarter.">
        <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-2">
          {sections.map((x) => (
            <a key={x.id} href={`#${x.id}`} className="rounded-full border border-input bg-card px-3.5 py-1.5 text-sm font-semibold hover:bg-muted">
              {x.title}
            </a>
          ))}
        </nav>
      </PageHeader>
      {sections.map((x) => (
        <section key={x.id} id={x.id} aria-labelledby={`${x.id}-h`} className="scroll-mt-6 space-y-4">
          <div>
            <h2 id={`${x.id}-h`} className="text-2xl">
              {x.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{x.blurb}</p>
          </div>
          {body[x.id]}
        </section>
      ))}
    </div>
  );
}

function CheckTab({
  pools,
  reconciliations,
  names,
  meId,
  today,
}: {
  pools: PoolRow[];
  reconciliations: Reconciliation[];
  names: Record<string, string>;
  meId: string;
  today: string;
}) {
  const [checking, setChecking] = useState<Pool | null>(null);
  const [setup, setSetup] = useState(false);
  const [pending, startTransition] = useTransition();
  const holders = Object.fromEntries(pools.map((p) => [p.pool, p.holderId]));
  const target = pools.find((p) => p.pool === checking);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-2">
        {pools.map((p) => (
          <section key={p.pool} aria-label={POOL_LABELS[p.pool]} className="flex flex-col gap-3 rounded-[22px] border bg-card p-6">
            <h2 className="text-xl">{POOL_LABELS[p.pool]}</h2>
            {p.config === null ? (
              <>
                <p className="text-sm text-muted-foreground">Not set up yet. Once someone can read the SOMeCA ledger, add its balance here.</p>
                {p.pool === "official" && (
                  <div>
                    <Button variant="outline" onClick={() => setSetup(true)}>
                      Set up Official
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Tracker says <span className="font-semibold text-foreground tabular-nums">{formatMoney(p.balanceCents ?? 0)}</span>.{" "}
                  {p.daysSince === 0 ? "Checked today." : `Last checked ${p.daysSince} ${p.daysSince === 1 ? "day" : "days"} ago${reconciliations.some((r) => r.pool === p.pool) ? "" : " (never, counted from when the pool opened)"}.`}
                </p>
                <div>
                  <Button variant="outline" onClick={() => setChecking(p.pool)}>
                    Check now
                  </Button>
                </div>
              </>
            )}
          </section>
        ))}
      </div>

      <section aria-label="Past checks" className="space-y-2">
        <h2 className="text-lg">Past checks</h2>
        {reconciliations.length === 0 ? (
          <p className="rounded-[22px] border bg-card px-6 py-8 text-center text-muted-foreground">No checks yet. Read the real balance and record it to start.</p>
        ) : (
          <ul className="divide-y rounded-[22px] border bg-card">
            {reconciliations.map((r) => {
              const matches = Math.round(r.difference * 100) === 0;
              const can = canSignOff({ signerId: meId, holderId: holders[r.pool] ?? null, rec: r });
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {POOL_LABELS[r.pool]} · {formatDateLong(r.as_of)}
                    </p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      Real {formatMoney(toCents(r.actual_balance))} · tracker {formatMoney(toCents(r.computed_balance))}
                      {r.reconciled_by && names[r.reconciled_by] ? ` · by ${names[r.reconciled_by]}` : ""}
                    </p>
                    {r.note && <p className="text-sm text-muted-foreground break-words">{r.note}</p>}
                  </div>
                  <Badge variant={matches ? "ok" : "bad"}>{matches ? "Matches" : `Off by ${formatMoney(Math.abs(toCents(r.difference)))}`}</Badge>
                  {r.signed_off_by ? (
                    <Badge variant="info">Signed off{names[r.signed_off_by] ? ` by ${names[r.signed_off_by]}` : ""}</Badge>
                  ) : can.ok ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          const result = await signOffReconciliation(r.id);
                          if (result.error) toast.error(result.error);
                          else toast.success("Signed off.");
                        })
                      }
                    >
                      Sign off
                    </Button>
                  ) : (
                    <Badge variant="warn">Needs sign-off</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {target && (
        <ReconcileDialog
          key={target.pool}
          open
          onOpenChange={(o) => !o && setChecking(null)}
          pool={target.pool}
          poolLabel={POOL_LABELS[target.pool]}
          today={today}
          trackerCents={target.balanceCents ?? 0}
        />
      )}
      <SetupPoolDialog key={`setup-${setup}`} open={setup} onOpenChange={setSetup} today={today} />
    </div>
  );
}

function monthOptions(entries: LedgerEntry[], today: string) {
  const months = new Set<string>([today.slice(0, 7)]);
  for (const e of entries) months.add(e.date.slice(0, 7));
  return [...months].sort().reverse().map((m) => ({ value: m, label: new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) }));
}

function ReportTab({ pools, entries, names, today }: { pools: PoolRow[]; entries: LedgerEntry[]; names: Record<string, string>; today: string }) {
  const ready = pools.filter((p) => p.config);
  const [pool, setPool] = useState<string>(ready[0]?.pool ?? "unofficial");
  const [month, setMonth] = useState(today.slice(0, 7));
  const config = ready.find((p) => p.pool === pool)?.config;
  const report = config ? monthlyReport({ pool: pool as Pool, config, entries, month }) : null;
  const monthLabel = monthOptions(entries, today).find((m) => m.value === month)?.label ?? month;

  function exportMonth() {
    if (!report) return;
    const rows: (string | number)[][] = [
      ["Start balance", report.startCents / 100],
      ["Money in", report.incomeCents / 100],
      ["Spent", report.spentCents / 100],
      ["Paid back to members", report.paybackCents / 100],
      ["Transfers in", report.transferInCents / 100],
      ["Transfers out", report.transferOutCents / 100],
      ["End balance", report.endCents / 100],
      ...report.byCategory.map((c): (string | number)[] => [`Spent on ${c.category}`, c.cents / 100]),
    ];
    downloadCsv(`finance-${pool}-${month}.csv`, toCsv(["Line", "Amount"], rows));
  }

  function exportLedger() {
    const { headers, rows } = ledgerCsvRows(entries, (id) => (id ? (names[id] ?? null) : null));
    downloadCsv(`finance-ledger-${today}.csv`, toCsv(headers, rows));
  }

  if (ready.length === 0) return <p className="rounded-[22px] border bg-card px-6 py-8 text-center text-muted-foreground">Set up a pool first.</p>;

  const lines: [string, number, string?][] = report
    ? [
        ["Start of month", report.startCents],
        ["Money in", report.incomeCents, "+"],
        ["Spent from club funds", report.spentCents, "−"],
        ["Paid back to members", report.paybackCents, "−"],
        ["Transfers in", report.transferInCents, "+"],
        ["Transfers out", report.transferOutCents, "−"],
        ["End of month", report.endCents],
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SimpleSelect value={pool} onChange={setPool} options={ready.map((p) => ({ value: p.pool, label: POOL_LABELS[p.pool] }))} placeholder="Pool" label="Pool" />
        <SimpleSelect value={month} onChange={setMonth} options={monthOptions(entries, today)} placeholder="Month" label="Month" />
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={exportMonth}>
            Download this report
          </Button>
          <Button variant="outline" size="sm" onClick={exportLedger}>
            Download full ledger
          </Button>
        </div>
      </div>

      {report && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section aria-label={`${monthLabel} summary`} className="rounded-[22px] border bg-card p-6">
            <h2 className="mb-3 text-xl">{monthLabel}</h2>
            <dl className="divide-y">
              {lines.map(([label, cents, sign], i) => (
                <div key={label} className={`flex items-baseline justify-between gap-3 py-2 ${i === 0 || i === lines.length - 1 ? "font-bold" : ""}`}>
                  <dt>{label}</dt>
                  <dd className="tabular-nums">
                    {sign ? `${sign} ` : ""}
                    {formatMoney(cents)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-label="Spending by category" className="rounded-[22px] border bg-card p-6">
            <h2 className="mb-3 text-xl">Spent by category</h2>
            {report.byCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No club-paid spending this month.</p>
            ) : (
              <ul className="divide-y">
                {report.byCategory.map((c) => (
                  <li key={c.category} className="flex justify-between gap-3 py-2">
                    <span>{c.category}</span>
                    <span className="tabular-nums">{formatMoney(c.cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function BudgetsTab({
  entries,
  quarter,
  budgets,
}: {
  entries: LedgerEntry[];
  quarter: { id: string; name: string; start: string; end: string } | null;
  budgets: { category: string; amount: number }[];
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(FINANCE_CATEGORIES.map((c) => [c, String(budgets.find((b) => b.category === c)?.amount ?? "")])),
  );
  const [pending, startTransition] = useTransition();

  if (!quarter) return <p className="rounded-[22px] border bg-card px-6 py-8 text-center text-muted-foreground">Pick a quarter first.</p>;

  const parsed = FINANCE_CATEGORIES.map((category) => {
    const raw = values[category].trim();
    const cents = raw === "" ? 0 : parseMoney(raw);
    return { category, amount: cents === null ? null : cents / 100 };
  });
  const invalid = parsed.find((p) => p.amount === null);
  const progress = budgetProgress({
    budgets: parsed.filter((p) => p.amount !== null).map((p) => ({ category: p.category, amount: p.amount as number })),
    entries,
    start: quarter.start,
    end: quarter.end,
  });
  const byCategory = new Map(progress.map((p) => [p.category, p]));
  const extra = progress.filter((p) => !(FINANCE_CATEGORIES as readonly string[]).includes(p.category));

  function save() {
    if (!quarter) return;
    startTransition(async () => {
      const result = await saveBudgets({
        quarter_id: quarter.id,
        budgets: parsed.map((p) => ({ category: p.category, amount: p.amount ?? 0 })),
      });
      if (result.error) toast.error(result.error);
      else toast.success("Budget saved.");
    });
  }

  function status(p: { budgetCents: number; actualCents: number } | undefined): [string, "ok" | "warn" | "bad" | "muted"] {
    if (!p || p.budgetCents === 0) return p && p.actualCents > 0 ? ["No budget", "muted"] : ["—", "muted"];
    if (p.actualCents > p.budgetCents) return ["Over", "bad"];
    if (p.actualCents >= p.budgetCents * 0.8) return ["Close", "warn"];
    return ["Under", "ok"];
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {quarter.name}: {formatDateLong(quarter.start)} to {formatDateLong(quarter.end)}. Spent counts every non-voided expense in that window, whether the club or a member paid first.
      </p>
      <ul className="divide-y rounded-[22px] border bg-card">
        {FINANCE_CATEGORIES.map((category) => {
          const p = byCategory.get(category);
          const [word, variant] = status(p);
          const pct = p && p.budgetCents > 0 ? Math.min(100, Math.round((p.actualCents / p.budgetCents) * 100)) : 0;
          return (
            <li key={category} className="grid grid-cols-[7rem_8rem_1fr_auto] items-center gap-3 px-5 py-3 max-md:grid-cols-[1fr_8rem]">
              <span className="font-semibold">{category}</span>
              <Input
                aria-label={`${category} budget`}
                inputMode="decimal"
                placeholder="$0.00"
                value={values[category]}
                onChange={(e) => setValues((v) => ({ ...v, [category]: e.target.value }))}
              />
              <div className="max-md:col-span-2">
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${pct}% of budget spent`}>
                  <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Spent {formatMoney(p?.actualCents ?? 0)}
                  {p && p.budgetCents > 0 ? ` of ${formatMoney(p.budgetCents)}` : ""}
                </p>
              </div>
              <Badge variant={variant} className="max-md:hidden">
                {word}
              </Badge>
            </li>
          );
        })}
      </ul>
      {extra.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Also spent on: {extra.map((e) => `${e.category} ${formatMoney(e.actualCents)}`).join(", ")}.
        </p>
      )}
      <Button onClick={save} disabled={pending || !!invalid}>
        {pending ? "Saving…" : "Save budget"}
      </Button>
      {invalid && <p className="text-sm font-semibold text-destructive">Enter {invalid.category} as dollars and cents.</p>}
    </div>
  );
}
