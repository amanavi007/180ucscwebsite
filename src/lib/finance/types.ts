export type Pool = "unofficial" | "official";
export type EntryType = "income" | "expense" | "payback" | "transfer";
export type PayMethod = "venmo" | "zelle" | "cash" | "other";

export const POOL_LABELS: Record<Pool, string> = { unofficial: "Unofficial", official: "Official (SOMeCA)" };

/** One row of the finance ledger. `amount` is always positive dollars; the direction comes from `type`. */
export interface LedgerEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: EntryType;
  /** null = "Not sure": counts as spending but sits outside both balances. */
  pool: Pool | null;
  to_pool: Pool | null;
  amount: number;
  /** Member who paid out of pocket and is owed money back. null = paid from club funds. */
  fronted_by: string | null;
  counterparty_member_id: string | null;
  counterparty_name: string | null;
  method: PayMethod | null;
  category: string | null;
  description: string;
  voided_at: string | null;
  /** Imported from the old sheet: already inside the opening balance, so it stays out of the balance. */
  is_history?: boolean;
  void_reason?: string | null;
  project_id?: string | null;
  someca_verdict?: "ok" | "not_eligible" | "ask_advisor" | "unsure" | null;
  someca_reason?: string | null;
  someca_override?: boolean;
  created_at: string;
}

export interface Allocation {
  payback_id: string;
  expense_id: string;
  amount: number;
}

export interface PoolConfig {
  pool: Pool;
  opening_balance: number;
  /** Entries dated before this are history: kept for reporting, not counted in the balance. */
  counts_from: string;
}

export const FINANCE_CATEGORIES = [
  "Food",
  "Supplies",
  "Merch",
  "Printing",
  "Fundraiser",
  "Donation",
  "Dues",
  "Services",
  "Gifts",
  "Fees",
  "Other",
] as const;
