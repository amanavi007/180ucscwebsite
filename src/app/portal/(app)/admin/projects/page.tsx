import type { Metadata } from "next";
import { getCurrentProfile } from "@/lib/data/profile";
import { getMyProjects, getProjects } from "@/lib/data/projects";
import { getQuarters, getActiveQuarter } from "@/lib/data/quarters";
import { getAllProfiles } from "@/lib/data/members";
import { PageHeader } from "@/components/page-header";
import { ProjectsView } from "../../projects/projects-view";

export const metadata: Metadata = { title: "Admin · Projects" };

export default async function AdminProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ quarter?: string; view?: string }>;
}) {
  const { quarter, view } = await searchParams;
  const [profile, quarters, activeQuarter] = await Promise.all([getCurrentProfile(), getQuarters(), getActiveQuarter()]);
  const selectedQuarterId = quarter || activeQuarter?.id;
  const [projects, members, mine] = await Promise.all([
    selectedQuarterId ? getProjects(selectedQuarterId) : Promise.resolve([]),
    getAllProfiles(),
    selectedQuarterId ? getMyProjects(profile.id, selectedQuarterId).catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Projects" description="Client projects for the selected quarter." />
      <ProjectsView
        projects={projects}
        quarters={quarters}
        selectedQuarterId={selectedQuarterId ?? null}
        members={members}
        canCreate
        currentUserId={profile.id}
        myProjectIds={mine.map((p) => p.id)}
        isExec
        view={view === "table" ? "table" : "board"}
      />
    </div>
  );
}
