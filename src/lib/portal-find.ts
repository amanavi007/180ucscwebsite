import { ADMIN_NAV_LINKS, NAV_LINKS } from "@/components/layout/nav-links";
import { ADMIN_AREA_LABELS, getAdminLocation } from "@/lib/admin-nav";

/**
 * One list of "things you can do" that ⌘K and the assistant both search. Add an action here once and both learn it.
 * `keywords` are the phrases people actually say ("someone paid", "reset password"), not page names.
 */
export interface PortalAction {
  label: string;
  /** Where it lands, in words: "Finance › Owed". */
  where: string;
  href: string;
  keywords: string;
  execOnly?: boolean;
  /** Shown in ⌘K before anything is typed. */
  common?: boolean;
}

export const PORTAL_ACTIONS: PortalAction[] = [
  // People
  { label: "Add members", where: "People › Roster", href: "/portal/admin/members?action=bulk-add", keywords: "create accounts new member bulk invite onboard import", execOnly: true, common: true },
  { label: "Reset a password", where: "People › Roster", href: "/portal/admin/members?action=find", keywords: "forgot locked out login sign in account", execOnly: true, common: true },
  { label: "Archive or remove a member", where: "People › Roster", href: "/portal/admin/members?action=find", keywords: "delete drop left quit deactivate", execOnly: true },
  { label: "Review who's continuing next quarter", where: "People › Roster", href: "/portal/admin/members?tab=continuing", keywords: "continued interest form responses archive not returning leaving graduating alumni next quarter", execOnly: true },
  { label: "Build the teams", where: "Projects › Teams", href: "/portal/admin/projects/teams", keywords: "assign project team pm consultant draft roster plan", execOnly: true },
  { label: "Approve a team photo", where: "People › Team page", href: "/portal/admin/team-page", keywords: "headshot bio public pending our team", execOnly: true },
  { label: "Check on JC attendance", where: "People › Onboarding", href: "/portal/admin/onboarding", keywords: "junior consultants absences excused unexcused late drop", execOnly: true },
  { label: "See who is missing meetings", where: "People › Stats", href: "/portal/admin/stats", keywords: "attendance rate low rankings overdue tasks", execOnly: true },
  // Money
  { label: "Add a receipt", where: "Finance › Ledger", href: "/portal/admin/finance/ledger?new=1", keywords: "expense spent bought purchase log money paid out", execOnly: true, common: true },
  { label: "Log a payment received", where: "Finance › Ledger", href: "/portal/admin/finance/ledger?new=1", keywords: "income donation venmo zelle deposit someone paid", execOnly: true },
  { label: "Mark dues paid", where: "Finance › Owed", href: "/portal/admin/finance/owed#collections", keywords: "someone paid member owes jacket merch unpaid waive", execOnly: true },
  { label: "Pay back a reimbursement", where: "Finance › Owed", href: "/portal/admin/finance/owed#reimbursements", keywords: "owed we owe out of pocket fronted repay paid back", execOnly: true },
  { label: "Plan a future expense", where: "Finance › Ledger", href: "/portal/admin/finance/ledger#planned", keywords: "budget upcoming tentative forecast spend later", execOnly: true },
  { label: "Check the books match the bank", where: "Finance › Reports", href: "/portal/admin/finance/reports", keywords: "reconcile monthly check sign off balance", execOnly: true },
  { label: "Close the quarter's books", where: "Finance › Reports", href: "/portal/admin/finance/reports", keywords: "lock quarter close checklist", execOnly: true },
  { label: "Hand money to someone", where: "Finance › Ledger", href: "/portal/admin/finance/ledger", keywords: "handoff custody holder transfer cash", execOnly: true },
  // Recruiting
  { label: "Import applications", where: "Recruiting › Applicants", href: "/portal/admin/applicants", keywords: "upload csv form responses applicants spreadsheet", execOnly: true },
  { label: "Score an applicant", where: "Recruiting › Scoring", href: "/portal/admin/applicants/scoring", keywords: "review resume interview rubric rate", execOnly: true },
  { label: "Assign reviewers", where: "Recruiting › Scoring", href: "/portal/admin/applicants/scoring", keywords: "unassigned applicants who is reviewing progress", execOnly: true },
  { label: "Mark info session attendance", where: "Recruiting › Applicants", href: "/portal/admin/applicants?section=info-sessions", keywords: "recruit events attended points bookings to mark", execOnly: true },
  { label: "Change the recruiting rubric", where: "Recruiting › Rubric", href: "/portal/admin/applicants/rubric", keywords: "points categories events scoring criteria review rules", execOnly: true },
  // Interviews, client calls and outreach
  { label: "Add availability for interviews", where: "Recruiting › Interviews", href: "/portal/admin/applicants/interviews", keywords: "slots coffee chats interview open times book", execOnly: true, common: true },
  { label: "Add availability for client calls", where: "Outreach › Client calls", href: "/portal/admin/outreach/client-calls", keywords: "slots client call panel open times book companies", execOnly: true },
  { label: "Answer a company's reply", where: "Outreach › Companies", href: "/portal/admin/outreach/companies?stage=needs-you", keywords: "outreach replies inbox needs you client prospect email", execOnly: true },
  { label: "Find new startups to contact", where: "Outreach › Companies", href: "/portal/admin/outreach/discovery", keywords: "discovery prospects leads search y combinator", execOnly: true },
  { label: "Pause or slow outreach sending", where: "Outreach › Settings", href: "/portal/admin/outreach/settings", keywords: "daily limit pace send window stop emails sender", execOnly: true },
  // Quarter and settings
  { label: "Add a meeting day", where: "Setup › Quarters", href: "/portal/admin/quarters#meeting-days", keywords: "meeting dates attendance calendar", execOnly: true },
  { label: "Change the meeting time", where: "Setup › Quarters", href: "/portal/admin/quarters#meeting-days", keywords: "when we meet time", execOnly: true },
  { label: "Start a new quarter", where: "Setup › Quarters", href: "/portal/admin/quarters", keywords: "rollover new term active", execOnly: true },
  { label: "Edit the AI review rules", where: "Setup › Settings", href: "/portal/admin/settings#review-rules", keywords: "prelim reviewer rubric formatting sources slides", execOnly: true },
  { label: "Change the default password", where: "Setup › Settings", href: "/portal/admin/settings", keywords: "bulk accounts shared password", execOnly: true },
  { label: "Review a consultant's task", where: "Projects › Work reviews", href: "/portal/admin/projects/reviews", keywords: "deliverable revision comments approve prelim research", execOnly: true },
  { label: "See what changed lately", where: "Today › Activity", href: "/portal/admin/activity", keywords: "audit log who did what history", execOnly: true },
  // Everyone
  { label: "Check in to a meeting", where: "Attendance", href: "/portal/attendance", keywords: "attendance present here sign in today", common: true },
  { label: "See my tasks", where: "Tasks", href: "/portal/tasks", keywords: "to do due deadlines assigned", common: true },
  { label: "Edit my profile or photo", where: "Profile", href: "/portal/profile", keywords: "headshot bio major linkedin account", },
  { label: "Check my document with the AI reviewer", where: "Resources › Prelim review", href: "/portal/prelim-review", keywords: "research doc slides feedback formatting sources", },
  { label: "Find a template or how-to", where: "Resources", href: "/portal/resources", keywords: "wiki guide process policy", },
];

const STOP = new Set(["a", "an", "the", "to", "i", "do", "how", "where", "can", "my", "for", "of", "in", "on", "is", "it", "we", "me", "who", "what", "someone", "somebody", "need", "want", "go", "find", "and", "or"]);

function tokens(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);
}

function queryWords(query: string): string[] {
  const all = tokens(query);
  const kept = all.filter((w) => !STOP.has(w));
  // Drop a trailing "s" so "owes" finds "owe" and "dues" finds "due".
  return (kept.length > 0 ? kept : all).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

/** A query word matches a token when it is a prefix of it (two-letter words must match exactly). */
function matches(word: string, toks: string[]): boolean {
  return toks.some((t) => (word.length < 3 ? t === word : t.startsWith(word)));
}

/** Score for one item: null unless every query word matches the label or keywords. Label hits count triple. */
function score(words: string[], label: string, keywords: string): number | null {
  if (words.length === 0) return null;
  const lt = tokens(label);
  const kt = tokens(keywords);
  let total = 0;
  for (const w of words) {
    if (matches(w, lt)) total += 3;
    else if (matches(w, kt)) total += 1;
    else return null;
  }
  return total;
}

export function matchActions(query: string, isExec: boolean, limit = 4): PortalAction[] {
  const words = queryWords(query);
  return PORTAL_ACTIONS.filter((a) => isExec || !a.execOnly)
    .map((a) => ({ a, s: score(words, a.label, a.keywords) }))
    .filter((x): x is { a: PortalAction; s: number } => x.s !== null)
    .sort((x, y) => y.s - x.s)
    .slice(0, limit)
    .map((x) => x.a);
}

export function commonActions(isExec: boolean, limit = 4): PortalAction[] {
  return PORTAL_ACTIONS.filter((a) => a.common && (isExec || !a.execOnly)).slice(0, limit);
}

export interface PortalHit {
  kind: "action" | "page";
  label: string;
  where: string;
  href: string;
}

/** Where is the page in words, e.g. "Admin › Finance". */
function pageWhere(href: string, isAdmin: boolean): string {
  if (!isAdmin) return "Portal";
  const loc = getAdminLocation(href.split("?")[0], ADMIN_NAV_LINKS);
  return loc ? `Admin › ${ADMIN_AREA_LABELS[loc.areaKey] ?? loc.areaLabel}` : "Admin";
}

/** Everything the assistant can point at for "where do I…": matching actions first, then pages. */
export function findInPortal(query: string, isExec: boolean, limit = 6): PortalHit[] {
  const words = queryWords(query);
  const actions: PortalHit[] = matchActions(query, isExec, limit).map((a) => ({ kind: "action", label: a.label, where: a.where, href: a.href }));
  const pages: PortalHit[] = [
    ...NAV_LINKS.filter((l) => (!l.execOnly || isExec) && l.href !== "/portal/admin").map((l) => ({ l, admin: false })),
    ...(isExec ? ADMIN_NAV_LINKS.map((l) => ({ l, admin: true })) : []),
  ]
    .map(({ l, admin }) => ({ l, admin, s: score(words, l.label, l.keywords ?? "") }))
    .filter((x): x is typeof x & { s: number } => x.s !== null)
    .sort((x, y) => y.s - x.s)
    .map(({ l, admin }) => ({ kind: "page" as const, label: l.label, where: pageWhere(l.href, admin), href: l.href }));
  return [...actions, ...pages].slice(0, limit);
}

/** An action by its exact label, or undefined. Lets a page show a fixed handful of actions without repeating their addresses. */
export function actionByLabel(label: string): PortalAction | undefined {
  return PORTAL_ACTIONS.find((a) => a.label === label);
}
