"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profile";
import { isExec } from "@/lib/auth/roles";
import { logAudit } from "@/lib/audit";
import { getOrgTodayDateString, zonedDateTimeToUtc } from "@/lib/date";
import { ONBOARDING_MARKS, parseJcLines } from "@/lib/onboarding-attendance";
import { getApplicantRows } from "@/lib/data/recruit";
import { getScoringBundle } from "@/lib/data/recruit-scoring";
import { RECRUIT_SETTING_KEYS } from "@/lib/recruit-settings";
import { combinedTotal, meetsCutoff } from "@/lib/recruit";
import { getActiveQuarter } from "@/lib/data/quarters";
import { bulkCreateMembers } from "@/actions/members";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDefaultBulkPassword, getWelcomeLinks } from "@/lib/data/org-settings";
import { sendEmail } from "@/lib/email/send";
import { deliverWelcomeEmails, deliverWelcomePreview, WELCOME_RECIPIENT_COLUMNS } from "@/lib/email/deliver-welcome";
import { buildConsultantWelcomeEmail, quarterAfter } from "@/lib/email/consultant-welcome";
import type { OnboardingMark } from "@/lib/supabase/database.types";

export interface ActionResult {
  error?: string;
}

const PATH = "/portal/admin/onboarding";

async function requireExec() {
  const profile = await getCurrentProfile();
  if (!isExec(profile.role)) return { error: "Only exec can do that.", profile } as const;
  return { error: undefined, profile } as const;
}

/** Add JCs from pasted lines ("Name" or "Name, email"). Skips anyone already on the roster. */
export async function addOnboardingJcs(
  quarterId: string,
  text: string,
): Promise<ActionResult & { added?: number; skipped?: number; problems?: string[] }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const { jcs, problems } = parseJcLines(text);
  if (jcs.length === 0) return { error: problems[0] ?? "Paste at least one name.", problems };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("onboarding_jcs")
    .select("name, email")
    .eq("quarter_id", quarterId)
    .is("removed_at", null);
  if (readError) return { error: readError.message };

  const have = new Set(existing.map((e) => (e.email ?? e.name).toLowerCase()));
  const fresh = jcs.filter((j) => !have.has((j.email ?? j.name).toLowerCase()));
  if (fresh.length > 0) {
    const { error } = await supabase
      .from("onboarding_jcs")
      .insert(fresh.map((j) => ({ quarter_id: quarterId, name: j.name, email: j.email })));
    if (error) return { error: error.message };
    await logAudit(denied.profile.id, "onboarding.jcs_added", undefined, `${fresh.length} JC(s)`);
  }

  revalidatePath(PATH);
  return { added: fresh.length, skipped: jcs.length - fresh.length, problems };
}

export async function updateOnboardingJc(
  id: string,
  input: { name: string; email: string },
): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const { jcs, problems } = parseJcLines(input.email.trim() ? `${input.name}, ${input.email}` : input.name);
  if (jcs.length !== 1) return { error: problems[0] ?? "Enter a name." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("onboarding_jcs")
    .update({ name: jcs[0].name, email: jcs[0].email })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(PATH);
  return {};
}

/** Drop a JC. They leave the roster and future meetings; their past marks are kept. */
export async function removeOnboardingJc(id: string, reason?: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("onboarding_jcs")
    .update({ removed_at: new Date().toISOString(), removed_reason: reason?.trim() || null })
    .eq("id", id)
    .select("name")
    .single();
  if (error) return { error: error.message };
  await logAudit(denied.profile.id, "onboarding.jc_removed", data.name, reason?.trim() || null);
  revalidatePath(PATH);
  return {};
}

/** Drop several JCs at once (after a bulk import, say). Past marks are kept; each can be restored. */
export async function removeOnboardingJcs(ids: string[]): Promise<ActionResult & { removed?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (ids.length === 0) return { error: "Select at least one JC." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("onboarding_jcs")
    .update({ removed_at: new Date().toISOString() })
    .in("id", ids) // in-ok: one onboarding cohort of junior consultants
    .is("removed_at", null)
    .select("id");
  if (error) return { error: error.message };
  await logAudit(denied.profile.id, "onboarding.jcs_removed", undefined, `${data.length} JC(s)`);
  revalidatePath(PATH);
  return { removed: data.length };
}

export async function restoreOnboardingJc(id: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("onboarding_jcs")
    .update({ removed_at: null, removed_reason: null })
    .eq("id", id)
    .select("name")
    .single();
  if (error) return { error: error.message };
  await logAudit(denied.profile.id, "onboarding.jc_restored", data.name);
  revalidatePath(PATH);
  return {};
}

/**
 * Full replace of the quarter's onboarding meeting days, except that a day whose attendance
 * was already taken can't be removed (that would erase the record).
 */
export async function setOnboardingDates(quarterId: string, dates: string[]): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const wanted = [...new Set(dates)];
  const supabase = await createClient();

  const { data: current, error: readError } = await supabase
    .from("onboarding_meetings")
    .select("id, date, taken_at")
    .eq("quarter_id", quarterId);
  if (readError) return { error: readError.message };

  const wantedSet = new Set(wanted);
  const removing = current.filter((m) => !wantedSet.has(m.date));
  const locked = removing.filter((m) => m.taken_at);
  if (locked.length > 0) {
    return { error: `Attendance is already taken for ${locked.map((m) => m.date).join(", ")}. Those days can't be removed.` };
  }
  if (removing.length > 0) {
    const { error } = await supabase.from("onboarding_meetings").delete().in("id", removing.map((m) => m.id)); // in-ok: meetings in one onboarding cohort
    if (error) return { error: error.message };
  }
  const have = new Set(current.map((m) => m.date));
  const adding = wanted.filter((d) => !have.has(d));
  if (adding.length > 0) {
    const { error } = await supabase
      .from("onboarding_meetings")
      .insert(adding.map((date) => ({ quarter_id: quarterId, date })));
    if (error) return { error: error.message };
  }

  await logAudit(denied.profile.id, "onboarding.dates_updated", undefined, `${wanted.length} meeting day(s) set`);
  revalidatePath(PATH);
  return {};
}

/** Save attendance for one onboarding meeting. Every active JC gets a mark (unmarked = present). */
export async function submitOnboardingAttendance(
  meetingId: string,
  marks: Record<string, OnboardingMark>,
): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };

  const supabase = await createClient();
  const { data: meeting, error: meetingError } = await supabase
    .from("onboarding_meetings")
    .select("id, date, quarter_id")
    .eq("id", meetingId)
    .single();
  if (meetingError) return { error: meetingError.message };
  if (meeting.date > getOrgTodayDateString()) return { error: "Can't take attendance for a future date." };

  const { data: jcs, error: jcError } = await supabase
    .from("onboarding_jcs")
    .select("id")
    .eq("quarter_id", meeting.quarter_id)
    .is("removed_at", null);
  if (jcError) return { error: jcError.message };

  const rows = jcs.map((j) => {
    const mark = marks[j.id] ?? "present";
    return { meeting_id: meetingId, jc_id: j.id, mark: ONBOARDING_MARKS.includes(mark) ? mark : ("present" as const) };
  });

  // Replace marks for the active roster only; a removed JC's old mark for this meeting stays.
  const activeIds = jcs.map((j) => j.id);
  if (activeIds.length > 0) {
    const { error: delError } = await supabase
      .from("onboarding_marks")
      .delete()
      .eq("meeting_id", meetingId)
      .in("jc_id", activeIds); // in-ok: junior consultants in one cohort
    if (delError) return { error: delError.message };
    const { error: insError } = await supabase.from("onboarding_marks").insert(rows);
    if (insError) return { error: insError.message };
  }

  const { error: takenError } = await supabase
    .from("onboarding_meetings")
    .update({ taken_by: denied.profile.id, taken_at: new Date().toISOString() })
    .eq("id", meetingId);
  if (takenError) return { error: takenError.message };

  await logAudit(denied.profile.id, "onboarding.attendance_taken", meeting.date, `${rows.length} JC(s)`);
  revalidatePath(PATH);
  return {};
}

/** Absence thresholds. `minRatePercent` is 0-100; 0 turns a rule off. */
export async function updateOnboardingThresholds(input: {
  maxUnexcused: number;
  maxAbsences: number;
  minRatePercent: number;
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const whole = (n: number) => Number.isInteger(n) && n >= 0 && n <= 50;
  if (!whole(input.maxUnexcused) || !whole(input.maxAbsences)) {
    return { error: "Absence limits must be whole numbers from 0 to 50." };
  }
  if (!Number.isFinite(input.minRatePercent) || input.minRatePercent < 0 || input.minRatePercent > 100) {
    return { error: "Enter a percentage between 0 and 100." };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("org_settings").upsert(
    [
      { key: "onboarding_max_unexcused", value: String(input.maxUnexcused) },
      { key: "onboarding_max_absences", value: String(input.maxAbsences) },
      { key: "onboarding_min_rate", value: String(input.minRatePercent / 100) },
    ],
    { onConflict: "key" },
  );
  if (error) return { error: error.message };
  await logAudit(
    denied.profile.id,
    "settings.onboarding_thresholds_changed",
    undefined,
    `${input.maxUnexcused} unexcused, ${input.maxAbsences} absences, ${input.minRatePercent}% rate`,
  );
  revalidatePath(PATH);
  revalidatePath("/portal/admin/settings");
  return {};
}

/**
 * Pulls everyone at or above a score line from the applicant list into the JC roster, with the
 * name and email already on file. `dryRun` only counts. Skips anyone already on the roster.
 */
export async function importJcsFromApplicants(input: {
  quarterId: string;
  sourceQuarterId: string;
  cutoff: number;
  dryRun?: boolean;
}): Promise<ActionResult & { total?: number; fresh?: number; alreadyOnRoster?: number; noEmail?: number; added?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (!Number.isFinite(input.cutoff)) return { error: "Enter the score cutoff as a number." };

  const [rows, bundle] = await Promise.all([
    getApplicantRows(input.sourceQuarterId),
    getScoringBundle(input.sourceQuarterId, denied.profile.id),
  ]);
  const above = rows
    .filter((r) => r.hasApplication)
    .map((r) => ({
      ...r,
      total: combinedTotal(r.total, bundle.summaries.resume[r.id], bundle.summaries.interview[r.id]),
    }))
    .filter((r) => meetsCutoff(r.total, input.cutoff));

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("onboarding_jcs")
    .select("name, email")
    .eq("quarter_id", input.quarterId)
    .is("removed_at", null);
  if (readError) return { error: readError.message };
  const have = new Set(existing.flatMap((e) => [e.name.toLowerCase(), ...(e.email ? [e.email.toLowerCase()] : [])]));

  const fresh = above.filter((r) => {
    const email = r.email?.trim().toLowerCase();
    return !have.has(r.name.trim().toLowerCase()) && !(email && have.has(email));
  });
  const summary = {
    total: above.length,
    fresh: fresh.length,
    alreadyOnRoster: above.length - fresh.length,
    noEmail: fresh.filter((r) => !r.email?.trim()).length,
  };
  if (input.dryRun || fresh.length === 0) return summary;

  const { error } = await supabase.from("onboarding_jcs").insert(
    fresh.map((r) => ({
      quarter_id: input.quarterId,
      name: r.name.trim(),
      email: r.email?.trim().toLowerCase() || null,
    })),
  );
  if (error) return { error: error.message };
  // Remember the JC line for next time (separate from the interview cutoff).
  await supabase
    .from("org_settings")
    .upsert({ key: RECRUIT_SETTING_KEYS.jcCutoff, value: String(input.cutoff) }, { onConflict: "key" });
  await logAudit(denied.profile.id, "onboarding.jcs_imported", undefined, `${fresh.length} JC(s) at cutoff ${input.cutoff}`);
  revalidatePath(PATH);
  return { ...summary, added: fresh.length };
}

/**
 * The same shape as team attendance, so the Attendance page can show JC onboarding as one more group:
 * only the exceptions are sent and everyone else is present. Like teams, a past day that already has a
 * record is locked here (the Onboarding admin page is where those get corrected).
 */
export async function submitJcAttendance(input: {
  date: string;
  excusedIds: string[];
  unexcusedIds: string[];
  tardyIds: string[];
}): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const quarter = await getActiveQuarter();
  if (!quarter) return { error: "No active quarter." };

  const today = getOrgTodayDateString();
  if (input.date > today) return { error: "Can't log attendance for a future date." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("onboarding_meetings")
    .select("id, taken_at")
    .eq("quarter_id", quarter.id)
    .eq("date", input.date)
    .maybeSingle();
  if (input.date < today && existing?.taken_at) {
    return { error: "Attendance for that past date is already logged. Edit it from Admin > People > Onboarding." };
  }

  let meetingId = existing?.id;
  if (!meetingId) {
    const { data: created, error } = await supabase
      .from("onboarding_meetings")
      .insert({ quarter_id: quarter.id, date: input.date })
      .select("id")
      .single();
    if (error) return { error: error.message };
    meetingId = created.id;
  }

  const marks: Record<string, OnboardingMark> = {};
  for (const id of input.tardyIds) marks[id] = "tardy";
  for (const id of input.excusedIds) marks[id] = "excused";
  for (const id of input.unexcusedIds) marks[id] = "unexcused";
  const result = await submitOnboardingAttendance(meetingId, marks);
  if (!result.error) revalidatePath("/portal/attendance");
  return result;
}

/** A day's saved exceptions for the JC group (null when nothing is logged for that date). */
export async function fetchJcSessionForDate(date: string): Promise<{ marks: { id: string; mark: OnboardingMark }[] } | null> {
  const denied = await requireExec();
  if (denied.error) return null;
  const quarter = await getActiveQuarter();
  if (!quarter) return null;
  const supabase = await createClient();
  const { data: meeting } = await supabase
    .from("onboarding_meetings")
    .select("id, taken_at")
    .eq("quarter_id", quarter.id)
    .eq("date", date)
    .maybeSingle();
  if (!meeting?.taken_at) return null;
  const { data: rows } = await supabase
    .from("onboarding_marks")
    .select("jc_id, mark, jc:onboarding_jcs!inner(removed_at)")
    .eq("meeting_id", meeting.id)
    .neq("mark", "present");
  return {
    marks: ((rows ?? []) as unknown as { jc_id: string; mark: OnboardingMark; jc: { removed_at: string | null } }[])
      .filter((r) => !r.jc.removed_at)
      .map((r) => ({ id: r.jc_id, mark: r.mark })),
  };
}


const CHAPTER_EMAIL = /^[^\s@]+@180dc\.org$/i;

/** Save (or clear) one JC's 180DC address. */
export async function setJcChapterEmail(id: string, email: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const value = email.trim().toLowerCase();
  if (value && !CHAPTER_EMAIL.test(value)) return { error: "Must be a @180dc.org address." };
  const supabase = await createClient();
  const { error } = await supabase.from("onboarding_jcs").update({ chapter_email: value || null }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(PATH);
  return {};
}

/**
 * Paste lines of "Name, name@180dc.org" and fill in each matching JC's 180DC address.
 * Names match case-insensitively; a line with only an email matches on the JC's personal email.
 */
export async function matchJcChapterEmails(
  quarterId: string,
  text: string,
): Promise<ActionResult & { matched?: number; unmatched?: string[] }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data: jcs, error: readError } = await supabase
    .from("onboarding_jcs")
    .select("id, name, email")
    .eq("quarter_id", quarterId)
    .is("removed_at", null);
  if (readError) return { error: readError.message };

  const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
  const byName = new Map(jcs.map((j) => [norm(j.name), j.id]));
  const matches = new Map<string, string>();
  const unmatched: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/[\t,;]/).map((p) => p.trim()).filter(Boolean);
    const email = parts.find((p) => CHAPTER_EMAIL.test(p))?.toLowerCase();
    const name = parts.filter((p) => !p.includes("@")).join(" ");
    const id = name ? byName.get(norm(name)) : undefined;
    if (!email || !id) {
      unmatched.push(line);
      continue;
    }
    matches.set(id, email);
  }
  for (const [id, email] of matches) {
    const { error } = await supabase.from("onboarding_jcs").update({ chapter_email: email }).eq("id", id);
    if (error) return { error: error.message };
  }
  if (matches.size > 0) await logAudit(denied.profile.id, "onboarding.chapter_emails_set", undefined, `${matches.size} JC(s)`);
  revalidatePath(PATH);
  return { matched: matches.size, unmatched };
}

/**
 * End of the JC cycle: create a consultant account (default password, forced reset) for each selected
 * JC that has a 180DC email, so they get portal access. A JC whose account already exists is just marked done.
 */
export async function makeJcsConsultants(
  ids: string[],
): Promise<ActionResult & { created?: number; linked?: number; failed?: { name: string; message: string }[] }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (ids.length === 0) return { error: "Select at least one JC." };

  const supabase = await createClient();
  const { data: jcs, error: readError } = await supabase
    .from("onboarding_jcs")
    .select("id, name, chapter_email, promoted_at")
    .in("id", ids) // in-ok: one onboarding cohort of junior consultants
    .is("removed_at", null);
  if (readError) return { error: readError.message };

  const todo = jcs.filter((j) => !j.promoted_at);
  const failed: { name: string; message: string }[] = [];
  const ready = todo.filter((j) => {
    if (j.chapter_email) return true;
    failed.push({ name: j.name, message: "No 180DC email yet." });
    return false;
  });
  if (ready.length === 0) return { created: 0, linked: 0, failed };

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("profiles")
    .select("id, email")
    .in("email", ready.map((j) => j.chapter_email!)); // in-ok: one cohort's addresses
  const existingByEmail = new Map((existing ?? []).map((p) => [p.email.toLowerCase(), p.id]));

  const fresh = ready.filter((j) => !existingByEmail.has(j.chapter_email!));
  const result = fresh.length
    ? await bulkCreateMembers(fresh.map((j) => ({ name: j.name, email: j.chapter_email! })))
    : { results: [] };
  if (result.error) return { error: result.error };
  const createdOk = new Set((result.results ?? []).filter((r) => r.status === "created").map((r) => r.email));
  for (const r of result.results ?? []) if (r.status === "error") failed.push({ name: r.name, message: r.message ?? "Failed." });

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, email")
    .in("email", ready.map((j) => j.chapter_email!)); // in-ok: one cohort's addresses
  const idByEmail = new Map((profiles ?? []).map((p) => [p.email.toLowerCase(), p.id]));

  const now = new Date().toISOString();
  let created = 0;
  let linked = 0;
  for (const j of ready) {
    const email = j.chapter_email!;
    const userId = idByEmail.get(email);
    if (!userId || (!createdOk.has(email) && !existingByEmail.has(email))) continue;
    const { error } = await supabase
      .from("onboarding_jcs")
      .update({ promoted_at: now, promoted_user_id: userId })
      .eq("id", j.id);
    if (error) {
      failed.push({ name: j.name, message: error.message });
      continue;
    }
    if (createdOk.has(email)) created++;
    else linked++;
  }
  await logAudit(denied.profile.id, "onboarding.jcs_made_consultants", undefined, `${created} created, ${linked} already had accounts`);
  revalidatePath(PATH);
  revalidatePath("/portal/admin");
  return { created, linked, failed };
}


/** Email the welcome (login + profile walkthrough) to JCs who are now consultants. Goes to their personal email when we have it. */
export async function sendJcWelcomeEmails(
  ids: string[],
): Promise<ActionResult & { sent?: number; failed?: { name: string; message: string }[] }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (ids.length === 0) return { error: "Select at least one JC." };

  const supabase = await createClient();
  const { data: jcs, error: readError } = await supabase
    .from("onboarding_jcs")
    .select(WELCOME_RECIPIENT_COLUMNS)
    .in("id", ids) // in-ok: one onboarding cohort of junior consultants
    .is("removed_at", null);
  if (readError) return { error: readError.message };

  const result = await deliverWelcomeEmails(supabase, jcs);
  if (result.error) return { error: result.error };
  if (result.sent > 0) await logAudit(denied.profile.id, "onboarding.welcome_emails_sent", undefined, `${result.sent} JC(s)`);
  revalidatePath(PATH);
  return { sent: result.sent, failed: result.failed };
}

/**
 * Schedule the welcome email for a Pacific date and time ("YYYY-MM-DD", "HH:MM"). The
 * welcome-emails schedule checks every 15 minutes, so it lands within about half an hour.
 */
export async function scheduleJcWelcomeEmails(
  ids: string[],
  date: string,
  time: string,
): Promise<ActionResult & { scheduled?: number; skipped?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  if (ids.length === 0) return { error: "Select at least one JC." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return { error: "Pick a date and time." };
  const sendAt = zonedDateTimeToUtc(date, time);
  if (sendAt.getTime() <= Date.now()) return { error: "Pick a time in the future." };
  if (!(await getDefaultBulkPassword())) return { error: "Set a default password in Admin > Settings first." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("onboarding_jcs")
    .update({ welcome_send_at: sendAt.toISOString(), welcome_error: null })
    .in("id", ids) // in-ok: one onboarding cohort of junior consultants
    .is("removed_at", null)
    .not("promoted_at", "is", null)
    .not("chapter_email", "is", null)
    .select("id");
  if (error) return { error: error.message };
  if (data.length > 0) {
    await logAudit(denied.profile.id, "onboarding.welcome_emails_scheduled", undefined, `${data.length} JC(s) for ${date} ${time} Pacific`);
  }
  revalidatePath(PATH);
  return { scheduled: data.length, skipped: ids.length - data.length };
}

/** Cancel a scheduled welcome email that hasn't gone out yet. */
export async function cancelJcWelcomeSchedule(ids: string[]): Promise<ActionResult & { cancelled?: number }> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("onboarding_jcs")
    .update({ welcome_send_at: null })
    .in("id", ids) // in-ok: one onboarding cohort of junior consultants
    .not("welcome_send_at", "is", null)
    .select("id");
  if (error) return { error: error.message };
  if (data.length > 0) await logAudit(denied.profile.id, "onboarding.welcome_schedule_cancelled", undefined, `${data.length} JC(s)`);
  revalidatePath(PATH);
  return { cancelled: data.length };
}

/** Sends one JC's real welcome email (their name, 180DC login, start quarter) to the signed-in exec. */
export async function sendWelcomePreviewForJc(id: string): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const supabase = await createClient();
  const { data: jc, error } = await supabase
    .from("onboarding_jcs")
    .select(WELCOME_RECIPIENT_COLUMNS)
    .eq("id", id)
    .is("removed_at", null)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!jc) return { error: "That JC isn't on the roster." };
  return deliverWelcomePreview(supabase, jc, denied.profile.email);
}

/** Sends the welcome email to the signed-in exec with sample details, so they can see exactly what JCs get. */
export async function sendWelcomePreview(): Promise<ActionResult> {
  const denied = await requireExec();
  if (denied.error) return { error: denied.error };
  const password = await getDefaultBulkPassword();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!password || !siteUrl) return { error: "Set a default password and NEXT_PUBLIC_SITE_URL first." };
  const supabase = await createClient();
  const [links, { data: active }] = await Promise.all([
    getWelcomeLinks(),
    supabase.from("quarters").select("name").eq("is_active", true).maybeSingle(),
  ]);
  const content = buildConsultantWelcomeEmail({
    firstName: denied.profile.name.split(" ")[0],
    chapterEmail: "first.last@180dc.org",
    password,
    siteUrl,
    startQuarter: quarterAfter(active?.name),
    ...links,
  });
  try {
    await sendEmail({ to: denied.profile.email, ...content, subject: `[Preview] ${content.subject}` });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Send failed." };
  }
  return {};
}
