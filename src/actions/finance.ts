"use server";

import { revalidatePath } from "next/cache";
import { generateText, Output } from "ai";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profile";
import { buildModel } from "@/lib/assistant/provider";
import { currentHolder, getFinanceSnapshot, SOMECA_RULES_KEY } from "@/lib/data/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { logAudit } from "@/lib/audit";
import { isExec } from "@/lib/auth/roles";
import { fetchInChunks, runInChunks } from "@/lib/paginate";
import { guessCategory } from "@/lib/finance/categorize";
import { computePoolBalance } from "@/lib/finance/balances";
import { buildRoster, categoryForKind, effectiveStatus, incomeFieldsFor, type CollectionKind } from "@/lib/finance/collections";
import { toCents } from "@/lib/finance/money";
import { canSignOff, checkReconcileInput } from "@/lib/finance/reconcile";
import { FINANCE_CATEGORIES } from "@/lib/finance/types";
import { allocatePayback, computeOwed } from "@/lib/finance/owed";
import { validateEntryInput, type EntryInput } from "@/lib/finance/validate";
import type { ImportDraft } from "@/lib/finance/sheet-import";
import type { VenmoDraft } from "@/lib/finance/venmo-import";
import { extractReceipt, receiptModelSchema, type ReceiptDraft } from "@/lib/finance/receipt";
import { planEntryEdit, type EntryPatch } from "@/lib/finance/edit";
import { buildEntryTextPrompt, entryTextModelSchema, matchMember, normalizeEntryText, type EntryTextDraft } from "@/lib/finance/entry-text";
import {
  buildEligibilityPrompt,
  DEFAULT_SOMECA_RULES,
  eligibilityModelSchema,
  normalizeEligibility,
  type Eligibility,
  type Verdict,
} from "@/lib/finance/someca";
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

export interface ReceiptFileRef {
  path: string;
  file_name: string;
  mime: string;
  size_bytes: number;
}

export type CreateEntryInput = EntryInput & {
  project_id?: string | null;
  receipts?: ReceiptFileRef[];
  someca?: { verdict: Verdict; reason: string; override: boolean } | null;
  /** The planned expense this entry turns into. */
  planned_id?: string | null;
};

const RECEIPT_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;
const VERDICTS = ["ok", "not_eligible", "ask_advisor", "unsure"];

export async function createEntry(input: CreateEntryInput): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  // Paybacks are only created through recordPayback, which also settles the expenses they pay for.
  if (input.type === "payback") return { error: "Use Pay back on the Reimbursements page for that." };
  const checked = validateEntryInput(input);
  if (!checked.ok) return { error: checked.error };
  let v = checked.value;

  const receipts = input.receipts ?? [];
  if (receipts.length > 5) return { error: "Attach up to 5 receipts." };
  if (receipts.some((r) => !RECEIPT_PATH.test(r.path))) return { error: "One of those receipts didn't upload properly. Try it again." };
  if (input.someca && !VERDICTS.includes(input.someca.verdict)) return { error: "Bad SOMeCA verdict." };

  const supabase = await createClient();

  let planId: string | null = null;
  if (input.planned_id) {
    const { data: plan } = await supabase.from("finance_planned").select("id, status").eq("id", input.planned_id).maybeSingle();
    if (!plan) return { error: "That planned expense doesn't exist." };
    if (plan.status !== "planned") return { error: "That planned expense was already turned into an expense or dropped." };
    planId = plan.id;
  }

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

  const { data: created, error } = await supabase
    .from("finance_entries")
    .insert({
      date: v.date,
      type: v.type,
      pool: v.pool,
      to_pool: v.to_pool,
      amount: v.amount,
      fronted_by: v.fronted_by,
      counterparty_name: v.counterparty_name?.trim() || null,
      method: (v.method as PayMethod | null) || null,
      // No category picked: guess one from the description rather than leaving it blank.
      category: v.category || guessCategory(v.description) || null,
      description: v.description.trim(),
      project_id: input.project_id || null,
      someca_verdict: v.type === "expense" ? (input.someca?.verdict ?? null) : null,
      someca_reason: v.type === "expense" ? (input.someca?.reason?.slice(0, 160) ?? null) : null,
      someca_override: v.type === "expense" ? (input.someca?.override ?? false) : false,
      created_by: denied.profile.id,
    })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Could not save the entry." };

  // From here on a failure undoes the entry, so nothing is left half-attached.
  const undo = async (message: string): Promise<ActionResult> => {
    await supabase.from("finance_entries").delete().eq("id", created.id);
    // The receipt rows went with the entry; take their files out of storage too so nothing is left behind.
    if (receipts.length > 0) await supabase.storage.from("finance-receipts").remove(receipts.map((r) => r.path));
    return { error: message };
  };

  if (receipts.length > 0) {
    const { error: receiptError } = await supabase.from("finance_receipts").insert(
      receipts.map((r) => ({
        entry_id: created.id,
        path: r.path,
        file_name: r.file_name.slice(0, 200),
        mime: r.mime,
        size_bytes: r.size_bytes,
        uploaded_by: denied.profile.id,
      })),
    );
    if (receiptError) return undo("Couldn't attach the receipt. Nothing was saved. Try again.");
  }

  if (planId) {
    const { data: updated, error: planError } = await supabase
      .from("finance_planned")
      .update({ status: "done", converted_entry_id: created.id })
      .eq("id", planId)
      .eq("status", "planned")
      .select("id");
    if (planError || !updated || updated.length === 0) return undo("That planned expense was just used or dropped. Nothing was saved.");
    await logAudit(denied.profile.id, "finance.planned_converted", v.description.trim(), `$${v.amount.toFixed(2)}`);
  }

  await logAudit(denied.profile.id, "finance.entry_created", v.description.trim() || v.type, `${v.type} $${v.amount.toFixed(2)}`);
  if (receipts.length > 0) await logAudit(denied.profile.id, "finance.receipt_uploaded", v.description.trim(), `${receipts.length} file(s)`);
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
  const openFrom = (await getFinanceSnapshot()).configs.find((c) => c.pool === "unofficial")?.counts_from;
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
      // Rows from before the pool opened are already inside its opening balance.
      is_history: !!openFrom && d.date < openFrom,
      created_by: denied.profile.id,
    })),
  );
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.imported", "Venmo sheet", `${drafts.length} rows`);
  refresh();
  return { imported: drafts.length };
}

const EXTERNAL_ID = /^venmo:\d{6,30}$/;

export interface VenmoImportDraft extends VenmoDraft {
  /** An unpaid collection row this payment settles (dues, a jacket order). */
  collection_item_id?: string | null;
}

/**
 * Imports checked rows of a Venmo statement. Rows already imported are skipped, never doubled (the unique external id
 * also stops a double click). A payment matched to a collection row also marks that row paid.
 */
export async function importVenmo(input: {
  pool: Pool;
  drafts: VenmoImportDraft[];
}): Promise<ActionResult & { imported?: number; skipped?: number; duesMarked?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!isPool(input.pool)) return { error: "Pick a pool." };
  const { drafts } = input;
  if (drafts.length === 0) return { error: "Nothing to import." };
  if (drafts.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time.` };

  for (const d of drafts) {
    if (!EXTERNAL_ID.test(d.external_id)) return { error: "One of those rows has a bad Venmo id. Download the statement again." };
    const checked = validateEntryInput({
      type: d.type,
      date: d.date,
      amount: d.amount,
      pool: input.pool,
      to_pool: null,
      fronted_by: null,
      counterparty_name: d.counterparty_name,
      method: "venmo",
      category: d.category,
      description: d.description,
    });
    if (!checked.ok) return { error: `${d.date} ${d.description}: ${checked.error}` };
  }

  const supabase = await createClient();
  const taken = await fetchInChunks<{ external_id: string | null }>(
    drafts.map((d) => d.external_id),
    (chunk, from, to) => supabase.from("finance_entries").select("external_id").in("external_id", chunk).order("id").range(from, to),
  );
  const have = new Set(taken.flatMap((t) => (t.external_id ? [t.external_id] : [])));
  const fresh = drafts.filter((d) => !have.has(d.external_id));
  if (fresh.length === 0) return { imported: 0, skipped: drafts.length };

  const snapshot = await getFinanceSnapshot();
  const config = snapshot.configs.find((c) => c.pool === input.pool);
  const itemById = new Map(snapshot.collectionItems.map((i) => [i.id, i]));
  const collectionById = new Map(snapshot.collections.map((c) => [c.id, c]));
  // Only trust a dues match that is still unpaid in an open collection; otherwise it imports as plain income.
  const dues = new Map<string, { itemId: string; status: "owed" | "paid" | "waived"; name: string; collectionName: string; kind: CollectionKind }>();
  for (const d of fresh) {
    const item = d.collection_item_id ? itemById.get(d.collection_item_id) : undefined;
    const collection = item ? collectionById.get(item.collection_id) : undefined;
    if (!item || !collection || collection.closed || d.type !== "income") continue;
    if (effectiveStatus(item, snapshot.entries) !== "owed" || toCents(item.amount) !== toCents(d.amount)) continue;
    dues.set(d.external_id, { itemId: item.id, status: item.status, name: item.name, collectionName: collection.name, kind: collection.kind });
  }

  const { data: inserted, error } = await supabase
    .from("finance_entries")
    .insert(
      fresh.map((d) => {
        const due = dues.get(d.external_id);
        return {
          external_id: d.external_id,
          date: d.date,
          type: d.type,
          pool: input.pool,
          amount: d.amount,
          counterparty_name: d.counterparty_name,
          method: "venmo" as const,
          category: due ? categoryForKind(due.kind) : d.category,
          description: due ? `${due.collectionName}: ${due.name}` : d.description,
          // Rows from before the pool opened are already inside its opening balance.
          is_history: !!config && d.date < config.counts_from,
          created_by: denied.profile.id,
        };
      }),
    )
    .select("id, external_id");
  if (error) {
    return { error: error.code === "23505" ? "Some of those were just imported. Reload and try again." : error.message };
  }

  let duesMarked = 0;
  for (const row of inserted ?? []) {
    const due = dues.get(row.external_id ?? "");
    if (!due) continue;
    const draft = fresh.find((d) => d.external_id === row.external_id)!;
    const { data: flipped } = await supabase
      .from("finance_collection_items")
      .update({ status: "paid", entry_id: row.id, paid_date: draft.date })
      .eq("id", due.itemId)
      .eq("status", due.status)
      .select("id");
    if (flipped && flipped.length > 0) duesMarked++;
  }

  await logAudit(denied.profile.id, "finance.venmo_imported", "Venmo statement", `${fresh.length} rows${duesMarked ? `, ${duesMarked} dues marked paid` : ""}`);
  refresh();
  return { imported: fresh.length, skipped: drafts.length - fresh.length, duesMarked };
}

/** Which of these Venmo ids are already in the ledger, so the preview can say so. Quietly empty if the lookup isn't possible yet. */
export async function checkVenmoImported(ids: string[]): Promise<string[]> {
  const denied = await requireExec();
  if (denied.error || ids.length === 0 || ids.length > 2000) return [];
  const supabase = await createClient();
  try {
    const rows = await fetchInChunks<{ external_id: string | null }>(
      ids.map((id) => `venmo:${id}`),
      (chunk, from, to) => supabase.from("finance_entries").select("external_id").in("external_id", chunk).order("id").range(from, to),
    );
    return rows.flatMap((r) => (r.external_id ? [r.external_id] : []));
  } catch {
    return [];
  }
}

/** Puts income and expense entries into a project (or takes them out with null). Reporting only: no balance changes. */
export async function setEntryProject(entryIds: string[], projectId: string | null): Promise<ActionResult & { changed?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (entryIds.length === 0) return { error: "Pick at least one entry." };

  const supabase = await createClient();
  let projectName = "No project";
  if (projectId) {
    const { data: project } = await supabase.from("finance_projects").select("name").eq("id", projectId).maybeSingle();
    if (!project) return { error: "That project doesn't exist." };
    projectName = project.name;
  }

  let changed = 0;
  const failed = await runInChunks(entryIds, async (chunk) => {
    const res = await supabase
      .from("finance_entries")
      .update({ project_id: projectId })
      .in("id", chunk)
      .in("type", ["income", "expense"])
      .select("id");
    changed += res.data?.length ?? 0;
    return res;
  });
  if (failed) return { error: failed.message };
  if (changed === 0) return { error: "Only money received or spent can go in a project." };

  await logAudit(denied.profile.id, "finance.project_assigned", projectName, `${changed} entries`);
  refresh();
  return { changed };
}

export async function createProject(input: {
  name: string;
  kind: "fundraiser" | "event" | "client" | "other";
  event_date: string | null;
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const name = input.name.trim();
  if (!name) return { error: "Give it a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  if (!["fundraiser", "event", "client", "other"].includes(input.kind)) return { error: "Pick a type." };
  if (input.event_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.event_date)) return { error: "Pick a valid date." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("finance_projects")
    .insert({ name, kind: input.kind, event_date: input.event_date || null, created_by: denied.profile.id });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.project_created", name, input.kind);
  refresh();
  return {};
}

export async function createPlanned(input: {
  description: string;
  amount: number;
  target_date: string | null;
  pool: Pool | null;
  project_id: string | null;
  category: string | null;
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const description = input.description.trim();
  if (!description) return { error: "Add a short description." };
  if (!Number.isFinite(input.amount) || input.amount <= 0 || toCents(input.amount) / 100 !== input.amount) {
    return { error: "Enter an amount above $0 with at most two decimals." };
  }
  if (input.target_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.target_date)) return { error: "Pick a valid date." };
  if (input.pool !== null && !isPool(input.pool)) return { error: "Pick a pool." };

  const supabase = await createClient();
  const { error } = await supabase.from("finance_planned").insert({
    description,
    amount: input.amount,
    target_date: input.target_date || null,
    pool: input.pool,
    project_id: input.project_id || null,
    category: input.category || null,
    created_by: denied.profile.id,
  });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.planned_created", description, `$${input.amount.toFixed(2)}`);
  refresh();
  return {};
}

export async function dropPlanned(id: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_planned")
    .update({ status: "dropped" })
    .eq("id", id)
    .eq("status", "planned")
    .select("description");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Only a plan that is still open can be dropped." };

  await logAudit(denied.profile.id, "finance.planned_dropped", data[0].description);
  refresh();
  return {};
}

const MAX_RULES = 20_000;

export async function saveSomecaRules(text: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const value = text.trim();
  if (!value) return { error: "The rules can't be empty." };
  if (value.length > MAX_RULES) return { error: `Keep the rules under ${MAX_RULES.toLocaleString()} characters.` };

  const supabase = await createClient();
  const { error } = await supabase.from("org_settings").upsert({ key: SOMECA_RULES_KEY, value });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.rules_edited", "SOMeCA rules");
  refresh();
  return {};
}

const MODEL_TIMEOUT_MS = 45_000;

const MEDIA_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

/** Reads an uploaded receipt and returns a DRAFT for the form. Never saves anything, and never throws: failures become a plain message. */
export async function extractReceiptAction(path: string): Promise<{ draft?: ReceiptDraft; error?: string }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!RECEIPT_PATH.test(path)) return { error: "That receipt didn't upload properly." };

  const model = buildModel();
  if (!model) return { error: "Receipt reading isn't set up (no AI key). Fill the form in by hand." };

  const supabase = await createClient();
  const { data: blob, error: downloadError } = await supabase.storage.from("finance-receipts").download(path);
  if (downloadError || !blob) return { error: "Couldn't open the uploaded receipt. Fill the form in by hand." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mediaType = MEDIA_TYPES[path.split(".").pop() ?? ""] ?? "image/jpeg";

  try {
    const draft = await extractReceipt({
      today: getOrgTodayDateString(),
      generate: async (prompt) => {
        const { output } = await generateText({
          model,
          output: Output.object({ schema: receiptModelSchema }),
          messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "file", data: bytes, mediaType }] }],
          abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        });
        return output;
      },
    });
    return { draft };
  } catch {
    return { error: "Couldn't read that receipt right now. Fill the form in by hand, or try again in a minute." };
  }
}

/** Fixes the small things on an existing entry (pool, category, date, name, how it was paid). Amount and type are never editable: void and re-enter. */
export async function updateEntry(id: string, patch: EntryPatch): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const supabase = await createClient();
  const { data: entry, error: loadError } = await supabase
    .from("finance_entries")
    .select("id, date, type, pool, to_pool, amount, fronted_by, counterparty_member_id, counterparty_name, method, category, description, voided_at, created_at")
    .eq("id", id)
    .maybeSingle();
  if (loadError || !entry) return { error: "That entry doesn't exist." };

  const plan = planEntryEdit(entry, patch);
  if (!plan.ok) return { error: plan.error };

  const { data: saved, error } = await supabase.from("finance_entries").update(plan.changes).eq("id", id).is("voided_at", null).select("id");
  if (error) return { error: error.message };
  if (!saved || saved.length === 0) return { error: "That entry was just voided." };

  await logAudit(denied.profile.id, "finance.entry_edited", entry.description || entry.type, plan.summary);
  refresh();
  return {};
}

/** Adds receipt files to an entry that already exists (up to 5 in total). */
export async function attachReceipts(entryId: string, receipts: ReceiptFileRef[]): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (receipts.length === 0) return { error: "Pick a receipt first." };
  if (receipts.some((r) => !RECEIPT_PATH.test(r.path))) return { error: "That receipt didn't upload properly. Try it again." };

  const supabase = await createClient();
  const { data: entry } = await supabase.from("finance_entries").select("id, description, voided_at").eq("id", entryId).maybeSingle();
  if (!entry) return { error: "That entry doesn't exist." };
  const { count } = await supabase.from("finance_receipts").select("id", { count: "exact", head: true }).eq("entry_id", entryId);
  if ((count ?? 0) + receipts.length > 5) return { error: "An entry can have up to 5 receipts." };

  const { error } = await supabase.from("finance_receipts").insert(
    receipts.map((r) => ({
      entry_id: entryId,
      path: r.path,
      file_name: r.file_name.slice(0, 200),
      mime: r.mime,
      size_bytes: r.size_bytes,
      uploaded_by: denied.profile.id,
    })),
  );
  if (error) {
    await supabase.storage.from("finance-receipts").remove(receipts.map((r) => r.path));
    return { error: "Couldn't attach the receipt. Try again." };
  }

  await logAudit(denied.profile.id, "finance.receipt_uploaded", entry.description, `${receipts.length} file(s) added later`);
  refresh();
  return {};
}

const MAX_NOTE = 1000;

/** Turns a typed sentence or a pasted Venmo/Zelle message into a DRAFT for the entry form. Never saves anything. */
export async function parseEntryTextAction(text: string): Promise<{ draft?: EntryTextDraft & { paid_by_id: string | null }; error?: string }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const note = text.trim();
  if (note.length < 4) return { error: "Type or paste a sentence first." };
  if (note.length > MAX_NOTE) return { error: `Keep it under ${MAX_NOTE} characters.` };

  const model = buildModel();
  if (!model) return { error: "Filling from text isn't set up (no AI key). Fill the form in by hand." };

  const { people } = await getFinanceSnapshot();
  const active = people.filter((p) => !p.archived);
  const today = getOrgTodayDateString();
  try {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: entryTextModelSchema }),
      prompt: buildEntryTextPrompt(note, today, active.map((p) => p.name)),
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    });
    const draft = normalizeEntryText(output, today);
    return { draft: { ...draft, paid_by_id: matchMember(draft.paid_by, active) } };
  } catch {
    return { error: "Couldn't read that right now. Fill the form in by hand, or try again in a minute." };
  }
}

/** Advice only: checks a plain-language description against the stored SOMeCA rules. */
export async function checkEligibilityAction(input: {
  description: string;
  amount: number;
  category: string | null;
}): Promise<{ result?: Eligibility; error?: string }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const description = input.description.trim();
  if (description.length < 4) return { error: "Describe what it was for first." };
  if (description.length > 300) return { error: "Keep the description under 300 characters." };

  const model = buildModel();
  if (!model) return { error: "The SOMeCA check isn't set up (no AI key)." };

  const supabase = await createClient();
  const { data: saved } = await supabase.from("org_settings").select("value").eq("key", SOMECA_RULES_KEY).maybeSingle();
  const rules = saved?.value?.trim() ? saved.value : DEFAULT_SOMECA_RULES;
  try {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: eligibilityModelSchema }),
      prompt: buildEligibilityPrompt(rules, {
        description,
        amount: Number.isFinite(input.amount) && input.amount > 0 ? input.amount : 0,
        category: input.category,
      }),
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    });
    return { result: normalizeEligibility(output) };
  } catch {
    return { error: "Couldn't run the SOMeCA check right now. Ask SOMeCA if you're unsure." };
  }
}

const SIGNED_URL_SECONDS = 300;

export async function getReceiptUrls(entryId: string): Promise<{ name: string; url: string }[]> {
  const denied = await requireExec();
  if (denied.error) return [];
  const supabase = await createClient();
  const { data: rows } = await supabase.from("finance_receipts").select("path, file_name").eq("entry_id", entryId);
  const out: { name: string; url: string }[] = [];
  for (const r of rows ?? []) {
    const { data } = await supabase.storage.from("finance-receipts").createSignedUrl(r.path, SIGNED_URL_SECONDS);
    if (data?.signedUrl) out.push({ name: r.file_name, url: data.signedUrl });
  }
  return out;
}

// ---- Collections (member dues, jacket orders) ----

const COLLECTION_KINDS: CollectionKind[] = ["dues", "merch", "other"];
const MAX_ROSTER = 400;

export async function createCollection(input: {
  name: string;
  kind: CollectionKind;
  amount: number;
  quarter_id: string | null;
  member_ids: string[];
  extra_names: string[];
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const name = input.name.trim();
  if (!name) return { error: "Give it a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  if (!COLLECTION_KINDS.includes(input.kind)) return { error: "Pick a type." };
  if (!Number.isFinite(input.amount) || input.amount <= 0 || toCents(input.amount) / 100 !== input.amount) {
    return { error: "Enter an amount above $0 with at most two decimals." };
  }

  const { people } = await getFinanceSnapshot();
  const chosen = new Set(input.member_ids);
  const members = people.filter((p) => chosen.has(p.id));
  const roster = buildRoster(members, input.extra_names, input.amount);
  if (roster.length === 0) return { error: "Add at least one person." };
  if (roster.length > MAX_ROSTER) return { error: `Up to ${MAX_ROSTER} people per collection.` };

  const supabase = await createClient();
  const { data: collection, error } = await supabase
    .from("finance_collections")
    .insert({ name, kind: input.kind, amount: input.amount, quarter_id: input.quarter_id || null, created_by: denied.profile.id })
    .select("id")
    .single();
  if (error || !collection) return { error: error?.message ?? "Could not create the collection." };

  const { error: itemsError } = await supabase
    .from("finance_collection_items")
    .insert(roster.map((r) => ({ collection_id: collection.id, member_id: r.member_id, name: r.name, amount: r.amount })));
  if (itemsError) {
    await supabase.from("finance_collections").delete().eq("id", collection.id);
    return { error: itemsError.message };
  }

  await logAudit(denied.profile.id, "finance.collection_created", name, `${roster.length} people at $${input.amount.toFixed(2)}`);
  refresh();
  return {};
}

export async function addCollectionRows(collection_id: string, member_ids: string[], extra_names: string[]): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const { people, collections, collectionItems } = await getFinanceSnapshot();
  const collection = collections.find((c) => c.id === collection_id);
  if (!collection) return { error: "That collection doesn't exist." };

  const already = new Set(collectionItems.filter((i) => i.collection_id === collection_id).map((i) => i.name.trim().toLowerCase()));
  const chosen = new Set(member_ids);
  const roster = buildRoster(people.filter((p) => chosen.has(p.id)), extra_names, collection.amount).filter(
    (r) => !already.has(r.name.toLowerCase()),
  );
  if (roster.length === 0) return { error: "Everyone you picked is already on it." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("finance_collection_items")
    .insert(roster.map((r) => ({ collection_id, member_id: r.member_id, name: r.name, amount: r.amount })));
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.collection_created", collection.name, `added ${roster.length}`);
  refresh();
  return {};
}

export async function markCollectionPaid(input: {
  collection_id: string;
  item_ids: string[];
  date: string;
  method: string | null;
}): Promise<ActionResult & { marked?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (input.item_ids.length === 0) return { error: "Tick who paid first." };

  const { collections, collectionItems, entries } = await getFinanceSnapshot();
  const collection = collections.find((c) => c.id === input.collection_id);
  if (!collection) return { error: "That collection doesn't exist." };
  if (collection.closed) return { error: "That collection is closed. Reopen it first." };

  const wanted = new Set(input.item_ids);
  const items = collectionItems.filter((i) => i.collection_id === collection.id && wanted.has(i.id));
  if (items.length !== wanted.size) return { error: "One of those rows no longer exists." };
  // effectiveStatus: a row whose payment was voided in the ledger counts as owed again, so it can be marked paid again.
  const notOwed = items.find((i) => effectiveStatus(i, entries) !== "owed");
  if (notOwed) return { error: `${notOwed.name} is already ${effectiveStatus(notOwed, entries)}.` };

  const supabase = await createClient();
  const created: { itemId: string; entryId: string; wasStatus: "owed" | "paid" | "waived" }[] = [];
  const rollback = async (message: string): Promise<ActionResult> => {
    for (const c of created) {
      await supabase.from("finance_entries").delete().eq("id", c.entryId);
      await supabase.from("finance_collection_items").update({ status: c.wasStatus, entry_id: null, paid_date: null }).eq("id", c.itemId);
    }
    return { error: message };
  };

  for (const item of items) {
    const fields = incomeFieldsFor(item, collection, { date: input.date, method: input.method, pool: collection.pool });
    const checked = validateEntryInput(fields);
    if (!checked.ok) return rollback(checked.error);

    const { data: entry, error } = await supabase
      .from("finance_entries")
      .insert({
        date: fields.date,
        type: "income",
        pool: fields.pool,
        amount: fields.amount,
        counterparty_member_id: item.member_id,
        counterparty_name: fields.counterparty_name,
        method: (fields.method as PayMethod | null) || null,
        category: fields.category,
        description: fields.description,
        created_by: denied.profile.id,
      })
      .select("id")
      .single();
    if (error || !entry) return rollback(error?.message ?? "Could not record a payment.");

    // Only flip the row if nobody changed it since we read it, so a double click can't record two payments.
    const { data: flipped, error: itemError } = await supabase
      .from("finance_collection_items")
      .update({ status: "paid", entry_id: entry.id, paid_date: input.date })
      .eq("id", item.id)
      .eq("status", item.status)
      .select("id");
    if (itemError || !flipped || flipped.length === 0) {
      await supabase.from("finance_entries").delete().eq("id", entry.id);
      return rollback(itemError?.message ?? `${item.name} was just changed by someone else. Reload and try again.`);
    }
    created.push({ itemId: item.id, entryId: entry.id, wasStatus: item.status });
  }

  await logAudit(denied.profile.id, "finance.collection_paid", collection.name, `${items.length} paid`);
  refresh();
  return { marked: items.length };
}

export async function markCollectionUnpaid(item_id: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data: item } = await supabase.from("finance_collection_items").select("id, name, status, entry_id").eq("id", item_id).maybeSingle();
  if (!item) return { error: "That row doesn't exist." };
  if (item.status !== "paid") return { error: "That row isn't marked paid." };

  if (item.entry_id) {
    await supabase
      .from("finance_entries")
      .update({ voided_at: new Date().toISOString(), voided_by: denied.profile.id, void_reason: "Marked unpaid" })
      .eq("id", item.entry_id)
      .is("voided_at", null);
  }
  const { error } = await supabase
    .from("finance_collection_items")
    .update({ status: "owed", entry_id: null, paid_date: null })
    .eq("id", item_id);
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.collection_unpaid", item.name);
  refresh();
  return {};
}

export async function waiveCollectionItem(item_id: string, reason: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!reason.trim()) return { error: "Say why it's waived." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_collection_items")
    .update({ status: "waived", waived_reason: reason.trim().slice(0, 200), waived_by: denied.profile.id })
    .eq("id", item_id)
    .eq("status", "owed")
    .select("name");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Only an unpaid row can be waived." };

  await logAudit(denied.profile.id, "finance.collection_waived", data[0].name, reason.trim());
  refresh();
  return {};
}

export async function closeCollection(id: string, closed: boolean): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { error } = await supabase.from("finance_collections").update({ closed }).eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return {};
}

// ---- Monthly check ----

export async function reconcilePool(input: {
  pool: Pool;
  as_of: string;
  actual_balance: number;
  note: string;
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!isPool(input.pool)) return { error: "Pick a pool." };

  const { configs, entries } = await getFinanceSnapshot();
  const config = configs.find((c) => c.pool === input.pool);
  const checked = checkReconcileInput({ config, asOf: input.as_of, today: getOrgTodayDateString(), actual: input.actual_balance });
  if (!checked.ok) return { error: checked.error };

  const computedCents = computePoolBalance(input.pool, config!, entries, input.as_of);
  const differenceCents = toCents(input.actual_balance) - computedCents;

  const supabase = await createClient();
  const { error } = await supabase.from("finance_reconciliations").insert({
    pool: input.pool,
    as_of: input.as_of,
    actual_balance: input.actual_balance,
    computed_balance: computedCents / 100,
    difference: differenceCents / 100,
    note: input.note.trim().slice(0, 300) || null,
    reconciled_by: denied.profile.id,
  });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.reconciled", input.pool, differenceCents === 0 ? "matches" : `off by $${(differenceCents / 100).toFixed(2)}`);
  refresh();
  return {};
}

export async function signOffReconciliation(id: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const { reconciliations, custody } = await getFinanceSnapshot();
  const rec = reconciliations.find((r) => r.id === id);
  if (!rec) return { error: "That check doesn't exist." };
  const allowed = canSignOff({ signerId: denied.profile.id, holderId: currentHolder(custody, rec.pool)?.holder_id ?? null, rec });
  if (!allowed.ok) return { error: allowed.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("finance_reconciliations")
    .update({ signed_off_by: denied.profile.id, signed_off_at: new Date().toISOString() })
    .eq("id", id)
    .is("signed_off_by", null)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "That check was already signed off." };

  await logAudit(denied.profile.id, "finance.signed_off", rec.pool, rec.as_of);
  refresh();
  return {};
}

export async function saveBudgets(input: {
  quarter_id: string;
  budgets: { category: string; amount: number }[];
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!input.quarter_id) return { error: "Pick a quarter." };

  const valid = new Set<string>(FINANCE_CATEGORIES);
  for (const b of input.budgets) {
    if (!valid.has(b.category)) return { error: `"${b.category}" isn't a category.` };
    if (!Number.isFinite(b.amount) || b.amount < 0 || toCents(b.amount) / 100 !== b.amount) {
      return { error: `Enter ${b.category} as dollars and cents, $0 or more.` };
    }
  }

  const supabase = await createClient();
  const keep = input.budgets.filter((b) => b.amount > 0);
  const drop = input.budgets.filter((b) => b.amount === 0).map((b) => b.category);
  if (keep.length > 0) {
    const { error } = await supabase
      .from("finance_budgets")
      .upsert(keep.map((b) => ({ quarter_id: input.quarter_id, category: b.category, amount: b.amount })), { onConflict: "quarter_id,category" });
    if (error) return { error: error.message };
  }
  for (const category of drop) {
    await supabase.from("finance_budgets").delete().eq("quarter_id", input.quarter_id).eq("category", category);
  }

  await logAudit(denied.profile.id, "finance.budget_saved", "Quarter budget", `${keep.length} categories`);
  refresh();
  return {};
}

export async function setupPool(input: { pool: Pool; opening_balance: number; counts_from: string }): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (input.pool !== "official") return { error: "Only the Official pool is set up here." };
  if (!Number.isFinite(input.opening_balance) || toCents(input.opening_balance) / 100 !== input.opening_balance) {
    return { error: "Enter the opening balance as dollars and cents." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.counts_from)) return { error: "Pick a valid start date." };

  const { configs } = await getFinanceSnapshot();
  if (configs.some((c) => c.pool === input.pool)) return { error: "That pool is already set up." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("finance_pools")
    .insert({ pool: input.pool, opening_balance: input.opening_balance, counts_from: input.counts_from });
  if (error) return { error: error.message };

  await logAudit(denied.profile.id, "finance.pool_setup", input.pool, `$${input.opening_balance.toFixed(2)} from ${input.counts_from}`);
  refresh();
  return {};
}

/**
 * Gives every entry still marked "Other" (or blank) a category guessed from what it says it was for.
 * Entries the guesser has no opinion on stay as they are. Returns how many changed.
 */
export async function autoCategorizeEntries(): Promise<ActionResult & { changed?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const { entries } = await getFinanceSnapshot();
  const byCategory = new Map<string, string[]>();
  for (const e of entries) {
    if (e.category && e.category !== "Other") continue;
    const guess = guessCategory(`${e.description} ${e.counterparty_name ?? ""}`);
    if (!guess) continue;
    byCategory.set(guess, [...(byCategory.get(guess) ?? []), e.id]);
  }

  const supabase = await createClient();
  let changed = 0;
  for (const [category, ids] of byCategory) {
    const failed = await runInChunks(ids, (chunk) => supabase.from("finance_entries").update({ category }).in("id", chunk));
    if (failed) return { error: failed.message };
    changed += ids.length;
  }

  const detail = [...byCategory].map(([category, ids]) => `${ids.length} ${category}`).join(", ");
  await logAudit(denied.profile.id, "finance.categorized", "Ledger", `${changed} entries: ${detail}`);
  refresh();
  return { changed };
}
