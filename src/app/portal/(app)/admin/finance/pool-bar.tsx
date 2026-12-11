import Link from "next/link";
import { formatDateLong } from "@/lib/date";
import { formatMoney } from "@/lib/finance/money";
import type { CustodyRecord } from "@/lib/data/finance";
import type { Pool } from "@/lib/finance/types";
import { PoolCustodyActions } from "./handoff-dialog";

export interface PoolSummary {
  pool: Pool;
  title: string;
  /** null = this pool has not been set up yet (no opening balance). */
  balanceCents: number | null;
  /** Days since the real balance was last compared to the tracker; null when the pool isn't set up. */
  daysSinceChecked: number | null;
  custody: CustodyRecord[];
}

/** Two slim cards at the top of the Ledger: what each pool holds, who holds it, and when it was last checked. */
export function PoolBar({ pools, people }: { pools: PoolSummary[]; people: { id: string; name: string }[] }) {
  return (
    <section aria-label="Pools" className="grid gap-3 md:grid-cols-2">
      {pools.map((p) => {
        const holder = p.custody[0] ?? null;
        return (
          <div key={p.pool} className="flex flex-col gap-3 rounded-[22px] border bg-card px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold">{p.title}</h2>
                {p.balanceCents === null ? (
                  <p className="text-sm text-muted-foreground">Not set up yet.</p>
                ) : (
                  <p className="font-heading text-3xl leading-tight font-extrabold tabular-nums">{formatMoney(p.balanceCents)}</p>
                )}
              </div>
              <PoolCustodyActions
                pool={p.pool}
                poolLabel={p.title}
                people={people}
                history={p.custody.map((c) => ({ id: c.id, holder_name: c.holder_name, from_date: c.from_date, note: c.note }))}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {holder ? (
                <>
                  Held by <span className="font-semibold text-foreground">{holder.holder_name}</span> since {formatDateLong(holder.from_date)}
                </>
              ) : (
                "Nobody recorded as holding it yet"
              )}
              {p.daysSinceChecked !== null && (
                <>
                  {" · "}
                  <Link href="/portal/admin/finance/reports" className="font-semibold text-link underline-offset-4 hover:underline">
                    {p.daysSinceChecked === 0 ? "Checked today" : `Checked ${p.daysSinceChecked} ${p.daysSinceChecked === 1 ? "day" : "days"} ago`}
                  </Link>
                </>
              )}
            </p>
          </div>
        );
      })}
    </section>
  );
}
