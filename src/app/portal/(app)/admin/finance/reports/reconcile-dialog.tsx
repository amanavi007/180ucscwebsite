"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { reconcilePool, setupPool } from "@/actions/finance";
import { formatMoney, parseMoney } from "@/lib/finance/money";
import type { Pool } from "@/lib/finance/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Record the real balance (read from Venmo/Zelle or the SOMeCA ledger) next to what the tracker computes. */
export function ReconcileDialog({
  open,
  onOpenChange,
  pool,
  poolLabel,
  today,
  trackerCents,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pool: Pool;
  poolLabel: string;
  today: string;
  /** What the tracker computes right now (only exact when the date is today). */
  trackerCents: number;
}) {
  const [asOf, setAsOf] = useState(today);
  const [actual, setActual] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const cents = parseMoney(actual);
    if (cents === null) return setError("Enter the real balance, like 2021.50.");
    startTransition(async () => {
      const result = await reconcilePool({ pool, as_of: asOf, actual_balance: cents / 100, note });
      if (result.error) return setError(result.error);
      toast.success("Check recorded. Another exec can sign it off.");
      setError(null);
      setActual("");
      setNote("");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Check {poolLabel}</DialogTitle>
          <DialogDescription>
            Open Venmo or Zelle (or the SOMeCA ledger), read the real balance, and type it here. The tracker currently says {formatMoney(trackerCents)}.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rec-actual">Real balance</Label>
              <Input id="rec-actual" inputMode="decimal" placeholder="$0.00" value={actual} onChange={(e) => setActual(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-date">As of</Label>
              <Input id="rec-date" type="date" max={today} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rec-note">Note (optional)</Label>
            <Input id="rec-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Venmo balance screenshot checked" />
          </div>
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
          <Button onClick={save} disabled={pending || !actual.trim()}>
            {pending ? "Saving…" : "Record check"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One-time setup for the Official (SOMeCA) pool once someone can read its ledger. */
export function SetupPoolDialog({ open, onOpenChange, today }: { open: boolean; onOpenChange: (open: boolean) => void; today: string }) {
  const [opening, setOpening] = useState("");
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const cents = parseMoney(opening);
    if (cents === null) return setError("Enter the balance as dollars and cents.");
    startTransition(async () => {
      const result = await setupPool({ pool: "official", opening_balance: cents / 100, counts_from: from });
      if (result.error) return setError(result.error);
      toast.success("Official pool set up.");
      setError(null);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set up Official (SOMeCA)</DialogTitle>
          <DialogDescription>
            Use the SOMeCA ledger balance on the day you start. Entries dated before that day are kept as history and don&apos;t change the balance.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="setup-balance">Opening balance</Label>
            <Input id="setup-balance" inputMode="decimal" placeholder="$0.00" value={opening} onChange={(e) => setOpening(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="setup-from">Counts from</Label>
            <Input id="setup-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending || !opening.trim()}>
            {pending ? "Saving…" : "Set up pool"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
