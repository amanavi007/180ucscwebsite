"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { checkVenmoImported, importVenmo } from "@/actions/finance";
import { formatDateLong } from "@/lib/date";
import type { CollectionItem } from "@/lib/finance/collections";
import { formatMoney, toCents } from "@/lib/finance/money";
import { POOL_LABELS, type LedgerEntry, type Pool, type PoolConfig } from "@/lib/finance/types";
import {
  findPossibleDuplicates,
  matchDues,
  parseVenmoStatement,
  toVenmoDrafts,
  type VenmoRow,
} from "@/lib/finance/venmo-import";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "../simple-select";

/**
 * Imports a Venmo account statement (venmo.com > Statements > Download CSV). Payments already in the ledger are
 * recognized by Venmo's own id, likely repeats of hand-entered rows start unticked, and a payment that matches an
 * unpaid dues row (same name, same amount) marks that row paid too.
 */
export function VenmoImportDialog({
  open,
  onOpenChange,
  entries,
  configs,
  collections,
  collectionItems,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: LedgerEntry[];
  configs: PoolConfig[];
  collections: { id: string; name: string; closed: boolean }[];
  collectionItems: CollectionItem[];
}) {
  const [rows, setRows] = useState<VenmoRow[]>([]);
  const [imported, setImported] = useState<Set<string>>(new Set());
  const [unticked, setUnticked] = useState<Set<string> | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pool, setPool] = useState<Pool>("unofficial");
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [pending, startTransition] = useTransition();

  const pools = configs.map((c) => ({ value: c.pool, label: POOL_LABELS[c.pool] }));
  const config = configs.find((c) => c.pool === pool);

  const { drafts, skipped } = useMemo(() => toVenmoDrafts(rows, imported), [rows, imported]);
  const duplicates = useMemo(() => findPossibleDuplicates(drafts, entries), [drafts, entries]);
  const dues = useMemo(() => matchDues(drafts, collections, collectionItems, entries), [drafts, collections, collectionItems, entries]);
  // Until the person ticks or unticks anything, likely repeats of hand-entered rows are off.
  const off = unticked ?? duplicates;
  const chosen = drafts.filter((d) => !off.has(d.external_id));
  const inHistory = config ? chosen.filter((d) => d.date < config.counts_from).length : 0;
  const inCents = chosen.filter((d) => d.type === "income").reduce((s, d) => s + toCents(d.amount), 0);
  const outCents = chosen.filter((d) => d.type === "expense").reduce((s, d) => s + toCents(d.amount), 0);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setError(null);
    setUnticked(null);
    const parsed = parseVenmoStatement(await file.text());
    setFileName(file.name);
    if (parsed.error || parsed.rows.length === 0) {
      setRows([]);
      setError(parsed.error ?? "That statement has no transactions.");
      setReading(false);
      return;
    }
    setImported(new Set(await checkVenmoImported(parsed.rows.map((r) => r.id))));
    setRows(parsed.rows);
    setReading(false);
  }

  function toggle(id: string) {
    setUnticked((prev) => {
      const next = new Set(prev ?? duplicates);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function reset() {
    setRows([]);
    setImported(new Set());
    setUnticked(null);
    setFileName(null);
    setError(null);
  }

  function save() {
    startTransition(async () => {
      const result = await importVenmo({
        pool,
        drafts: chosen.map((d) => ({ ...d, collection_item_id: dues.get(d.external_id)?.itemId ?? null })),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      const extra = result.duesMarked ? ` ${result.duesMarked} dues marked paid.` : "";
      const left = result.skipped ? ` ${result.skipped} were already in.` : "";
      toast.success(`Imported ${result.imported} ${result.imported === 1 ? "payment" : "payments"}.${extra}${left}`);
      reset();
      onOpenChange(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import a Venmo statement</DialogTitle>
          <DialogDescription>
            On venmo.com open Statements, pick the month, and download the CSV. Anything already imported is skipped, so overlapping months are safe.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="venmo-file">Statement CSV</Label>
              <Input id="venmo-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <div className="space-y-1.5">
              <Label>Whose money is it?</Label>
              <SimpleSelect value={pool} onChange={(v) => setPool(v as Pool)} options={pools} placeholder="Pool" label="Pool" />
            </div>
          </div>

          {reading && <p className="text-sm text-muted-foreground">Reading {fileName}…</p>}

          {drafts.length > 0 && (
            <>
              <p className="text-sm font-semibold">
                {chosen.length} of {drafts.length} ticked · in {formatMoney(inCents)} · out {formatMoney(outCents)}
              </p>
              <div className="overflow-hidden rounded-[18px] border">
                <ul className="max-h-80 divide-y overflow-y-auto">
                  {drafts.map((d) => {
                    const due = dues.get(d.external_id);
                    const ticked = !off.has(d.external_id);
                    return (
                      <li key={d.external_id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                        <Checkbox
                          className="mt-1"
                          checked={ticked}
                          onCheckedChange={() => toggle(d.external_id)}
                          aria-label={`Import ${d.description}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold break-words">{d.description}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateLong(d.date)}
                            {d.counterparty_name ? ` · ${d.type === "income" ? "from" : "to"} ${d.counterparty_name}` : ""} · {d.category}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {due && <Badge variant="ok">Marks paid: {due.label}</Badge>}
                            {duplicates.has(d.external_id) && <Badge variant="warn">May already be in the ledger</Badge>}
                          </div>
                        </div>
                        <span className="font-semibold whitespace-nowrap tabular-nums">
                          {d.type === "income" ? "+" : "−"}
                          {formatMoney(toCents(d.amount))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {duplicates.size > 0 && (
                <p className="text-sm text-muted-foreground">
                  Rows marked &ldquo;May already be in the ledger&rdquo; match something typed in by hand (same amount, within three days). They start unticked so nothing counts twice.
                </p>
              )}
              {inHistory > 0 && (
                <p role="alert" className="rounded-xl bg-status-warn px-4 py-3 text-sm text-status-warn-foreground">
                  {inHistory} of these are dated before {config?.counts_from}, so they are history and won&apos;t change the {POOL_LABELS[pool]} balance.
                </p>
              )}
            </>
          )}

          {skipped.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold">Left out, {skipped.length}</h3>
              <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">
                {skipped.map((s) => (
                  <li key={s.id}>
                    {formatDateLong(s.date)} · {s.label}: {s.reason}
                  </li>
                ))}
              </ul>
            </section>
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
          <Button variant="outline" onClick={save} disabled={chosen.length === 0 || pending}>
            {pending ? "Importing…" : `Import ${chosen.length || ""} ${chosen.length === 1 ? "payment" : "payments"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
