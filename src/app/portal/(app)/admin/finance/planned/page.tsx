import { redirect } from "next/navigation";

/** Planned expenses moved to the bottom of Finance > Ledger. */
export default function PlannedRedirect() {
  redirect("/portal/admin/finance/ledger#planned");
}
