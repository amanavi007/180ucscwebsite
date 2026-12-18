import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOURS } from "./tours";

/** Where each tour's `data-tour` markers live. Renaming a marker without updating its tour fails here. */
const SOURCES: Record<string, string[]> = {
  profile: ["src/components/team/team-profile-form.tsx"],
  projects: ["src/app/portal/(app)/projects/projects-view.tsx", "src/app/portal/(app)/projects/project-board.tsx"],
  project: ["src/app/portal/(app)/projects/[id]/project-detail.tsx"],
  calendar: ["src/app/portal/(app)/calendar/calendar-view.tsx"],
};

describe("tour markers", () => {
  for (const tour of Object.values(TOURS)) {
    for (const stop of tour.stops) {
      it(`${tour.key} stop "${stop.target}" has a data-tour marker in its page`, () => {
        const text = SOURCES[tour.key].map((f) => readFileSync(f, "utf8")).join("\n");
        expect(text).toMatch(new RegExp(`data-tour=(\\{[^}]*"${stop.target}"[^}]*\\}|"${stop.target}")`));
      });
    }
  }
});
