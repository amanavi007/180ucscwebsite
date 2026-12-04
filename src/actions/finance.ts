"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profile";
import { getFinanceSnapshot } from "@/lib/data/finance";
import { logAudit } from "@/lib/audit";
import { isExec } from "@/lib/auth/roles";
import { toCents } from "@/lib/finance/money";
import { allocatePayback, computeOwed } from "@/lib/finance/owed";
import { validateEntryInput, type EntryInput } from "@/lib/finance/validate";
import type { ImportDraft } from "@/lib/finance/sheet-import";
import type { PayMethod, Pool } from "@/lib/finance/types";

export interface ActionResult {
  error?: string;
}

async function requireExec() {
  const profile = await getCurrentProfile();
  if (!isExec(profile.role)) return { error: "Only exec can do that." } as const;
  return { error: undefined, profile } as const;
}

function refresh() {
  revalidatePath("/portal/admin/finance", "layout");
  revalidatePath("/portal/admin");
}

const isPool = (v: unknown): v is Pool => v === "unofficial" || v === "official";

export async function createEntry(input: EntryInput): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  // Paybacks are only created through recordPayback, which also settles the expenses they pay for.
  if (input.type === "payback") return { error: "Use Pay back on the Reimbursements page for that." };
  const checked = validateEntryInput(input);
  if (!checked.ok) return { error: checked.error };
  let v = checked.value;

  const supabase = await createClient();
  // The Unofficial holder already has the money, so paying for something themselves is not a reimbursement.
  if (v.fronted_by) {
    const { data: held } = await supabase
      .from("finance_custody")
      .select("holder_id")
      .eq("pool", "unofficial")
      .order("from_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1);
    if (held?.[0]?.holder_id === v.fronted_by) v = { ...v, fronted_by: null, pool: "unofficial" };
  }

  const { error } = await supabase.from("finance_entries").insert({
    date: v.date,
    type: v.type,
    pool: v.pool,
    to_pool: v.to_pool,
    amount: v.amount,
    fronted_by: v.fronted_by,
    counterparty_name: v.counterparty_name?.trim() || null,
    method: (v.method as PayMethod | null) || null,
    category: v.category || null,
    description: v.description.trim(),
    created_by: denied.profile.id,
  });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.entry_created", v.description.trim() || v.type, `${v.type} $${v.amount.toFixed(2)}`);
  refresh();
  return {};
}

export async function voidEntry(id: string, reason: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!reason.trim()) return { error: "Say why you're voiding it." };

  const supabase = await createClient();
  const { data: entry, error: loadError } = await supabase
    .from("finance_entries")
    .select("id, type, amount, description, voided_at")
    .eq("id", id)
    .single();
  if (loadError || !entry) return { error: "That entry doesn't exist." };
  if (entry.voided_at) return { error: "That entry is already voided." };

  if (entry.type === "expense") {
    const { data: allocs, error: allocError } = await supabase
      .from("finance_payback_allocations")
      .select("payback_id")
      .eq("expense_id", id);
    if (allocError) return { error: allocError.message };
    if (allocs.length > 0) {
      const { data: paybacks, error: pbError } = await supabase
        .from("finance_entries")
        .select("id")
        .in("id", allocs.map((a) => a.payback_id)) // in-ok: one expense has only a handful of paybacks
        .is("voided_at", null);
      if (pbError) return { error: pbError.message };
      if (paybacks.length > 0) return { error: "Part of this was already paid back. Void that payback first." };
    }
  }

  const { error } = await supabase
    .from("finance_entries")
    .update({ voided_at: new Date().toISOString(), voided_by: denied.profile.id, void_reason: reason.trim() })
    .eq("id", id);
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.entry_voided", entry.description || entry.type, `$${entry.amount.toFixed(2)}: ${reason.trim()}`);
  refresh();
  return {};
}

export interface PaybackInput {
  member_id: string;
  /** null = "Not sure": recorded, but left out of both balances until a pool is chosen. */
  pool: Pool | null;
  date: string;
  method: PayMethod | null;
  note: string;
  amount: number;
}

export async function recordPayback(input: PaybackInput): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (input.pool !== null && !isPool(input.pool)) return { error: "Pick a pool." };
  const checked = validateEntryInput({
    type: "payback",
    date: input.date,
    amount: input.amount,
    pool: input.pool,
    to_pool: null,
    fronted_by: null,
    counterparty_name: null,
    method: input.method,
    category: null,
    description: input.note,
  });
  if (!checked.ok) return { error: checked.error };

  const { entries, allocations, people } = await getFinanceSnapshot();
  const owed = computeOwed(entries, allocations).get(input.member_id) ?? [];
  const split = allocatePayback(owed, toCents(input.amount));
  if ("error" in split) return { error: split.error };

  const name = people.find((p) => p.id === input.member_id)?.name ?? "member";
  const supabase = await createClient();
  const { data: payback, error } = await supabase
    .from("finance_entries")
    .insert({
      date: input.date,
      type: "payback",
      pool: input.pool,
      amount: input.amount,
      counterparty_member_id: input.member_id,
      method: input.method,
      category: null,
      description: input.note.trim() || `Paid back ${name}`,
      created_by: denied.profile.id,
    })
    .select("id")
    .single();
  if (error || !payback) return { error: error?.message ?? "Could not record the payback." };

  const { error: allocError } = await supabase
    .from("finance_payback_allocations")
    .insert(split.allocations.map((a) => ({ payback_id: payback.id, expense_id: a.expense_id, amount: a.amount })));
  if (allocError) {
    // Without its allocations the payback would look like free-floating spending, so take it back out.
    await supabase.from("finance_entries").delete().eq("id", payback.id);
    return { error: allocError.message };
  }

  await logAudit(denied.profile.id, "finance.payback_recorded", name, `$${input.amount.toFixed(2)} from ${input.pool ?? "unknown pool"}`);
  refresh();
  return {};
}

export async function recordHandoff(input: { pool: Pool; holder_id: string; from_date: string; note: string }): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!isPool(input.pool)) return { error: "Pick a pool." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from_date)) return { error: "Pick a valid date." };
  if (!input.holder_id) return { error: "Pick who holds the money." };

  const supabase = await createClient();
  const { error } = await supabase.from("finance_custody").insert({
    pool: input.pool,
    holder_id: input.holder_id,
    from_date: input.from_date,
    note: input.note.trim() || null,
  });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.handoff_recorded", input.pool, input.note.trim() || null);
  refresh();
  return {};
}

const MAX_IMPORT_ROWS = 500;

export async function importEntries(drafts: ImportDraft[]): Promise<ActionResult & { imported?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (drafts.length === 0) return { error: "Nothing to import." };
  if (drafts.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time.` };

  for (const d of drafts) {
    const checked = validateEntryInput({
      type: d.type,
      date: d.date,
      amount: d.amount,
      pool: "unofficial",
      to_pool: null,
      fronted_by: null,
      counterparty_name: d.counterparty_name,
      method: d.method,
      category: d.category,
      description: d.description,
    });
    if (!checked.ok) return { error: `${d.date} ${d.description}: ${checked.error}` };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("finance_entries").insert(
    drafts.map((d) => ({
      date: d.date,
      type: d.type,
      pool: "unofficial" as const,
      amount: d.amount,
      counterparty_name: d.counterparty_name,
      method: d.method,
      category: d.category,
      description: d.description,
      created_by: denied.profile.id,
    })),
  );
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.imported", "Venmo sheet", `${drafts.length} rows`);
  refresh();
  return { imported: drafts.length };
}
