import type { Metadata } from "next";
import { getQuarters } from "@/lib/data/quarters";
import { currentHolder, getFinanceSnapshot } from "@/lib/data/finance";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { getOrgTodayDateString, parseLocalDate } from "@/lib/date";
import { computeOwed } from "@/lib/finance/owed";
import { collectionStats, effectiveStatus } from "@/lib/finance/collections";
import { PageHeader } from "@/components/page-header";
import { ReimbursementsView, type OwedGroup } from "../reimbursements/reimbursements-view";
import { CollectionsView, type CollectionCard } from "../collections/collections-view";

export const metadata: Metadata = { title: "Owed" };

const DAY_MS = 86_400_000;

/** Who owes whom, in one place: what the club owes members, and what members owe the club. */
export default async function OwedPage({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const [{ quarter }, quarters, snap] = await Promise.all([searchParams, getQuarters(), getFinanceSnapshot()]);
  const quarterId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));
  const { entries, allocations, people } = snap;
  const names = new Map(people.map((p) => [p.id, p.name]));
  const today = parseLocalDate(getOrgTodayDateString()).getTime();

  const groups: OwedGroup[] = [...computeOwed(entries, allocations).entries()]
    .map(([memberId, list]) => ({
      memberId,
      name: names.get(memberId) ?? "Unknown",
      totalCents: list.reduce((s, o) => s + o.owedCents, 0),
      oldestDays: Math.max(0, Math.round((today - parseLocalDate(list[0].expense.date).getTime()) / DAY_MS)),
      items: list.map((o) => ({ id: o.expense.id, description: o.expense.description, date: o.expense.date, owedCents: o.owedCents })),
      paybacks: entries
        .filter((e) => e.type === "payback" && !e.voided_at && e.counterparty_member_id === memberId)
        .slice(0, 5)
        .map((e) => ({ id: e.id, date: e.date, amount: e.amount })),
    }))
    .sort((a, b) => b.oldestDays - a.oldestDays || a.name.localeCompare(b.name));

  // A collection with no quarter shows in every quarter; one with a quarter shows only there.
  const cards: CollectionCard[] = snap.collections
    .filter((c) => !c.quarter_id || c.quarter_id === quarterId)
    .map((c) => {
      const items = snap.collectionItems.filter((i) => i.collection_id === c.id);
      return {
        id: c.id,
        name: c.name,
        kind: c.kind,
        amount: c.amount,
        closed: c.closed,
        stats: collectionStats(items, snap.entries),
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          member_id: i.member_id,
          amount: i.amount,
          status: effectiveStatus(i, snap.entries),
          waived_reason: i.waived_reason,
        })),
      };
    });

  return (
    <div className="space-y-10">
      <PageHeader title="Owed" description="Who owes whom: reimbursements the club owes members, and dues and orders members owe the club." />
      <section id="reimbursements" aria-label="The club owes members" className="scroll-mt-6">
        <ReimbursementsView groups={groups} embedded />
      </section>
      <section id="collections" aria-label="Members owe the club" className="scroll-mt-6">
        <CollectionsView
          embedded
          cards={cards}
          members={snap.people.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name }))}
          quarterId={quarterId}
          holderName={currentHolder(snap.custody, "unofficial")?.holder_name ?? null}
        />
      </section>
    </div>
  );
}
