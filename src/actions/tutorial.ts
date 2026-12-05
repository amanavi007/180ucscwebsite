"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { TOURS } from "@/lib/tours";
import { mergeTutorialState, parseTutorialState, type TourKey, type TutorialPatch } from "@/lib/tutorial";

interface ActionResult {
  error?: string;
}

/** Reads the signed-in user's tutorial state, applies `build(state)` to get a patch, and writes the merge back. */
async function patchState(build: (state: ReturnType<typeof parseTutorialState>) => TutorialPatch | null): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Not signed in." };

  const { data: row, error: readError } = await supabase
    .from("profiles")
    .select("tutorial_state")
    .eq("id", auth.user.id)
    .single();
  if (readError) return { error: readError.message };

  const state = parseTutorialState(row.tutorial_state);
  const patch = build(state);
  if (patch === null) return {};

  const { error } = await supabase
    .from("profiles")
    .update({ tutorial_state: mergeTutorialState(state, patch) as unknown as Json })
    .eq("id", auth.user.id);
  if (error) return { error: error.message };

  revalidatePath("/portal", "layout");
  return {};
}

const now = () => new Date().toISOString();

export async function markWelcomed(): Promise<ActionResult> {
  return patchState((s) => (s.welcomed_at ? null : { welcomed_at: now() }));
}

export async function markSlackJoined(): Promise<ActionResult> {
  return patchState((s) => (s.slack_joined_at ? null : { slack_joined_at: now() }));
}

export async function markTourSeen(key: TourKey): Promise<ActionResult> {
  if (!(key in TOURS)) return { error: "Unknown tour." };
  return patchState((s) => (s.tours?.[key] ? null : { tours: { [key]: now() } }));
}

export async function markChecklistFinished(): Promise<ActionResult> {
  return patchState((s) => (s.finished_at ? null : { finished_at: now() }));
}

export async function hideChecklist(): Promise<ActionResult> {
  return patchState(() => ({ hidden_at: now() }));
}

/** Clears both the hidden and finished marks so the checklist (and project card) show again, without replaying the welcome. */
export async function reopenChecklist(): Promise<ActionResult> {
  return patchState((s) => ({ hidden_at: undefined, finished_at: undefined, welcomed_at: s.welcomed_at ?? now() }));
}
