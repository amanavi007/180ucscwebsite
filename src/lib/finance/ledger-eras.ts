import { quarterNameFor, type LedgerItem, type QuarterSpan } from "./ledger-group";
import { toCents } from "./money";

export interface OlderQuarter {
  name: string;
  items: LedgerItem[];
  /** Entries (not rows) in the quarter. */
  count: number;
  /** Money in minus money out for the quarter, in cents. Transfers and voided entries are ignored. */
  netCents: number;
}

/**
 * Keeps this quarter's rows up front and folds everything dated before it into one collapsed section per older
 * quarter, newest first. With no current quarter nothing is folded. Row order inside each part is kept.
 */
export function splitByQuarter(items: LedgerItem[], quarters: QuarterSpan[], currentStart: string | null): { current: LedgerItem[]; older: OlderQuarter[] } {
  if (!currentStart) return { current: items, older: [] };
  const current: LedgerItem[] = [];
  const buckets = new Map<string, OlderQuarter>();
  for (const item of items) {
    const entries = item.kind === "entry" ? [item.entry] : item.entries;
    const date = entries[0].date;
    if (date >= currentStart) {
      current.push(item);
      continue;
    }
    const name = quarterNameFor(date, quarters);
    const b = buckets.get(name) ?? { name, items: [], count: 0, netCents: 0 };
    b.items.push(item);
    for (const e of entries) {
      b.count += 1;
      if (e.voided_at) continue;
      if (e.type === "income") b.netCents += toCents(e.amount);
      else if (e.type === "expense") b.netCents -= toCents(e.amount);
    }
    buckets.set(name, b);
  }
  const older = [...buckets.values()].sort((a, b) => latest(b).localeCompare(latest(a)));
  return { current, older };
}

function latest(q: OlderQuarter): string {
  return q.items.reduce((max, i) => {
    const d = (i.kind === "entry" ? i.entry : i.entries[0]).date;
    return d > max ? d : max;
  }, "");
}
