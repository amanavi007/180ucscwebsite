import { redirect } from "next/navigation";

/** Old address, kept for bookmarks and sent emails. */
export default function Page() {
  redirect("/portal/admin/applicants/interviews");
}
