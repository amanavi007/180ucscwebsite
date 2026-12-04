"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createEntry } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { FINANCE_CATEGORIES, type EntryType, type Pool } from "@/lib/finance/types";
import { formatMoney, parseMoney } from "@/lib/finance/money";
import { validateEntryInput } from "@/lib/finance/validate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterChip } from "@/components/filter-chip";
import { SimpleSelect } from "../simple-select";

type Kind = Extract<EntryType, "expense" | "income" | "transfer">;
type PoolChoice = Pool | "unsure";

const POOL_OPTIONS = [
  { value: "unofficial", label: "Unofficial" },
  { value: "official", label: "Official (SOMeCA)" },
  { value: "unsure", label: "Not sure" },
];
const TRANSFER_POOLS = POOL_OPTIONS.filter((o) => o.value !== "unsure");
const METHODS = [
  { value: "none", label: "Not recorded" },
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

/** One form for money going out, coming in, or moving between pools. A member paying out of pocket becomes "owed", not spent. */
export function EntryDialog({
  open,
  onOpenChange,
  people,
  unofficialHolderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: { id: string; name: string }[];
  unofficialHolderId: string | null;
}) {
  const [kind, setKind] = useState<Kind>("expense");
  const [date, setDate] = useState(getOrgTodayDateString());
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [who, setWho] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("none");
  const [paidBy, setPaidBy] = useState<"club" | "member">("club");
  const [member, setMember] = useState("");
  const [pool, setPool] = useState<PoolChoice>("unofficial");
  const [toPool, setToPool] = useState<Pool>("official");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function chooseKind(next: Kind) {
    setKind(next);
    // A transfer needs two real pools, so "Not sure" can't carry over.
    if (next === "transfer" && pool === "unsure") setPool("unofficial");
  }

  const cents = parseMoney(amount);
  const fronted = kind === "expense" && paidBy === "member" && member !== "";
  const memberName = people.find((p) => p.id === member)?.name;
  const memberIsHolder = fronted && member === unofficialHolderId;

  function reset() {
    setAmount("");
    setDescription("");
    setWho("");
    setCategory("");
    setMethod("none");
    setPaidBy("club");
    setMember("");
    setError(null);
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
      const result = await createEntry(checked.value);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(fronted && !memberIsHolder ? `Saved. ${memberName} is owed ${formatMoney(cents ?? 0)}.` : "Saved.");
      reset();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add an entry</DialogTitle>
          <DialogDescription>Record money that already moved. Nothing here sends money.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
          <div className="flex gap-2" role="group" aria-label="What kind of entry">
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

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="entry-amount">Amount</Label>
              <Input id="entry-amount" inputMode="decimal" placeholder="$0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-date">Date</Label>
              <Input id="entry-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entry-desc">{kind === "transfer" ? "Note (optional)" : "What was it for?"}</Label>
            <Input
              id="entry-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={kind === "income" ? "Boba fundraiser revenue" : kind === "expense" ? "Pizza for the general meeting" : "Moving cash to the SOMeCA account"}
            />
          </div>

          {kind === "expense" && (
            <div className="space-y-2">
              <Label>Who paid?</Label>
              <div className="flex gap-2">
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
                <SimpleSelect value={pool} onChange={(v) => setPool(v as PoolChoice)} options={POOL_OPTIONS} placeholder="Pick a pool" label="Pool" />
                {pool === "unsure" && (
                  <p className="text-sm text-muted-foreground">Saved as &ldquo;Needs a pool&rdquo;. It stays out of both balances until someone picks one.</p>
                )}
              </div>
            )
          )}

          {kind !== "transfer" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="entry-who">{kind === "income" ? "From (optional)" : "Paid to (optional)"}</Label>
                <Input id="entry-who" value={who} onChange={(e) => setWho(e.target.value)} placeholder={kind === "income" ? "A client, Karan…" : "Costco, Staples…"} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <SimpleSelect
                    value={category}
                    onChange={setCategory}
                    placeholder="Pick one"
                    label="Category"
                    options={FINANCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>How it was paid</Label>
                  <SimpleSelect value={method} onChange={setMethod} options={METHODS} placeholder="Not recorded" label="Payment method" />
                </div>
              </div>
            </>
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
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
