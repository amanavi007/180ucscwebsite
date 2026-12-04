import { toCents } from "./money";
import type { LedgerEntry } from "./types";

export interface QuarterSpan {
  id: string;
  name: string;
  start: string;
  end: string;
}

export type LedgerItem =
  | { kind: "entry"; entry: LedgerEntry }
  | {
      kind: "group";
      /** Stable id for opening the group's side panel. */
      key: string;
      label: string;
      quarterName: string;
      entries: LedgerEntry[];
      totalCents: number;
      firstDate: string;
      lastDate: string;
      /** Distinct names on the entries, in list order. */
      people: string[];
    };

/** The quarter that covers a date, or a calendar term ("Fall 2024") when none of the saved quarters does. */
export function quarterNameFor(date: string, quarters: QuarterSpan[]): string {
  const hit = quarters.find((q) => date >= q.start && date <= q.end);
  if (hit) return hit.name;
  const [y, m] = date.split("-").map(Number);
  const term = m >= 9 ? "Fall" : m >= 7 ? "Summer" : m >= 4 ? "Spring" : "Winter";
  return `${term} ${y}`;
}

/** "Venmo Jacket", "Zelle Jacket" and "Jacket" are the same thing; the payment app is not part of what it was for. */
function normalize(description: string): string {
  return description
    .toLowerCase()
    .replace(/\b(venmo|zelle|cash|paypal)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const GROUPABLE = (e: LedgerEntry) =>
  (e.type === "income" || e.type === "expense") && !e.voided_at && e.fronted_by === null && normalize(e.description) !== "";

/**
 * Folds repeat entries (every jacket payment, say) into one row each, so the ledger doesn't drown in them. Entries
 * group only when they are the same kind of entry, in the same pool, in the same quarter, for the same thing. Order is kept:
 * a group takes the place of its first entry in the input. Voided, out-of-pocket, payback and transfer entries stay single rows.
 */
export function groupEntries(entries: LedgerEntry[], quarters: QuarterSpan[]): LedgerItem[] {
  const buckets = new Map<string, LedgerEntry[]>();
  const keyOf = (e: LedgerEntry) => `${e.type}|${e.pool ?? "none"}|${quarterNameFor(e.date, quarters)}|${normalize(e.description)}`;
  for (const e of entries) {
    if (!GROUPABLE(e)) continue;
    const key = keyOf(e);
    buckets.set(key, [...(buckets.get(key) ?? []), e]);
  }

  const items: LedgerItem[] = [];
  const emitted = new Set<string>();
  for (const e of entries) {
    const bucket = GROUPABLE(e) ? buckets.get(keyOf(e)) : undefined;
    if (!bucket || bucket.length < 2) {
      items.push({ kind: "entry", entry: e });
      continue;
    }
    const key = keyOf(e);
    if (emitted.has(key)) continue;
    emitted.add(key);
    const text = normalize(e.description);
    const dates = bucket.map((x) => x.date).sort();
    items.push({
      kind: "group",
      key,
      label: text.charAt(0).toUpperCase() + text.slice(1),
      quarterName: quarterNameFor(e.date, quarters),
      entries: bucket,
      totalCents: bucket.reduce((sum, x) => sum + toCents(x.amount), 0),
      firstDate: dates[0],
      lastDate: dates[dates.length - 1],
      people: [...new Set(bucket.map((x) => x.counterparty_name).filter((n): n is string => !!n))],
    });
  }
  return items;
}
