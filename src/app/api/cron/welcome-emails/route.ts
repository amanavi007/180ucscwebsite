import { createAdminClient } from "@/lib/supabase/admin";
import { deliverWelcomeEmails, WELCOME_RECIPIENT_COLUMNS } from "@/lib/email/deliver-welcome";

// Always run fresh; this reads the clock and the database.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Left on a claimed row until its send finishes, so a run that dies mid-way shows up on the roster
// instead of the email silently never going out.
const UNFINISHED = "The scheduled send didn't finish. Send it again.";

/**
 * Sends consultant welcome emails whose scheduled time has passed. Called every 15 minutes by the
 * welcome-emails Vercel Schedule (vercel.json). System job with no signed-in user, so it uses the
 * admin client; auth is the same CRON_SECRET bearer check as the other cron routes.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const supabase = createAdminClient();

  // Claim due rows in one update so an overlapping run can't send the same email twice.
  const { data: due, error } = await supabase
    .from("onboarding_jcs")
    .update({ welcome_send_at: null, welcome_error: UNFINISHED })
    .lte("welcome_send_at", new Date().toISOString())
    .is("removed_at", null)
    .select(WELCOME_RECIPIENT_COLUMNS);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (due.length === 0) return Response.json({ sent: 0 });

  const result = await deliverWelcomeEmails(supabase, due);
  const failures = result.error
    ? due.map((j) => ({ id: j.id, message: result.error! }))
    : result.failed.map((f) => ({ id: f.id, message: f.message }));
  for (const f of failures) {
    await supabase.from("onboarding_jcs").update({ welcome_error: f.message }).eq("id", f.id);
  }
  if (failures.length > 0) console.error("welcome emails failed:", failures);
  return Response.json({ sent: result.sent, failed: failures.length });
}
