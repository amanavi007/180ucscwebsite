import type { Metadata } from "next";
import { getQuarters, getQuarterProjectCounts } from "@/lib/data/quarters";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { PageHeader } from "@/components/page-header";
import { QuartersPanel } from "../quarters-panel";
import { MeetingDaysSection } from "../meeting-days/meeting-days-section";

export const metadata: Metadata = { title: "Admin · Quarters" };

export default async function AdminQuartersPage({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const [{ quarter }, quarters, projectCounts] = await Promise.all([searchParams, getQuarters(), getQuarterProjectCounts()]);
  const selectedId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));
  const selected = quarters.find((q) => q.id === selectedId) ?? null;
  return (
    <div className="space-y-8">
      <PageHeader title="Quarters" description="Projects and attendance are scoped to a quarter. Start a new one when teams roll over, then set its meeting days." />
      <QuartersPanel quarters={quarters} projectCounts={projectCounts} />
      {selected && <MeetingDaysSection quarter={selected} />}
    </div>
  );
}
