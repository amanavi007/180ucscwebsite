"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { closeCollection, markCollectionPaid, markCollectionUnpaid, waiveCollectionItem } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import type { CollectionKind } from "@/lib/finance/collections";
import { buildGroupReminder, buildPersonReminder } from "@/lib/finance/reminder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FilterChip } from "@/components/filter-chip";
import { ListSearch } from "@/components/list-search";
import { PageHeader } from "@/components/page-header";
import { SimpleSelect } from "../simple-select";
import { CollectionDialog } from "./collection-dialog";

export interface CollectionCard {
  id: string;
  name: string;
  kind: CollectionKind;
  amount: number;
  closed: boolean;
  stats: { paidCount: number; owedCount: number; waivedCount: number; collectedCents: number; outstandingCents: number };
  items: { id: string; name: string; member_id: string | null; amount: number; status: "owed" | "paid" | "waived"; waived_reason: string | null }[];
}

type Item = CollectionCard["items"][number];
const STATUS = { owed: ["warn", "Owed"], paid: ["ok", "Paid"], waived: ["muted", "Waived"] } as const;
const KIND_LABELS: Record<CollectionKind, string> = { dues: "Dues", merch: "Merch", other: "Other" };
const METHODS = [
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

export function CollectionsView({
  cards,
  members,
  quarterId,
  holderName,
  embedded = false,
}: {
  embedded?: boolean;
  cards: CollectionCard[];
  members: { id: string; name: string }[];
  quarterId: string | null;
  /** Who holds the Unofficial money, named in reminders as where to send it. */
  holderName: string | null;
}) {
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState(false);
  const [filter, setFilter] = useState<"all" | Item["status"]>("owed");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [date, setDate] = useState(getOrgTodayDateString());
  const [method, setMethod] = useState("venmo");
  const [waiving, setWaiving] = useState<Item | null>(null);
  const [waiveReason, setWaiveReason] = useState("");
  const [pending, startTransition] = useTransition();

  const opened = cards.find((c) => c.id === openId) ?? null;
  const rows = useMemo(
    () =>
      (opened?.items ?? [])
        .filter((i) => (filter === "all" || i.status === filter) && i.name.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [opened, filter, q],
  );
  const selectable = rows.filter((r) => r.status === "owed");
  const picked = [...selected].filter((id) => opened?.items.some((i) => i.id === id && i.status === "owed"));

  function run(task: () => Promise<{ error?: string }>, success: string, after?: () => void) {
    startTransition(async () => {
      const result = await task();
      if (result.error) toast.error(result.error);
      else {
        toast.success(success);
        after?.();
      }
    });
  }

  async function copy(text: string, done: string) {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  }

  function open(id: string | null) {
    setOpenId(id);
    setSelected(new Set());
    setFilter("owed");
    setQ("");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        section={embedded}
        title={embedded ? "Members owe the club" : "Collections"}
        description="Dues and jacket orders: one amount, everyone on the list, who has paid."
        actions={<Button onClick={() => setCreating(true)}>New collection</Button>}
      />

      {cards.length === 0 ? (
        <p className="rounded-[22px] border bg-card px-6 py-10 text-center text-muted-foreground">
          No collections yet. Make one for next quarter&apos;s dues, or for a jacket order, then tick people off as their Venmo or Zelle arrives.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => {
            const total = c.stats.paidCount + c.stats.owedCount + c.stats.waivedCount;
            const pct = total === 0 ? 0 : Math.round(((c.stats.paidCount + c.stats.waivedCount) / total) * 100);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => open(c.id)}
                  className="flex w-full flex-col gap-3 rounded-[22px] border bg-card p-5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-lg font-semibold break-words">{c.name}</span>
                    <span className="flex shrink-0 gap-1.5">
                      {c.closed && <Badge variant="muted">Closed</Badge>}
                      <Badge variant="info">{KIND_LABELS[c.kind]}</Badge>
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{formatMoney(toCents(c.amount))} each</p>
                  <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${pct}% settled`}>
                    <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold tabular-nums">
                      {c.stats.paidCount} of {total} paid
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatMoney(c.stats.collectedCents)} in · {formatMoney(c.stats.outstandingCents)} to go
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={!!opened} onOpenChange={(o) => !o && open(null)}>
        <SheetContent className="sm:max-w-xl">
          {opened && (
            <>
              <SheetHeader>
                <SheetTitle>{opened.name}</SheetTitle>
                <SheetDescription>
                  {formatMoney(toCents(opened.amount))} each · {opened.stats.paidCount} paid, {opened.stats.owedCount} owed
                  {opened.stats.waivedCount > 0 ? `, ${opened.stats.waivedCount} waived` : ""}
                </SheetDescription>
              </SheetHeader>

              <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(["owed", "paid", "waived", "all"] as const).map((f) => (
                    <FilterChip key={f} selected={filter === f} onClick={() => setFilter(f)}>
                      {f === "all" ? "Everyone" : STATUS[f][1]}
                    </FilterChip>
                  ))}
                  <ListSearch value={q} onChange={setQ} placeholder="Search" className="ml-auto w-36" />
                </div>

                {opened.stats.owedCount > 0 && !opened.closed && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        copy(
                          buildGroupReminder({
                            collection: opened.name,
                            amountCents: toCents(opened.amount),
                            names: opened.items.filter((i) => i.status === "owed").map((i) => i.name),
                            holderName,
                          }),
                          "Reminder copied. Paste it in the group chat.",
                        )
                      }
                    >
                      Copy a reminder for everyone owing
                    </Button>
                  </div>
                )}

                {picked.length > 0 && !opened.closed && (
                  <div className="space-y-2 rounded-[18px] border bg-accent p-3 text-accent-foreground">
                    <p className="text-sm font-semibold">{picked.length} selected</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="paid-date">Paid on</Label>
                        <Input id="paid-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label>Sent by</Label>
                        <SimpleSelect value={method} onChange={setMethod} options={METHODS} placeholder="Method" label="Payment method" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => markCollectionPaid({ collection_id: opened.id, item_ids: picked, date, method }),
                            `Marked ${picked.length} paid.`,
                            () => setSelected(new Set()),
                          )
                        }
                      >
                        Mark {picked.length} paid
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                        Clear
                      </Button>
                    </div>
                  </div>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto rounded-[18px] border">
                  {rows.length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nobody here.</p>
                  ) : (
                    <ul className="divide-y">
                      {selectable.length > 1 && !opened.closed && (
                        <li className="px-4 py-2">
                          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
                            <Checkbox
                              checked={selectable.every((r) => selected.has(r.id))}
                              onCheckedChange={(c) => setSelected(c ? new Set(selectable.map((r) => r.id)) : new Set())}
                              aria-label="Select everyone shown"
                            />
                            Select everyone shown
                          </label>
                        </li>
                      )}
                      {rows.map((r) => (
                        <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                          {r.status === "owed" && !opened.closed ? (
                            <Checkbox
                              checked={selected.has(r.id)}
                              onCheckedChange={() =>
                                setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(r.id)) next.delete(r.id);
                                  else next.add(r.id);
                                  return next;
                                })
                              }
                              aria-label={`Select ${r.name}`}
                            />
                          ) : (
                            <span className="w-4" aria-hidden />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold break-words">{r.name}</p>
                            {r.status === "waived" && r.waived_reason && <p className="text-xs text-muted-foreground">{r.waived_reason}</p>}
                          </div>
                          <Badge variant={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge>
                          {!opened.closed && r.status === "paid" && (
                            <Button variant="ghost" size="xs" disabled={pending} onClick={() => run(() => markCollectionUnpaid(r.id), `${r.name} marked unpaid.`)}>
                              Mark unpaid
                            </Button>
                          )}
                          {!opened.closed && r.status === "owed" && (
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                copy(
                                  buildPersonReminder({ collection: opened.name, amountCents: toCents(r.amount), name: r.name, holderName }),
                                  `Reminder for ${r.name} copied.`,
                                )
                              }
                            >
                              Copy reminder
                            </Button>
                          )}
                          {!opened.closed && r.status === "owed" && (
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => {
                                setWaiving(r);
                                setWaiveReason("");
                              }}
                            >
                              Waive
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {!opened.closed && (
                    <Button variant="outline" size="sm" onClick={() => setAddingTo(true)}>
                      Add people
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => closeCollection(opened.id, !opened.closed), opened.closed ? "Reopened." : "Closed.")}
                  >
                    {opened.closed ? "Reopen collection" : "Close collection"}
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!waiving} onOpenChange={(o) => !o && setWaiving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Waive {waiving?.name}&apos;s payment?</DialogTitle>
            <DialogDescription>They won&apos;t owe this. The reason is kept on the row.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="waive-reason">Why</Label>
            <Input id="waive-reason" value={waiveReason} onChange={(e) => setWaiveReason(e.target.value)} placeholder="Financial hardship" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaiving(null)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              disabled={!waiveReason.trim() || pending}
              onClick={() => waiving && run(() => waiveCollectionItem(waiving.id, waiveReason), "Waived.", () => setWaiving(null))}
            >
              Waive it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Keyed so each open starts from a clean form (everyone ticked for new, nobody for add-people). */}
      <CollectionDialog key={`new-${creating}`} open={creating} onOpenChange={setCreating} members={members} quarterId={quarterId} />
      {opened && (
        <CollectionDialog
          key={`add-${opened.id}-${addingTo}`}
          open={addingTo}
          onOpenChange={setAddingTo}
          members={members}
          quarterId={quarterId}
          existing={{ id: opened.id, name: opened.name, takenNames: opened.items.map((i) => i.name) }}
        />
      )}
    </div>
  );
}
