import type { TourKey } from "./tutorial";

export interface TourStop {
  /** The `data-tour` value of the element to highlight. */
  target: string;
  title: string;
  body: string;
}

export interface TourDef {
  key: TourKey;
  path: string;
  stops: TourStop[];
}

export const TOURS: Record<TourKey, TourDef> = {
  profile: {
    key: "profile",
    path: "/portal/profile",
    stops: [
      {
        target: "photo",
        title: "Add a clear headshot",
        body: "It shows on our Our Team page once an exec approves it. You can crop it here.",
      },
      {
        target: "details",
        title: "Add your major and LinkedIn",
        body: "A short bio is optional. It shows when someone hovers over your photo.",
      },
      {
        target: "save",
        title: "Save to submit",
        body: "An exec reviews it, usually within a few days. Later changes are reviewed the same way.",
      },
    ],
  },
  projects: {
    key: "projects",
    path: "/portal/projects",
    stops: [
      {
        target: "board",
        title: "Every client project this quarter",
        body: "Each card shows its status and who the PM is.",
      },
      {
        target: "mine",
        title: "Your own project has a highlight",
        body: "Once an exec adds you to a team, your project is marked here.",
      },
    ],
  },
  project: {
    key: "project",
    path: "/portal/projects",
    stops: [
      { target: "team", title: "Your team", body: "These are the people you work with this quarter." },
      { target: "pm", title: "Your project manager", body: "Ask them first when you are unsure what to do." },
      {
        target: "tasks",
        title: "Your tasks",
        body: "Everything assigned to you on this project, with due dates.",
      },
    ],
  },
  calendar: {
    key: "calendar",
    path: "/portal/calendar",
    stops: [
      {
        target: "meetings",
        title: "Meeting days",
        body: "Your chapter meets on these days. Deadlines and events show here too.",
      },
      {
        target: "checkin",
        title: "Up next, and checking in",
        body: "Your next meetings are listed here. Your PM logs attendance; the Check in button on Home shows yours.",
      },
    ],
  },
};

/** The tour that belongs to a page, or null when that page has none. */
export function tourForPath(pathname: string): TourKey | null {
  if (pathname.startsWith("/portal/projects/")) return "project";
  if (pathname === "/portal/projects") return "projects";
  if (pathname === "/portal/profile") return "profile";
  if (pathname === "/portal/calendar") return "calendar";
  return null;
}

export function tourHref(key: TourKey): string {
  return `${TOURS[key].path}?tour=${key}`;
}

/** Keeps only the stops whose target is on the page right now. */
export function resolveStops(stops: TourStop[], exists: (target: string) => boolean): TourStop[] {
  return stops.filter((s) => exists(s.target));
}

/** Clamped rather than a bare increment so a rapid double-click can never pass the last stop. */
export function clampStep(index: number, length: number): number {
  return Math.max(0, Math.min(index, length - 1));
}
