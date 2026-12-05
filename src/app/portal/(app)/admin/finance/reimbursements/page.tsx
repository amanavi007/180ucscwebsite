import { redirect } from "next/navigation";

/** Reimbursements moved into Finance > Owed. */
export default function ReimbursementsRedirect() {
  redirect("/portal/admin/finance/owed#reimbursements");
}
