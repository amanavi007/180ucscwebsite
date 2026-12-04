"use client";

import { useMemo, useState } from "react";
import { formatDateParts } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { filterEntries } from "@/lib/finance/ledger-filter";
import { POOL_LABELS, type LedgerEntry } from "@/lib/finance/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilterChip } from "@/components/filter-chip";
import { ListSearch } from "@/components/list-search";
import { PageHeader } from "@/components/page-header";
import { useUrlParam } from "@/components/url-tabs";
import type { PlannedItem } from "@/lib/finance/planned";
import { PoolChip } from "../pool-chip";
import { EntryDialog } from "./entry-dialog";
import { EntryPanel, TYPE_LABELS } from "./entry-panel";
import { ImportDialog } from "./import-dialog";

const PAGE = 100;

const POOL_FILTERS = [
  { value: "all", label: "All pools" },
  { value: "unofficial", label: "Unofficial" },
  { value: "official", label: "Official" },
  { value: "needs-pool", label: "Needs a pool" },
];
const TYPE_FILTERS = [
  { value: "all", label: "Everything" },
  { value: "income", label: "Received" },
  { value: "expense", label: "Spent" },
  { value: "payback", label: "Paid back" },
  { value: "transfer", label: "Moved" },
];

export function LedgerView({
  entries,
  people,
  owedByExpense,
  settledByPayback,
  unofficialHolderId,
  countsFrom,
  projects,
  planned,
  receiptCounts,
}: {
  entries: LedgerEntry[];
  people: { id: string; name: string; archived: boolean }[];
  /** Cents still owed, by fronted expense id. */
  owedByExpense: Record<string, number>;
  settledByPayback: Record<string, { description: string; amount: number }[]>;
  unofficialHolderId: string | null;
  countsFrom: string | null;
  projects: { id: string; name: string }[];
  planned: PlannedItem[];
  receiptCounts: Record<string, number>;
}) {
  const [poolParam, setPoolParam] = useUrlParam("pool");
  const [legacyFilter] = useUrlParam("filter");
  const [typeParam, setTypeParam] = useUrlParam("type");
  const [newParam, setNewParam] = useUrlParam("new");
  const [planParam, setPlanParam] = useUrlParam("plan");
  const [importOpen, setImportOpen] = useState(false);
  const [q, setQ] = useState("");
  const [showVoided, setShowVoided] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  // ?filter=needs-pool is what the "needs attention" link uses.
  const pool = poolParam ?? (legacyFilter === "needs-pool" ? "needs-pool" : "all");
  const type = typeParam ?? "all";

  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const personName = (id: string | null) => (id ? (names.get(id) ?? "Unknown") : null);
  const rows = useMemo(() => filterEntries(entries, { pool, type, q, showVoided }), [entries, pool, type, q, showVoided]);
  const opened = entries.find((e) => e.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ledger"
        description="Every dollar in, out and moved, in one list."
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              Import from sheet
            </Button>
            <Button onClick={() => setNewParam("1")}>Add entry</Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {POOL_FILTERS.map((f) => (
          <FilterChip key={f.value} selected={pool === f.value} onClick={() => setPoolParam(f.value === "all" ? null : f.value)}>
            {f.label}
          </FilterChip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {TYPE_FILTERS.map((f) => (
          <FilterChip key={f.value} selected={type === f.value} onClick={() => setTypeParam(f.value === "all" ? null : f.value)}>
            {f.label}
          </FilterChip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <FilterChip selected={showVoided} onClick={() => setShowVoided((v) => !v)}>
          Show voided
        </FilterChip>
        <ListSearch value={q} onChange={setQ} placeholder="Search the ledger" className="ml-auto w-56" />
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[22px] border bg-card px-6 py-10 text-center text-muted-foreground">
          {entries.length === 0 ? "Nothing here yet. Add an entry, or import the old spreadsheet." : "Nothing matches those filters."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[22px] border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>What</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Pool</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((e) => {
                const parts = formatDateParts(e.date);
                const sign = e.type === "income" ? "+" : e.type === "transfer" ? "" : "−";
                const fronter = personName(e.fronted_by);
                const owed = owedByExpense[e.id] ?? 0;
                return (
                  <TableRow
                    key={e.id}
                    data-state={openId === e.id ? "selected" : undefined}
                    className={`cursor-pointer ${e.voided_at ? "text-muted-foreground line-through" : ""}`}
                    onClick={() => setOpenId(e.id)}
                  >
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {parts.month} {parts.day}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left font-semibold outline-none focus-visible:underline"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setOpenId(e.id);
                        }}
                      >
                        {e.description || TYPE_LABELS[e.type]}
                      </button>
                      <p className="text-xs text-muted-foreground">
                        {[fronter ? `Paid by ${fronter}` : null, e.counterparty_name, e.project_id ? projects.find((p) => p.id === e.project_id)?.name : null, e.counterparty_member_id ? personName(e.counterparty_member_id) : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </TableCell>
                    <TableCell>{e.category ?? ""}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">
                      {sign}
                      {formatMoney(toCents(e.amount))}
                    </TableCell>
                    <TableCell>
                      {e.type === "transfer" ? (
                        <span className="whitespace-nowrap">
                          {e.pool ? POOL_LABELS[e.pool] : ''} → {e.to_pool ? POOL_LABELS[e.to_pool] : ''}
                        </span>
                      ) : fronter ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <PoolChip pool={e.pool} />
                      )}
                    </TableCell>
                    <TableCell>
                      {e.voided_at ? (
                        <Badge variant="muted">Voided</Badge>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {fronter && <Badge variant={owed > 0 ? "warn" : "ok"}>{owed > 0 ? `Owed ${formatMoney(owed)}` : "Paid back"}</Badge>}
                          {e.type === "expense" && !receiptCounts[e.id] && (!countsFrom || e.date >= countsFrom) && <Badge variant="muted">No receipt</Badge>}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.length > limit && (
        <div className="text-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
            Show {Math.min(PAGE, rows.length - limit)} more
          </Button>
        </div>
      )}

      <EntryDialog
        key={planParam ?? "new"}
        open={newParam === "1"}
        onOpenChange={(open) => {
          setNewParam(open ? "1" : null);
          if (!open) setPlanParam(null);
        }}
        people={people.filter((p) => !p.archived)}
        projects={projects}
        plan={planned.find((x) => x.id === planParam && x.status === "planned") ?? null}
        unofficialHolderId={unofficialHolderId}
      />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} countsFrom={countsFrom} />
      <EntryPanel
        entry={opened}
        personName={personName}
        owedCents={opened ? (owedByExpense[opened.id] ?? null) : null}
        settled={opened ? (settledByPayback[opened.id] ?? []) : []}
        receiptCount={opened ? (receiptCounts[opened.id] ?? 0) : 0}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
