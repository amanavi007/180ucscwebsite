import { describe, expect, it } from "vitest";
import { computeTutorial, mergeTutorialState, parseTutorialState, type TutorialState } from "./tutorial";

const NOW = new Date("2026-12-10T12:00:00Z");
const base = { profileSubmitted: false, profileApproved: false, hasTeam: false, now: NOW };
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe("parseTutorialState", () => {
  it("returns an empty state for null, strings and arrays", () => {
    expect(parseTutorialState(null)).toEqual({});
    expect(parseTutorialState("x")).toEqual({});
    expect(parseTutorialState([])).toEqual({});
  });
});

describe("mergeTutorialState", () => {
  it("merges tours key by key", () => {
    const merged = mergeTutorialState({ tours: { profile: "a" } }, { tours: { calendar: "b" } });
    expect(merged.tours).toEqual({ profile: "a", calendar: "b" });
  });
});

describe("computeTutorial", () => {
  it("a fresh member sees the welcome and a checklist with Slack as the next step", () => {
    const v = computeTutorial({ ...base, state: {} });
    expect(v.showWelcome).toBe(true);
    expect(v.visibility).toBe("checklist");
    expect(v.doneCount).toBe(1);
    expect(v.steps.map((s) => s.key)).toEqual(["signin", "slack", "profile", "meetings"]);
    expect(v.steps.filter((s) => s.isNext).map((s) => s.key)).toEqual(["slack"]);
  });

  it("a submitted but unapproved profile is done and shows In review", () => {
    const v = computeTutorial({ ...base, profileSubmitted: true, state: {} });
    const step = v.steps.find((s) => s.key === "profile")!;
    expect(step.done).toBe(true);
    expect(step.badge).toBe("In review");
  });

  it("an approved profile shows Done", () => {
    const v = computeTutorial({ ...base, profileSubmitted: true, profileApproved: true, state: {} });
    expect(v.steps.find((s) => s.key === "profile")!.badge).toBe("Done");
  });

  it("no welcome once welcomed", () => {
    expect(computeTutorial({ ...base, state: { welcomed_at: hoursAgo(1) } }).showWelcome).toBe(false);
  });

  it("an existing member (hidden_at set) sees neither welcome nor checklist", () => {
    const v = computeTutorial({ ...base, state: { hidden_at: hoursAgo(500) } });
    expect(v.visibility).toBe("hidden");
    expect(v.showWelcome).toBe(false);
  });

  it("a member with no team can finish all four steps and sees the Waiting card", () => {
    const state: TutorialState = { slack_joined_at: hoursAgo(5), tours: { calendar: hoursAgo(1) } };
    const v = computeTutorial({ ...base, profileSubmitted: true, state });
    expect(v.allDone).toBe(true);
    expect(v.doneCount).toBe(4);
    expect(v.projectCard).toBe("waiting");
  });

  it("finished_at older than 24 hours hides the checklist, newer keeps the finished line", () => {
    expect(computeTutorial({ ...base, state: { finished_at: hoursAgo(25) } }).visibility).toBe("hidden");
    expect(computeTutorial({ ...base, state: { finished_at: hoursAgo(2) } }).visibility).toBe("finished");
  });

  it("a member assigned a team sees the assigned card until the project tour is seen", () => {
    expect(computeTutorial({ ...base, hasTeam: true, state: {} }).projectCard).toBe("assigned");
    expect(computeTutorial({ ...base, hasTeam: true, state: { tours: { project: hoursAgo(1) } } }).projectCard).toBeNull();
  });

  it("an existing member (hidden_at set) gets no project card either", () => {
    expect(computeTutorial({ ...base, hasTeam: false, state: { hidden_at: hoursAgo(500) } }).projectCard).toBeNull();
    expect(computeTutorial({ ...base, hasTeam: true, state: { hidden_at: hoursAgo(500) } }).projectCard).toBeNull();
  });
});
