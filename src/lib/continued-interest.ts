import { parseCsvText } from "@/lib/csv-parse";
import { compareByRole, isExec } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/supabase/database.types";

export type SheetAnswer = "yes" | "no" | "other";

export interface SheetResponse {
  /** "row-<n>": n is the 1-based data row, so an exec's manual match can point at one response. */
  key: string;
  name: string;
  answer: SheetAnswer;
  comment: string;
  at: Date;
}

/** Case, spacing, accents and apostrophe style never make two spellings of a name different. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’‘`´.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Google Forms stamps "M/D/YYYY H:mm:ss". Read as UTC so the date never shifts with the viewer's timezone. */
function parseTimestamp(text: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text.trim());
  if (!m) return null;
  const [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [h, min, sec] = [Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)];
  if (month < 1 || month > 12 || day < 1 || day > 31 || h > 23 || min > 59 || sec > 59) return null;
  return new Date(Date.UTC(year, month - 1, day, h, min, sec));
}

function toAnswer(text: string): SheetAnswer {
  const a = text.trim().toLowerCase();
  return a === "yes" ? "yes" : a === "no" ? "no" : "other";
}

/** Reads the pasted form sheet (tab- or comma-separated) by header text, so column order doesn't matter. */
export function parseContinuedSheet(text: string): { responses: SheetResponse[]; errors: string[] } {
  if (!text.trim()) return { responses: [], errors: ["Paste the form responses first."] };
  const firstLine = text.split(/\r?\n/, 1)[0];
  const rows = parseCsvText(text, firstLine.includes("\t") ? "\t" : ",");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const timeCol = header.findIndex((h) => h.startsWith("timestamp"));
  const nameCol = header.indexOf("name");
  const answerCol = header.findIndex((h) => h.includes("continue"));
  const commentCol = header.findIndex((h) => h.includes("comment") || h.includes("feedback"));
  if (timeCol < 0 || nameCol < 0 || answerCol < 0) {
    return { responses: [], errors: ["Couldn't find the Name, Timestamp and continue columns."] };
  }

  const responses: SheetResponse[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, i) => {
    const name = (cells[nameCol] ?? "").trim();
    if (!name) return;
    const at = parseTimestamp(cells[timeCol] ?? "");
    if (!at) {
      errors.push(`Row ${i + 1} (${name}): couldn't read the date "${(cells[timeCol] ?? "").trim()}".`);
      return;
    }
    responses.push({
      key: `row-${i + 1}`,
      name,
      answer: toAnswer(cells[answerCol] ?? ""),
      comment: commentCol >= 0 ? (cells[commentCol] ?? "").trim() : "",
      at,
    });
  });
  return { responses, errors };
}

export interface ReviewMember {
  id: string;
  name: string;
  role: UserRole;
}

export type ReviewReason = "said-no" | "no-response" | "exec" | "no-response-lead" | "unclear-answer" | "shared-name";

export interface ReviewRow {
  member: ReviewMember;
  response: SheetResponse | null;
  reason: ReviewReason | null;
}

export interface Review {
  continuing: ReviewRow[];
  notContinuing: ReviewRow[];
  needsLook: ReviewRow[];
  /** Latest responses in the round whose name matches no active member. */
  unmatched: SheetResponse[];
}

const LEAD_ROLES: UserRole[] = ["project_manager", "senior_consultant"];

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function later(a: SheetResponse, b: SheetResponse): SheetResponse {
  return b.at.getTime() >= a.at.getTime() ? b : a;
}

/**
 * Sorts every active member by their answer in the current round. Only responses on or after `since` count,
 * the latest per name wins, and the sheet's emails are never used. `assignments` maps a response key to the
 * member an exec chose for a name that matched nobody.
 */
export function buildReview(
  members: ReviewMember[],
  responses: SheetResponse[],
  opts: { since: Date; assignments?: Record<string, string> },
): Review | { error: string } {
  const inRound = responses.filter((r) => r.at.getTime() >= opts.since.getTime());
  if (inRound.length === 0) {
    return { error: `No responses on or after ${formatDate(opts.since)}. Check the date, or that you pasted the right sheet.` };
  }

  const latestByName = new Map<string, SheetResponse>();
  for (const r of inRound) {
    const k = normalizeName(r.name);
    const prev = latestByName.get(k);
    latestByName.set(k, prev ? later(prev, r) : r);
  }

  const memberCountByName = new Map<string, number>();
  for (const m of members) {
    const k = normalizeName(m.name);
    memberCountByName.set(k, (memberCountByName.get(k) ?? 0) + 1);
  }

  const assignedTo = new Map<string, SheetResponse>(); // member id -> latest response an exec assigned to them
  const claimed = new Set<string>(); // response keys that found a member
  for (const r of latestByName.values()) {
    const memberId = opts.assignments?.[r.key];
    if (!memberId || !members.some((m) => m.id === memberId)) continue;
    const prev = assignedTo.get(memberId);
    assignedTo.set(memberId, prev ? later(prev, r) : r);
    claimed.add(r.key);
  }

  const review: Review = { continuing: [], notContinuing: [], needsLook: [], unmatched: [] };
  for (const m of members) {
    const k = normalizeName(m.name);
    if ((memberCountByName.get(k) ?? 0) > 1) {
      const shared = latestByName.get(k);
      if (shared) claimed.add(shared.key);
      review.needsLook.push({ member: m, response: null, reason: "shared-name" });
      continue;
    }
    const byName = latestByName.get(k) ?? null;
    if (byName) claimed.add(byName.key);
    const assigned = assignedTo.get(m.id) ?? null;
    const r = byName && assigned ? later(byName, assigned) : (byName ?? assigned);

    if (isExec(m.role)) {
      (r?.answer === "yes" ? review.continuing : review.needsLook).push({ member: m, response: r, reason: r?.answer === "yes" ? null : "exec" });
    } else if (!r) {
      if (LEAD_ROLES.includes(m.role)) review.needsLook.push({ member: m, response: null, reason: "no-response-lead" });
      else review.notContinuing.push({ member: m, response: null, reason: "no-response" });
    } else if (r.answer === "yes") review.continuing.push({ member: m, response: r, reason: null });
    else if (r.answer === "no") review.notContinuing.push({ member: m, response: r, reason: "said-no" });
    else review.needsLook.push({ member: m, response: r, reason: "unclear-answer" });
  }

  review.unmatched = [...latestByName.values()].filter((r) => !claimed.has(r.key));
  const byRole = (a: ReviewRow, b: ReviewRow) => compareByRole(a.member, b.member);
  review.continuing.sort(byRole);
  review.notContinuing.sort(byRole);
  review.needsLook.sort(byRole);
  return review;
}
