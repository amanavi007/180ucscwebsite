"use client";

import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import type { LedgerItem } from "@/lib/finance/ledger-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";

type Group = Extract<LedgerItem, { kind: "group" }>;

const METHOD_LABELS: Record<string, string> = { venmo: "Venmo", zelle: "Zelle", cash: "Cash", other: "Other" };

/** The individual payments inside one ledger group. Picking one opens that entry's own panel. */
export function GroupPanel({ group, onClose, onPick }: { group: Group | null; onClose: () => void; onPick: (entryId: string) => void }) {
  const sign = group?.entries[0]?.type === "income" ? "+" : "−";
  return (
    <Sheet open={!!group} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:max-w-md">
        {group && (
          <>
            <SheetHeader>
              <SheetTitle>
                {group.label} · {group.quarterName}
              </SheetTitle>
              <SheetDescription>
                {group.entries.length} entries, {formatDateLong(group.firstDate)}
                {group.lastDate !== group.firstDate ? ` to ${formatDateLong(group.lastDate)}` : ""}. Total {sign}
                {formatMoney(group.totalCents)}.
              </SheetDescription>
            </SheetHeader>
            <ul className="min-h-0 flex-1 divide-y overflow-y-auto border-t">
              {[...group.entries]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => onPick(e.id)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold break-words">{e.counterparty_name ?? e.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateLong(e.date)}
                          {e.method ? ` · ${METHOD_LABELS[e.method]}` : ""}
                        </p>
                      </div>
                      {e.category && <Badge variant="muted">{e.category}</Badge>}
                      <span className="font-semibold tabular-nums">
                        {sign}
                        {formatMoney(toCents(e.amount))}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
