import { describe, expect, it } from "vitest";
import { clampStep, resolveStops, TOURS, tourForPath, tourHref } from "./tours";

describe("TOURS", () => {
  it("every tour has 1 to 3 stops with unique targets and short copy", () => {
    for (const tour of Object.values(TOURS)) {
      expect(tour.stops.length).toBeGreaterThanOrEqual(1);
      expect(tour.stops.length).toBeLessThanOrEqual(3);
      const targets = tour.stops.map((s) => s.target);
      expect(new Set(targets).size).toBe(targets.length);
      for (const stop of tour.stops) {
        expect(stop.target).not.toBe("");
        expect(stop.title).not.toBe("");
        expect(stop.body.length).toBeGreaterThan(0);
        expect(stop.body.length).toBeLessThanOrEqual(160);
      }
    }
  });
});

describe("tourForPath", () => {
  it("maps pages to their tour", () => {
    expect(tourForPath("/portal/projects/abc")).toBe("project");
    expect(tourForPath("/portal/projects")).toBe("projects");
    expect(tourForPath("/portal/profile")).toBe("profile");
    expect(tourForPath("/portal/calendar")).toBe("calendar");
    expect(tourForPath("/portal/admin")).toBeNull();
    expect(tourForPath("/portal")).toBeNull();
  });
});

describe("tourHref", () => {
  it("opens the page with the tour parameter", () => {
    expect(tourHref("profile")).toBe("/portal/profile?tour=profile");
  });
});

describe("resolveStops", () => {
  const stops = TOURS.projects.stops;
  it("drops stops whose target is missing", () => {
    const only = resolveStops(stops, (t) => t === stops[0].target);
    expect(only.map((s) => s.target)).toEqual([stops[0].target]);
  });
  it("returns nothing when no target exists", () => {
    expect(resolveStops(stops, () => false)).toEqual([]);
  });
});

describe("clampStep", () => {
  it("keeps the index inside the stops", () => {
    expect(clampStep(5, 3)).toBe(2);
    expect(clampStep(-1, 3)).toBe(0);
    expect(clampStep(0, 0)).toBe(0);
  });
});
