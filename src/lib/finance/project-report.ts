import { formatMoney, toCents } from "./money";
import type { LedgerEntry } from "./types";

const KIND_LABELS: Record<string, string> = { client: "Client", fundraiser: "Fundraiser", event: "Event", other: "Project" };

/** A project's live income and expense entries, oldest first. Paybacks are left out: the expense they settle already counts as cost. */
export function projectEntries(entries: LedgerEntry[], projectId: string): LedgerEntry[] {
  return entries
    .filter((e) => e.project_id === projectId && !e.voided_at && (e.type === "income" || e.type === "expense"))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
}

/** A plain-text summary to paste into a message or doc: totals, every line, then costs by category. */
export function projectSummaryText(project: { id: string; name: string; kind: string }, entries: LedgerEntry[], today: string): string {
  const rows = projectEntries(entries, project.id);
  const income = rows.filter((e) => e.type === "income");
  const costs = rows.filter((e) => e.type === "expense");
  const sum = (list: LedgerEntry[]) => list.reduce((s, e) => s + toCents(e.amount), 0);
  const line = (e: LedgerEntry) => `- ${e.date}  ${e.description || e.counterparty_name || "Entry"}  ${formatMoney(toCents(e.amount))}`;

  const byCategory = new Map<string, number>();
  for (const e of costs) byCategory.set(e.category || "Uncategorized", (byCategory.get(e.category || "Uncategorized") ?? 0) + toCents(e.amount));

  const out = [
    `${project.name} (${KIND_LABELS[project.kind] ?? "Project"}), as of ${today}`,
    `Came in: ${formatMoney(sum(income))}`,
    `Cost to run: ${formatMoney(sum(costs))}`,
    `Left over: ${formatMoney(sum(income) - sum(costs))}`,
  ];
  if (income.length > 0) out.push("", "Came in", ...income.map(line));
  if (costs.length > 0) {
    out.push("", "Costs", ...costs.map(line));
    out.push("", "Costs by category");
    for (const [category, cents] of [...byCategory].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) out.push(`- ${category}: ${formatMoney(cents)}`);
  }
  if (rows.length === 0) out.push("", "Nothing is filed under this project yet.");
  return out.join("\n");
}

export function projectCsvRows(projectId: string, entries: LedgerEntry[]) {
  return {
    headers: ["Date", "Type", "Amount", "Category", "Name", "Description"],
    rows: projectEntries(entries, projectId).map((e) => [e.date, e.type === "income" ? "Came in" : "Cost", e.amount, e.category ?? "", e.counterparty_name ?? "", e.description]),
  };
}
