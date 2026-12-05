import "server-only";
import { getFinanceAttentionCounts } from "@/lib/data/finance";
import { getOutreachAttentionCounts } from "@/lib/data/outreach";
import { getPendingTaskReviewCount } from "@/lib/data/task-reviews";
import { buildAttentionItems } from "@/lib/admin-attention";
import { railAttentionFromItems, type RailAttention } from "@/lib/rail-attention";

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: RailAttention }>();

/**
 * The dots on the admin rail. Three cheap reads (outreach replies, finance, your task reviews), kept for a minute per
 * person so moving between pages does not repeat them. A failing source is left out, never an error.
 */
export async function getRailAttention(execId: string): Promise<RailAttention> {
  const hit = cache.get(execId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const [outreach, finance, taskReviews] = await Promise.allSettled([
    getOutreachAttentionCounts(),
    getFinanceAttentionCounts(),
    getPendingTaskReviewCount(execId),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  const o = ok(outreach);
  const f = ok(finance);
  const value = railAttentionFromItems(
    buildAttentionItems({
      quarterId: null,
      lowAttendance: null,
      draftUnfinalized: null,
      pendingTeamSubmissions: null,
      taskReviews: ok(taskReviews),
      outreachReplies: o?.replies ?? null,
      outreachNeedsAttention: o?.needsAttention ?? null,
      financeNeedsPool: f?.financeNeedsPool ?? null,
      financeOwedOld: f?.financeOwedOld ?? null,
      financeStale: f?.financeStale ?? null,
      financeUnsigned: f?.financeUnsigned ?? null,
      financeUnpaid: f?.financeUnpaid ?? null,
    }),
  );
  cache.set(execId, { at: Date.now(), value });
  return value;
}
