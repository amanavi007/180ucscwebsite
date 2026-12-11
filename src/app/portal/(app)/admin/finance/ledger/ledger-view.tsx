"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { autoCategorizeEntries } from "@/actions/finance";
import { guessCategory } from "@/lib/finance/categorize";
import { splitByQuarter } from "@/lib/finance/ledger-eras";
import { groupEntries, type LedgerItem, type QuarterSpan } from "@/lib/finance/ledger-group";
import { formatDateParts } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { filterEntries } from "@/lib/finance/ledger-filter";
import { ledgerStatus, ledgerTotals, missingReceipt, owedByPerson } from "@/lib/finance/ledger-status";
import { projectSummary } from "@/lib/finance/planned";
import { projectCsvRows, projectSummaryText } from "@/lib/finance/project-report";
import { downloadCsv, toCsv } from "@/lib/csv";
import { getOrgTodayDateString } from "@/lib/date";
import type { CollectionItem } from "@/lib/finance/collections";
import { POOL_LABELS, type LedgerEntry, type PoolConfig } from "@/lib/finance/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilterChip } from "@/components/filter-chip";
import { ListSearch } from "@/components/list-search";
import { PageHeader } from "@/components/page-header";
import { PersonAvatar } from "@/components/person-avatar";
import Link from "next/link";
import { useUrlParam } from "@/components/url-tabs";
import type { PlannedItem } from "@/lib/finance/planned";
import { lockedQuarterName, type QuarterClose } from "@/lib/finance/close";
import { EntryDialog } from "./entry-dialog";
import { EntryPanel, TYPE_LABELS } from "./entry-panel";
import { GroupPanel } from "./group-panel";
import { ImportDialog } from "./import-dialog";
import { ProjectEntriesDialog } from "./project-entries-dialog";
import { VenmoImportDialog } from "./venmo-import-dialog";
import { ProjectDialog } from "../project-dialog";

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
  quarters,
  currentQuarterStart,
  people,
  owedByExpense,
  settledByPayback,
  unofficialHolderId,
  lockedQuarters,
  countsFrom,
  projects,
  planned,
  receiptCounts,
  configs,
  collections,
  collectionItems,
}: {
  entries: LedgerEntry[];
  quarters: QuarterSpan[];
  /** First day of the active quarter; older entries fold into closed sections. Null = show everything. */
  currentQuarterStart: string | null;
  people: { id: string; name: string; archived: boolean }[];
  /** Cents still owed, by fronted expense id. */
  owedByExpense: Record<string, number>;
  settledByPayback: Record<string, { description: string; amount: number }[]>;
  unofficialHolderId: string | null;
  /** Quarters that have been closed. Entries dated inside one can't be changed until it is reopened. */
  lockedQuarters: Pick<QuarterClose, "quarter_name" | "start_date" | "end_date" | "reopened_at">[];
  countsFrom: string | null;
  projects: { id: string; name: string; kind: string }[];
  planned: PlannedItem[];
  receiptCounts: Record<string, number>;
  configs: PoolConfig[];
  collections: { id: string; name: string; closed: boolean }[];
  collectionItems: CollectionItem[];
}) {
  const [poolParam, setPoolParam] = useUrlParam("pool");
  const [legacyFilter] = useUrlParam("filter");
  const [typeParam, setTypeParam] = useUrlParam("type");
  const [newParam, setNewParam] = useUrlParam("new");
  const [planParam, setPlanParam] = useUrlParam("plan");
  const [projectParam, setProjectParam] = useUrlParam("project");
  const [importOpen, setImportOpen] = useState(false);
  const [venmoOpen, setVenmoOpen] = useState(false);
  const [addingProject, setAddingProject] = useState(false);
  const [fillingProject, setFillingProject] = useState(false);
  const [q, setQ] = useState("");
  const [showVoided, setShowVoided] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "no-receipt">("all");
  const [owedTo, setOwedTo] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [categorizing, startCategorize] = useTransition();

  // ?filter=needs-pool is what the "needs attention" link uses.
  const pool = poolParam ?? (legacyFilter === "needs-pool" ? "needs-pool" : "all");
  const type = typeParam ?? "all";
  // A project that was removed or closed falls back to everything.
  const project = projects.find((p) => p.id === projectParam) ?? null;

  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const knownNames = useMemo(() => [...new Set(entries.map((e) => e.counterparty_name?.trim()).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b)), [entries]);
  const personName = (id: string | null) => (id ? (names.get(id) ?? "Unknown") : null);
  const rows = useMemo(() => {
    const base = filterEntries(entries, { pool, type, q, showVoided, project: project?.id ?? "all" });
    if (owedTo) return base.filter((e) => e.fronted_by === owedTo && (owedByExpense[e.id] ?? 0) > 0);
    if (statusFilter === "no-receipt") return base.filter((e) => missingReceipt(e, receiptCounts[e.id] ?? 0));
    return base;
  }, [entries, pool, type, q, showVoided, project, statusFilter, owedTo, owedByExpense, receiptCounts]);
  const owedPeople = useMemo(() => owedByPerson(entries, currentQuarterStart, owedByExpense), [entries, currentQuarterStart, owedByExpense]);
  const totals = useMemo(() => ledgerTotals(entries, currentQuarterStart, owedByExpense, receiptCounts), [entries, currentQuarterStart, owedByExpense, receiptCounts]);
  const items = useMemo(() => groupEntries(rows, quarters), [rows, quarters]);
  const { current: currentItems, older } = useMemo(() => splitByQuarter(items, quarters, currentQuarterStart), [items, quarters, currentQuarterStart]);
  const [openQuarters, setOpenQuarters] = useState<string[]>([]);
  // A search or filter should find older entries too, so those sections open themselves.
  const searching = q.trim() !== "" || pool !== "all" || type !== "all" || !!project || statusFilter !== "all" || owedTo !== null;
  const openGroup = items.find((i) => i.kind === "group" && i.key === groupKey);
  const opened = entries.find((e) => e.id === openId) ?? null;
  const uncategorized = useMemo(
    () => entries.filter((e) => (!e.category || e.category === "Other") && guessCategory(`${e.description} ${e.counterparty_name ?? ""}`)).length,
    [entries],
  );

  const renderItem = (item: LedgerItem) => {
                if (item.kind === "group") return <GroupRow key={item.key} group={item} onOpen={() => setGroupKey(item.key)} />;
                const e = item.entry;
                const parts = formatDateParts(e.date);
                const sign = e.type === "income" ? "+" : e.type === "transfer" ? "" : "−";
                const fronter = personName(e.fronted_by);
                const status = ledgerStatus(e, owedByExpense[e.id] ?? 0, fronter);
                const noReceipt = !e.voided_at && missingReceipt(e, receiptCounts[e.id] ?? 0);
                return (
                  <TableRow
                    key={e.id}
                    data-state={openId === e.id ? "selected" : undefined}
                    className={`cursor-pointer ${e.voided_at ? "text-muted-foreground line-through" : ""}`}
                    onClick={() => setOpenId(e.id)}
                  >
                    <TableCell className="w-24 whitespace-nowrap tabular-nums text-muted-foreground">
                      {parts.month} {parts.day}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left text-[0.96875rem] font-medium outline-none focus-visible:underline"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setOpenId(e.id);
                        }}
                      >
                        {e.description || TYPE_LABELS[e.type]}
                      </button>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusText
                        label={e.type === "transfer" ? `${e.pool ? POOL_LABELS[e.pool] : ""} → ${e.to_pool ? POOL_LABELS[e.to_pool] : ""}` : status.label}
                        tone={e.type === "transfer" ? "muted" : status.tone}
                        noReceipt={noReceipt}
                      />
                    </TableCell>
                    <TableCell className={`w-36 text-right text-base font-semibold whitespace-nowrap tabular-nums ${e.type === "income" && !e.voided_at ? "text-status-ok-foreground" : ""}`}>
                      {sign}
                      {formatMoney(toCents(e.amount))}
                    </TableCell>
                  </TableRow>
                );
  };

  const table = (list: LedgerItem[], bare = false) => (
        <div className={bare ? "overflow-x-auto" : "overflow-x-auto rounded-[22px] border bg-card"}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>What</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map(renderItem)}
            </TableBody>
          </Table>
        </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ledger"
        description="Every dollar in, out and moved, in one list."
        actions={
          <>
            {uncategorized > 0 && (
              <Button
                variant="outline"
                disabled={categorizing}
                onClick={() =>
                  startCategorize(async () => {
                    const result = await autoCategorizeEntries();
                    if (result.error) toast.error(result.error);
                    else toast.success(`Categorized ${result.changed} ${result.changed === 1 ? "entry" : "entries"}.`);
                  })
                }
              >
                Auto-categorize {uncategorized}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline">
                    More
                    <ChevronDown className="size-4" aria-hidden />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setVenmoOpen(true)}>Import Venmo</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setImportOpen(true)}>Import from sheet</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="lg" onClick={() => setNewParam("1")}>Add entry</Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Project">
        <FilterChip selected={!project} onClick={() => setProjectParam(null)}>
          Everything
        </FilterChip>
        {projects.map((p) => (
          <FilterChip key={p.id} selected={project?.id === p.id} onClick={() => setProjectParam(p.id)}>
            {p.name}
          </FilterChip>
        ))}
        <button
          type="button"
          onClick={() => setAddingProject(true)}
          className="h-8 rounded-full px-3 text-[0.8125rem] font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          New project
        </button>
      </div>

      {project && (
        <ProjectStrip
          name={project.name}
          kind={project.kind}
          summary={projectSummary(entries, project.id)}
          onAdd={() => setFillingProject(true)}
          onCopy={async () => {
            await navigator.clipboard.writeText(projectSummaryText({ id: project.id, name: project.name, kind: project.kind }, entries, getOrgTodayDateString()));
            toast.success("Summary copied. Paste it anywhere.");
          }}
          onDownload={() => {
            const { headers, rows } = projectCsvRows(project.id, entries);
            downloadCsv(`${project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-summary.csv`, toCsv(headers, rows));
          }}
        />
      )}

      <QuarterStrip totals={totals} status={statusFilter} onStatus={setStatusFilter} />
      {owedPeople.length > 0 && <OwedCards people={owedPeople} names={names} selected={owedTo} onSelect={(id) => setOwedTo((cur) => (cur === id ? null : id))} />}

      <div className="flex flex-wrap items-center gap-2">
        {TYPE_FILTERS.map((f) => (
          <FilterChip key={f.value} selected={type === f.value} onClick={() => setTypeParam(f.value === "all" ? null : f.value)}>
            {f.label}
          </FilterChip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Select value={pool} onValueChange={(v) => setPoolParam(!v || v === "all" ? null : v)}>
          <SelectTrigger size="sm" className="w-40" aria-label="Pool">
            <SelectValue>{(value: string) => POOL_FILTERS.find((f) => f.value === value)?.label ?? "All pools"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {POOL_FILTERS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FilterChip selected={showVoided} onClick={() => setShowVoided((v) => !v)}>
          Show voided
        </FilterChip>
        <ListSearch value={q} onChange={setQ} placeholder="Search the ledger" className="ml-auto w-56" />
      </div>

      <div className={opened ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]" : undefined}>
        <div className="min-w-0 space-y-6">
        {entries.length === 0 || items.length === 0 ? (
          <p className="rounded-[22px] border bg-card px-6 py-10 text-center text-muted-foreground">
            {entries.length === 0 ? "Nothing here yet. Add an entry, or import the old spreadsheet." : "Nothing matches those filters."}
          </p>
        ) : currentItems.length === 0 ? (
          <p className="rounded-[22px] border bg-card px-6 py-6 text-center text-muted-foreground">Nothing in this quarter yet.</p>
        ) : (
          table(currentItems.slice(0, limit))
        )}

        {older.length > 0 && (
          <section className="space-y-2" aria-label="Earlier quarters">
            <h2 className="text-sm font-semibold text-muted-foreground">Earlier quarters</h2>
            {older.map((o) => {
              const open = searching || openQuarters.includes(o.name);
              return (
                <div key={o.name} className="rounded-[22px] border bg-card">
                  <button
                    type="button"
                    aria-expanded={open}
                    className="flex w-full items-center gap-3 px-5 py-3 text-left"
                    onClick={() => setOpenQuarters((cur) => (cur.includes(o.name) ? cur.filter((n) => n !== o.name) : [...cur, o.name]))}
                  >
                    <ChevronRight className={`size-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
                    <span className="font-semibold">{o.name}</span>
                    <Badge variant="muted">Closed</Badge>
                    <span className="ml-auto text-sm text-muted-foreground">
                      {o.count} {o.count === 1 ? "entry" : "entries"} · net {o.netCents < 0 ? "−" : "+"}
                      {formatMoney(Math.abs(o.netCents))}
                    </span>
                  </button>
                  {open && <div className="border-t">{table(o.items, true)}</div>}
                </div>
              );
            })}
          </section>
        )}

        {currentItems.length > limit && (
          <div className="text-center">
            <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
              Show {Math.min(PAGE, currentItems.length - limit)} more
            </Button>
          </div>
        )}
        </div>
        <EntryPanel
          key={openId ?? "none"}
          entry={opened}
          personName={personName}
          people={people.filter((p) => !p.archived)}
          knownNames={knownNames}
          owedCents={opened ? (owedByExpense[opened.id] ?? null) : null}
          settled={opened ? (settledByPayback[opened.id] ?? []) : []}
          receiptCount={opened ? (receiptCounts[opened.id] ?? 0) : 0}
          projects={projects}
          lockedQuarter={opened ? lockedQuarterName(opened.date, lockedQuarters) : null}
          onClose={() => setOpenId(null)}
        />
      </div>

      <EntryDialog
        key={`${planParam ?? "new"}-${project?.id ?? "all"}`}
        defaultProjectId={project?.id ?? null}
        open={newParam === "1"}
        onOpenChange={(open) => {
          setNewParam(open ? "1" : null);
          if (!open) setPlanParam(null);
        }}
        people={people.filter((p) => !p.archived)}
        knownNames={knownNames}
        projects={projects}
        plan={planned.find((x) => x.id === planParam && x.status === "planned") ?? null}
        unofficialHolderId={unofficialHolderId}
      />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} countsFrom={countsFrom} />
      <VenmoImportDialog
        open={venmoOpen}
        onOpenChange={setVenmoOpen}
        entries={entries}
        configs={configs}
        collections={collections}
        collectionItems={collectionItems}
      />
      <ProjectDialog open={addingProject} onOpenChange={setAddingProject} />
      <ProjectEntriesDialog open={fillingProject} onOpenChange={setFillingProject} project={project} entries={entries} />
      <GroupPanel
        group={!openId && openGroup && openGroup.kind === "group" ? openGroup : null}
        onClose={() => setGroupKey(null)}
        onPick={setOpenId}
      />
    </div>
  );
}

type GroupItem = Extract<ReturnType<typeof groupEntries>[number], { kind: "group" }>;

/** One ledger row standing in for a run of repeat entries (every jacket payment this quarter). */
function GroupRow({ group, onOpen }: { group: GroupItem; onOpen: () => void }) {
  const first = group.entries[0];
  const sign = first.type === "income" ? "+" : "−";
  const from = formatDateParts(group.firstDate);
  const to = formatDateParts(group.lastDate);
  return (
    <TableRow className="cursor-pointer" onClick={onOpen}>
      <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
        {from.month} {from.day}
        {group.firstDate !== group.lastDate ? ` to ${to.month === from.month ? "" : `${to.month} `}${to.day}` : ""}
      </TableCell>
      <TableCell>
        <button
          type="button"
          className="text-left text-[0.96875rem] font-medium outline-none focus-visible:underline"
          onClick={(ev) => {
            ev.stopPropagation();
            onOpen();
          }}
        >
          {group.label} · {group.entries.length} {first.type === "income" ? "payments" : "entries"}
        </button>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <span className="text-[0.8125rem] font-semibold text-muted-foreground">{group.entries.length} grouped</span>
      </TableCell>
      <TableCell className="text-right text-base font-semibold whitespace-nowrap tabular-nums">
        {sign}
        {formatMoney(group.totalCents)}
      </TableCell>
    </TableRow>
  );
}

const KIND_LABELS: Record<string, string> = { client: "Client", fundraiser: "Fundraiser", event: "Event", other: "Project" };

/** What one project took in and cost, shown above its entries. */
function ProjectStrip({
  name,
  kind,
  summary,
  onAdd,
  onCopy,
  onDownload,
}: {
  name: string;
  kind: string;
  summary: { revenueCents: number; costCents: number; profitCents: number };
  onAdd: () => void;
  onCopy: () => void;
  onDownload: () => void;
}) {
  return (
    <section aria-label={`${name} totals`} className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-[22px] border bg-card px-5 py-4">
      <div>
        <p className="text-lg font-semibold">{name}</p>
        <Badge variant="muted">{KIND_LABELS[kind] ?? "Project"}</Badge>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="text-muted-foreground">Came in</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(summary.revenueCents)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Cost to run</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(summary.costCents)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Left over</dt>
          <dd>
            <Badge variant={summary.profitCents >= 0 ? "ok" : "bad"}>{formatMoney(summary.profitCents)}</Badge>
          </dd>
        </div>
      </dl>
      <div className="ml-auto flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onCopy}>
          Copy summary
        </Button>
        <Button variant="outline" size="sm" onClick={onDownload}>
          Download CSV
        </Button>
        <Button variant="outline" size="sm" onClick={onAdd}>
          Add existing entries
        </Button>
      </div>
    </section>
  );
}

/** One quiet status: a green check when settled, an amber dot when it needs someone, grey otherwise. Never a filled chip. */
function StatusText({ label, tone, noReceipt }: { label: string; tone: "calm" | "warn" | "muted"; noReceipt: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-[0.8125rem] font-semibold">
      {tone === "calm" ? (
        <span className="inline-flex items-center gap-1 text-status-ok-foreground">
          <Check className="size-3.5" aria-hidden />
          {label}
        </span>
      ) : tone === "warn" ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />
          {label}
        </span>
      ) : (
        <span className="text-muted-foreground">{label}</span>
      )}
      {noReceipt && <span className="font-medium text-muted-foreground">· No receipt</span>}
    </span>
  );
}

/** This quarter at a glance. Missing a receipt narrows the list below when clicked. */
function QuarterStrip({
  totals,
  status,
  onStatus,
}: {
  totals: ReturnType<typeof ledgerTotals>;
  status: "all" | "no-receipt";
  onStatus: (s: "all" | "no-receipt") => void;
}) {
  const net = `${totals.netCents < 0 ? "−" : "+"}${formatMoney(Math.abs(totals.netCents))}`;
  return (
    <section aria-label="This quarter" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-[18px] bg-sidebar px-4 py-3 text-sidebar-primary">
        <span className="block font-heading text-2xl font-extrabold tabular-nums">{net}</span>
        <span className="block text-sm text-sidebar-foreground">Net this quarter</span>
      </div>
      <div className="rounded-[18px] border bg-card px-4 py-3">
        <span className="block font-heading text-2xl font-extrabold tabular-nums">{formatMoney(totals.receivedCents)}</span>
        <span className="block text-sm text-muted-foreground">Received</span>
      </div>
      <button
        type="button"
        aria-pressed={status === "no-receipt"}
        onClick={() => onStatus(status === "no-receipt" ? "all" : "no-receipt")}
        className={`rounded-[18px] bg-status-bad px-4 py-3 text-left text-status-bad-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring ${status === "no-receipt" ? "ring-2 ring-foreground" : ""}`}
      >
        <span className="block font-heading text-2xl font-extrabold tabular-nums">{totals.noReceiptCount}</span>
        <span className="block text-sm">Missing a receipt</span>
      </button>
    </section>
  );
}

/** Who the club still owes this quarter. Click a person to see just their entries; Pay back goes to the Owed page. */
function OwedCards({
  people,
  names,
  selected,
  onSelect,
}: {
  people: ReturnType<typeof owedByPerson>;
  names: Map<string, string>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const shown = people.slice(0, 4);
  return (
    <section aria-label="Who is owed" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {shown.map((p) => {
        const name = names.get(p.memberId) ?? "Unknown";
        return (
          <div key={p.memberId} className={`rounded-[18px] border bg-card px-4 py-3 ${selected === p.memberId ? "border-foreground ring-1 ring-foreground" : ""}`}>
            <button type="button" aria-pressed={selected === p.memberId} onClick={() => onSelect(p.memberId)} className="block w-full text-left outline-none focus-visible:underline">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <PersonAvatar name={name} className="size-7" />
                <span className="min-w-0 truncate">{name}</span>
              </span>
              <span className="mt-1 block font-heading text-2xl font-extrabold tabular-nums">{formatMoney(p.cents)}</span>
            </button>
            <p className="text-sm text-muted-foreground">
              {p.count} {p.count === 1 ? "entry" : "entries"} ·{" "}
              <Link href="/portal/admin/finance/owed" className="font-semibold text-link underline-offset-4 hover:underline">
                Pay back
              </Link>
            </p>
          </div>
        );
      })}
      {people.length > shown.length && (
        <Link href="/portal/admin/finance/owed" className="flex items-center rounded-[18px] border bg-card px-4 py-3 text-sm font-semibold text-link hover:underline">
          +{people.length - shown.length} more owed
        </Link>
      )}
    </section>
  );
}
