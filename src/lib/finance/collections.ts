import type { EntryInput } from "./validate";
import { toCents } from "./money";
import type { LedgerEntry, Pool } from "./types";

/** One person's row in a collection (member dues, a jacket order). Everyone in a collection owes the same amount. */
export interface CollectionItem {
  id: string;
  collection_id: string;
  /** null for someone with no portal account, such as a new JC. */
  member_id: string | null;
  name: string;
  amount: number;
  status: "owed" | "paid" | "waived";
  /** The income entry created when the row was marked paid. */
  entry_id: string | null;
  waived_reason: string | null;
}

export type CollectionKind = "dues" | "merch" | "other";

/** A paid row only counts while its income entry is live: if someone voids the entry in the ledger, the row is owed again. */
export function effectiveStatus(item: CollectionItem, entries: LedgerEntry[]): "owed" | "paid" | "waived" {
  if (item.status !== "paid") return item.status;
  const entry = item.entry_id ? entries.find((e) => e.id === item.entry_id) : undefined;
  return entry && !entry.voided_at ? "paid" : "owed";
}

export function collectionStats(items: CollectionItem[], entries: LedgerEntry[]) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  let paidCount = 0;
  let owedCount = 0;
  let waivedCount = 0;
  let collectedCents = 0;
  let outstandingCents = 0;
  for (const item of items) {
    const entry = item.entry_id ? byId.get(item.entry_id) : undefined;
    const status = item.status === "paid" ? (entry && !entry.voided_at ? "paid" : "owed") : item.status;
    if (status === "paid") {
      paidCount++;
      collectedCents += toCents(item.amount);
    } else if (status === "owed") {
      owedCount++;
      outstandingCents += toCents(item.amount);
    } else waivedCount++;
  }
  return { paidCount, owedCount, waivedCount, collectedCents, outstandingCents };
}

/** Members first, then people without an account. Blank names and case-insensitive duplicates are dropped. */
export function buildRoster(
  members: { id: string; name: string }[],
  extraNames: string[],
  amount: number,
): { member_id: string | null; name: string; amount: number }[] {
  const seen = new Set<string>();
  const out: { member_id: string | null; name: string; amount: number }[] = [];
  const add = (member_id: string | null, raw: string) => {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push({ member_id, name, amount });
  };
  for (const m of members) add(m.id, m.name);
  for (const n of extraNames) add(null, n);
  return out;
}

const CATEGORY: Record<CollectionKind, string> = { dues: "Dues", merch: "Merch", other: "Other" };

/** The ledger category a payment into this kind of collection gets. */
export const categoryForKind = (kind: CollectionKind): string => CATEGORY[kind];

/** The income entry that records a row being paid. */
export function incomeFieldsFor(
  item: CollectionItem,
  collection: { name: string; kind: CollectionKind },
  paid: { date: string; method: string | null; pool: Pool | null },
): EntryInput {
  return {
    type: "income",
    date: paid.date,
    amount: item.amount,
    pool: paid.pool,
    to_pool: null,
    fronted_by: null,
    counterparty_name: item.name,
    method: paid.method,
    category: CATEGORY[collection.kind],
    description: `${collection.name}: ${item.name}`,
  };
}
