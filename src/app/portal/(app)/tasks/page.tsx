import type { Metadata } from "next";
import { getCurrentProfile } from "@/lib/data/profile";
import { getVisibleTasks } from "@/lib/data/tasks";
import { getMyProjects, getProjects } from "@/lib/data/projects";
import { getQuarters, getActiveQuarter } from "@/lib/data/quarters";
import { isExec, isElevatedOrAbove } from "@/lib/auth/roles";
import { QuarterSelect } from "@/components/quarter-select";
import { TasksView } from "./tasks-view";
import { LinkSwitch } from "@/components/link-switch";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{
    quarter?: string;
    mine?: string;
    project?: string;
    status?: string;
    type?: string;
  }>;
}) {
  const params = await searchParams;
  const [profile, quarters, activeQuarter] = await Promise.all([
    getCurrentProfile(),
    getQuarters(),
    getActiveQuarter(),
  ]);
  const canViewAll = isElevatedOrAbove(profile.role);

  const selectedQuarterId = params.quarter || activeQuarter?.id;

  // Base-tier consultants only ever see their own tasks -- ignore the "mine" param for them.
  const mine = canViewAll ? params.mine !== "0" : true;

  const [tasks, projects] = await Promise.all([
    selectedQuarterId
      ? getVisibleTasks({
          assigneeId: mine ? profile.id : undefined,
          projectId: params.project,
          status: params.status,
          taskType: params.type,
          quarterId: selectedQuarterId,
        })
      : Promise.resolve([]),
    selectedQuarterId ? getProjects(selectedQuarterId) : Promise.resolve([]),
  ]);

  // Only worth a query when the list is empty: that is the one case where "no team yet" changes what we say.
  const noTeam =
    mine && tasks.length === 0 && !!selectedQuarterId
      ? (await getMyProjects(profile.id, selectedQuarterId).catch(() => [{}])).length === 0
      : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader title="Tasks" description="Every task you can see, across projects.">
          <LinkSwitch
            className="mt-4"
            label="Projects views"
            items={[
              { href: "/portal/projects", label: "Projects", active: false },
              { href: "/portal/tasks", label: "My tasks", active: true },
            ]}
          />
        </PageHeader>
        {quarters.length > 0 && (
          <QuarterSelect
            quarters={quarters}
            selectedId={selectedQuarterId ?? ""}
            basePath="/portal/tasks"
          />
        )}
      </div>

      <TasksView
        tasks={tasks}
        projects={projects}
        mine={mine}
        filters={params}
        currentUserId={profile.id}
        isExec={isExec(profile.role)}
        canViewAll={canViewAll}
        noTeam={noTeam}
      />
    </div>
  );
}
