import { FINANCE_CATEGORIES, POOL_LABELS, type LedgerEntry, type PayMethod, type Pool } from "./types";

/** The fields of a ledger entry that can be fixed after the fact. Amount and type cannot: void the entry and enter it again. */
export interface EntryPatch {
  date?: string;
  description?: string;
  counterparty_name?: string | null;
  category?: string | null;
  method?: PayMethod | null;
  pool?: Pool | null;
  /** Who paid, expenses only: a member id (out of pocket), or null when the club paid (send `pool` with it). */
  fronted_by?: string | null;
}

const METHODS = ["venmo", "zelle", "cash", "other"];
const isRealDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const poolLabel = (p: Pool | null) => (p ? POOL_LABELS[p] : "Not sure");

/** Works out what an edit would change on an entry, refusing anything that would break the books. Only differences come back. */
export function planEntryEdit(
  entry: LedgerEntry,
  patch: EntryPatch,
): { ok: true; changes: EntryPatch; summary: string } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false, error }) as const;
  if (entry.voided_at) return fail("A voided entry can't be edited.");

  const changes: EntryPatch = {};
  const notes: string[] = [];

  if (patch.date !== undefined && patch.date !== entry.date) {
    if (!isRealDate(patch.date)) return fail("Pick a valid date.");
    changes.date = patch.date;
    notes.push(`date ${entry.date} → ${patch.date}`);
  }
  if (patch.description !== undefined) {
    const next = patch.description.trim();
    if (next.length > 200) return fail("Keep the description under 200 characters.");
    if (!next && (entry.type === "income" || entry.type === "expense")) return fail("Add a short description.");
    if (next !== entry.description) {
      changes.description = next;
      notes.push("description");
    }
  }
  if (patch.counterparty_name !== undefined) {
    const next = patch.counterparty_name?.trim().slice(0, 120) || null;
    if (next !== (entry.counterparty_name || null)) {
      changes.counterparty_name = next;
      notes.push("name");
    }
  }
  if (patch.category !== undefined) {
    const next = patch.category || null;
    if (next !== null && !(FINANCE_CATEGORIES as readonly string[]).includes(next)) return fail("Pick one of the listed categories.");
    if (next !== (entry.category || null)) {
      changes.category = next;
      notes.push(`category ${entry.category ?? "none"} → ${next ?? "none"}`);
    }
  }
  if (patch.method !== undefined) {
    const next = patch.method || null;
    if (next !== null && !METHODS.includes(next)) return fail("Pick Venmo, Zelle, cash or other.");
    if (next !== (entry.method || null)) {
      changes.method = next;
      notes.push("method");
    }
  }
  const payerChange = patch.fronted_by !== undefined && (patch.fronted_by || null) !== entry.fronted_by;
  if (payerChange) {
    if (entry.type !== "expense") return fail("Only an expense has someone who paid.");
    const next = patch.fronted_by || null;
    changes.fronted_by = next;
    if (next) {
      changes.pool = null;
      notes.push("paid by a member");
    } else {
      const pool = patch.pool ?? "unofficial";
      if (pool !== "unofficial" && pool !== "official") return fail("Pick which pool paid.");
      changes.pool = pool;
      notes.push(`paid by the club (${poolLabel(pool)})`);
    }
  }
  if (!payerChange && patch.pool !== undefined && patch.pool !== entry.pool) {
    if (entry.type === "transfer") return fail("A transfer's pools can't be changed. Void it and enter it again.");
    if (entry.fronted_by) return fail("An out-of-pocket expense gets its pool when it is paid back.");
    if (patch.pool !== null && patch.pool !== "unofficial" && patch.pool !== "official") return fail("Pick a pool.");
    changes.pool = patch.pool;
    notes.push(`pool ${poolLabel(entry.pool)} → ${poolLabel(patch.pool)}`);
  }

  if (notes.length === 0) return fail("Nothing changed.");
  return { ok: true, changes, summary: notes.join(", ") };
}
