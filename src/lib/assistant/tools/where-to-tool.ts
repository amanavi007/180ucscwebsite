import { isExec } from "@/lib/auth/roles";
import { findInPortal } from "@/lib/portal-find";
import { capped, empty } from "./read-tools";
import type { ToolDeps } from "./types";

/**
 * "Where do I do X in the portal?" Searches the same action and page list that ⌘K uses, so the assistant can only
 * return addresses that exist, and members are never pointed at admin pages.
 */
export function runWhereTo(deps: Pick<ToolDeps, "profile" | "rowCap">, query: string) {
  const hits = findInPortal(query, isExec(deps.profile.role), 5).map((h) => ({ what: h.label, where: h.where, kind: h.kind, href: h.href }));
  if (hits.length === 0) {
    return empty<(typeof hits)[number]>("Nothing in the portal matches that. Say so; if it sounds like an exec-only job, suggest asking an exec.");
  }
  return capped(hits, deps.rowCap);
}
