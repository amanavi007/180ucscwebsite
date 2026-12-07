import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseResearchPrompts, type ResearchPrompt } from "@/lib/interview-guide";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type SettingsClient = SupabaseClient<Database>;

export const DEFAULT_ATTENDANCE_ALERT_THRESHOLD = 0.8;

// RLS on org_settings is exec-only, so a non-exec caller's query is always
// silently filtered to nothing and falls back to the default below anyway --
// skip the round trip for them entirely instead of paying for a query whose
// result RLS was always going to discard. The short cache below only ever
// gets read on the exec path, so it can't leak the real value to non-exec
// callers.
const THRESHOLD_TTL_MS = 30_000;
let thresholdCache: { value: number; expiresAt: number } | null = null;

/** Exec-only (RLS-restricted); falls back to the default if unset, unreadable, or the caller isn't exec. */
export async function getAttendanceAlertThreshold(isExecUser: boolean): Promise<number> {
  if (!isExecUser) return DEFAULT_ATTENDANCE_ALERT_THRESHOLD;

  if (thresholdCache && Date.now() < thresholdCache.expiresAt) {
    return thresholdCache.value;
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("org_settings")
    .select("value")
    .eq("key", "attendance_alert_threshold")
    .maybeSingle();

  const parsed = data ? Number(data.value) : NaN;
  const value = Number.isFinite(parsed) ? parsed : DEFAULT_ATTENDANCE_ALERT_THRESHOLD;

  thresholdCache = { value, expiresAt: Date.now() + THRESHOLD_TTL_MS };
  return value;
}

/** Call after any mutation that could change the attendance alert threshold. */
export function invalidateAttendanceThresholdCache() {
  thresholdCache = null;
}

/**
 * The shared temp password new/reset accounts get before being forced to set their own.
 * Exec set it in Admin > Settings; there is deliberately no default in code. Empty means unset.
 */
/** Pass `client` from jobs with no signed-in user (the admin client). */
export async function getDefaultBulkPassword(client?: SettingsClient): Promise<string> {
  const supabase = client ?? (await createClient());
  const { data } = await supabase
    .from("org_settings")
    .select("value")
    .eq("key", "default_bulk_password")
    .maybeSingle();

  return data?.value ?? "";
}

export const RESEARCH_PROMPTS_SETTING_KEY = "interview_research_prompts";

/** The research prompts interviewers pick from; the defaults until an exec edits them in Settings. */
export async function getResearchPrompts(): Promise<ResearchPrompt[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("org_settings")
    .select("value")
    .eq("key", RESEARCH_PROMPTS_SETTING_KEY)
    .maybeSingle();
  return parseResearchPrompts(data?.value);
}

export const WELCOME_LINK_SETTING_KEYS = {
  interestFormUrl: "welcome_interest_form_url",
  driveUrl: "welcome_drive_url",
} as const;

export interface WelcomeLinks {
  interestFormUrl: string;
  driveUrl: string;
}

/** The links in the consultant welcome email that execs can change. Empty means the email uses its default. */
export async function getWelcomeLinks(client?: SettingsClient): Promise<WelcomeLinks> {
  const supabase = client ?? (await createClient());
  const { data } = await supabase
    .from("org_settings")
    .select("key, value")
    .in("key", Object.values(WELCOME_LINK_SETTING_KEYS)); // in-ok: two fixed keys
  const byKey = new Map((data ?? []).map((r) => [r.key, r.value ?? ""]));
  return {
    interestFormUrl: byKey.get(WELCOME_LINK_SETTING_KEYS.interestFormUrl) ?? "",
    driveUrl: byKey.get(WELCOME_LINK_SETTING_KEYS.driveUrl) ?? "",
  };
}
