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
  CalendarClock,
  FileBarChart,
  Receipt,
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
  | "admin-recruiting"
  | "admin-scheduling"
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
  /** Short name for this page when it is shown as a view inside its place (the pill switch). Defaults to `label`. */
  viewLabel?: string;
  /** One-sentence explanation shown for this page in the first-time sidebar tour. */
  tourDescription?: string;
}

export const NAV_LINKS: NavLink[] = [
  {
    href: "/portal",
    label: "Home",
    icon: House,
    keywords: "assistant ai chat ask help home",
    tourDescription: "Ask anything about your projects, tasks and events, or have the assistant draft changes for you to approve.",
  },
  {
    href: "/portal/projects",
    label: "Projects",
    icon: Kanban,
    group: "work",
    tourDescription: "Every client project this quarter, tracked by status and health.",
  },
  {
    href: "/portal/tasks",
    label: "Tasks",
    icon: ListTodo,
    group: "work",
    rail: false,
    tourDescription: "All your tasks across every project, in one list.",
  },
  {
    href: "/portal/calendar",
    label: "Calendar",
    icon: CalendarDays,
    keywords: "meeting days deadlines events schedule",
    group: "work",
    tourDescription: "Meeting days, project deadlines, and chapter events in one place.",
  },
  {
    href: "/portal/directory",
    label: "Directory",
    icon: Users,
    group: "people",
    tourDescription: "Everyone in the chapter, searchable by name or role.",
  },
  {
    href: "/portal/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
    group: "people",
    rail: false,
    tourDescription: "Check in for meetings and see your attendance rate.",
  },
  {
    href: "/portal/resources",
    label: "Resources",
    icon: BookOpen,
    group: "reference",
    tourDescription: "The chapter wiki: training docs, templates, and guides.",
  },
  {
    href: "/portal/quick-links",
    label: "Quick Links",
    icon: Link2,
    keywords: "drive docs slack outside resources",
    group: "reference",
    rail: false,
    tourDescription: "Fast access to shared docs, Drive folders, and other outside resources.",
  },
  {
    href: "/portal/prelim-review",
    label: "Prelim Review",
    icon: ClipboardCheck,
    keywords: "ai reviewer check research doc slides formatting sources feedback",
    group: "reference",
    rail: false,
    tourDescription: "Get your prelim research doc or slides checked against the chapter's rules before the prelim check.",
  },
  {
    href: "/portal/admin",
    label: "Admin",
    icon: ShieldCheck,
    execOnly: true,
    tourDescription: "Manage members, quarters, meeting days, and team assignments.",
  },
];

/** The six places on the admin rail. `href` is where the place opens. */
export const ADMIN_PLACES: { key: AdminGroup; label: string; href: string; icon: LucideIcon }[] = [
  { key: "admin-today", label: "Today", href: "/portal/admin", icon: House },
  { key: "admin-recruiting", label: "Recruiting", href: "/portal/admin/applicants", icon: UserSearch },
  { key: "admin-scheduling", label: "Scheduling", href: "/portal/admin/scheduling", icon: CalendarDays },
  { key: "admin-outreach", label: "Outreach", href: "/portal/admin/outreach", icon: Send },
  { key: "admin-finance", label: "Finance", href: "/portal/admin/finance", icon: Wallet },
  { key: "admin-people", label: "People", href: "/portal/admin/members", icon: Users2 },
  { key: "admin-setup", label: "Setup", href: "/portal/admin/quarters", icon: SlidersHorizontal },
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
    href: "/portal/admin/task-reviews",
    label: "Task Reviews",
    viewLabel: "Reviews",
    icon: ClipboardCheck,
    execOnly: true,
    keywords: "review prelim research deliverable consultant tasks assigned exec revision comments",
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
    href: "/portal/admin/applicants",
    label: "Applicants",
    icon: ListOrdered,
    execOnly: true,
    quarterScoped: true,
    keywords: "recruitment recruiting applicants reviews points leaderboard ranking scores attendance info session",
    group: "admin-recruiting",
  },
  {
    href: "/portal/admin/scheduling",
    label: "Scheduling",
    icon: CalendarDays,
    execOnly: true,
    keywords: "agenda slots bookings availability coffee chats interviews invitees client calls clients meetings panel calendar feed",
    group: "admin-scheduling",
  },
  {
    href: "/portal/admin/outreach",
    label: "Outreach",
    viewLabel: "Today",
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
    href: "/portal/admin/outreach/settings",
    label: "Outreach Settings",
    viewLabel: "Settings",
    icon: SlidersHorizontal,
    execOnly: true,
    keywords: "outreach pause pace daily limit send window sender address follow up days test mode",
    group: "admin-outreach",
  },
  {
    href: "/portal/admin/finance",
    label: "Finance",
    viewLabel: "Overview",
    icon: Wallet,
    execOnly: true,
    keywords: "money funds balance unofficial official someca venmo zelle holder handoff custody owed treasurer",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/ledger",
    label: "Finance Ledger",
    viewLabel: "Ledger",
    icon: ArrowLeftRight,
    execOnly: true,
    keywords: "money expenses income transactions spending fundraiser donation jacket import spreadsheet sheet transfer void",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/reimbursements",
    label: "Reimbursements",
    icon: HandCoins,
    execOnly: true,
    keywords: "money owed pay back paid back out of pocket fronted venmo zelle repay",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/planned",
    label: "Planned Expenses",
    viewLabel: "Planned",
    icon: CalendarClock,
    execOnly: true,
    keywords: "money budget upcoming future tentative planning estimate spend later forecast",
    group: "admin-finance",
  },
  {
    href: "/portal/admin/finance/collections",
    label: "Collections",
    icon: Receipt,
    execOnly: true,
    quarterScoped: true,
    keywords: "money dues jackets merch orders members owe paid unpaid waive roster",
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
    href: "/portal/admin/team-builder",
    label: "Team Builder",
    viewLabel: "Teams",
    icon: Users2,
    execOnly: true,
    keywords: "people drag drop roster draft plan pm sc",
    quarterScoped: true,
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
  { href: "/portal/admin/quarters", label: "Quarters", icon: CalendarRange, execOnly: true, group: "admin-setup" },
  {
    href: "/portal/admin/recruiting-setup",
    label: "Recruiting Setup",
    viewLabel: "Recruiting",
    icon: ListOrdered,
    execOnly: true,
    quarterScoped: true,
    keywords: "rubric rubrics categories events points review settings scoring",
    group: "admin-setup",
  },
  {
    href: "/portal/admin/meeting-days",
    label: "Meeting Days",
    viewLabel: "Meeting days",
    icon: CalendarClock,
    execOnly: true,
    keywords: "calendar schedule attendance",
    quarterScoped: true,
    group: "admin-setup",
  },
  {
    href: "/portal/admin/review-rules",
    label: "Review Rules",
    viewLabel: "Review rules",
    icon: ClipboardCheck,
    execOnly: true,
    keywords: "prelim reviewer ai rubric formatting guide sources slides",
    group: "admin-setup",
  },
  { href: "/portal/admin/settings", label: "Settings", icon: SlidersHorizontal, execOnly: true, group: "admin-setup" },
];
