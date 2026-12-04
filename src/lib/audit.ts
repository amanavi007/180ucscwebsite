import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Best-effort audit write -- failures are logged but never thrown, so a
 * logging hiccup can't block the real admin action that already succeeded.
 */
export async function logAudit(
  actorId: string,
  action: string,
  targetLabel?: string | null,
  detail?: string | null,
  /** What the row is about, so "everything that happened to X" is one indexed query. */
  entity?: { type: string; id: string; changes?: Json },
) {
  const supabase = await createClient();
  const { error } = await supabase.from("audit_log").insert({
    actor_id: actorId,
    action,
    target_label: targetLabel ?? null,
    detail: detail ?? null,
    entity_type: entity?.type ?? null,
    entity_id: entity?.id ?? null,
    changes: entity?.changes ?? null,
  });
  if (error) console.error("audit log write failed:", error.message);
}
