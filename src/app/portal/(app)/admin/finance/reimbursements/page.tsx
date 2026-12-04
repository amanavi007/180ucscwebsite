import type { Metadata } from "next";
import { getFinanceSnapshot } from "@/lib/data/finance";
import { getOrgTodayDateString, parseLocalDate } from "@/lib/date";
import { computeOwed } from "@/lib/finance/owed";
import { ReimbursementsView, type OwedGroup } from "./reimbursements-view";

export const metadata: Metadata = { title: "Reimbursements" };

const DAY_MS = 86_400_000;

export default async function ReimbursementsPage() {
  const { entries, allocations, people } = await getFinanceSnapshot();
  const names = new Map(people.map((p) => [p.id, p.name]));
  const today = parseLocalDate(getOrgTodayDateString()).getTime();

  const groups: OwedGroup[] = [...computeOwed(entries, allocations).entries()]
    .map(([memberId, list]) => ({
      memberId,
      name: names.get(memberId) ?? "Unknown",
      totalCents: list.reduce((s, o) => s + o.owedCents, 0),
      oldestDays: Math.max(0, Math.round((today - parseLocalDate(list[0].expense.date).getTime()) / DAY_MS)),
      items: list.map((o) => ({ id: o.expense.id, description: o.expense.description, date: o.expense.date, owedCents: o.owedCents })),
      paybacks: entries
        .filter((e) => e.type === "payback" && !e.voided_at && e.counterparty_member_id === memberId)
        .slice(0, 5)
        .map((e) => ({ id: e.id, date: e.date, amount: e.amount })),
    }))
    .sort((a, b) => b.oldestDays - a.oldestDays || a.name.localeCompare(b.name));

  return <ReimbursementsView groups={groups} />;
}
