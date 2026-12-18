import { describe, expect, it } from "vitest";
import { ROLE_LABELS, ROLE_RANK, compareByRole, quarterRole } from "./roles";
import type { UserRole } from "../supabase/database.types";

const member = (name: string, role: UserRole) => ({ name, role });

describe("ROLE_RANK", () => {
  it("ranks every role exactly once, with no gaps", () => {
    const roles = Object.keys(ROLE_LABELS) as UserRole[];
    expect(roles.map((r) => ROLE_RANK[r]).sort((a, b) => a - b)).toEqual(roles.map((_, i) => i));
  });
  it("runs president, directors, PM, SC, consultant, junior", () => {
    const ordered = (Object.keys(ROLE_RANK) as UserRole[]).sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b]);
    expect(ordered).toEqual([
      "president",
      "director_of_projects",
      "director_of_internal_affairs",
      "director_of_external_affairs",
      "director_of_training",
      "director_of_marketing",
      "project_manager",
      "senior_consultant",
      "consultant",
      "junior_consultant",
    ]);
  });
});

describe("compareByRole", () => {
  it("sorts by seniority first, then by name case-insensitively", () => {
    const sorted = [
      member("bob", "consultant"),
      member("Zed", "president"),
      member("Cy", "senior_consultant"),
      member("Alice", "junior_consultant"),
      member("Pam", "project_manager"),
      member("amy", "consultant"),
      member("Dee", "director_of_marketing"),
    ].sort(compareByRole);
    expect(sorted.map((m) => m.name)).toEqual(["Zed", "Dee", "Pam", "Cy", "amy", "bob", "Alice"]);
  });
  it("returns 0 for the same role and name", () => {
    expect(compareByRole(member("A", "consultant"), member("a", "consultant"))).toBe(0);
  });
});

describe("quarterRole", () => {
  it("shows PM or SC only in the quarter where they led a team", () => {
    expect(quarterRole("consultant", "pm")).toBe("project_manager");
    expect(quarterRole("consultant", "sc")).toBe("senior_consultant");
    expect(quarterRole("project_manager", "pm")).toBe("project_manager");
  });
  it("shows a current PM or SC as Consultant in a quarter where they led nothing", () => {
    expect(quarterRole("project_manager", undefined)).toBe("consultant");
    expect(quarterRole("senior_consultant", undefined)).toBe("consultant");
  });
  it("never changes execs or plain consultants", () => {
    expect(quarterRole("president", undefined)).toBe("president");
    expect(quarterRole("director_of_training", "pm")).toBe("director_of_training");
    expect(quarterRole("junior_consultant", undefined)).toBe("junior_consultant");
    expect(quarterRole("consultant", undefined)).toBe("consultant");
  });
});
