import { describe, expect, it } from "vitest";
import { ADMIN_NAV_LINKS, NAV_LINKS } from "@/components/layout/nav-links";
import { PORTAL_ACTIONS, commonActions, findInPortal, matchActions } from "./portal-find";

const labels = (q: string, exec = true) => matchActions(q, exec).map((a) => a.label);

describe("matchActions", () => {
  it("finds an action from plain words", () => {
    expect(labels("someone paid")[0]).toBe("Mark dues paid");
    expect(labels("reset password")[0]).toBe("Reset a password");
    expect(labels("who owes")).toContain("Pay back a reimbursement");
  });
  it("needs every word to match, so loose typing does not return noise", () => {
    expect(labels("reset zebra")).toEqual([]);
  });
  it("hides exec-only actions from members", () => {
    expect(labels("reset password", false)).toEqual([]);
    expect(labels("check in", false)).toContain("Check in to a meeting");
  });
  it("offers common actions before anything is typed", () => {
    expect(commonActions(true).length).toBeGreaterThan(0);
    expect(commonActions(false).every((a) => !a.execOnly)).toBe(true);
  });
});

describe("findInPortal", () => {
  it("puts actions ahead of pages and says where each lands", () => {
    const hits = findInPortal("dues", true);
    expect(hits[0]).toMatchObject({ kind: "action", where: "Finance › Owed" });
  });
  it("never returns an admin page to a member", () => {
    expect(findInPortal("finance ledger", false).every((h) => !h.href.startsWith("/portal/admin"))).toBe(true);
  });
});

describe("the action list", () => {
  const known = new Set([...NAV_LINKS, ...ADMIN_NAV_LINKS].map((l) => l.href));
  const redirects = new Set(["/portal/admin/outreach/discovery", "/portal/profile"]);
  it("only points at pages that exist in the nav (or are known to redirect)", () => {
    for (const a of PORTAL_ACTIONS) {
      const path = a.href.split(/[?#]/)[0];
      expect(known.has(path) || redirects.has(path), `${a.label} -> ${path}`).toBe(true);
    }
  });
  it("has no duplicate labels", () => {
    expect(new Set(PORTAL_ACTIONS.map((a) => a.label)).size).toBe(PORTAL_ACTIONS.length);
  });
});
