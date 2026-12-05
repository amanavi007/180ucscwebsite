"use client";

import { useEscapeToClose } from "@/lib/use-escape-to-close";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { attachReceipts, getEntryHistory, getReceiptUrls, setEntryProject, updateEntry, voidEntry } from "@/actions/finance";
import { formatDateLong, getOrgTodayDateString } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { FINANCE_CATEGORIES, POOL_LABELS, type LedgerEntry, type Pool } from "@/lib/finance/types";
import { uploadReceiptFile } from "@/lib/finance/receipt-upload";
import { somecaDeadlines, VERDICT_LABELS } from "@/lib/finance/someca";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
const FIELD_LABELS: Record<string, string> = { date: "Date", description: "What it was for", counterparty_name: "Name", category: "Category", method: "Paid by", pool: "Pool" };

function historyValue(field: string, v: string | null): string {
  if (v === null || v === "") return "none";
  if (field === "pool") return POOL_LABELS[v as Pool] ?? v;
  if (field === "method") return METHOD_LABELS[v] ?? v;
  if (field === "date") return formatDateLong(v);
  return v;
}

/** Everything that happened to this entry, from the audit log: who, when, and the old and new value of each field changed. */
function EntryHistory({ entryId, refreshKey }: { entryId: string; refreshKey: string }) {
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
      <h3 className="text-sm font-semibold">History</h3>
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
                  {FIELD_LABELS[c.field] ?? c.field}: {historyValue(c.field, c.from)} → {historyValue(c.field, c.to)}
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b py-2.5 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-semibold break-words">{children}</dd>
    </div>
  );
}

/** Details for one ledger row. Voiding is the only way to take an entry back: it stays on the ledger, crossed out of every total. */
export function EntryPanel({
  entry,
  personName,
  owedCents,
  settled,
  receiptCount,
  projects,
  lockedQuarter,
  onClose,
}: {
  entry: LedgerEntry | null;
  personName: (id: string | null) => string | null;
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

  const fronter = entry ? personName(entry.fronted_by) : null;
  return (
    <>
      {dialog}
      <Sheet
        open={!!entry}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(false);
            setVoiding(false);
            setReason("");
            onClose();
          }
        }}
      >
        <SheetContent>
          {entry && (
            <>
              <SheetHeader>
                <SheetTitle>{entry.description || TYPE_LABELS[entry.type]}</SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{formatMoney(toCents(entry.amount))}</span>
                  {entry.voided_at && <Badge variant="muted">Voided</Badge>}
                  {!entry.voided_at && fronter && <Badge variant={owedCents ? "warn" : "ok"}>{owedCents ? "Owed" : "Paid back"}</Badge>}
                </SheetDescription>
              </SheetHeader>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
                <dl>
                  <Row label="Type">{TYPE_LABELS[entry.type]}</Row>
                  <Row label="Date">{formatDateLong(entry.date)}</Row>
                  {entry.type === "transfer" ? (
                    <Row label="Moved">
                      {entry.pool ? POOL_LABELS[entry.pool] : ""} to {entry.to_pool ? POOL_LABELS[entry.to_pool] : ""}
                    </Row>
                  ) : fronter ? (
                    <Row label="Paid out of pocket by">{fronter}</Row>
                  ) : (
                    <Row label="Pool">
                      {entry.pool === null && !entry.voided_at ? (
                        <SimpleSelect
                          value=""
                          onChange={assignPool}
                          options={[
                            { value: "unofficial", label: POOL_LABELS.unofficial },
                            { value: "official", label: POOL_LABELS.official },
                          ]}
                          placeholder="Needs a pool. Pick one"
                          label="Pick a pool"
                          className="w-52"
                        />
                      ) : (
                        <PoolChip pool={entry.pool} />
                      )}
                    </Row>
                  )}
                  {owedCents ? <Row label="Still owed">{formatMoney(owedCents)}</Row> : null}
                  {entry.counterparty_name && <Row label={entry.type === "income" ? "From" : "To"}>{entry.counterparty_name}</Row>}
                  {entry.counterparty_member_id && <Row label="Member">{personName(entry.counterparty_member_id)}</Row>}
                  {entry.category && <Row label="Category">{entry.category}</Row>}
                  {entry.method && <Row label="Paid by">{METHOD_LABELS[entry.method]}</Row>}
                  {(entry.type === "income" || entry.type === "expense") && projects.length > 0 && (
                    <Row label="Project">
                      <SimpleSelect
                        value={entry.project_id ?? "none"}
                        onChange={changeProject}
                        options={[{ value: "none", label: "None" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
                        placeholder="None"
                        label="Project"
                        className="w-44"
                      />
                    </Row>
                  )}
                  {entry.someca_verdict && (
                    <Row label="SOMeCA check">
                      <Badge variant={{ ok: "ok", not_eligible: "bad", ask_advisor: "warn", unsure: "muted" }[entry.someca_verdict] as "ok" | "bad" | "warn" | "muted"}>
                        {VERDICT_LABELS[entry.someca_verdict]}
                      </Badge>
                      {entry.someca_reason && <span className="mt-1 block text-xs font-normal text-muted-foreground">{entry.someca_reason}</span>}
                      {entry.someca_override && <span className="mt-1 block text-xs font-normal text-muted-foreground">Overridden: someone checked with SOMeCA.</span>}
                    </Row>
                  )}
                  {entry.voided_at && entry.void_reason && <Row label="Voided because">{entry.void_reason}</Row>}
                </dl>

                {entry.pool === "official" && (entry.type === "expense" || entry.type === "payback") && (
                  <DeadlineNote date={entry.date} />
                )}

                {entry.type === "expense" && (
                  <section>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Receipts</h3>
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
                      <p className="mt-1 text-sm text-muted-foreground">No receipt attached.</p>
                    ) : receipts === null ? (
                      <p className="mt-1 text-sm text-muted-foreground">Loading…</p>
                    ) : receipts.length === 0 ? (
                      <p className="mt-1 text-sm text-muted-foreground">Couldn&apos;t open the receipt files.</p>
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

                <EntryHistory entryId={entry.id} refreshKey={`${entry.voided_at ?? ""}|${entry.pool ?? ""}|${entry.date}|${entry.category ?? ""}|${entry.description}|${receiptCount}`} />

                {lockedQuarter && !entry.voided_at && (
                  <p className="rounded-[18px] bg-accent px-4 py-3 text-sm text-accent-foreground">
                    <span className="font-semibold">{lockedQuarter} is closed.</span> This entry can&apos;t be changed or voided until the quarter is reopened (Reports, Close quarter).
                  </p>
                )}

                {!entry.voided_at && !lockedQuarter && entry.type !== "payback" &&
                  (editing ? (
                    <div className="space-y-3 rounded-[18px] border bg-card p-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="edit-desc">What it was for</Label>
                        <Input id="edit-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-date">Date</Label>
                          <Input id="edit-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-who">{entry.type === "income" ? "From" : "To"}</Label>
                          <Input id="edit-who" value={form.who} onChange={(e) => setForm({ ...form, who: e.target.value })} />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>Category</Label>
                          <SimpleSelect
                            value={form.category}
                            onChange={(v) => setForm({ ...form, category: v })}
                            options={[{ value: "none", label: "None" }, ...FINANCE_CATEGORIES.map((c) => ({ value: c, label: c }))]}
                            placeholder="Category"
                            label="Category"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Paid by</Label>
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
                    <Button variant="outline" size="sm" onClick={startEditing}>
                      Edit details
                    </Button>
                  ))}

                {!entry.voided_at && !lockedQuarter &&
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
                    <Button variant="outline" size="sm" onClick={() => setVoiding(true)}>
                      Void this entry
                    </Button>
                  ))}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
