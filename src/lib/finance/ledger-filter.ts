import type { LedgerEntry } from "./types";

export interface LedgerFilters {
  /** "all", "unofficial", "official", or "needs-pool". */
  pool: string;
  /** "all" or an entry type. */
  type: string;
  q: string;
  showVoided: boolean;
  /** "all" (or left out), "none" for entries in no project, or a project id. */
  project?: string;
}

/** Club-paid spending or income that was recorded as "Not sure" and still has no pool. */
export function isNeedsPool(e: LedgerEntry): boolean {
  return !e.voided_at && e.pool === null && e.fronted_by === null && e.type !== "transfer";
}

export function filterEntries(entries: LedgerEntry[], f: LedgerFilters): LedgerEntry[] {
  const q = f.q.trim().toLowerCase();
  return entries.filter((e) => {
    if (e.voided_at && !f.showVoided) return false;
    if (f.type !== "all" && e.type !== f.type) return false;
    if (f.project && f.project !== "all" && (f.project === "none" ? e.project_id : e.project_id !== f.project)) return false;
    if (f.pool === "needs-pool") {
      if (!isNeedsPool(e)) return false;
    } else if (f.pool !== "all" && e.pool !== f.pool && e.to_pool !== f.pool) {
      return false;
    }
    if (q && !`${e.description} ${e.counterparty_name ?? ""} ${e.category ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
