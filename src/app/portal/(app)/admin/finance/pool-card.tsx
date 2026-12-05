import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDateLong } from "@/lib/date";
import { formatMoney } from "@/lib/finance/money";
import type { CustodyRecord } from "@/lib/data/finance";
import type { Pool } from "@/lib/finance/types";
import { PoolCustodyActions } from "./handoff-dialog";

export function PoolCard({
  pool,
  title,
  blurb,
  balanceCents,
  owedCents,
  plannedCents,
  unassignedCents,
  unassignedIncomeCents,
  daysSinceChecked,
  custody,
  people,
}: {
  pool: Pool;
  title: string;
  blurb: string;
  /** null = this pool has not been set up yet (no opening balance). */
  balanceCents: number | null;
  /** Owed to members. Shown on Unofficial only, because paybacks default to that pool. */
  owedCents: number | null;
  /** Planned but not yet spent from this pool. */
  plannedCents: number;
  /** Club-paid spending that is still "Not sure". */
  unassignedCents: number;
  /** Money received that is still "Not sure". */
  unassignedIncomeCents: number;
  /** Days since the real balance was last compared to the tracker; null when the pool isn't set up. */
  daysSinceChecked: number | null;
  custody: CustodyRecord[];
  people: { id: string; name: string }[];
}) {
  const holder = custody[0] ?? null;
  return (
    <section aria-label={`${title} pool`} className="flex flex-col gap-4 rounded-[22px] border bg-card p-6">
      <div>
        <h2 className="text-xl">{title}</h2>
        <p className="text-sm text-muted-foreground">{blurb}</p>
      </div>

      {balanceCents === null ? (
        <p className="text-base text-muted-foreground">Not set up yet. It starts once there is a ledger to read the opening balance from.</p>
      ) : (
        <div>
          <p className="font-heading text-5xl leading-none font-extrabold tabular-nums">{formatMoney(balanceCents)}</p>
          {owedCents !== null && owedCents > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              <Link href="/portal/admin/finance/owed#reimbursements" className="font-semibold text-link underline-offset-4 hover:underline">
                Owed to members: {formatMoney(owedCents)}
              </Link>
              <span className="tabular-nums"> · {formatMoney(balanceCents - owedCents)} after paying them back</span>
            </p>
          )}
          {plannedCents > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              <Link href="/portal/admin/finance/ledger#planned" className="font-semibold text-link underline-offset-4 hover:underline">
                Planned: {formatMoney(plannedCents)}
              </Link>
              <span className="tabular-nums"> · {formatMoney(balanceCents - plannedCents - (owedCents ?? 0))} after owed and planned</span>
            </p>
          )}
        </div>
      )}

      {pool === "unofficial" && (unassignedCents > 0 || unassignedIncomeCents > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground">
          <Badge variant="warn">Needs a pool</Badge>
          <span>
            {[unassignedCents > 0 ? `${formatMoney(unassignedCents)} of spending` : null, unassignedIncomeCents > 0 ? `${formatMoney(unassignedIncomeCents)} received` : null]
              .filter(Boolean)
              .join(" and ")}{" "}
            isn&apos;t counted in either balance yet.{" "}
            <Link href="/portal/admin/finance/ledger?filter=needs-pool" className="font-semibold text-link underline-offset-4 hover:underline">
              Pick a pool
            </Link>
          </span>
        </div>
      )}

      <div className="mt-auto space-y-3 border-t pt-4">
        {daysSinceChecked !== null && (
          <p className="text-sm">
            <Link href="/portal/admin/finance/reports" className="font-semibold text-link underline-offset-4 hover:underline">
              {daysSinceChecked === 0 ? "Checked today" : `Last checked ${daysSinceChecked} ${daysSinceChecked === 1 ? "day" : "days"} ago`}
            </Link>
          </p>
        )}
        <p className="text-sm">
          <span className="text-muted-foreground">Held by </span>
          {holder ? (
            <>
              <span className="font-semibold">{holder.holder_name}</span>
              <span className="text-muted-foreground"> since {formatDateLong(holder.from_date)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">nobody recorded yet</span>
          )}
        </p>
        <PoolCustodyActions
          pool={pool}
          poolLabel={title}
          people={people}
          history={custody.map((c) => ({ id: c.id, holder_name: c.holder_name, from_date: c.from_date, note: c.note }))}
        />
      </div>
    </section>
  );
}
