import type { Metadata } from "next";
import { getQuarters } from "@/lib/data/quarters";
import { currentHolder, getFinanceSnapshot } from "@/lib/data/finance";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { collectionStats, effectiveStatus } from "@/lib/finance/collections";
import { CollectionsView, type CollectionCard } from "./collections-view";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const [{ quarter }, quarters, snap] = await Promise.all([searchParams, getQuarters(), getFinanceSnapshot()]);
  const quarterId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));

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
    <CollectionsView
      cards={cards}
      members={snap.people.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name }))}
      quarterId={quarterId}
      holderName={currentHolder(snap.custody, "unofficial")?.holder_name ?? null}
    />
  );
}
