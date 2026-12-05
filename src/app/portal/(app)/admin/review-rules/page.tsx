import { redirect } from "next/navigation";

/** The AI review rules moved into Setup > Settings. Old bookmarks land there. */
export default function ReviewRulesRedirect() {
  redirect("/portal/admin/settings#review-rules");
}
