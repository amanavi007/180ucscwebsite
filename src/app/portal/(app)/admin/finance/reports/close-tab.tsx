"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { closeQuarter, reopenQuarter } from "@/actions/finance";
import { closeReadiness, type ChecklistItem, type QuarterClose } from "@/lib/finance/close";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { POOL_LABELS, type Pool } from "@/lib/finance/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Close a quarter: the database checks the books (pools assigned, checks signed, dues settled, no drift), then locks
 * every entry dated inside the quarter. Reopening needs a reason and is kept in the history.
 */
export function CloseTab({
  quarter,
  checklist,
  closes,
  names,
}: {
  quarter: { id: string; name: string; start: string; end: string } | null;
  /** null when the checklist couldn't be loaded. */
  checklist: ChecklistItem[] | null;
  /** Every close of this quarter, newest first. */
  closes: QuarterClose[];
  names: Record<string, string>;
}) {
  const [dialog, setDialog] = useState<"close" | "reopen" | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!quarter) return <p className="rounded-[22px] border bg-card px-6 py-8 text-center text-muted-foreground">Pick a quarter first (Setup, Quarters).</p>;

  const active = closes.find((c) => !c.reopened_at) ?? null;
  const readiness = checklist ? closeReadiness(checklist) : null;

  function submit() {
    if (!quarter) return;
    startTransition(async () => {
      const result = dialog === "close" ? await closeQuarter(quarter.id, text) : await reopenQuarter(quarter.id, text);
      if (result.error) return setError(result.error);
      toast.success(dialog === "close" ? `${quarter.name} is closed.` : `${quarter.name} is open again.`);
      setDialog(null);
      setText("");
      setError(null);
    });
  }

  return (
    <div className="space-y-6">
      <section aria-label={`${quarter.name} status`} className="flex flex-wrap items-center gap-3 rounded-[22px] border bg-card p-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl">{quarter.name}</h2>
          <p className="text-sm text-muted-foreground">
            {formatDateLong(quarter.start)} to {formatDateLong(quarter.end)}
          </p>
        </div>
        <Badge variant={active ? "ok" : "muted"}>{active ? "Closed" : "Open"}</Badge>
        {active ? (
          <Button variant="outline" onClick={() => setDialog("reopen")}>
            Reopen quarter
          </Button>
        ) : (
          <Button disabled={!readiness?.ready} onClick={() => setDialog("close")}>
            Close quarter
          </Button>
        )}
      </section>

      {active ? (
        <ClosedSummary close={active} names={names} />
      ) : checklist === null ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          Couldn&apos;t load the checklist. Reload the page.
        </p>
      ) : (
        <section aria-label="Close checklist" className="space-y-2">
          <h2 className="text-lg">Before you close</h2>
          {!readiness?.ready && (
            <p className="text-sm text-muted-foreground">
              Close quarter turns on once everything marked &quot;Fix first&quot; is done. &quot;Heads up&quot; items don&apos;t block it.
            </p>
          )}
          <ul className="divide-y rounded-[22px] border bg-card">
            {checklist.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{item.label}</p>
                  <p className="text-sm text-muted-foreground break-words">{item.detail}</p>
                </div>
                <Badge variant={item.ok ? "ok" : item.blocking ? "bad" : "warn"}>{item.ok ? "Done" : item.blocking ? "Fix first" : "Heads up"}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {closes.length > 0 && (
        <section aria-label="Close history" className="space-y-2">
          <h2 className="text-lg">History</h2>
          <ul className="divide-y rounded-[22px] border bg-card">
            {closes.map((c) => (
              <li key={c.id} className="px-5 py-3 text-sm">
                <p>
                  <span className="font-semibold">Closed</span> {new Date(c.closed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  {c.closed_by && names[c.closed_by] ? ` by ${names[c.closed_by]}` : ""}
                  {c.note ? <span className="text-muted-foreground"> · {c.note}</span> : null}
                </p>
                {c.reopened_at && (
                  <p className="text-muted-foreground break-words">
                    <span className="font-semibold text-foreground">Reopened</span> {new Date(c.reopened_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    {c.reopened_by && names[c.reopened_by] ? ` by ${names[c.reopened_by]}` : ""}: {c.reopen_reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(o) => {
          if (!o) {
            setDialog(null);
            setText("");
            setError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{dialog === "close" ? `Close ${quarter.name}?` : `Reopen ${quarter.name}?`}</DialogTitle>
            <DialogDescription>
              {dialog === "close"
                ? "Nothing dated inside this quarter can be added, moved, categorized or voided until you reopen it."
                : "Entries inside the quarter can be changed again. The reason is kept in the history."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="close-text">{dialog === "close" ? "Note (optional)" : "Why are you reopening it?"}</Label>
            <Input
              id="close-text"
              value={text}
              maxLength={300}
              onChange={(e) => setText(e.target.value)}
              placeholder={dialog === "close" ? "Books match SOMeCA and Venmo" : "A receipt was missing"}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Never mind
            </Button>
            <Button variant={dialog === "close" ? "default" : "outline"} disabled={pending || (dialog === "reopen" && !text.trim())} onClick={submit}>
              {dialog === "close" ? "Close quarter" : "Reopen quarter"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ClosedSummary({ close, names }: { close: QuarterClose; names: Record<string, string> }) {
  const s = close.snapshot;
  const pools = Object.entries(s.pools ?? {}) as [Pool, { balance_at_end: number }][];
  return (
    <section aria-label="Closed summary" className="space-y-3">
      <h2 className="text-lg">As it was closed</h2>
      <p className="text-sm text-muted-foreground">
        Closed {new Date(close.closed_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
        {close.closed_by && names[close.closed_by] ? ` by ${names[close.closed_by]}` : ""}.
        {close.note ? ` ${close.note}` : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {pools.map(([pool, p]) => (
          <Tile key={pool} label={`${POOL_LABELS[pool]} at quarter end`} value={formatMoney(toCents(p.balance_at_end))} />
        ))}
        <Tile label="Money in" value={formatMoney(toCents(s.income_total ?? 0))} />
        <Tile label="Money out" value={formatMoney(toCents(s.expense_total ?? 0))} />
      </div>
      {(s.warnings ?? []).length > 0 && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {(s.warnings ?? []).map((w) => (
            <li key={w.key}>
              <Badge variant="warn">Heads up</Badge> {w.detail}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border bg-card p-5">
      <p className="font-heading text-3xl tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
