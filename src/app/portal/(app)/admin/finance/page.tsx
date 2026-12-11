import { redirect } from "next/navigation";

/** The Overview page was folded into the Ledger (pool balances, "Needs you", handoff). Old links land there. */
export default function FinanceIndexPage() {
  redirect("/portal/admin/finance/ledger");
}
