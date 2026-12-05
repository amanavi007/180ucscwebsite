export type TourKey = "profile" | "projects" | "project" | "calendar";

export interface TutorialState {
  welcomed_at?: string;
  slack_joined_at?: string;
  finished_at?: string;
  hidden_at?: string;
  tours?: Partial<Record<TourKey, string>>;
}

export type TutorialPatch = Partial<Omit<TutorialState, "tours">> & { tours?: Partial<Record<TourKey, string>> };

export type StepKey = "signin" | "slack" | "profile" | "meetings";

export interface ChecklistStep {
  key: StepKey;
  label: string;
  description: string;
  done: boolean;
  isNext: boolean;
  badge: "Done" | "In review" | null;
}

export type ProjectCard = "waiting" | "assigned" | null;

export interface TutorialView {
  showWelcome: boolean;
  visibility: "checklist" | "finished" | "hidden";
  steps: ChecklistStep[];
  doneCount: number;
  projectCard: ProjectCard;
  allDone: boolean;
}

const FINISHED_LINGER_MS = 24 * 3_600_000;

/** Tolerates null, arrays and junk: anything that is not a plain object becomes an empty state. */
export function parseTutorialState(raw: unknown): TutorialState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as TutorialState;
}

export function mergeTutorialState(state: TutorialState, patch: TutorialPatch): TutorialState {
  const { tours, ...rest } = patch;
  return { ...state, ...rest, tours: { ...state.tours, ...tours } };
}

export function computeTutorial(input: {
  state: TutorialState;
  profileSubmitted: boolean;
  profileApproved: boolean;
  hasTeam: boolean;
  now: Date;
}): TutorialView {
  const { state, profileSubmitted, profileApproved, hasTeam, now } = input;

  const done: Record<StepKey, boolean> = {
    signin: true,
    slack: Boolean(state.slack_joined_at),
    profile: profileSubmitted,
    meetings: Boolean(state.tours?.calendar),
  };
  const nextKey = (["signin", "slack", "profile", "meetings"] as StepKey[]).find((k) => !done[k]);

  const steps: ChecklistStep[] = [
    { key: "signin", label: "Sign in", description: "You're in." },
    { key: "slack", label: "Join Slack", description: "Announcements, your project team and quick questions." },
    {
      key: "profile",
      label: "Set up your profile",
      description: "Photo, major and LinkedIn. It shows on our Our Team page.",
    },
    { key: "meetings", label: "Learn how meetings work", description: "See when you meet and how to check in." },
  ].map((s) => ({
    ...s,
    key: s.key as StepKey,
    done: done[s.key as StepKey],
    isNext: s.key === nextKey,
    badge:
      s.key === "profile" && profileSubmitted ? (profileApproved ? "Done" : "In review") : null,
  }));

  const doneCount = steps.filter((s) => s.done).length;

  let visibility: TutorialView["visibility"] = "checklist";
  if (state.hidden_at) visibility = "hidden";
  else if (state.finished_at) {
    visibility = now.getTime() - new Date(state.finished_at).getTime() > FINISHED_LINGER_MS ? "hidden" : "finished";
  }

  // Existing members (hidden_at) get no new-member cards. A checklist that merely aged out (finished_at) still keeps
  // the Waiting card, because a member without a team yet has not been told anything else.
  const projectCard: ProjectCard = state.hidden_at ? null : !hasTeam ? "waiting" : state.tours?.project ? null : "assigned";

  return {
    showWelcome: !state.welcomed_at && !state.hidden_at,
    visibility,
    steps,
    doneCount,
    projectCard,
    allDone: doneCount === steps.length,
  };
}
