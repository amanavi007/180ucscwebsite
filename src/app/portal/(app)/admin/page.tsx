import type { Metadata } from "next";
import { getQuarters } from "@/lib/data/quarters";
import { getExecQueue } from "@/lib/data/exec-queue";
import { getCurrentProfile } from "@/lib/data/profile";
import { getMeetingTime } from "@/lib/data/meeting-time";
import { formatMeetingTime } from "@/lib/meeting-time";
import { getMeetingDatesForQuarter } from "@/lib/data/meeting-dates";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { AttentionList } from "./hub/attention-list";
import { QuickActions } from "./hub/quick-actions";
import { PipelineTiles } from "./hub/pipeline-tiles";
import { ComingUp } from "./hub/coming-up";

export const metadata: Metadata = { title: "Today" };

export default async function AdminHubPage({
  searchParams,
}: {
  searchParams: Promise<{ quarter?: string }>;
}) {
  const { quarter } = await searchParams;
  const quarters = await getQuarters();
  const selectedId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));
  const selected = quarters.find((q) => q.id === selectedId) ?? null;

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const profile = await getCurrentProfile();

  // Each source is read on its own: a failing one is named under the queue instead of breaking the page.
  const [queue, dates, meetingTime] = await Promise.all([
    getExecQueue(selectedId, profile.id),
    selectedId ? getMeetingDatesForQuarter(selectedId).catch(() => []) : Promise.resolve([] as string[]),
    getMeetingTime(),
  ]);
  const { items, failed, scoring } = queue;

  const upcoming = dates.filter((d) => d >= today).slice(0, 4);
  const totals = scoring?.dashboard.totals ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl leading-tight">Today</h1>
        <p className="mt-1.5 text-base text-muted-foreground">
          {selected ? selected.name : "No quarter yet. Create one in Setup."}
          {items.length > 0 ? ` · ${items.length} ${items.length === 1 ? "thing needs" : "things need"} you` : ""}
        </p>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <AttentionList items={items} failed={failed} />
          {totals && totals.applicants > 0 && (
            <PipelineTiles
              quarterId={selectedId}
              complete={totals.complete}
              inProgress={Math.max(0, totals.applicants - totals.complete - totals.unassigned)}
              applicants={totals.applicants}
              unassigned={totals.unassigned}
            />
          )}
          <QuickActions quarterId={selectedId} />
        </div>
        <ComingUp dates={upcoming} timeLabel={formatMeetingTime(meetingTime)} />
      </div>
    </div>
  );
}
