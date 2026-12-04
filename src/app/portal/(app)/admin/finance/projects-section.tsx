"use client";

import { useState } from "react";
import { formatDateLong } from "@/lib/date";
import { formatMoney, toCents } from "@/lib/finance/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ProjectDialog } from "./project-dialog";

export interface ProjectRow {
  id: string;
  name: string;
  kind: "fundraiser" | "event" | "client" | "other";
  event_date: string | null;
  revenueCents: number;
  costCents: number;
  profitCents: number;
  entries: { id: string; date: string; description: string; type: string; amount: number }[];
}

const KIND_LABELS = { client: "Client", fundraiser: "Fundraiser", event: "Event", other: "Other" } as const;
const TYPE_LABELS: Record<string, string> = { income: "Received", expense: "Spent" };

export function ProjectsSection({ projects }: { projects: ProjectRow[] }) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = projects.find((p) => p.id === openId) ?? null;

  return (
    <section aria-labelledby="projects-heading" className="space-y-4 rounded-[22px] border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="projects-heading" className="text-xl">
            Projects
          </h2>
          <p className="text-sm text-muted-foreground">Clients, fundraisers and events: what came in, what it cost, what is left. Open the Ledger to see one project&apos;s entries together.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          New project
        </Button>
      </div>

      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">None yet. Add one, then tag entries with it when you log them.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setOpenId(p.id)}
                className="w-full rounded-[18px] border bg-background px-4 py-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold break-words">{p.name}</span>
                  <Badge variant="muted">{KIND_LABELS[p.kind]}</Badge>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Earned</dt>
                    <dd className="text-sm font-semibold tabular-nums">{formatMoney(p.revenueCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Cost</dt>
                    <dd className="text-sm font-semibold tabular-nums">{formatMoney(p.costCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Profit</dt>
                    <dd className="text-sm font-semibold tabular-nums">
                      <Badge variant={p.profitCents >= 0 ? "ok" : "bad"}>{formatMoney(p.profitCents)}</Badge>
                    </dd>
                  </div>
                </dl>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!opened} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent>
          {opened && (
            <>
              <SheetHeader>
                <SheetTitle>{opened.name}</SheetTitle>
                <SheetDescription>
                  {KIND_LABELS[opened.kind]}
                  {opened.event_date ? ` · ${formatDateLong(opened.event_date)}` : ""} · Profit{" "}
                  <span className="font-semibold tabular-nums">{formatMoney(opened.profitCents)}</span>
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                {opened.entries.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No entries yet. Pick this fundraiser when you add an entry.</p>
                ) : (
                  <ul className="space-y-2">
                    {opened.entries.map((e) => (
                      <li key={e.id} className="flex items-start justify-between gap-3 rounded-[18px] border bg-card px-4 py-3">
                        <div className="min-w-0">
                          <p className="font-semibold break-words">{e.description || TYPE_LABELS[e.type]}</p>
                          <p className="text-sm text-muted-foreground">
                            {formatDateLong(e.date)} · {TYPE_LABELS[e.type] ?? e.type}
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {e.type === "income" ? "+" : "−"}
                          {formatMoney(toCents(e.amount))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ProjectDialog open={adding} onOpenChange={setAdding} />
    </section>
  );
}
