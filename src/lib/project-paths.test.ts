import { describe, expect, it } from "vitest";
import { projectsBase } from "./project-paths";

describe("projectsBase", () => {
  it("stays in Admin when the viewer is in Admin", () => {
    expect(projectsBase("/portal/admin/projects")).toBe("/portal/admin/projects");
    expect(projectsBase("/portal/admin/projects/abc")).toBe("/portal/admin/projects");
  });
  it("uses the member address everywhere else", () => {
    expect(projectsBase("/portal/projects/abc")).toBe("/portal/projects");
    expect(projectsBase("/portal")).toBe("/portal/projects");
    expect(projectsBase(null)).toBe("/portal/projects");
  });
});
