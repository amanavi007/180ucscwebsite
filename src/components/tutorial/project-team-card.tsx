import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { tourHref } from "@/lib/tours";

/**
 * Where the member's project team shows up on Home. It is a card, not a checklist step, because an exec (not the
 * member) decides when it can be done: Waiting until they are assigned, then a way into the project tour.
 */
export function ProjectTeamCard({
  card,
  project,
}: {
  card: "waiting" | "assigned";
  project: { id: string; name: string; pm: string | null } | null;
}) {
  if (card === "assigned" && project) {
    return (
      <section className="rounded-[22px] border bg-accent p-5" aria-labelledby="project-team-card">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">New</Badge>
          <h2 id="project-team-card" className="min-w-0 break-words text-lg">
            You&apos;re on {project.name}
          </h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {project.pm ? `Your PM is ${project.pm}. ` : ""}Meet your team and see what is due this week.
        </p>
        <Button className="mt-3" nativeButton={false} render={<Link href={`/portal/projects/${project.id}?tour=project`}>Meet your project</Link>} />
      </section>
    );
  }

  return (
    <section className="rounded-[22px] border border-dashed border-input bg-card p-5" aria-labelledby="project-team-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="project-team-card" className="text-lg">
          Your project team
        </h2>
        <Badge variant="warn">Waiting</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        An exec is still assigning teams. You&apos;ll see it here the moment they do.
      </p>
      <Button variant="outline" className="mt-3" nativeButton={false} render={<Link href={tourHref("projects")}>See projects</Link>} />
    </section>
  );
}
