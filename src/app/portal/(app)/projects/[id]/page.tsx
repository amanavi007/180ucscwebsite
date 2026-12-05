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

export async function generateMetadata({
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

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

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
      <BackLink href="/portal/projects">All projects</BackLink>
      <div data-tour="pm">
        <ProjectHeader
          project={project}
          computedHealth={computedHealth}
          canEdit={canEdit}
          canDelete={isExec(profile.role)}
          members={allProfiles}
        />
      </div>

      <div data-tour="team">
        <TeamRoster projectId={id} members={members} allProfiles={allProfiles} canEdit={canEdit} />
      </div>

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
