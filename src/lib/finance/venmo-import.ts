import { parseCsvText } from "@/lib/csv-parse";
import { guessCategory } from "./categorize";
import { effectiveStatus, type CollectionItem } from "./collections";
import { fromCents, parseMoney, toCents } from "./money";
import type { ImportDraft } from "./sheet-import";
import type { LedgerEntry } from "./types";

/** One transaction row of a Venmo account statement (Statements > Download CSV on venmo.com). */
export interface VenmoRow {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: string;
  status: string;
  note: string;
  from: string;
  to: string;
  /** Signed: positive = money came in. null when unreadable. */
  cents: number | null;
}

/** A Venmo payment ready to become a ledger entry. `external_id` is "venmo:<id>" so importing it twice is impossible. */
export interface VenmoDraft extends ImportDraft {
  external_id: string;
}

export const venmoExternalId = (id: string) => `venmo:${id}`;

/**
 * Venmo statements start with a few title lines, then a header row, then one row per transaction, then a disclaimer.
 * Columns are found by header name, so a reordered or extended export still works.
 */
export function parseVenmoStatement(csvText: string): { rows: VenmoRow[]; error?: string } {
  const table = parseCsvText(csvText);
  const headerAt = table.findIndex((r) => r.some((c) => c.trim() === "Datetime") && r.some((c) => c.trim().startsWith("Amount (total)")));
  if (headerAt === -1) return { rows: [], error: "That doesn't look like a Venmo statement. Download it from venmo.com > Statements > CSV." };
  const header = table[headerAt].map((c) => c.trim());
  const col = (name: string) => header.findIndex((h) => h === name || h.startsWith(name));
  const [iId, iDate, iType, iStatus, iNote, iFrom, iTo, iAmount] = ["ID", "Datetime", "Type", "Status", "Note", "From", "To", "Amount (total)"].map(col);
  if ([iId, iDate, iAmount].some((i) => i === -1)) return { rows: [], error: "That Venmo file is missing its ID, date or amount column." };

  const cell = (r: string[], i: number) => (i === -1 ? "" : (r[i] ?? "").trim());
  const rows: VenmoRow[] = [];
  for (const r of table.slice(headerAt + 1)) {
    const id = cell(r, iId);
    const date = cell(r, iDate).slice(0, 10);
    // The balance line above the rows and the disclaimer below them have no transaction id.
    if (!/^\d{6,}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    rows.push({
      id,
      date,
      type: cell(r, iType),
      status: cell(r, iStatus),
      note: cell(r, iNote),
      from: cell(r, iFrom),
      to: cell(r, iTo),
      cents: parseMoney(cell(r, iAmount)),
    });
  }
  return { rows };
}

export interface VenmoSkip {
  id: string;
  date: string;
  label: string;
  reason: string;
}

/** Completed payments, charges and merchant purchases become drafts. Everything else is listed with why it was left out. */
export function toVenmoDrafts(rows: VenmoRow[], alreadyImported: ReadonlySet<string>): { drafts: VenmoDraft[]; skipped: VenmoSkip[] } {
  const drafts: VenmoDraft[] = [];
  const skipped: VenmoSkip[] = [];
  for (const r of rows) {
    const skip = (reason: string) =>
      skipped.push({ id: r.id, date: r.date, label: r.note || r.from || r.to || r.type, reason });
    if (alreadyImported.has(venmoExternalId(r.id))) {
      skip("Already imported");
      continue;
    }
    if (r.status && r.status.toLowerCase() !== "complete") {
      skip(`${r.status}, not completed`);
      continue;
    }
    if (/transfer|withdraw|deposit|add money/i.test(r.type)) {
      skip("Moved to or from a bank. Nothing changed hands; log it by hand if it matters.");
      continue;
    }
    if (r.cents === null || r.cents === 0) {
      skip("No amount");
      continue;
    }
    const incoming = r.cents > 0;
    const counterparty = (incoming ? r.from : r.to) || null;
    drafts.push({
      external_id: venmoExternalId(r.id),
      date: r.date,
      type: incoming ? "income" : "expense",
      amount: fromCents(Math.abs(r.cents)),
      counterparty_name: counterparty,
      description: r.note || counterparty || "Venmo payment",
      method: "venmo",
      category: guessCategory(`${r.note} ${counterparty ?? ""}`) ?? "Other",
    });
  }
  return { drafts, skipped };
}

const DAY_MS = 86_400_000;
const dayNum = (s: string) => new Date(`${s}T00:00:00Z`).getTime() / DAY_MS;

/**
 * Draft external ids that probably duplicate something already typed in by hand: same direction and amount,
 * within three days. They are shown unticked so the same payment isn't counted twice.
 */
export function findPossibleDuplicates(drafts: VenmoDraft[], entries: LedgerEntry[], days = 3): Set<string> {
  const out = new Set<string>();
  const live = entries.filter((e) => !e.voided_at && (e.type === "income" || e.type === "expense") && !e.fronted_by);
  for (const d of drafts) {
    const cents = toCents(d.amount);
    const hit = live.some((e) => e.type === d.type && toCents(e.amount) === cents && Math.abs(dayNum(e.date) - dayNum(d.date)) <= days);
    if (hit) out.add(d.external_id);
  }
  return out;
}

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export interface DuesMatch {
  itemId: string;
  collectionId: string;
  /** "Fall dues: Priya Shah", for the preview. */
  label: string;
}

/**
 * Incoming payments that line up with exactly one unpaid row in an open collection: same name (ignoring case and
 * punctuation) and same amount. Anything ambiguous is left alone. Each row is claimed by at most one payment.
 */
export function matchDues(
  drafts: VenmoDraft[],
  collections: { id: string; name: string; closed: boolean }[],
  items: CollectionItem[],
  entries: LedgerEntry[],
): Map<string, DuesMatch> {
  const open = new Map(collections.filter((c) => !c.closed).map((c) => [c.id, c]));
  const owed = items.filter((i) => open.has(i.collection_id) && effectiveStatus(i, entries) === "owed");
  const out = new Map<string, DuesMatch>();
  const claimed = new Set<string>();
  for (const d of drafts) {
    if (d.type !== "income" || !d.counterparty_name) continue;
    const name = normName(d.counterparty_name);
    const hits = owed.filter((i) => normName(i.name) === name && toCents(i.amount) === toCents(d.amount));
    if (hits.length !== 1 || claimed.has(hits[0].id)) continue;
    claimed.add(hits[0].id);
    out.set(d.external_id, { itemId: hits[0].id, collectionId: hits[0].collection_id, label: `${open.get(hits[0].collection_id)!.name}: ${hits[0].name}` });
  }
  return out;
}
