"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { recordHandoff } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { formatDateLong } from "@/lib/date";
import type { Pool } from "@/lib/finance/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "./simple-select";

export interface HandoffPerson {
  id: string;
  name: string;
}
export interface HandoffRecord {
  id: string;
  holder_name: string;
  from_date: string;
  note: string | null;
}

/** "Record handoff" opens a small form; "History" opens a side panel listing everyone who has held the pool. */
export function PoolCustodyActions({
  pool,
  poolLabel,
  people,
  history,
}: {
  pool: Pool;
  poolLabel: string;
  people: HandoffPerson[];
  history: HandoffRecord[];
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [holder, setHolder] = useState("");
  const [date, setDate] = useState(getOrgTodayDateString());
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await recordHandoff({ pool, holder_id: holder, from_date: date, note });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Handoff recorded.");
      setFormOpen(false);
      setHolder("");
      setNote("");
    });
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
          Record handoff
        </Button>
        {history.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
            History
          </Button>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Who holds the {poolLabel} money?</DialogTitle>
            <DialogDescription>Record it when the money moves to a new person, so there is always a trail.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>New holder</Label>
              <SimpleSelect
                value={holder}
                onChange={setHolder}
                placeholder="Pick a person"
                options={people.map((p) => ({ value: p.id, label: p.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="handoff-date">Since</Label>
              <Input id="handoff-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="handoff-note">Note (optional)</Label>
              <Input id="handoff-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Handed over at the officer transition" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button variant="outline" disabled={!holder || pending} onClick={save}>
              {pending ? "Saving…" : "Save handoff"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Who has held the {poolLabel} money</SheetTitle>
            <SheetDescription>Newest first.</SheetDescription>
          </SheetHeader>
          <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
            {history.map((h) => (
              <li key={h.id} className="rounded-[18px] border bg-card px-4 py-3">
                <p className="font-semibold">{h.holder_name}</p>
                <p className="text-sm text-muted-foreground">Since {formatDateLong(h.from_date)}</p>
                {h.note && <p className="mt-1 text-sm">{h.note}</p>}
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}
