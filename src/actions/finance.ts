"use server";

import { revalidatePath } from "next/cache";
import { generateText, Output } from "ai";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profile";
import { buildModel } from "@/lib/assistant/provider";
import { getFinanceSnapshot, SOMECA_RULES_KEY } from "@/lib/data/finance";
import { getOrgTodayDateString } from "@/lib/date";
import { logAudit } from "@/lib/audit";
import { isExec } from "@/lib/auth/roles";
import { toCents } from "@/lib/finance/money";
import { allocatePayback, computeOwed } from "@/lib/finance/owed";
import { validateEntryInput, type EntryInput } from "@/lib/finance/validate";
import type { ImportDraft } from "@/lib/finance/sheet-import";
import { extractReceipt, receiptModelSchema, type ReceiptDraft } from "@/lib/finance/receipt";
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
      category: v.category || null,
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

export async function createProject(input: {
  name: string;
  kind: "fundraiser" | "event" | "other";
  event_date: string | null;
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const name = input.name.trim();
  if (!name) return { error: "Give it a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  if (!["fundraiser", "event", "other"].includes(input.kind)) return { error: "Pick a type." };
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
