import "server-only";
import { getConsultantStatsRollup } from "@/lib/data/consultant-stats";
import { getAttendanceAlertThreshold } from "@/lib/data/org-settings";
import { getPlansForQuarter } from "@/lib/data/team-builder";
import { getPendingTeamSubmissionCount } from "@/lib/data/team-page";
import { getOutreachAttentionCounts } from "@/lib/data/outreach";
import { getPendingTaskReviewCount } from "@/lib/data/task-reviews";
import { getCurrentProfile } from "@/lib/data/profile";
import { getFinanceAttentionCounts } from "@/lib/data/finance";
import {
  buildAttentionItems,
  countBelowThreshold,
  hasUnfinalizedDraft,
  type AttentionItem,
} from "@/lib/admin-attention";

function valueOrNull<T>(result: PromiseSettledResult<T>): T | null {
  if (result.status === "fulfilled") return result.value;
  console.error("Admin attention source failed:", result.reason);
  return null;
}

/**
 * Each source is fetched independently: if one fails it is dropped (and logged)
 * instead of breaking the hub.
 */
export async function getAdminAttentionItems(
  quarterId: string | null,
  recruiting: { bookingsToMark?: number | null; applicantsWithoutReviewer?: number | null; interviewSlotShortfall?: number | null } = {},
): Promise<AttentionItem[]> {
  return (await getAdminAttention(quarterId, recruiting)).items;
}

/** The same queue, plus the names of the checks that could not be read, so a failure is never shown as "nothing to do". */
export async function getAdminAttention(
  quarterId: string | null,
  /** Recruiting numbers the page has already fetched, so they are not fetched twice. */
  recruiting: { bookingsToMark?: number | null; applicantsWithoutReviewer?: number | null; interviewSlotShortfall?: number | null } = {},
): Promise<{ items: AttentionItem[]; failed: string[] }> {
  const [stats, plans, pending, outreach, taskReviews, finance] = await Promise.allSettled([
    quarterId
      ? Promise.all([getConsultantStatsRollup(quarterId), getAttendanceAlertThreshold(true)])
      : Promise.resolve(null),
    quarterId ? getPlansForQuarter(quarterId) : Promise.resolve(null),
    getPendingTeamSubmissionCount(),
    getOutreachAttentionCounts(),
    getCurrentProfile().then((p) => getPendingTaskReviewCount(p.id)),
    getFinanceAttentionCounts(),
  ]);

  const statsValue = valueOrNull(stats);
  const plansValue = valueOrNull(plans);
  const outreachValue = valueOrNull(outreach);
  const financeValue = valueOrNull(finance);

  const failed = [
    quarterId && !statsValue ? "Attendance" : null,
    quarterId && !plansValue ? "Team drafts" : null,
    valueOrNull(pending) === null ? "Team page" : null,
    !outreachValue ? "Outreach" : null,
    valueOrNull(taskReviews) === null ? "Work reviews" : null,
    !financeValue ? "Finance" : null,
    recruiting.bookingsToMark === null ? "Info sessions" : null,
    recruiting.applicantsWithoutReviewer === null ? "Scoring" : null,
    recruiting.interviewSlotShortfall === null ? "Interviews" : null,
  ].filter((n): n is string => !!n);

  const items = buildAttentionItems({
    quarterId,
    lowAttendance: statsValue ? countBelowThreshold(statsValue[0], statsValue[1]) : null,
    draftUnfinalized: plansValue ? hasUnfinalizedDraft(plansValue) : null,
    pendingTeamSubmissions: valueOrNull(pending),
    taskReviews: valueOrNull(taskReviews),
    outreachReplies: outreachValue?.replies ?? null,
    outreachNeedsAttention: outreachValue?.needsAttention ?? null,
    financeNeedsPool: financeValue?.financeNeedsPool ?? null,
    financeOwedOld: financeValue?.financeOwedOld ?? null,
    financeStale: financeValue?.financeStale ?? null,
    financeUnsigned: financeValue?.financeUnsigned ?? null,
    financeUnpaid: financeValue?.financeUnpaid ?? null,
    ...recruiting,
  });
  return { items, failed };
}
