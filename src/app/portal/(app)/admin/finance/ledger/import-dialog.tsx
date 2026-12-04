"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { importEntries } from "@/actions/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { formatMoney } from "@/lib/finance/money";
import { inferYears, parseSheet, toDrafts, type SheetRow } from "@/lib/finance/sheet-import";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** One-time import of the old Venmo spreadsheet. Its dates have no year, so you confirm them here before anything is saved. */
export function ImportDialog({
  open,
  onOpenChange,
  countsFrom,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Entries dated on or after this change the Unofficial balance; earlier ones are history. */
  countsFrom: string | null;
}) {
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [year, setYear] = useState(getOrgTodayDateString().slice(0, 4));
  const [dates, setDates] = useState<string[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function guess(next: SheetRow[], lastYear: string) {
    const y = Number(lastYear);
    return inferYears(next, Number.isInteger(y) ? y : new Date().getFullYear()).map((d) => d ?? "");
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseSheet(await file.text());
    setFileName(file.name);
    setRows(parsed);
    setDates(guess(parsed, year));
    setError(parsed.length === 0 ? "That file has no rows. Export the sheet as CSV and try again." : null);
  }

  const { drafts, skipped } = useMemo(
    () =>
      toDrafts(
        rows,
        dates.map((d) => (ISO.test(d) ? d : null)),
      ),
    [rows, dates],
  );
  const affectsBalance = countsFrom ? drafts.filter((d) => d.date >= countsFrom).length : 0;

  function save() {
    startTransition(async () => {
      const result = await importEntries(drafts);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(`Imported ${result.imported} entries.`);
      setRows([]);
      setDates([]);
      setFileName(null);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import the old spreadsheet</DialogTitle>
          <DialogDescription>
            Export the sheet as CSV. Imported rows are history: they show up in the ledger and reports, but the Unofficial balance still starts from its opening amount.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="import-file">CSV file</Label>
              <Input id="import-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="import-year">Year of the last row</Label>
              <Input
                id="import-year"
                inputMode="numeric"
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  setDates(guess(rows, e.target.value));
                }}
              />
              <p className="text-xs text-muted-foreground">The sheet has no years, so I count back from this one. Fix any date below.</p>
            </div>
          </div>

          {rows.length > 0 && (
            <>
              <p className="text-sm font-semibold">
                {drafts.length} {drafts.length === 1 ? "entry" : "entries"} ready from {fileName}
              </p>
              <div className="overflow-hidden rounded-[18px] border">
                <ul className="max-h-72 divide-y overflow-y-auto">
                  {rows.map((r, i) =>
                    r.cents === null || r.cents === 0 ? null : (
                      <li key={i} className="grid grid-cols-[8.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-sm">
                        <Input
                          aria-label={`Date for row ${i + 2}`}
                          value={dates[i] ?? ""}
                          placeholder="YYYY-MM-DD"
                          aria-invalid={!ISO.test(dates[i] ?? "")}
                          onChange={(e) => setDates((prev) => prev.map((d, j) => (j === i ? e.target.value : d)))}
                        />
                        <span className="min-w-0 break-words">
                          {r.details || r.who}
                          {r.who && r.details ? <span className="text-muted-foreground"> · {r.who}</span> : null}
                        </span>
                        <span className="font-semibold tabular-nums">{formatMoney(r.cents)}</span>
                      </li>
                    ),
                  )}
                </ul>
              </div>

              {skipped.length > 0 && (
                <section>
                  <h3 className="text-sm font-semibold">Skipped, {skipped.length}</h3>
                  <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">
                    {skipped.map((s) => (
                      <li key={s.row}>
                        Row {s.row}: {s.reason}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {affectsBalance > 0 && (
                <p role="alert" className="rounded-xl bg-status-warn px-4 py-3 text-sm text-status-warn-foreground">
                  {affectsBalance} of these are dated on or after {countsFrom}, so they would change the Unofficial balance. Check the year above.
                </p>
              )}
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
          <Button variant="outline" onClick={save} disabled={drafts.length === 0 || pending}>
            {pending ? "Importing…" : `Import ${drafts.length || ""} entries`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
