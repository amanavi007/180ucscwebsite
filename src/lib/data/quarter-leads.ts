import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { createAdminClient } from "@/lib/supabase/admin";

/** Who led a team in this quarter: user id -> "pm" or "sc" (a PM on one team and SC on another counts as PM). */
/** Pass the service-role client for pages with no signed-in user (the public team page). */
export async function getQuarterLeads(
  quarterId: string,
  client?: ReturnType<typeof createAdminClient>,
): Promise<Record<string, "pm" | "sc">> {
  const supabase = client ?? (await createClient());
  const { data, error } = await supabase
    .from("memberships")
    .select("user_id, team_role, project:projects!inner(quarter_id)")
    .eq("project.quarter_id", quarterId)
    .in("team_role", ["pm", "sc"]);
  if (error) throw error;

  const leads: Record<string, "pm" | "sc"> = {};
  for (const row of data) {
    const role = row.team_role === "pm" ? "pm" : "sc";
    if (leads[row.user_id] !== "pm") leads[row.user_id] = role;
  }
  return leads;
}
