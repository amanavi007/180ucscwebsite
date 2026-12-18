import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Who led a team in this quarter: user id -> "pm" or "sc" (a PM on one team and SC on another counts as PM). */
export async function getQuarterLeads(quarterId: string): Promise<Record<string, "pm" | "sc">> {
  const supabase = await createClient();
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
