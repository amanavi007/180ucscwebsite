"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { voidEntry } from "@/actions/finance";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { POOL_LABELS, type LedgerEntry } from "@/lib/finance/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useConfirm } from "@/components/confirm-dialog";
import { PoolChip } from "../pool-chip";

export const TYPE_LABELS: Record<LedgerEntry["type"], string> = {
  income: "Received",
  expense: "Spent",
  payback: "Paid back",
  transfer: "Moved between pools",
};

const METHOD_LABELS: Record<string, string> = { venmo: "Venmo", zelle: "Zelle", cash: "Cash", other: "Other" };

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
  onClose,
}: {
  entry: LedgerEntry | null;
  personName: (id: string | null) => string | null;
  /** Cents still owed on this entry when someone fronted it, else null. */
  owedCents: number | null;
  /** For a payback: which expenses it settled. */
  settled: { description: string; amount: number }[];
  onClose: () => void;
}) {
  const [confirm, dialog] = useConfirm();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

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

  const fronter = entry ? personName(entry.fronted_by) : null;
  return (
    <>
      {dialog}
      <Sheet
        open={!!entry}
        onOpenChange={(open) => {
          if (!open) {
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
                      <PoolChip pool={entry.pool} />
                    </Row>
                  )}
                  {owedCents ? <Row label="Still owed">{formatMoney(owedCents)}</Row> : null}
                  {entry.counterparty_name && <Row label={entry.type === "income" ? "From" : "To"}>{entry.counterparty_name}</Row>}
                  {entry.counterparty_member_id && <Row label="Member">{personName(entry.counterparty_member_id)}</Row>}
                  {entry.category && <Row label="Category">{entry.category}</Row>}
                  {entry.method && <Row label="Paid by">{METHOD_LABELS[entry.method]}</Row>}
                  {entry.voided_at && entry.void_reason && <Row label="Voided because">{entry.void_reason}</Row>}
                </dl>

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

                {!entry.voided_at &&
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
