import { companiesHref } from "./outreach/links";
import { withQuarterParam } from "./admin-nav";

export type AttentionKind =
  | "task-reviews"
  | "marks"
  | "reviewers"
  | "interview-slots"
  | "attendance"
  | "draft"
  | "team-page"
  | "outreach-replies"
  | "outreach-attention"
  | "finance-pool"
  | "finance-owed"
  | "finance-stale"
  | "finance-unsigned"
  | "finance-unpaid";

export interface AttentionItem {
  kind: AttentionKind;
  label: string;
  actionLabel: string;
  href: string;
}

/** `null` on any field means that data source was unavailable, so its item is omitted. */
export interface AttentionCounts {
  quarterId: string | null;
  lowAttendance: number | null;
  draftUnfinalized: boolean | null;
  pendingTeamSubmissions: number | null;
  /** Recruiting bookings (coffee chats, interviews) that have happened but are not marked yet. */
  bookingsToMark?: number | null;
  /** Applicants who have no reviewer assigned. */
  applicantsWithoutReviewer?: number | null;
  /** Invitees still waiting to book, minus open interview slots. Only positive when slots are short. */
  interviewSlotShortfall?: number | null;
  /** Task reviews (prelim research / deliverable) assigned to the viewing exec and not yet marked done. */
  taskReviews?: number | null;
  /** Outreach prospects who replied and have not been followed up on. */
  outreachReplies?: number | null;
  /** Outreach prospects stopped for a human look (thin research, a failed draft, a manual stop). */
  outreachNeedsAttention?: number | null;
  /** Club-paid money entries recorded as "Not sure" that still need a pool. */
  financeNeedsPool?: number | null;
  /** Out-of-pocket expenses still unpaid after two weeks. */
  financeOwedOld?: number | null;
  /** Money pools not checked against the real balance in over 30 days. */
  financeStale?: number | null;
  /** Balance checks waiting for a second exec's sign-off. */
  financeUnsigned?: number | null;
  /** Rows of open collections (dues, jackets) still unpaid. */
  financeUnpaid?: number | null;
}

export function countBelowThreshold(rows: { attendanceRate: number | null }[], threshold: number): number {
  return rows.filter((r) => r.attendanceRate !== null && r.attendanceRate < threshold).length;
}

export function hasUnfinalizedDraft(plans: { isFinalized: boolean }[]): boolean {
  return plans.length > 0 && !plans.some((p) => p.isFinalized);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildAttentionItems(counts: AttentionCounts): AttentionItem[] {
  const items: AttentionItem[] = [];

  if (counts.taskReviews && counts.taskReviews > 0) {
    items.push({
      kind: "task-reviews",
      label: `${plural(counts.taskReviews, "consultant task is", "consultant tasks are")} waiting for your review`,
      actionLabel: "Review",
      href: "/portal/admin/projects/reviews",
    });
  }
  if (counts.outreachReplies && counts.outreachReplies > 0) {
    items.push({
      kind: "outreach-replies",
      label: `${plural(counts.outreachReplies, "outreach reply is", "outreach replies are")} waiting for an exec`,
      actionLabel: "Open outreach",
      href: companiesHref({ stage: "needs-you" }),
    });
  }
  if (counts.outreachNeedsAttention && counts.outreachNeedsAttention > 0) {
    items.push({
      kind: "outreach-attention",
      label: `${plural(counts.outreachNeedsAttention, "outreach prospect needs", "outreach prospects need")} a look`,
      actionLabel: "Open outreach",
      href: companiesHref({ stage: "needs-you" }),
    });
  }

  if (counts.financeOwedOld && counts.financeOwedOld > 0) {
    items.push({
      kind: "finance-owed",
      label: `${plural(counts.financeOwedOld, "reimbursement has", "reimbursements have")} been unpaid for over 2 weeks`,
      actionLabel: "Pay back",
      href: "/portal/admin/finance/owed#reimbursements",
    });
  }
  if (counts.financeNeedsPool && counts.financeNeedsPool > 0) {
    items.push({
      kind: "finance-pool",
      label: `${plural(counts.financeNeedsPool, "money entry needs", "money entries need")} a pool`,
      actionLabel: "Pick a pool",
      href: "/portal/admin/finance/ledger?filter=needs-pool",
    });
  }
  if (counts.financeStale && counts.financeStale > 0) {
    items.push({
      kind: "finance-stale",
      label: `${plural(counts.financeStale, "money pool hasn't", "money pools haven't")} been checked against the real balance in over 30 days`,
      actionLabel: "Check now",
      href: "/portal/admin/finance/reports",
    });
  }
  if (counts.financeUnsigned && counts.financeUnsigned > 0) {
    items.push({
      kind: "finance-unsigned",
      label: `${plural(counts.financeUnsigned, "balance check is", "balance checks are")} waiting for a second exec to sign off`,
      actionLabel: "Sign off",
      href: "/portal/admin/finance/reports",
    });
  }
  if (counts.financeUnpaid && counts.financeUnpaid > 0) {
    items.push({
      kind: "finance-unpaid",
      label: `${plural(counts.financeUnpaid, "collection payment is", "collection payments are")} still unpaid`,
      actionLabel: "Open collections",
      href: "/portal/admin/finance/owed#collections",
    });
  }

  if (counts.bookingsToMark && counts.bookingsToMark > 0) {
    items.push({
      kind: "marks",
      label: `${plural(counts.bookingsToMark, "recruiting booking still needs", "recruiting bookings still need")} to be marked`,
      actionLabel: "Mark attendance",
      href: withQuarterParam("/portal/admin/applicants?section=info-sessions", counts.quarterId),
    });
  }
  if (counts.applicantsWithoutReviewer && counts.applicantsWithoutReviewer > 0) {
    items.push({
      kind: "reviewers",
      label: `${plural(counts.applicantsWithoutReviewer, "applicant has", "applicants have")} no reviewer yet`,
      actionLabel: "Assign reviewers",
      href: withQuarterParam("/portal/admin/applicants/scoring", counts.quarterId),
    });
  }
  if (counts.interviewSlotShortfall && counts.interviewSlotShortfall > 0) {
    items.push({
      kind: "interview-slots",
      label: `Add ${plural(counts.interviewSlotShortfall, "more interview slot", "more interview slots")} so everyone invited can book`,
      actionLabel: "Add availability",
      href: "/portal/admin/applicants/interviews",
    });
  }

  if (counts.lowAttendance && counts.lowAttendance > 0) {
    items.push({
      kind: "attendance",
      label: `${plural(counts.lowAttendance, "consultant is", "consultants are")} below the attendance threshold`,
      actionLabel: "See who",
      href: withQuarterParam("/portal/admin/stats", counts.quarterId),
    });
  }
  if (counts.draftUnfinalized) {
    items.push({
      kind: "draft",
      label: "A team draft hasn't been finalized",
      actionLabel: "Review draft",
      href: withQuarterParam("/portal/admin/projects/teams", counts.quarterId),
    });
  }
  if (counts.pendingTeamSubmissions && counts.pendingTeamSubmissions > 0) {
    items.push({
      kind: "team-page",
      label: `${plural(counts.pendingTeamSubmissions, "team-page submission is", "team-page submissions are")} waiting for review`,
      actionLabel: "Review",
      href: "/portal/admin/team-page",
    });
  }

  return items;
}

/** The sentence shown under the queue when some checks could not be read. Null when everything loaded. */
export function failedChecksMessage(failed: string[]): string | null {
  if (failed.length === 0) return null;
  const names = failed.length === 1 ? failed[0] : `${failed.slice(0, -1).join(", ")} and ${failed[failed.length - 1]}`;
  return `${names} didn't load, so this list may be missing items.`;
}
