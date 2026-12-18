import type { LucideIcon } from "lucide-react";
import {
  Kanban,
  ListTodo,
  Users,
  ClipboardCheck,
  BookOpen,
  ShieldCheck,
  CalendarDays,
  CalendarRange,
  FileBarChart,
  SlidersHorizontal,
  Compass,
  Users2,
  History,
  Link2,
  BarChart3,
  Camera,
  ListOrdered,
  House,
  UserSearch,
  Send,
  Wallet,
  ArrowLeftRight,
  HandCoins,
} from "lucide-react";

export type AdminGroup =
  | "admin-today"
  | "admin-projects"
  | "admin-recruiting"
  | "admin-outreach"
  | "admin-finance"
  | "admin-people"
  | "admin-setup";

export interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
  execOnly?: boolean;
  /** Extra terms this page should also match on in search, beyond its label. */
  keywords?: string;
  /** Admin pages whose data depends on `?quarter=`; the breadcrumb bar shows the quarter picker for these. */
  quarterScoped?: boolean;
  /** Sidebar grouping only -- unset means "ungrouped" (rendered on its own). */
  group?: "work" | "people" | "reference" | AdminGroup;
  /** False for pages that are reached from another page or search, not from the sidebar rail. */
  rail?: boolean;
  /** One short line under the name when the rail is open: what is in here. */
  hint?: string;
  /** Short name for this page when it is shown as a view inside its place (the pill switch). Defaults to `label`. */
  viewLabel?: string;
}

export const NAV_LINKS: NavLink[] = [
  {
    href: "/portal",
    hint: "Your week and the assistant",
    label: "Home",
    icon: House,
    keywords: "assistant ai chat ask help home",
  },
  {
    href: "/portal/projects",
    hint: "Your team and tasks",
    label: "Projects",
    icon: Kanban,
    group: "work",
  },
  {
    href: "/portal/tasks",
    label: "Tasks",
    icon: ListTodo,
    group: "work",
    rail: false,
  },
  {
    href: "/portal/calendar",
    hint: "Meetings and deadlines",
    label: "Calendar",
    icon: CalendarDays,
    keywords: "meeting days deadlines events schedule",
    group: "work",
  },
  {
    href: "/portal/directory",
    hint: "Everyone, by team",
    label: "Directory",
    icon: Users,
    group: "people",
  },
  {
    href: "/portal/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
    group: "people",
    rail: false,
  },
  {
    href: "/portal/resources",
    hint: "Guides, links, AI check",
    label: "Resources",
    icon: BookOpen,
    group: "reference",
  },
  {
    href: "/portal/quick-links",
    label: "Quick Links",
    icon: Link2,
    keywords: "drive docs slack outside resources",
    group: "reference",
    rail: false,
  },
  {
    href: "/portal/prelim-review",
    label: "Prelim Review",
    icon: ClipboardCheck,
    keywords: "ai reviewer check research doc slides formatting sources feedback",
    group: "reference",
    rail: false,
  },
  {
    href: "/portal/admin",
    label: "Admin",
    icon: ShieldCheck,
    execOnly: true,
  },
];

/** The seven places on the admin rail, in the order they show, with the group each sits under. `href` is where the place opens. */
export const ADMIN_PLACES: { key: AdminGroup; label: string; href: string; icon: LucideIcon; hint: string; section: string }[] = [
  { key: "admin-today", label: "Today", href: "/portal/admin", icon: House, hint: "What needs you, activity", section: "Run" },
  { key: "admin-people", label: "People", href: "/portal/admin/members", icon: Users2, hint: "Roster, onboarding, team page", section: "Run" },
  { key: "admin-projects", label: "Projects", href: "/portal/admin/projects", icon: Kanban, hint: "Projects, teams, reviews", section: "Run" },
  { key: "admin-recruiting", label: "Recruiting", href: "/portal/admin/applicants", icon: UserSearch, hint: "Applicants, interviews, scoring", section: "Grow" },
  { key: "admin-outreach", label: "Outreach", href: "/portal/admin/outreach", icon: Send, hint: "Replies, companies, client calls", section: "Grow" },
  { key: "admin-finance", label: "Finance", href: "/portal/admin/finance/ledger", icon: Wallet, hint: "Ledger, owed, reports", section: "Money" },
  { key: "admin-setup", label: "Setup", href: "/portal/admin/quarters", icon: SlidersHorizontal, hint: "Quarters, settings", section: "Set up" },
];

/** Admin pages -- each belongs to one place. Order within a place is the order of its view switch. */
export const ADMIN_NAV_LINKS: NavLink[] = [
  {
    href: "/portal/admin",
    label: "Today",
    icon: House,
    execOnly: true,
    quarterScoped: true,
    keywords: "admin home hub needs attention",
    group: "admin-today",
  },
  {
    href: "/portal/admin/activity",
    label: "Activity",
    icon: History,
    execOnly: true,
    keywords: "audit log",
    group: "admin-today",
  },
  {
    href: "/portal/admin/projects",
    label: "Projects",
    icon: Kanban,
    execOnly: true,
    quarterScoped: true,
    keywords: "client projects list status health pm project manager attendance tasks team",
    group: "admin-projects",
  },
  {
    href: "/portal/admin/projects/teams",
    label: "Teams",
    icon: Users2,
    execOnly: true,
    quarterScoped: true,
    keywords: "team builder people drag drop roster draft plan pm sc finalize assign consultants",
    group: "admin-projects",
  },
  {
    href: "/portal/admin/projects/reviews",
    label: "Work reviews",
    icon: ClipboardCheck,
    execOnly: true,
    keywords: "task reviews review prelim research deliverable consultant tasks assigned exec revision comments",
    group: "admin-projects",
  },
  {
    href: "/portal/admin/applicants",
    label: "Applicants",
    icon: ListOrdered,
    execOnly: true,
    quarterScoped: true,
    keywords: "recruitment recruiting applicants reviews points leaderboard ranking scores attendance info session",
    group: "admin-recruiting",
  },
  {
    href: "/portal/admin/applicants/interviews",
    label: "Recruiting Interviews",
    viewLabel: "Interviews",
    icon: CalendarDays,
    execOnly: true,
    keywords: "agenda slots bookings availability coffee chats interviews invitees calendar feed schedule",
    group: "admin-recruiting",
  },
  {
    href: "/portal/admin/applicants/scoring",
    label: "Scoring",
    icon: ListOrdered,
    execOnly: true,
    quarterScoped: true,
    keywords: "score applicants review resume interview rubric rate team progress assign reviewers unassigned",
    group: "admin-recruiting",
  },
  {
    href: "/portal/admin/applicants/rubric",
    label: "Recruiting Rubric",
    viewLabel: "Rubric",
    icon: SlidersHorizontal,
    execOnly: true,
    quarterScoped: true,
    keywords: "rubric rubrics categories events points review settings scoring criteria cutoff weights",
    group: "admin-recruiting",
  },
  {
    href: "/portal/admin/outreach",
    label: "Outreach",
    viewLabel: "Inbox",
    icon: Send,
    execOnly: true,
    keywords: "outreach today needs you replies schedule what sends tomorrow upcoming queue next emails planned follow ups calendar health bounces sending status",
    group: "admin-outreach",
  },
  {
    href: "/portal/admin/outreach/companies",
    label: "Outreach Companies",
    viewLabel: "Companies",
    icon: Compass,
    execOnly: true,
    keywords: "clients prospects companies cold email emails follow up replies leads startups sales discovery find startups automatic search y combinator yc skipped no email found drafted",
    group: "admin-outreach",
  },
  {
    href: "/portal/admin/outreach/client-calls",
    label: "Client calls",
    icon: CalendarDays,
    execOnly: true,
    keywords: "client calls meetings bookings availability slots panel companies book a call calendar feed",
    group: "admin-outreach",
  },
  {
    href: "/portal/admin/outreach/settings",
    label: "Outreach Settings",
    viewLabel: "Settings",
    icon: SlidersHorizontal,
    execOnly: true,
    keywords: "outreach pause pace daily limit send window sender address follow up days test mode",
    group: "admin-outreach",
  },
  {
    href: "/portal/admin/finance/ledger",
    label: "Finance Ledger",
    viewLabel: "Ledger",
    icon: ArrowLeftRight,
    execOnly: true,
    keywords: "money funds balance unofficial official someca venmo zelle holder handoff custody treasurer expenses income transactions spending fundraiser donation jacket import spreadsheet sheet transfer void planned budget upcoming future tentative forecast",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/owed",
    label: "Owed",
    icon: HandCoins,
    execOnly: true,
    quarterScoped: true,
    keywords: "money owed reimbursements pay back paid back out of pocket fronted repay dues jackets merch orders members owe paid unpaid waive collections venmo zelle",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/reports",
    label: "Finance Reports",
    viewLabel: "Reports",
    icon: FileBarChart,
    execOnly: true,
    quarterScoped: true,
    keywords: "money reconcile reconciliation check sign off monthly report budget csv export balance official setup",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/members",
    label: "Members",
    viewLabel: "Roster",
    icon: Users,
    execOnly: true,
    quarterScoped: true,
    keywords: "people bulk create accounts reset password",
    group: "admin-people",
  },
  {
    href: "/portal/admin/stats",
    label: "Consultant Stats",
    viewLabel: "Stats",
    icon: BarChart3,
    execOnly: true,
    keywords: "people attendance tasks deadlines rollup rankings",
    quarterScoped: true,
    group: "admin-people",
  },
  {
    href: "/portal/admin/onboarding",
    label: "JC Onboarding",
    viewLabel: "Onboarding",
    icon: ClipboardCheck,
    execOnly: true,
    keywords: "jc junior consultants onboarding attendance absences excused unexcused late roster drop remove dot training",
    quarterScoped: true,
    group: "admin-people",
  },
  {
    href: "/portal/admin/team-page",
    label: "Team Page",
    viewLabel: "Team page",
    icon: Camera,
    execOnly: true,
    keywords: "people public photos bios approve pending members",
    group: "admin-people",
  },
  {
    href: "/portal/admin/quarters",
    label: "Quarters",
    icon: CalendarRange,
    execOnly: true,
    quarterScoped: true,
    keywords: "meeting days meeting time attendance dates calendar new quarter start rollover active",
    group: "admin-setup",
  },
  {
    href: "/portal/admin/settings",
    label: "Settings",
    icon: SlidersHorizontal,
    execOnly: true,
    keywords: "default password attendance alert threshold interview research prompts jc limits prelim reviewer ai review rules rubric formatting guide sources slides",
    group: "admin-setup",
  },
];
