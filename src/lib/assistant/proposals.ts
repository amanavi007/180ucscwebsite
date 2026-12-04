import { ACTIONS } from "./proposal-actions";
import { ADMIN_ACTIONS } from "./proposal-actions-admin";
import { isExec } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/supabase/database.types";

export interface ProposalStore {
  insert(p: { userId: string; threadId: string | null; tool: string; args: unknown; preview: string }): Promise<{ id: string }>;
  claim(id: string, userId: string, nowIso: string): Promise<{ id: string; tool: string; args: unknown } | null>;
  markExecuted(id: string, nowIso: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  reject(id: string, userId: string): Promise<boolean>;
}

export interface Actor { id: string; role: UserRole }

/** Thrown by executors when the underlying action refused (permissions, validation): the message is safe to show. */
export class UserFacingError extends Error {}

export const PROPOSAL_ACTIONS = { ...ACTIONS, ...ADMIN_ACTIONS };

/** Own keys only: a name like "constructor" or "__proto__" must never resolve to an inherited object member. */
function lookupAction(name: string) {
  return Object.hasOwn(PROPOSAL_ACTIONS, name) ? PROPOSAL_ACTIONS[name] : undefined;
}

export async function createProposal(
  store: ProposalStore,
  actor: Actor,
  threadId: string | null,
  toolName: string,
  rawArgs: unknown,
): Promise<{ ok: true; proposalId: string; preview: string; warning?: string; editable?: Record<string, string> } | { ok: false; error: string }> {
  const action = lookupAction(toolName);
  if (!action) return { ok: false, error: "That action isn't available." };
  if (action.requiresExec && !isExec(actor.role)) return { ok: false, error: "Only execs can do that." };
  const parsed = action.schema.safeParse(rawArgs);
  if (!parsed.success) return { ok: false, error: "Those details aren't valid." };
  const preview = action.preview(parsed.data);
  const { id } = await store.insert({ userId: actor.id, threadId, tool: toolName, args: parsed.data, preview });
  const data = parsed.data as Record<string, unknown>;
  const editable = Object.fromEntries((action.editable ?? []).filter((k) => typeof data[k] === "string").map((k) => [k, data[k] as string]));
  return {
    ok: true, proposalId: id, preview,
    ...(action.warning ? { warning: action.warning } : {}),
    ...(Object.keys(editable).length ? { editable } : {}),
  };
}

export async function approveProposal(
  store: ProposalStore,
  actor: Actor,
  id: string,
  now: Date,
  edits?: Record<string, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const claimed = await store.claim(id, actor.id, now.toISOString());
  if (!claimed) return { ok: false, error: "This proposal is no longer available (expired, already handled, or not yours)." };

  const action = lookupAction(claimed.tool);
  if (!action) {
    await store.markFailed(id, "unknown action");
    return { ok: false, error: "That action isn't available." };
  }
  if (action.requiresExec && !isExec(actor.role)) {
    await store.markFailed(id, "no longer permitted");
    return { ok: false, error: "You no longer have permission to do that." };
  }
  // Only the fields the action marks editable can be changed here; everything else stays as proposed.
  const allowed = new Set(action.editable ?? []);
  const fixes = Object.fromEntries(Object.entries(edits ?? {}).filter(([k, v]) => allowed.has(k) && typeof v === "string"));
  const parsed = action.schema.safeParse({ ...(claimed.args as object), ...fixes });
  if (!parsed.success) {
    await store.markFailed(id, "invalid stored args");
    return { ok: false, error: Object.keys(fixes).length ? "Check the date (YYYY-MM-DD) and description." : "Those details aren't valid." };
  }
  try {
    await action.execute(parsed.data, { userId: actor.id });
  } catch (err) {
    await store.markFailed(id, err instanceof Error ? err.message : "execution failed");
    return { ok: false, error: err instanceof UserFacingError ? err.message : "That didn't work. Nothing was changed." };
  }
  await store.markExecuted(id, now.toISOString());
  return { ok: true };
}

export async function rejectProposal(store: ProposalStore, actor: Actor, id: string): Promise<{ ok: boolean }> {
  return { ok: await store.reject(id, actor.id) };
}
