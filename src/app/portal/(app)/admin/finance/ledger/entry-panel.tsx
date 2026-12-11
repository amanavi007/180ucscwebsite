"use client";

import { useEscapeToClose } from "@/lib/use-escape-to-close";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import { attachReceipts, getEntryHistory, getReceiptUrls, setEntryProject, updateEntry, voidEntry } from "@/actions/finance";
import { formatDateLong, getOrgTodayDateString } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { FINANCE_CATEGORIES, POOL_LABELS, type LedgerEntry, type Pool } from "@/lib/finance/types";
import { uploadReceiptFile } from "@/lib/finance/receipt-upload";
import { somecaDeadlines, VERDICT_LABELS } from "@/lib/finance/someca";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NameCombobox } from "@/components/name-combobox";
import { PersonAvatar } from "@/components/person-avatar";
import { ledgerStatus, missingReceipt } from "@/lib/finance/ledger-status";
import { cn } from "@/lib/utils";
import type { EntryHistoryRow } from "@/actions/finance";
import { useConfirm } from "@/components/confirm-dialog";
import { PoolChip } from "../pool-chip";
import { SimpleSelect } from "../simple-select";

export const TYPE_LABELS: Record<LedgerEntry["type"], string> = {
  income: "Received",
  expense: "Spent",
  payback: "Paid back",
  transfer: "Moved between pools",
};

const METHOD_LABELS: Record<string, string> = { venmo: "Venmo", zelle: "Zelle", cash: "Cash", other: "Other" };

const HISTORY_ACTIONS: Record<string, string> = {
  "finance.entry_created": "Added",
  "finance.entry_edited": "Edited",
  "finance.entry_voided": "Voided",
  "finance.planned_converted": "Made from a planned expense",
  "finance.receipt_uploaded": "Receipt added",
  "finance.payback_recorded": "Paid back",
};
const FIELD_LABELS: Record<string, string> = { date: "Date", description: "What it was for", counterparty_name: "Name", category: "Category", method: "How it was paid", pool: "Pool", fronted_by: "Who paid" };

function historyValue(field: string, v: string | null, personName?: (id: string | null) => string | null): string {
  if (field === "fronted_by") return v ? (personName?.(v) ?? "a member") : "the club";
  if (v === null || v === "") return "none";
  if (field === "pool") return POOL_LABELS[v as Pool] ?? v;
  if (field === "method") return METHOD_LABELS[v] ?? v;
  if (field === "date") return formatDateLong(v);
  return v;
}

/** Everything that happened to this entry, from the audit log: who, when, and the old and new value of each field changed. */
function EntryHistory({ entryId, refreshKey, personName }: { entryId: string; refreshKey: string; personName: (id: string | null) => string | null }) {
  const [state, setState] = useState<{ key: string; rows: EntryHistoryRow[] | null; error?: string } | null>(null);
  const key = `${entryId}:${refreshKey}`;
  useEffect(() => {
    let cancelled = false;
    getEntryHistory(entryId).then((r) => {
      if (!cancelled) setState({ key, rows: r.rows ?? null, error: r.error });
    });
    return () => {
      cancelled = true;
    };
  }, [entryId, key]);
  const current = state && state.key === key ? state : null;

  return (
    <section aria-label="History">
      {current === null ? (
        <p className="mt-1 text-sm text-muted-foreground">Loading…</p>
      ) : current.error ? (
        <p className="mt-1 text-sm text-muted-foreground">Couldn&apos;t load the history.</p>
      ) : !current.rows || current.rows.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No history recorded for this entry (it was added before history was kept).</p>
      ) : (
        <ul className="mt-1.5 space-y-2.5 text-sm">
          {current.rows.map((h) => (
            <li key={h.id}>
              <p>
                <span className="font-semibold">{HISTORY_ACTIONS[h.action] ?? h.action}</span> by {h.who}
                <span className="text-muted-foreground">
                  {" · "}
                  {new Date(h.when).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </span>
              </p>
              {h.changes.map((c) => (
                <p key={c.field} className="text-muted-foreground break-words">
                  {FIELD_LABELS[c.field] ?? c.field}: {historyValue(c.field, c.from, personName)} → {historyValue(c.field, c.to, personName)}
                </p>
              ))}
              {h.changes.length === 0 && h.detail && <p className="text-muted-foreground break-words">{h.detail}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** SOMeCA wants a reimbursement within 14 days of the event; past 4 weeks it is taxable income to the person paid back. */
function DeadlineNote({ date }: { date: string }) {
  const d = somecaDeadlines(date, getOrgTodayDateString());
  const text =
    d.daysLeftToHardLimit < 0
      ? `Past the 4-week limit (${formatDateLong(d.hardLimit)}). A payback now counts as taxable income to the person paid.`
      : d.daysLeftToRecommended >= 0
        ? `Submit to SOMeCA by ${formatDateLong(d.recommendedBy)} (${d.daysLeftToRecommended} days left). Hard limit ${formatDateLong(d.hardLimit)}.`
        : `Past the 14-day mark. The hard limit is ${formatDateLong(d.hardLimit)} (${d.daysLeftToHardLimit} days left).`;
  return (
    <div className="rounded-[18px] bg-accent px-4 py-3 text-sm text-accent-foreground">
      <p className="font-semibold">SOMeCA deadline</p>
      <p>{text}</p>
    </div>
  );
}

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold break-words">{children}</dd>
    </div>
  );
}

/**
 * Details for one ledger row, docked beside the list. Voiding is the only way to take an entry back: it stays on the
 * ledger, crossed out of every total. Who paid can be fixed (not the amount) until a payback settles it or the quarter closes.
 */
export function EntryPanel({
  entry,
  personName,
  people,
  knownNames,
  owedCents,
  settled,
  receiptCount,
  projects,
  lockedQuarter,
  onClose,
}: {
  entry: LedgerEntry | null;
  personName: (id: string | null) => string | null;
  /** Members who can be picked as the one who paid. */
  people: { id: string; name: string }[];
  /** Names used on earlier entries, offered next to the members in the To field. */
  knownNames: string[];
  /** Cents still owed on this entry when someone fronted it, else null. */
  owedCents: number | null;
  /** For a payback: which expenses it settled. */
  settled: { description: string; amount: number }[];
  /** How many receipt files are attached to this entry. */
  receiptCount: number;
  /** Projects an entry can be filed under. */
  projects: { id: string; name: string }[];
  /** Name of the closed quarter this entry falls in, or null. A locked entry can't be edited or voided. */
  lockedQuarter: string | null;
  onClose: () => void;
}) {
  useEscapeToClose(onClose);
  const [confirm, dialog] = useConfirm();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ description: "", date: "", who: "", category: "none", method: "none" });
  const [changingPayer, setChangingPayer] = useState(false);
  const [payerMode, setPayerMode] = useState<"club" | "member">("member");
  const [payerName, setPayerName] = useState("");
  const [payerPool, setPayerPool] = useState<Pool>("unofficial");
  const [showHistory, setShowHistory] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<{ id: string; files: { name: string; url: string }[] } | null>(null);

  // Receipt links are short-lived signed URLs, fetched when the panel opens.
  const entryId = entry?.id ?? null;
  useEffect(() => {
    if (!entryId || receiptCount === 0) return;
    let cancelled = false;
    getReceiptUrls(entryId).then((files) => {
      if (!cancelled) setLoaded({ id: entryId, files });
    });
    return () => {
      cancelled = true;
    };
  }, [entryId, receiptCount]);
  const receipts = loaded && loaded.id === entryId ? loaded.files : null;

  async function doVoid() {
    if (!entry) return;
    const ok = await confirm({
      title: "Void this entry?",
      description: "It stays on the ledger but stops counting toward balances and what's owed.",
      confirmLabel: "Void entry",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await voidEntry(entry.id, reason);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Entry voided.");
      setVoiding(false);
      setReason("");
      onClose();
    });
  }

  function changeProject(value: string) {
    if (!entry) return;
    startTransition(async () => {
      const result = await setEntryProject([entry.id], value === "none" ? null : value);
      if (result.error) toast.error(result.error);
      else toast.success(value === "none" ? "Taken out of its project." : "Moved to the project.");
    });
  }

  function startEditing() {
    if (!entry) return;
    setForm({
      description: entry.description,
      date: entry.date,
      who: entry.counterparty_name ?? "",
      category: entry.category ?? "none",
      method: entry.method ?? "none",
    });
    setEditing(true);
  }

  function saveEdit() {
    if (!entry) return;
    startTransition(async () => {
      const result = await updateEntry(entry.id, {
        description: form.description,
        date: form.date,
        counterparty_name: form.who,
        category: form.category === "none" ? null : form.category,
        method: form.method === "none" ? null : (form.method as LedgerEntry["method"]),
      });
      if (result.error === "Nothing changed.") setEditing(false);
      else if (result.error) toast.error(result.error);
      else {
        toast.success("Saved.");
        setEditing(false);
      }
    });
  }

  function assignPool(value: string) {
    if (!entry) return;
    startTransition(async () => {
      const result = await updateEntry(entry.id, { pool: value as Pool });
      if (result.error) toast.error(result.error);
      else toast.success(`Counted in ${POOL_LABELS[value as Pool]}.`);
    });
  }

  function startChangingPayer() {
    if (!entry) return;
    setPayerMode(entry.fronted_by ? "club" : "member");
    setPayerName("");
    setPayerPool(entry.pool ?? "unofficial");
    setChangingPayer(true);
  }

  const pickedMember = people.find((p) => p.name.trim().toLowerCase() === payerName.trim().toLowerCase()) ?? null;

  function savePayer() {
    if (!entry) return;
    if (payerMode === "member" && !pickedMember) return;
    startTransition(async () => {
      const result = await updateEntry(entry.id, payerMode === "member" ? { fronted_by: pickedMember!.id } : { fronted_by: null, pool: payerPool });
      if (result.error === "Nothing changed.") setChangingPayer(false);
      else if (result.error) toast.error(result.error);
      else {
        toast.success(payerMode === "member" ? `${pickedMember!.name} is now owed ${formatMoney(toCents(entry.amount))}.` : "Now counted as paid by the club.");
        setChangingPayer(false);
      }
    });
  }

  async function addReceipt(file: File | undefined) {
    if (!file || !entry) return;
    setUploading(true);
    try {
      const ref = await uploadReceiptFile(file);
      const result = await attachReceipts(entry.id, [ref]);
      if (result.error) toast.error(result.error);
      else toast.success("Receipt added.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add that receipt.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  if (!entry) return <>{dialog}</>;

  const fronter = personName(entry.fronted_by);
  const owed = owedCents ?? 0;
  const status = ledgerStatus(entry, owed, fronter);
  const noReceipt = missingReceipt(entry, receiptCount);
  const editable = !entry.voided_at && !lockedQuarter;
  const isSpend = entry.type === "expense";
  const parts = formatDateLong(entry.date);
  const sign = entry.type === "income" ? "+" : entry.type === "transfer" ? "" : "−";
  const projectName = entry.project_id ? projects.find((p) => p.id === entry.project_id)?.name : null;

  return (
    <>
      {dialog}
      <aside
        aria-label="Entry details"
        className="fixed inset-0 z-50 flex flex-col gap-4 overflow-y-auto overscroll-contain bg-card p-5 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] lg:rounded-[22px] lg:border"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] font-semibold text-muted-foreground">
              {TYPE_LABELS[entry.type]} · {parts}
            </p>
            <h2 className="mt-0.5 text-2xl leading-tight break-words">{entry.description || TYPE_LABELS[entry.type]}</h2>
            <p className={cn("mt-1.5 font-heading text-4xl font-extrabold tabular-nums", entry.voided_at && "text-muted-foreground line-through")}>
              {sign}
              {formatMoney(toCents(entry.amount))}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {status.tone === "calm" ? (
                <Badge variant="ok">
                  <Check aria-hidden /> {status.label}
                </Badge>
              ) : (
                <Badge variant={status.tone}>{status.label}</Badge>
              )}
              {noReceipt && !entry.voided_at && <Badge variant="muted">No receipt</Badge>}
            </div>
          </div>
          <Button type="button" variant="outline" size="icon" aria-label="Close details" onClick={onClose}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        {lockedQuarter && !entry.voided_at && (
          <div className="rounded-[18px] bg-accent px-4 py-3 text-sm text-accent-foreground">
            <p className="font-semibold">{lockedQuarter} is closed</p>
            <p>This entry is locked. Reopening needs a reason and is recorded.</p>
            <Link href="/portal/admin/finance/reports" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-2")}>
              Go to Close quarter
            </Link>
          </div>
        )}

        {isSpend && !entry.voided_at && (
          <section
            aria-label="Who paid"
            className={cn("rounded-[18px] px-4 py-3", status.owed ? "bg-status-warn text-status-warn-foreground" : "bg-muted text-foreground")}
          >
            {changingPayer ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold">Who actually paid?</p>
                <div role="group" aria-label="Who paid" className="grid grid-cols-2 gap-1 rounded-[12px] bg-card/60 p-1">
                  {(["club", "member"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={payerMode === m}
                      onClick={() => setPayerMode(m)}
                      className={cn(
                        "rounded-[9px] px-2 py-1.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        payerMode === m ? "bg-card text-foreground shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground",
                      )}
                    >
                      {m === "club" ? "The club" : "A member"}
                    </button>
                  ))}
                </div>
                {payerMode === "member" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="payer-name">Member</Label>
                    <NameCombobox id="payer-name" value={payerName} onChange={setPayerName} options={people.map((p) => ({ label: p.name, hint: "Member" }))} placeholder="Start typing a name" />
                    {payerName.trim() !== "" && !pickedMember && <p className="text-xs">Pick a member from the list.</p>}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Which pool paid?</Label>
                    <SimpleSelect
                      value={payerPool}
                      onChange={(v) => setPayerPool(v as Pool)}
                      options={[
                        { value: "unofficial", label: POOL_LABELS.unofficial },
                        { value: "official", label: POOL_LABELS.official },
                      ]}
                      placeholder="Pool"
                      label="Pool"
                    />
                  </div>
                )}
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={pending || (payerMode === "member" && !pickedMember)} onClick={savePayer}>
                    {payerMode === "member" ? (pickedMember ? `Save: owed to ${pickedMember.name.split(" ")[0]}` : "Save") : "Save"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setChangingPayer(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                {fronter ? <PersonAvatar name={fronter} className="size-9" /> : null}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{fronter ? `${fronter} paid out of pocket` : "Paid by the club"}</p>
                  <p className="text-[0.8125rem]">
                    {fronter ? (owed > 0 ? `Still owed ${formatMoney(owed)}` : "Paid back") : entry.pool ? `${POOL_LABELS[entry.pool]} pool` : "No pool picked yet"}
                  </p>
                </div>
                {editable && (
                  <button type="button" onClick={startChangingPayer} className="text-[0.8125rem] font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Change
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {entry.type === "transfer" ? (
            <Fact label="Moved" wide>
              {entry.pool ? POOL_LABELS[entry.pool] : ""} to {entry.to_pool ? POOL_LABELS[entry.to_pool] : ""}
            </Fact>
          ) : null}
          {entry.category && <Fact label="Category">{entry.category}</Fact>}
          {entry.counterparty_name && <Fact label={entry.type === "income" ? "From" : "Paid to"}>{entry.counterparty_name}</Fact>}
          {entry.counterparty_member_id && <Fact label="Member">{personName(entry.counterparty_member_id)}</Fact>}
          {entry.method && <Fact label="How it was paid">{METHOD_LABELS[entry.method]}</Fact>}
          {entry.type !== "transfer" && !fronter && (
            <Fact label="Pool">
              {entry.pool === null && editable ? (
                <SimpleSelect
                  value=""
                  onChange={assignPool}
                  options={[
                    { value: "unofficial", label: POOL_LABELS.unofficial },
                    { value: "official", label: POOL_LABELS.official },
                  ]}
                  placeholder="Needs a pool. Pick one"
                  label="Pick a pool"
                />
              ) : (
                <PoolChip pool={entry.pool} />
              )}
            </Fact>
          )}
          {(entry.type === "income" || entry.type === "expense") && projects.length > 0 && (
            <Fact label="Project">
              {editable ? (
                <SimpleSelect
                  value={entry.project_id ?? "none"}
                  onChange={changeProject}
                  options={[{ value: "none", label: "None" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
                  placeholder="None"
                  label="Project"
                />
              ) : (
                (projectName ?? "None")
              )}
            </Fact>
          )}
          {entry.someca_verdict && (
            <Fact label="SOMeCA check" wide>
              <Badge variant={{ ok: "ok", not_eligible: "bad", ask_advisor: "warn", unsure: "muted" }[entry.someca_verdict] as "ok" | "bad" | "warn" | "muted"}>
                {VERDICT_LABELS[entry.someca_verdict]}
              </Badge>
              {entry.someca_reason && <span className="mt-1 block text-xs font-normal text-muted-foreground">{entry.someca_reason}</span>}
              {entry.someca_override && <span className="mt-1 block text-xs font-normal text-muted-foreground">Overridden: someone checked with SOMeCA.</span>}
            </Fact>
          )}
          {entry.voided_at && entry.void_reason && <Fact label="Voided because" wide>{entry.void_reason}</Fact>}
        </dl>

        {entry.pool === "official" && (entry.type === "expense" || entry.type === "payback") && <DeadlineNote date={entry.date} />}

        {editable && entry.type !== "payback" &&
          (editing ? (
            <div className="space-y-3 rounded-[18px] border bg-card p-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-desc">What it was for</Label>
                <Input id="edit-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="edit-date">Date</Label>
                  <Input id="edit-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="edit-who">{entry.type === "income" ? "From" : "Paid to"}</Label>
                  <NameCombobox
                    id="edit-who"
                    value={form.who}
                    onChange={(v) => setForm({ ...form, who: v })}
                    options={[...people.map((p) => ({ label: p.name, hint: "Member" })), ...knownNames.map((n) => ({ label: n }))]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <Label>Category</Label>
                  <SimpleSelect
                    value={form.category}
                    onChange={(v) => setForm({ ...form, category: v })}
                    options={[{ value: "none", label: "None" }, ...FINANCE_CATEGORIES.map((c) => ({ value: c, label: c }))]}
                    placeholder="Category"
                    label="Category"
                  />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label>How it was paid</Label>
                  <SimpleSelect
                    value={form.method}
                    onChange={(v) => setForm({ ...form, method: v })}
                    options={[{ value: "none", label: "Not recorded" }, ...Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }))]}
                    placeholder="Method"
                    label="Payment method"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">The amount can&apos;t be edited. If it&apos;s wrong, void this entry and add it again.</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={pending} onClick={saveEdit}>
                  Save changes
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button variant="outline" size="sm" onClick={startEditing}>
                Edit details
              </Button>
            </div>
          ))}

        {isSpend && (
          <section className="rounded-[18px] border p-4" aria-label="Receipts">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                Receipt {receiptCount === 0 && <Badge variant="muted">None yet</Badge>}
              </h3>
              {!entry.voided_at && (
                <>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*,.heic,.heif,application/pdf"
                    className="sr-only"
                    aria-label="Add a receipt"
                    onChange={(e) => addReceipt(e.target.files?.[0])}
                  />
                  <Button type="button" variant="outline" size="sm" disabled={uploading || receiptCount >= 5} onClick={() => fileInput.current?.click()}>
                    {uploading ? "Adding…" : "Add a receipt"}
                  </Button>
                </>
              )}
            </div>
            {receiptCount === 0 ? (
              <p className="mt-1.5 text-sm text-muted-foreground">A photo or PDF, up to 5 files.</p>
            ) : receipts === null ? (
              <p className="mt-1.5 text-sm text-muted-foreground">Loading…</p>
            ) : receipts.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted-foreground">Couldn&apos;t open the receipt files.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-sm">
                {receipts.map((r) => (
                  <li key={r.url}>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-link underline-offset-4 hover:underline">
                      {r.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {settled.length > 0 && (
          <section>
            <h3 className="text-sm font-semibold">This paid back</h3>
            <ul className="mt-1.5 space-y-1 text-sm">
              {settled.map((s, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{s.description}</span>
                  <span className="tabular-nums">{formatMoney(toCents(s.amount))}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <button
            type="button"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-between rounded-md text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            History
            <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", showHistory && "rotate-180")} aria-hidden />
          </button>
          {showHistory && (
            <div className="mt-2">
              <EntryHistory
                entryId={entry.id}
                personName={personName}
                refreshKey={`${entry.voided_at ?? ""}|${entry.pool ?? ""}|${entry.fronted_by ?? ""}|${entry.date}|${entry.category ?? ""}|${entry.description}|${receiptCount}`}
              />
            </div>
          )}
        </section>

        {editable &&
          (voiding ? (
            <div className="space-y-2 rounded-[18px] border bg-card p-4">
              <Label htmlFor="void-reason">Why void it?</Label>
              <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Entered twice" />
              <div className="flex gap-2">
                <Button variant="destructive" size="sm" disabled={!reason.trim() || pending} onClick={doVoid}>
                  Void entry
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setVoiding(false)}>
                  Never mind
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-[0.8125rem] text-muted-foreground">Stays on the ledger, crossed out of totals.</p>
              <Button variant="destructive" size="sm" onClick={() => setVoiding(true)}>
                Void this entry
              </Button>
            </div>
          ))}
      </aside>
    </>
  );
}
