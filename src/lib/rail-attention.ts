import { ADMIN_NAV_LINKS, type AdminGroup } from "@/components/layout/nav-links";
import { getAdminLocation } from "@/lib/admin-nav";
import type { AttentionItem, AttentionKind } from "@/lib/admin-attention";

/** What the admin rail shows for one place: a plain dot when something is late, and a sentence for when the rail is open. */
export interface RailPlaceNote {
  dot: boolean;
  text: string | null;
}
export type RailAttention = Partial<Record<AdminGroup, RailPlaceNote>>;

/**
 * Only things that are late or blocking get a dot. Everything else still appears as the sentence under the place's
 * name when the rail is open, so the closed rail stays calm.
 */
const URGENT: ReadonlySet<AttentionKind> = new Set<AttentionKind>([
  "outreach-replies",
  "finance-owed",
  "finance-stale",
  "finance-unsigned",
  "task-reviews",
]);

export function railAttentionFromItems(items: AttentionItem[]): RailAttention {
  const out: RailAttention = {};
  for (const item of items) {
    const path = item.href.split(/[?#]/)[0];
    const key = getAdminLocation(path, ADMIN_NAV_LINKS)?.areaKey as AdminGroup | undefined;
    if (!key) continue;
    const cur = out[key] ?? { dot: false, text: null };
    out[key] = { dot: cur.dot || URGENT.has(item.kind), text: cur.text ?? item.label };
  }
  return out;
}
