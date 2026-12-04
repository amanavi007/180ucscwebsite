import type { Metadata } from "next";
import { getFinanceSnapshot } from "@/lib/data/finance";
import { PlannedView } from "./planned-view";

export const metadata: Metadata = { title: "Planned Expenses" };

export default async function PlannedPage() {
  const { planned, projects } = await getFinanceSnapshot();
  return <PlannedView planned={planned} projects={projects.filter((p) => !p.closed).map((p) => ({ id: p.id, name: p.name }))} allProjects={projects.map((p) => ({ id: p.id, name: p.name }))} />;
}
