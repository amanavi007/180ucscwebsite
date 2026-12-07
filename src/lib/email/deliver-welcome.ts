import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getDefaultBulkPassword, getWelcomeLinks } from "@/lib/data/org-settings";
import { sendEmail } from "@/lib/email/send";
import { buildConsultantWelcomeEmail, quarterAfter } from "@/lib/email/consultant-welcome";

type Client = SupabaseClient<Database>;

export interface WelcomeRecipient {
  id: string;
  name: string;
  email: string | null;
  chapter_email: string | null;
  promoted_at: string | null;
  quarter_id: string;
}

export const WELCOME_RECIPIENT_COLUMNS = "id, name, email, chapter_email, promoted_at, quarter_id";

export interface DeliverResult {
  error?: string;
  sent: number;
  failed: { id: string; name: string; message: string }[];
}

/**
 * Sends the Consultant offer email to each JC and marks them welcomed (clearing any schedule).
 * Shared by the Send button (exec's own client) and the welcome-emails schedule (admin client).
 */
export async function deliverWelcomeEmails(supabase: Client, jcs: WelcomeRecipient[]): Promise<DeliverResult> {
  const password = await getDefaultBulkPassword(supabase);
  if (!password) return { error: "Set a default password in Admin > Settings first.", sent: 0, failed: [] };
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) return { error: "NEXT_PUBLIC_SITE_URL is not set.", sent: 0, failed: [] };

  const quarterIds = [...new Set(jcs.map((j) => j.quarter_id))];
  const [links, { data: quarters }] = await Promise.all([
    getWelcomeLinks(supabase),
    supabase.from("quarters").select("id, name").in("id", quarterIds), // in-ok: the cohort's quarter(s)
  ]);
  const quarterName = new Map((quarters ?? []).map((q) => [q.id, q.name]));

  const failed: DeliverResult["failed"] = [];
  let sent = 0;
  for (const j of jcs) {
    if (!j.promoted_at || !j.chapter_email) {
      failed.push({ id: j.id, name: j.name, message: "Make them a consultant first." });
      continue;
    }
    const content = buildConsultantWelcomeEmail({
      firstName: j.name.split(" ")[0],
      chapterEmail: j.chapter_email,
      password,
      siteUrl,
      // They start the quarter after the one they trained in.
      startQuarter: quarterAfter(quarterName.get(j.quarter_id)),
      ...links,
    });
    try {
      await sendEmail({ to: j.email ?? j.chapter_email, ...content });
      await supabase
        .from("onboarding_jcs")
        .update({ welcomed_at: new Date().toISOString(), welcome_send_at: null, welcome_error: null })
        .eq("id", j.id);
      sent++;
    } catch (err) {
      failed.push({ id: j.id, name: j.name, message: err instanceof Error ? err.message : "Send failed." });
    }
  }
  return { sent, failed };
}
