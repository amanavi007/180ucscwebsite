"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { setEntryProject } from "@/actions/finance";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import type { LedgerEntry } from "@/lib/finance/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListSearch } from "@/components/list-search";

/** Picks money already in the ledger that belongs to a project (every cost of running a client's work, say) and files it there in one go. */
export function ProjectEntriesDialog({
  open,
  onOpenChange,
  project,
  entries,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: { id: string; name: string } | null;
  entries: LedgerEntry[];
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const loose = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries
      .filter((e) => !e.voided_at && !e.project_id && (e.type === "income" || e.type === "expense"))
      .filter((e) => !needle || `${e.description} ${e.counterparty_name ?? ""} ${e.category ?? ""}`.toLowerCase().includes(needle));
  }, [entries, q]);

  function reset() {
    setPicked(new Set());
    setQ("");
    setError(null);
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save() {
    if (!project) return;
    startTransition(async () => {
      const result = await setEntryProject([...picked], project.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(`Added ${result.changed} to ${project.name}.`);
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
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add entries to {project?.name}</DialogTitle>
          <DialogDescription>Tick the money that belongs to it. Only entries not in a project yet are listed. Balances don&apos;t change.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <ListSearch value={q} onChange={setQ} placeholder="Search entries" />
          {loose.length === 0 ? (
            <p className="rounded-[18px] border px-4 py-6 text-center text-sm text-muted-foreground">Nothing left to add.</p>
          ) : (
            <div className="max-h-[50dvh] overflow-y-auto rounded-[18px] border">
              <ul className="divide-y">
                {loose.map((e) => (
                  <li key={e.id}>
                    <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm">
                      <Checkbox className="mt-1" checked={picked.has(e.id)} onCheckedChange={() => toggle(e.id)} aria-label={`Add ${e.description}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold break-words">{e.description}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDateLong(e.date)}
                          {e.counterparty_name ? ` · ${e.counterparty_name}` : ""}
                        </span>
                      </span>
                      <span className="font-semibold whitespace-nowrap tabular-nums">
                        {e.type === "income" ? "+" : "−"}
                        {formatMoney(toCents(e.amount))}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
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
          <Button variant="outline" onClick={save} disabled={picked.size === 0 || pending}>
            {pending ? "Adding…" : `Add ${picked.size || ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
