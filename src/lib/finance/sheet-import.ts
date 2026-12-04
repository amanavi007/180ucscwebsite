import { parseCsvText } from "@/lib/csv-parse";
import { guessCategory } from "./categorize";
import { fromCents, parseMoney } from "./money";
import type { PayMethod } from "./types";

/** One row of the old "Venmo Payment Tracker" sheet: Date, To/From, Amount, Details, Ending (ignored: it was typed by hand). */
export interface SheetRow {
  rawDate: string;
  who: string;
  cents: number | null;
  details: string;
}

export interface ImportDraft {
  date: string;
  type: "income" | "expense";
  amount: number;
  counterparty_name: string | null;
  description: string;
  method: Extract<PayMethod, "venmo" | "zelle"> | null;
  category: string;
}

export function parseSheet(csvText: string): SheetRow[] {
  const [, ...body] = parseCsvText(csvText);
  return (body ?? []).map((r) => ({
    rawDate: (r[0] ?? "").trim(),
    who: (r[1] ?? "").trim(),
    cents: parseMoney(r[2] ?? ""),
    details: (r[3] ?? "").trim(),
  }));
}

function monthDay(raw: string): { m: number; d: number } | null {
  const hit = /^(\d{1,2})\/(\d{1,2})$/.exec(raw);
  if (!hit) return null;
  const m = Number(hit[1]);
  const d = Number(hit[2]);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { m, d } : null;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * The sheet has no years. Rows run oldest to newest, so work backward from the last dated row (in `lastRowYear`) and
 * step a year back each time an earlier row's date is later in the calendar than the row after it.
 * "N/A" rows take the first dated row's date; rows with no usable date are null.
 */
export function inferYears(rows: SheetRow[], lastRowYear: number): (string | null)[] {
  const out: (string | null)[] = rows.map(() => null);
  let year = lastRowYear;
  let later: { m: number; d: number } | null = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const md = monthDay(rows[i].rawDate);
    if (!md) continue;
    if (later && (md.m > later.m || (md.m === later.m && md.d > later.d))) year -= 1;
    out[i] = iso(year, md.m, md.d);
    later = md;
  }
  const first = out.find((d) => d !== null) ?? null;
  rows.forEach((r, i) => {
    if (r.rawDate.toUpperCase() === "N/A") out[i] = first;
  });
  return out;
}

/** Rows with an amount and a date become drafts (positive = income, negative = club-paid expense). Everything else is listed in `skipped` with why. */
export function toDrafts(
  rows: SheetRow[],
  dates: (string | null)[],
): { drafts: ImportDraft[]; skipped: { row: number; reason: string }[] } {
  const drafts: ImportDraft[] = [];
  const skipped: { row: number; reason: string }[] = [];
  rows.forEach((r, i) => {
    const row = i + 2; // 1-based, after the header
    if (r.cents === null || r.cents === 0) {
      skipped.push({ row, reason: r.details ? `No amount: ${r.details}` : "Blank row (no entry, only a balance)" });
      return;
    }
    const date = dates[i];
    if (!date) {
      skipped.push({ row, reason: `No usable date: ${r.details || r.who}` });
      return;
    }
    const method = /venmo/i.test(r.details) ? "venmo" : /zelle/i.test(r.details) ? "zelle" : null;
    drafts.push({
      date,
      type: r.cents > 0 ? "income" : "expense",
      amount: fromCents(Math.abs(r.cents)),
      counterparty_name: r.who || null,
      description: r.details || r.who,
      method,
      category: guessCategory(`${r.details} ${r.who}`) ?? "Other",
    });
  });
  return { drafts, skipped };
}
