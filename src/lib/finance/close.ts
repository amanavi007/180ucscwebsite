/** One line of the quarter-close checklist, as the database's finance_close_checklist() returns it. */
export interface ChecklistItem {
  key: string;
  label: string;
  /** A blocking item has to be fixed before the quarter can close; the rest are warnings. */
  blocking: boolean;
  ok: boolean;
  /** How many things are wrong (0 when ok). */
  count: number;
  detail: string;
}

/** A quarter close (open until it is reopened), with the quarter's name and dates alongside. */
export interface QuarterClose {
  id: string;
  quarter_id: string;
  quarter_name: string;
  start_date: string;
  end_date: string;
  closed_at: string;
  closed_by: string | null;
  note: string | null;
  snapshot: CloseSnapshot;
  reopened_at: string | null;
  reopened_by: string | null;
  reopen_reason: string | null;
}

export interface CloseSnapshot {
  pools?: Record<string, { balance_at_end: number }>;
  income_total?: number;
  expense_total?: number;
  entry_count?: number;
  warnings?: ChecklistItem[];
}

/** Reads the checklist JSON from the database, dropping anything that isn't shaped like an item. */
export function parseChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ChecklistItem[] = [];
  for (const r of raw) {
    if (typeof r !== "object" || r === null) continue;
    const o = r as Record<string, unknown>;
    if (typeof o.key !== "string" || typeof o.label !== "string") continue;
    out.push({
      key: o.key,
      label: o.label,
      blocking: o.blocking === true,
      ok: o.ok === true,
      count: Number(o.count) || 0,
      detail: typeof o.detail === "string" ? o.detail : "",
    });
  }
  return out;
}

export function closeReadiness(items: ChecklistItem[]): { ready: boolean; blockers: ChecklistItem[]; warnings: ChecklistItem[] } {
  const blockers = items.filter((i) => i.blocking && !i.ok);
  const warnings = items.filter((i) => !i.blocking && !i.ok);
  return { ready: items.length > 0 && blockers.length === 0, blockers, warnings };
}

/** The name of the closed quarter a date falls in, or null. Mirrors the database's finance_locked_quarter(). */
export function lockedQuarterName(date: string, closes: Pick<QuarterClose, "quarter_name" | "start_date" | "end_date" | "reopened_at">[]): string | null {
  const hit = closes.find((c) => !c.reopened_at && date >= c.start_date && date <= c.end_date);
  return hit ? hit.quarter_name : null;
}
