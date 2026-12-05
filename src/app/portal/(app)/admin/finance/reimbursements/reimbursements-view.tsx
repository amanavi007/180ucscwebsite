"use client";

import { useState } from "react";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PersonAvatar } from "@/components/person-avatar";
import { PaybackDialog } from "./payback-dialog";

export interface OwedGroup {
  memberId: string;
  name: string;
  totalCents: number;
  oldestDays: number;
  items: { id: string; description: string; date: string; owedCents: number }[];
  paybacks: { id: string; date: string; amount: number }[];
}

const OLD_DAYS = 14;

export function ReimbursementsView({ groups, embedded = false }: { groups: OwedGroup[]; embedded?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [paying, setPaying] = useState<OwedGroup | null>(null);
  const opened = groups.find((g) => g.memberId === openId) ?? null;
  const totalCents = groups.reduce((s, g) => s + g.totalCents, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        section={embedded}
        title={embedded ? "The club owes members" : "Reimbursements"}
        description={groups.length === 0 ? "Money the club owes members who paid out of pocket." : `The club owes ${formatMoney(totalCents)} to ${groups.length} ${groups.length === 1 ? "person" : "people"}.`}
      />

      {groups.length === 0 ? (
        <p className="rounded-[22px] border bg-card px-6 py-10 text-center text-muted-foreground">Nobody is owed anything.</p>
      ) : (
        <div className="overflow-x-auto rounded-[22px] border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Owed</TableHead>
                <TableHead>Waiting</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => (
                <TableRow key={g.memberId} className="cursor-pointer" onClick={() => setOpenId(g.memberId)}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <PersonAvatar name={g.name} />
                      <button
                        type="button"
                        className="text-left font-semibold outline-none focus-visible:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenId(g.memberId);
                        }}
                      >
                        {g.name}
                      </button>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.items.length}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatMoney(g.totalCents)}</TableCell>
                  <TableCell>
                    <Badge variant={g.oldestDays > OLD_DAYS ? "warn" : "muted"}>
                      {g.oldestDays === 0 ? "Today" : `${g.oldestDays} ${g.oldestDays === 1 ? "day" : "days"}`}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPaying(g);
                      }}
                    >
                      Pay back
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Sheet open={!!opened} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent>
          {opened && (
            <>
              <SheetHeader>
                <SheetTitle>{opened.name}</SheetTitle>
                <SheetDescription>
                  Owed <span className="font-semibold tabular-nums">{formatMoney(opened.totalCents)}</span> across {opened.items.length}{" "}
                  {opened.items.length === 1 ? "expense" : "expenses"}, oldest first.
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
                <ul className="space-y-2">
                  {opened.items.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 rounded-[18px] border bg-card px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold break-words">{i.description || "Expense"}</p>
                        <p className="text-sm text-muted-foreground">{formatDateLong(i.date)}</p>
                      </div>
                      <span className="font-semibold tabular-nums">{formatMoney(i.owedCents)}</span>
                    </li>
                  ))}
                </ul>
                {opened.paybacks.length > 0 && (
                  <section>
                    <h3 className="text-sm font-semibold">Recently paid back</h3>
                    <ul className="mt-1.5 space-y-1 text-sm">
                      {opened.paybacks.map((p) => (
                        <li key={p.id} className="flex justify-between gap-3">
                          <span className="text-muted-foreground">{formatDateLong(p.date)}</span>
                          <span className="tabular-nums">{formatMoney(toCents(p.amount))}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <Button variant="outline" onClick={() => setPaying(opened)}>
                  Pay back {opened.name}
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <PaybackDialog person={paying} onOpenChange={(open) => !open && setPaying(null)} />
    </div>
  );
}
