import "server-only";
import { getCurrentProfile } from "@/lib/data/profile";
import { getMyProjects } from "@/lib/data/projects";
import { getActiveQuarter } from "@/lib/data/quarters";
import { getMyTeamProfileRow } from "@/lib/data/team-page";
import { computeTutorial, parseTutorialState, type TutorialView } from "@/lib/tutorial";

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error("Tutorial source failed:", error);
    return fallback;
  }
}

/** Everything the welcome, the Home checklist and the project card need, derived from real data. */
export async function getTutorialView(): Promise<TutorialView> {
  const profile = await getCurrentProfile();
  const quarter = await safe(getActiveQuarter(), null);

  const [row, projects] = await Promise.all([
    safe(getMyTeamProfileRow(profile.id), null),
    quarter ? safe(getMyProjects(profile.id, quarter.id), []) : Promise.resolve([]),
  ]);

  const profileApproved = row !== null && row.photo_path !== null && row.pending_submitted_at === null;
  const profileSubmitted = row !== null && (row.pending_submitted_at !== null || row.photo_path !== null);

  return computeTutorial({
    state: parseTutorialState(profile.tutorial_state),
    profileSubmitted,
    profileApproved,
    hasTeam: projects.length > 0,
    now: new Date(),
  });
}
