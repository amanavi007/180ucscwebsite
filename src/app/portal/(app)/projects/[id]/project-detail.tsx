import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/data/profile";
import { getProject, getProjectMembers } from "@/lib/data/projects";
import { getTasksForProject } from "@/lib/data/tasks";
import { getAllProfiles } from "@/lib/data/members";
import { isExec } from "@/lib/auth/roles";
import { isProjectLead } from "@/lib/auth/project-access";
import { computeProjectHealth } from "@/lib/project-health";
import { BackLink } from "@/components/back-link";
import { ProjectHeader } from "./project-header";
import { TeamRoster } from "./team-roster";
import { TaskList } from "./task-list";
import { MeetingsCard } from "./meetings-card";
import { Alert } from "@/components/ui/alert";
import { pmNames } from "@/lib/project-leads";
import { TriangleAlert } from "lucide-react";

export async function projectMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  try {
    const project = await getProject(id);
    return { title: project.client_name };
  } catch {
    return { title: "Project" };
  }
}

export async function ProjectDetail({ id, backHref }: { id: string; backHref: string }) {

  // Independent of each other -- fetch concurrently instead of one after another.
  const [profile, projectResult] = await Promise.all([
    getCurrentProfile(),
    getProject(id)
      .then((p) => ({ ok: true as const, project: p }))
      .catch(() => ({ ok: false as const, project: undefined })),
  ]);

  if (!projectResult.ok || !projectResult.project) notFound();
  const project = projectResult.project;

  const canEdit = await isProjectLead(id, profile.id, isExec(profile.role));
  // Only a PM or SC of this project marks attendance. Execs read it.
  const canMark = await isProjectLead(id, profile.id, false);

  const [tasks, members, allProfiles] = await Promise.all([
    getTasksForProject(id),
    getProjectMembers(id),
    canEdit ? getAllProfiles() : Promise.resolve([]),
  ]);

  const computedHealth = computeProjectHealth(project, tasks);

  // Base-tier consultants only see their own tasks, not the whole team's.
  const visibleTasks = canEdit ? tasks : tasks.filter((t) => t.assignee_id === profile.id);

  return (
    <div className="space-y-8">
      <BackLink href={backHref}>All projects</BackLink>
      <div data-tour="pm">
        <ProjectHeader
          project={project}
          computedHealth={computedHealth}
          canEdit={canEdit}
          canDelete={isExec(profile.role)}
          members={allProfiles}
        />
      </div>

      {canEdit && pmNames(project).length === 0 && (
        <Alert>
          <TriangleAlert aria-hidden />
          <span>
            <b>This project has no project manager.</b> Attendance can&apos;t be marked until one is set. Use Edit project to set one.
          </span>
        </Alert>
      )}

      <div data-tour="team">
        <TeamRoster projectId={id} members={members} allProfiles={allProfiles} canEdit={canEdit} />
      </div>

      <MeetingsCard projectId={id} quarterId={project.quarter_id} canMark={canMark} />

      <div data-tour="tasks">
        <TaskList
          projectId={id}
          tasks={visibleTasks}
          canManage={canEdit}
          isExec={isExec(profile.role)}
          currentUserId={profile.id}
          rosterProfiles={members.map((m) => m.profile).filter((p): p is NonNullable<typeof p> => !!p)}
        />
      </div>
    </div>
  );
}
