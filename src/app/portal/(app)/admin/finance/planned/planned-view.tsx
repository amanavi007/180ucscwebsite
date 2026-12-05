"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { dropPlanned } from "@/actions/finance";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { canConvert, plannedTotalCents, type PlannedItem } from "@/lib/finance/planned";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilterChip } from "@/components/filter-chip";
import { PageHeader } from "@/components/page-header";
import { useConfirm } from "@/components/confirm-dialog";
import { PoolChip } from "../pool-chip";
import { PlannedDialog } from "./planned-dialog";

const STATUS = { planned: ["info", "Planned"], done: ["ok", "Done"], dropped: ["muted", "Dropped"] } as const;

export function PlannedView({
  planned,
  projects,
  allProjects,
  embedded = false,
}: {
  embedded?: boolean;
  planned: PlannedItem[];
  projects: { id: string; name: string }[];
  allProjects: { id: string; name: string }[];
}) {
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, dialog] = useConfirm();
  const [pending, startTransition] = useTransition();

  const rows = planned.filter((p) => showAll || p.status === "planned");
  const opened = planned.find((p) => p.id === openId) ?? null;
  const projectName = (id: string | null) => allProjects.find((p) => p.id === id)?.name ?? null;
  const unofficialTotal = plannedTotalCents(planned, "unofficial");
  const officialTotal = plannedTotalCents(planned, "official");

  async function drop(item: PlannedItem) {
    const ok = await confirm({
      title: `Drop "${item.description}"?`,
      description: "It stays in the list as Dropped and stops counting toward planned spending.",
      confirmLabel: "Drop the plan",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await dropPlanned(item.id);
      if (result.error) toast.error(result.error);
      else {
        toast.success("Plan dropped.");
        setOpenId(null);
      }
    });
  }

  return (
    <div className="space-y-6">
      {dialog}
      <PageHeader
        section={embedded}
        title={embedded ? "Planned expenses" : "Planned"}
        description={
          unofficialTotal + officialTotal > 0
            ? `${formatMoney(unofficialTotal)} planned from Unofficial${officialTotal > 0 ? `, ${formatMoney(officialTotal)} from Official` : ""}. None of it has been spent.`
            : "Tentative costs you expect, so you can see what is coming."
        }
        actions={<Button variant={embedded ? "outline" : "default"} onClick={() => setAdding(true)}>Add plan</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterChip selected={!showAll} onClick={() => setShowAll(false)}>
          Still planned
        </FilterChip>
        <FilterChip selected={showAll} onClick={() => setShowAll(true)}>
          Everything
        </FilterChip>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[22px] border bg-card px-6 py-10 text-center text-muted-foreground">
          {planned.length === 0 ? "Nothing planned yet. Add a plan for something you expect to buy." : "Nothing still planned."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[22px] border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>What</TableHead>
                <TableHead>Around</TableHead>
                <TableHead>Pool</TableHead>
                <TableHead className="text-right">Estimate</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => {
                const [variant, label] = STATUS[p.status];
                return (
                  <TableRow key={p.id} data-state={openId === p.id ? "selected" : undefined} className="cursor-pointer" onClick={() => setOpenId(p.id)}>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left font-semibold outline-none focus-visible:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenId(p.id);
                        }}
                      >
                        {p.description}
                      </button>
                      {projectName(p.project_id) && <p className="text-xs text-muted-foreground">{projectName(p.project_id)}</p>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{p.target_date ? formatDateLong(p.target_date) : "No date"}</TableCell>
                    <TableCell>
                      <PoolChip pool={p.pool} />
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatMoney(toCents(p.amount))}</TableCell>
                    <TableCell>
                      <Badge variant={variant}>{label}</Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Sheet open={!!opened} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent>
          {opened && (
            <>
              <SheetHeader>
                <SheetTitle>{opened.description}</SheetTitle>
                <SheetDescription className="flex items-center gap-2">
                  <span className="tabular-nums">{formatMoney(toCents(opened.amount))} estimated</span>
                  <Badge variant={STATUS[opened.status][0]}>{STATUS[opened.status][1]}</Badge>
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
                <dl className="text-sm">
                  <div className="flex justify-between gap-4 border-b py-2.5">
                    <dt className="text-muted-foreground">Around</dt>
                    <dd className="font-semibold">{opened.target_date ? formatDateLong(opened.target_date) : "No date"}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-muted-foreground">Pool</dt>
                    <dd>
                      <PoolChip pool={opened.pool} />
                    </dd>
                  </div>
                </dl>
                {canConvert(opened) ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" nativeButton={false} render={<Link href={`/portal/admin/finance/ledger?new=1&plan=${opened.id}`}>Turn into an expense</Link>} />
                    <Button variant="destructive" disabled={pending} onClick={() => drop(opened)}>
                      Drop this plan
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{opened.status === "done" ? "This became a real expense in the ledger." : "This plan was dropped."}</p>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <PlannedDialog open={adding} onOpenChange={setAdding} projects={projects} />
    </div>
  );
}
