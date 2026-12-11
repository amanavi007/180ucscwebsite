"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, FileText, Loader2, Paperclip, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { checkEligibilityAction, createEntry, extractReceiptAction, parseEntryTextAction, type ReceiptFileRef } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { FINANCE_CATEGORIES, type EntryType, type Pool } from "@/lib/finance/types";
import { formatMoney, parseMoney } from "@/lib/finance/money";
import { RECEIPT_DROPPED_EVENT, takeDroppedReceipt } from "@/lib/finance/dropped-receipt";
import { uploadReceiptFile } from "@/lib/finance/receipt-upload";
import { VERDICT_LABELS, type Eligibility } from "@/lib/finance/someca";
import type { PlannedItem } from "@/lib/finance/planned";
import { validateEntryInput } from "@/lib/finance/validate";
import { createClient } from "@/lib/supabase/client";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterChip } from "@/components/filter-chip";
import { NameCombobox } from "@/components/name-combobox";
import { SimpleSelect } from "../simple-select";

type Kind = Extract<EntryType, "expense" | "income" | "transfer">;
type PoolChoice = Pool | "unsure";

const METHODS = [
  { value: "none", label: "Not recorded" },
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];
const TRANSFER_POOLS = [
  { value: "unofficial", label: "Unofficial" },
  { value: "official", label: "Official (SOMeCA)" },
];

const VERDICT_VARIANT = { ok: "ok", not_eligible: "bad", ask_advisor: "warn", unsure: "muted" } as const;
const MIN_DESCRIPTION_TO_CHECK = 4;

/** One form for money going out, coming in, or moving between pools. A member paying out of pocket becomes "owed", not spent. */
export function EntryDialog({
  open,
  onOpenChange,
  people,
  projects,
  unofficialHolderId,
  plan,
  defaultProjectId,
  knownNames = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  unofficialHolderId: string | null;
  /** A planned expense being turned into a real one: prefills the form and marks it done on save. */
  plan: PlannedItem | null;
  /** The project tab the ledger is on, so new entries land in it. */
  defaultProjectId?: string | null;
  /** Names used on earlier entries (businesses, mostly), offered as suggestions next to the members. */
  knownNames?: string[];
}) {
  const [kind, setKind] = useState<Kind>("expense");
  const [date, setDate] = useState(plan?.target_date ?? getOrgTodayDateString());
  const [dateTouched, setDateTouched] = useState(!!plan?.target_date);
  const [amount, setAmount] = useState(plan ? plan.amount.toFixed(2) : "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [who, setWho] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("none");
  const [project, setProject] = useState(plan?.project_id ?? defaultProjectId ?? "");
  const [paidBy, setPaidBy] = useState<"club" | "member">("club");
  const [member, setMember] = useState("");
  const [pool, setPool] = useState<PoolChoice>(plan?.pool ?? "unofficial");
  const [toPool, setToPool] = useState<Pool>("official");
  const [receipts, setReceipts] = useState<ReceiptFileRef[]>([]);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptNote, setReceiptNote] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [checking, setChecking] = useState(false);
  const [override, setOverride] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteMsg, setNoteMsg] = useState<string | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const checkedFor = useRef("");

  const cents = parseMoney(amount);
  const fronted = kind === "expense" && paidBy === "member" && member !== "";
  const memberName = people.find((p) => p.id === member)?.name;
  const memberIsHolder = fronted && member === unofficialHolderId;
  const officialBlocked = eligibility?.verdict === "not_eligible" && !override;

  const poolOptions = [
    { value: "unofficial", label: "Unofficial" },
    { value: "official", label: officialBlocked ? "Official (SOMeCA): not eligible" : "Official (SOMeCA)", disabled: officialBlocked },
    { value: "unsure", label: "Not sure" },
  ];

  function chooseKind(next: Kind) {
    setKind(next);
    // A transfer needs two real pools, so "Not sure" can't carry over.
    if (next === "transfer" && pool === "unsure") setPool("unofficial");
  }

  function reset() {
    setAmount("");
    setDescription("");
    setWho("");
    setCategory("");
    setMethod("none");
    setProject(defaultProjectId ?? "");
    setPaidBy("club");
    setMember("");
    setDate(getOrgTodayDateString());
    setDateTouched(false);
    setReceipts([]);
    setReceiptNote(null);
    setEligibility(null);
    setOverride(false);
    checkedFor.current = "";
    setNote("");
    setNoteMsg(null);
    setShowNote(false);
    setShowMore(false);
    setError(null);
  }

  async function addReceipt(file: File | undefined) {
    if (!file) return;
    setReceiptBusy(true);
    setReceiptNote(null);
    try {
      const ref = await uploadReceiptFile(file);
      const path = ref.path;
      setReceipts((r) => [...r, ref]);

      const read = await extractReceiptAction(path);
      if (read.error || !read.draft) {
        setReceiptNote(read.error ?? "Couldn't read that receipt. Fill the form in by hand.");
        return;
      }
      const d = read.draft;
      // Only fill what is still empty, so reading a receipt never overwrites what someone already typed.
      if (!amount.trim() && d.total !== null) setAmount(d.total.toFixed(2));
      if (!dateTouched && d.date) setDate(d.date);
      if (!description.trim() && (d.description || d.vendor)) setDescription(d.description ?? d.vendor ?? "");
      if (!who.trim() && d.vendor) setWho(d.vendor);
      if (!category && d.category) setCategory(d.category);
      setReceiptNote("Filled from the receipt. Check it before saving.");
    } catch (e) {
      setReceiptNote(e instanceof Error ? e.message : "Couldn't add that receipt.");
    } finally {
      setReceiptBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function fillFromText() {
    setNoteBusy(true);
    setNoteMsg(null);
    const res = await parseEntryTextAction(note);
    setNoteBusy(false);
    if (res.error || !res.draft) {
      setNoteMsg(res.error ?? "Couldn't read that. Fill the form in by hand.");
      return;
    }
    const d = res.draft;
    // Only fill what is still empty, so reading a note never overwrites what someone already typed.
    if (d.type) chooseKind(d.type);
    if (!amount.trim() && d.amount !== null) setAmount(d.amount.toFixed(2));
    if (!dateTouched && d.date) setDate(d.date);
    if (!description.trim() && d.description) setDescription(d.description);
    if (!who.trim() && d.who) setWho(d.who);
    if (!category && d.category) setCategory(d.category);
    if (method === "none" && d.method) setMethod(d.method);
    if (d.type === "expense" && d.paid_by_id) {
      setPaidBy("member");
      setMember(d.paid_by_id);
    }
    setNoteMsg("Filled from your note. Check it before saving.");
  }

  // A receipt dropped anywhere in Finance lands here once the form is open.
  const addRef = useRef(addReceipt);
  useEffect(() => {
    addRef.current = addReceipt;
  });
  useEffect(() => {
    if (!open) return;
    const pick = () => {
      const file = takeDroppedReceipt();
      if (file) {
        setKind("expense");
        void addRef.current(file);
      }
    };
    pick();
    window.addEventListener(RECEIPT_DROPPED_EVENT, pick);
    return () => window.removeEventListener(RECEIPT_DROPPED_EVENT, pick);
  }, [open]);

  function removeReceipt(path: string) {
    setReceipts((r) => r.filter((x) => x.path !== path));
    void createClient().storage.from("finance-receipts").remove([path]); // best effort; an orphan file is harmless
  }

  async function checkSomeca() {
    const text = description.trim();
    if (kind !== "expense" || text.length < MIN_DESCRIPTION_TO_CHECK || checkedFor.current === text) return;
    checkedFor.current = text;
    setChecking(true);
    const res = await checkEligibilityAction({ description: text, amount: cents && cents > 0 ? cents / 100 : 0, category: category || null });
    setChecking(false);
    if (res.error || !res.result) {
      setEligibility(null);
      checkedFor.current = "";
      return;
    }
    setEligibility(res.result);
    setOverride(false);
    if (res.result.verdict === "not_eligible" && pool === "official") setPool("unofficial");
  }

  function save() {
    const poolValue: Pool | null = pool === "unsure" ? null : pool;
    const checked = validateEntryInput({
      type: kind,
      date,
      amount: cents === null ? NaN : cents / 100,
      pool: kind === "transfer" ? poolValue : fronted ? null : poolValue,
      to_pool: kind === "transfer" ? toPool : null,
      fronted_by: fronted ? member : null,
      counterparty_name: who.trim() || null,
      method: method === "none" ? null : method,
      category: category || null,
      description,
    });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    if (kind === "expense" && paidBy === "member" && !member) {
      setError("Pick who paid.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createEntry({
        ...checked.value,
        project_id: project || null,
        receipts: kind === "expense" ? receipts : [],
        someca: kind === "expense" && eligibility ? { verdict: eligibility.verdict, reason: eligibility.reason, override } : null,
        planned_id: plan?.id ?? null,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(fronted && !memberIsHolder ? `Saved. ${memberName} is owed ${formatMoney(cents ?? 0)}.` : "Saved.");
      reset();
      onOpenChange(false);
    });
  }

  const projectName = projects.find((p) => p.id === project)?.name;
  // The extra fields open on their own once something filled them (a receipt, a note), so nothing is hidden that has content.
  const filledExtras = !!who.trim() || !!category || method !== "none";
  const moreOpen = showMore || filledExtras;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{plan ? "Turn this plan into an expense" : "Add an entry"}</DialogTitle>
          <DialogDescription>Record money that already moved. Nothing here sends money.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[65dvh] min-w-0 space-y-5 overflow-y-auto px-0.5 pr-1.5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="What kind of entry">
            <FilterChip selected={kind === "expense"} onClick={() => chooseKind("expense")}>
              Spent
            </FilterChip>
            <FilterChip selected={kind === "income"} onClick={() => chooseKind("income")}>
              Received
            </FilterChip>
            <FilterChip selected={kind === "transfer"} onClick={() => chooseKind("transfer")}>
              Moved between pools
            </FilterChip>
          </div>

          {/* The basics: what most entries need and nothing else. */}
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="entry-amount">Amount</Label>
              <Input
                id="entry-amount"
                inputMode="decimal"
                placeholder="$0.00"
                className="h-12 text-2xl font-heading font-extrabold tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-date">Date</Label>
              <Input
                id="entry-date"
                type="date"
                className="h-12"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setDateTouched(true);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entry-desc">{kind === "transfer" ? "Note (optional)" : "What was it for?"}</Label>
            <Input
              id="entry-desc"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (eligibility) setEligibility(null);
              }}
              onBlur={checkSomeca}
              placeholder={kind === "income" ? "Boba fundraiser revenue" : kind === "expense" ? "Pizza for the general meeting" : "Moving cash to the SOMeCA account"}
            />
            {kind === "expense" && (checking || eligibility) && (
              <div className="flex flex-wrap items-start gap-2 text-sm" aria-live="polite">
                {checking ? (
                  <span className="text-muted-foreground">Checking the SOMeCA rules…</span>
                ) : (
                  eligibility && (
                    <>
                      <Badge variant={VERDICT_VARIANT[eligibility.verdict]}>SOMeCA: {VERDICT_LABELS[eligibility.verdict]}</Badge>
                      <span className="min-w-0 flex-1 break-words text-muted-foreground">{eligibility.reason}</span>
                    </>
                  )
                )}
              </div>
            )}
            {eligibility?.verdict === "not_eligible" && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={override} onCheckedChange={(c) => setOverride(c === true)} aria-label="I checked with SOMeCA" />I checked with SOMeCA, so allow Official
              </label>
            )}
          </div>

          {/* Where the money was: the one choice that changes the books. */}
          {kind === "expense" && (
            <div className="space-y-2">
              <Label>Who paid?</Label>
              <div className="flex flex-wrap gap-2">
                <FilterChip selected={paidBy === "club"} onClick={() => setPaidBy("club")}>
                  Club funds
                </FilterChip>
                <FilterChip selected={paidBy === "member"} onClick={() => setPaidBy("member")}>
                  A member, out of pocket
                </FilterChip>
              </div>
              {paidBy === "member" && (
                <SimpleSelect
                  value={member}
                  onChange={setMember}
                  placeholder="Pick who paid"
                  label="Who paid"
                  options={people.map((p) => ({ value: p.id, label: p.name }))}
                />
              )}
              {fronted && cents !== null && cents > 0 && (
                <p className="text-sm text-muted-foreground">
                  {memberIsHolder
                    ? `${memberName} already holds the Unofficial money, so this counts as paid from club funds. Nothing is owed.`
                    : `${memberName} will be owed ${formatMoney(cents)} until you pay them back.`}
                </p>
              )}
            </div>
          )}

          {kind === "transfer" ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From</Label>
                <SimpleSelect value={pool === "unsure" ? "unofficial" : pool} onChange={(v) => setPool(v as Pool)} options={TRANSFER_POOLS} placeholder="Pool" label="From pool" />
              </div>
              <div className="space-y-1.5">
                <Label>To</Label>
                <SimpleSelect value={toPool} onChange={(v) => setToPool(v as Pool)} options={TRANSFER_POOLS} placeholder="Pool" label="To pool" />
              </div>
            </div>
          ) : (
            !fronted && (
              <div className="space-y-1.5">
                <Label>{kind === "income" ? "Which pool did it go into?" : "Which pool paid?"}</Label>
                <SimpleSelect
                  value={pool}
                  onChange={(v) => setPool(v as PoolChoice)}
                  options={kind === "income" ? poolOptions.map((o) => ({ ...o, disabled: false, label: o.value === "official" ? "Official (SOMeCA)" : o.label })) : poolOptions}
                  placeholder="Pick a pool"
                  label="Pool"
                />
                {kind === "expense" && officialBlocked && (
                  <p className="text-sm text-muted-foreground">SOMeCA won&apos;t cover this, so Official is greyed out. Use Unofficial, or tick the box above if you checked with SOMeCA.</p>
                )}
                {pool === "unsure" && (
                  <p className="text-sm text-muted-foreground">Saved as &ldquo;Needs a pool&rdquo;. It stays out of both balances until someone picks one.</p>
                )}
              </div>
            )
          )}

          {/* Optional detail, folded away until wanted (or until a receipt or note filled it). */}
          {kind !== "transfer" && (
            <div className="space-y-3">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-controls="entry-more"
                onClick={() => setShowMore(!moreOpen)}
                disabled={filledExtras}
                className="flex items-center gap-1.5 rounded-md text-sm font-semibold text-link outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:text-muted-foreground"
              >
                <ChevronDown className={`size-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} aria-hidden />
                {moreOpen ? "Details" : "Add details"}
                {!moreOpen && <span className="font-normal text-muted-foreground">(paid to, category, how it was paid{projects.length > 0 ? ", project" : ""})</span>}
              </button>
              {!moreOpen && projectName && <p className="text-sm text-muted-foreground">Goes in {projectName}.</p>}
              {moreOpen && (
                <div id="entry-more" className="space-y-3 rounded-[18px] border bg-card p-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="entry-who">{kind === "income" ? "From" : "Paid to"}</Label>
                    <NameCombobox
                      id="entry-who"
                      value={who}
                      onChange={setWho}
                      options={[...people.map((p) => ({ label: p.name, hint: "Member" })), ...knownNames.map((n) => ({ label: n }))]}
                      placeholder={kind === "income" ? "A client, Karan…" : "Costco, Staples…"}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <Label>Category</Label>
                      <SimpleSelect
                        value={category}
                        onChange={setCategory}
                        placeholder="Pick one for me"
                        label="Category"
                        options={FINANCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <Label>How it was paid</Label>
                      <SimpleSelect value={method} onChange={setMethod} options={METHODS} placeholder="Not recorded" label="Payment method" />
                    </div>
                  </div>
                  {projects.length > 0 && (
                    <div className="space-y-1.5">
                      <Label>Fundraiser or event</Label>
                      <SimpleSelect
                        value={project || "none"}
                        onChange={(v) => setProject(v === "none" ? "" : v)}
                        placeholder="None"
                        label="Fundraiser or event"
                        options={[{ value: "none", label: "None" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
                      />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">Leave category empty and it is guessed from the description.</p>
                </div>
              )}
            </div>
          )}

          {/* Shortcuts that fill the form for you: quiet, and out of the way until wanted. */}
          {(kind === "expense" || !plan) && (
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Skip the typing:</span>
                {kind === "expense" && (
                  <>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/*,.heic,.heif,application/pdf"
                      className="sr-only"
                      aria-label="Upload a receipt"
                      onChange={(e) => addReceipt(e.target.files?.[0])}
                    />
                    <Button type="button" variant="outline" size="sm" disabled={receiptBusy || receipts.length >= 5} onClick={() => fileInput.current?.click()}>
                      {receiptBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />}
                      {receiptBusy ? "Reading the receipt…" : "Upload a receipt"}
                    </Button>
                  </>
                )}
                {!plan && (
                  <Button type="button" variant="outline" size="sm" aria-expanded={showNote} onClick={() => setShowNote(!showNote)}>
                    <Sparkles aria-hidden />
                    Paste a note
                  </Button>
                )}
              </div>
              {kind === "expense" && receipts.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {receipts.map((r) => (
                    <li key={r.path} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                      <FileText className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{r.file_name}</span>
                      <button type="button" aria-label={`Remove ${r.file_name}`} onClick={() => removeReceipt(r.path)} className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {receiptNote && <p className="text-sm text-muted-foreground">{receiptNote}</p>}
              {!plan && showNote && (
                <div className="space-y-2">
                  <Label htmlFor="entry-note">Describe it, or paste a Venmo or Zelle message</Label>
                  <Textarea
                    id="entry-note"
                    rows={2}
                    maxLength={1000}
                    className="max-h-32"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Priya paid $60 for her jacket on Venmo yesterday"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" variant="outline" size="sm" disabled={noteBusy || note.trim().length < 4} onClick={fillFromText}>
                      {noteBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                      {noteBusy ? "Reading…" : "Fill the form"}
                    </Button>
                    {noteMsg && <p className="text-sm text-muted-foreground">{noteMsg}</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending || receiptBusy}>
            {pending ? "Saving…" : "Save entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
