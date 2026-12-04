"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { recordPayback } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { formatMoney, parseMoney } from "@/lib/finance/money";
import type { PayMethod, Pool } from "@/lib/finance/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "../simple-select";

const POOLS = [
  { value: "unofficial", label: "Unofficial" },
  { value: "official", label: "Official (SOMeCA)" },
  { value: "unsure", label: "Not sure" },
];
const METHODS = [
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "other", label: "Other" },
];

/** Paying someone back is one action: it settles their oldest expenses first, and only now does the pool balance drop. */
export function PaybackDialog({
  person,
  onOpenChange,
}: {
  person: { memberId: string; name: string; totalCents: number } | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!person} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Keyed so each person opens with a fresh form defaulting to the full amount owed. */}
        {person && <PaybackForm key={person.memberId} person={person} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PaybackForm({
  person,
  onDone,
}: {
  person: { memberId: string; name: string; totalCents: number };
  onDone: () => void;
}) {
  const [amount, setAmount] = useState((person.totalCents / 100).toFixed(2));
  const [pool, setPool] = useState("unofficial");
  const [date, setDate] = useState(getOrgTodayDateString());
  const [method, setMethod] = useState<string>("venmo");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const cents = parseMoney(amount);
  const tooMuch = cents !== null && cents > person.totalCents;
  const remaining = cents !== null && cents > 0 && !tooMuch ? person.totalCents - cents : null;

  function save() {
    if (cents === null || cents <= 0) {
      setError("Enter an amount above $0.");
      return;
    }
    if (tooMuch) {
      setError(`That's more than the ${formatMoney(person.totalCents)} owed.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await recordPayback({
        member_id: person.memberId,
        pool: pool === "unsure" ? null : (pool as Pool),
        date,
        method: method as PayMethod,
        note,
        amount: cents / 100,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(`Paid back ${person.name}.`);
      onDone();
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pay back {person.name}</DialogTitle>
        <DialogDescription>
          The club owes {formatMoney(person.totalCents)}. Record it once you have sent the money. This does not send anything.
        </DialogDescription>
      </DialogHeader>
      <div className="max-h-[60dvh] space-y-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="payback-amount">Amount sent</Label>
            <Input id="payback-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={tooMuch} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payback-date">Date</Label>
            <Input id="payback-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        {remaining !== null && remaining > 0 && (
          <p className="text-sm text-muted-foreground">{formatMoney(remaining)} will still be owed after this.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Paid from</Label>
            <SimpleSelect value={pool} onChange={setPool} options={POOLS} placeholder="Pick a pool" label="Pool the money came from" />
          </div>
          <div className="space-y-1.5">
            <Label>Sent by</Label>
            <SimpleSelect value={method} onChange={setMethod} options={METHODS} placeholder="Pick one" label="Payment method" />
          </div>
        </div>
        {pool === "unsure" && (
          <p className="text-sm text-muted-foreground">Saved as &ldquo;Needs a pool&rdquo;. It stays out of both balances until someone picks one.</p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="payback-note">Note (optional)</Label>
          <Input id="payback-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Paid back ${person.name}`} />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={save} disabled={pending || tooMuch}>
          {pending ? "Saving…" : "Record payback"}
        </Button>
      </DialogFooter>
    </>
  );
}
