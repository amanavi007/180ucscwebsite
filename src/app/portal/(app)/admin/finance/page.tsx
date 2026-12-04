import type { Metadata } from "next";
import Link from "next/link";
import { getFinanceSnapshot } from "@/lib/data/finance";
import { computePoolBalance, computeUnassignedSpend } from "@/lib/finance/balances";
import { computeOwed } from "@/lib/finance/owed";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { PoolCard } from "./pool-card";

export const metadata: Metadata = { title: "Finance" };

export default async function FinanceOverviewPage() {
  const { configs, entries, allocations, custody, people } = await getFinanceSnapshot();

  const unofficialConfig = configs.find((c) => c.pool === "unofficial");
  const officialConfig = configs.find((c) => c.pool === "official");
  const unassigned = computeUnassignedSpend(entries, unofficialConfig?.counts_from ?? "1970-01-01");

  let owedCents = 0;
  for (const list of computeOwed(entries, allocations).values()) {
    owedCents += list.reduce((sum, o) => sum + o.owedCents, 0);
  }

  const active = people.filter((p) => !p.archived);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance"
        description="Where the club's money is, and who is owed."
        actions={
          <Button nativeButton={false} render={<Link href="/portal/admin/finance/ledger?new=1">Add entry</Link>} />
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <PoolCard
          pool="unofficial"
          title="Unofficial"
          blurb="Venmo and Zelle money held by an officer."
          balanceCents={unofficialConfig ? computePoolBalance("unofficial", unofficialConfig, entries) : null}
          owedCents={owedCents}
          unassignedCents={unassigned}
          custody={custody.filter((c) => c.pool === "unofficial")}
          people={active}
        />
        <PoolCard
          pool="official"
          title="Official (SOMeCA)"
          blurb="The club account held by the school."
          balanceCents={officialConfig ? computePoolBalance("official", officialConfig, entries) : null}
          owedCents={null}
          unassignedCents={0}
          custody={custody.filter((c) => c.pool === "official")}
          people={active}
        />
      </div>
    </div>
  );
}
