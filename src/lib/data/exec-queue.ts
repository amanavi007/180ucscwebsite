import "server-only";
import { getAdminAttention } from "@/lib/data/admin-attention";
import { getAttendanceData } from "@/lib/data/recruit-import";
import { getScoringBundle, type ScoringBundle } from "@/lib/data/recruit-scoring";
import { getInterviewSlots, getInvitees } from "@/lib/data/interview";
import type { AttentionItem } from "@/lib/admin-attention";

/**
 * The "Needs you" queue shown on an exec's Home and on Today. Each source is read on its own: one that fails is named in
 * `failed` instead of being left out silently, so a failure never reads as "nothing to do".
 */
export async function getExecQueue(
  quarterId: string | null,
  profileId: string,
): Promise<{ items: AttentionItem[]; failed: string[]; scoring: ScoringBundle | null }> {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [attendance, scoring, invitees, slots] = await Promise.all([
    quarterId ? getAttendanceData(quarterId).catch(() => null) : Promise.resolve(undefined),
    quarterId ? getScoringBundle(quarterId, profileId).catch(() => null) : Promise.resolve(undefined),
    getInvitees().catch(() => null),
    getInterviewSlots().catch(() => null),
  ]);
  const waiting = invitees ? invitees.filter((i) => !i.booking).length : null;
  const openSlots = slots ? slots.filter((s) => s.published && s.bookingStatus === "open" && s.date >= today).length : null;
  // `undefined` means "no quarter, so not applicable"; `null` means the read failed.
  const { items, failed } = await getAdminAttention(quarterId, {
    bookingsToMark: attendance === undefined ? undefined : attendance ? attendance.toMark.length : null,
    applicantsWithoutReviewer: scoring === undefined ? undefined : scoring ? scoring.dashboard.totals.unassigned : null,
    interviewSlotShortfall: waiting !== null && openSlots !== null ? Math.max(0, waiting - openSlots) : null,
  });
  return { items, failed, scoring: scoring ?? null };
}
