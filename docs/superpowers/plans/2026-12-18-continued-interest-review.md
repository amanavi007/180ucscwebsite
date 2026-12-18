# Continued-interest review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An exec pastes the "continue next quarter?" Google Sheet into the portal, reviews who is and isn't returning, and archives the non-returning members in one action.

**Architecture:** Pure matching logic in `src/lib/continued-interest.ts` (parse, normalize, group), a server action that loops the existing `archiveMember`, and a "Next quarter" tab on the People roster that holds the paste box and the review lists.

**Tech Stack:** Next.js (App Router, server actions; read `node_modules/next/dist/docs/` before writing Next code), Supabase, vitest, shared UI components.

**Spec:** `docs/superpowers/specs/2026-12-18-continued-interest-review-design.md`

## Global Constraints

- Names are the only match key; sheet emails are never read or compared.
- Only responses with timestamp >= the start date count; default start date is Dec 1 of the current year, editable.
- Latest response per person wins.
- Execs are never preselected for archiving. PMs and SCs with no response go to Needs a look, unticked.
- Archive reason (`graduated` | `left`) is picked by hand per person; no default; the Archive button is disabled until every ticked person has one.
- Archiving goes through the existing `archiveMember` in `src/actions/members.ts` (audit log, team removal, task cleanup reused). Never call Supabase to archive directly.
- Portal UI rules in `docs/ui-rulebook.md` apply: theme tokens only, one lime button per page ("Add members"; Archive is a destructive outline button), status as a word in a `Badge`, `useConfirm` for the confirmation, `PageHeader`, `BackLink`, loading state, everything that can grow gets a max height and scrolls. Run the section 10 checks.
- Commits: plain messages, no Claude/Co-Authored-By line (user rule).
- A `"use server"` file may only export async functions (interfaces and types are fine).

## Review Focus

- Sheet with zero responses on or after the start date (wrong date, wrong paste): show an error and no groups, never "everyone archived".
- A timestamp that can't be read: report the row and block the review rather than silently counting it as old.
- Answers with stray spaces or odd case ("Yes ", "NO"): normalized. Anything that isn't yes/no goes to Needs a look.
- Name differences that are not real differences: case, double spaces, accents, curly vs straight apostrophe (`D’mello`).
- Two active members with the same normalized name: both go to Needs a look, never auto-matched.
- Header text with embedded newlines and quotes (Google's long question headers) and tab- or comma-separated input.
- Archive partly failing (already archived, last active exec): per-person results shown, the rest still archived.

---

### Task 1: Parse and normalize the sheet

**Files:**
- Modify: `src/lib/csv-parse.ts` (add optional delimiter)
- Create: `src/lib/continued-interest.ts`
- Test: `src/lib/continued-interest.test.ts`

**Interfaces:**
- Produces:
  - `parseCsvText(text: string, delimiter?: string): string[][]` (default `","`, behavior unchanged)
  - `normalizeName(name: string): string`
  - `type SheetAnswer = "yes" | "no" | "other"`
  - `interface SheetResponse { key: string; name: string; answer: SheetAnswer; comment: string; at: Date }` (`key` = `"row-<n>"`, n = 1-based data row)
  - `parseContinuedSheet(text: string): { responses: SheetResponse[]; errors: string[] }`

- [ ] **Step 1: Write failing tests** in `continued-interest.test.ts`: `normalizeName("  Ryan  D’mello ") === normalizeName("ryan d'mello")`; accents stripped (`"José"` equals `"jose"`); a tab-separated paste with a quoted multi-line header (use two columns from the real sheet: the long "Next quarter's projects…" header) yields responses with the right `name`, `answer`, `comment`, and `at` for `"12/4/2026 5:56:34"` (month 12, day 4); `"Yes "` and `"NO"` give `yes`/`no`; `"Maybe"` gives `other`; a comma-separated version of the same data parses identically; a row with timestamp `"banana"` produces one entry in `errors` naming the row; text with no recognizable Name/Timestamp/continue header returns `errors` containing `"Couldn't find the Name, Timestamp and continue columns."`; empty input returns an error.
- [ ] **Step 2: Run** `npx vitest run src/lib/continued-interest.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Add the `delimiter` parameter to `parseCsvText`** in `csv-parse.ts` (replace the hard-coded `","` check); existing csv-parse tests must still pass.
- [ ] **Step 4: Implement `normalizeName` and `parseContinuedSheet`.** Delimiter is tab if the first physical line contains a tab, else comma. Find columns by header text, case-insensitive after trimming: timestamp = starts with "timestamp"; name = equals "name"; answer = contains "continue"; comment = contains "comment" or "feedback" and not "interest". Timestamp is `M/D/YYYY H:mm:ss`, built as a UTC `Date` (no timezone shifting). Skip fully blank rows. Rows with an empty name are skipped without error.
- [ ] **Step 5: Run** the test file and `npx vitest run src/lib/csv-parse.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `git add src/lib/csv-parse.ts src/lib/continued-interest.ts src/lib/continued-interest.test.ts && git commit -m "continued interest: parse the form sheet and normalize names"`

### Task 2: Group members from the responses

**Files:**
- Modify: `src/lib/continued-interest.ts`
- Test: `src/lib/continued-interest.test.ts`

**Interfaces:**
- Consumes: `SheetResponse`, `normalizeName`
- Produces:
  - `interface ReviewMember { id: string; name: string; role: UserRole }` (`UserRole` from `@/lib/supabase/database.types`)
  - `type ReviewReason = "said-no" | "no-response" | "exec" | "no-response-lead" | "unclear-answer" | "shared-name"`
  - `interface ReviewRow { member: ReviewMember; response: SheetResponse | null; reason: ReviewReason | null }`
  - `interface Review { continuing: ReviewRow[]; notContinuing: ReviewRow[]; needsLook: ReviewRow[]; unmatched: SheetResponse[] }`
  - `buildReview(members: ReviewMember[], responses: SheetResponse[], opts: { since: Date; assignments?: Record<string, string> }): Review | { error: string }` (`assignments` maps a response `key` to a member id, chosen by the exec for unmatched names)

- [ ] **Step 1: Write failing tests** with a small member list and responses built inline: (a) a September "Yes" with no December response puts the member in `notContinuing` with reason `no-response`; (b) two December rows for one person (second says No) use the later one; (c) "No" → `notContinuing`/`said-no`; (d) an exec (`president`) with no response or "No" → `needsLook`/`exec`, with "Yes" → `continuing`; (e) `project_manager` and `senior_consultant` with no response → `needsLook`/`no-response-lead`; a consultant with no response stays `notContinuing`; (f) answer `other` → `needsLook`/`unclear-answer`; (g) two members with the same normalized name → both `needsLook`/`shared-name`, response not auto-matched; (h) a December response whose name matches nobody appears in `unmatched`; with `assignments: { [key]: memberId }` it moves that member into `continuing`/`notContinuing`; (i) no responses on or after `since` → `{ error }` mentioning the start date; (j) `since` is inclusive (a response exactly at `since` counts).
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Implement `buildReview`.** Drop responses before `since`; if none remain return the error; index by normalized name keeping the latest per name; match each member; apply `assignments` before name matching; anything left over after matching and assignments is `unmatched`. Rows within each group sorted with `compareByRole` from `@/lib/auth/roles`.
- [ ] **Step 4: Run** the file. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "continued interest: group members into continuing, not continuing and needs a look"` (add the files first).

### Task 3: Bulk archive action

**Files:**
- Modify: `src/actions/members.ts`

**Interfaces:**
- Consumes: `archiveMember(userId: string, input: ArchiveMemberInput): Promise<ActionResult>` (existing)
- Produces: `archiveContinuedMembers(items: { userId: string; reason: "graduated" | "left" }[]): Promise<{ error?: string; results: { userId: string; error?: string }[] }>`

- [ ] **Step 1: Implement `archiveContinuedMembers`** next to `archiveMember`: exec check via `requireExec()` (return `{ error, results: [] }` if denied); reject an empty list or more than 300 items with a plain error; call `archiveMember` for each item sequentially (it already refuses self-archive, already-archived and the last active exec) and collect per-person errors; one failure never stops the rest; `revalidatePath("/portal/admin/members")` at the end.
- [ ] **Step 2: Run** `npm run typecheck` and `npm run lint`. Expected: clean.
- [ ] **Step 3: Commit** `git commit -am "members: archive a list of non-returning members in one action"`

### Task 4: The "Next quarter" tab on the People roster

Placement decided with the /organize skill: a third `UrlTabs` tab on the roster page (`?tab=continuing`), not a sub-page. Two levels stay intact, no new route, no extra data fetch (the roster already has the member list).

**Files:**
- Create: `src/app/portal/(app)/admin/members/continuing-review.tsx` (client)
- Modify: `src/app/portal/(app)/admin/members/members-panel.tsx` (`UrlTabs values={["active", "archived", "continuing"]}`, a third `TabsTrigger` "Next quarter" and `TabsContent` rendering `<ContinuingReview members={members} />`)
- Modify: `src/lib/portal-find.ts` (one `PORTAL_ACTIONS` entry)
- Modify: `docs/ui-rulebook.md` (section 7: People's Roster has three tabs, Active, Archived and Next quarter)

**Interfaces:**
- Consumes: `parseContinuedSheet`, `buildReview`, `Review`, `ReviewRow`, `SheetResponse` (Tasks 1-2); `archiveContinuedMembers` (Task 3); `Member` from `member-types.ts`
- Produces: `ContinuingReview({ members }: { members: Member[] })`

- [ ] **Step 1: ⌘K entry.** In `PORTAL_ACTIONS`: `{ label: "Review who's continuing next quarter", where: "People › Roster", href: "/portal/admin/members?tab=continuing", keywords: "continued interest form responses archive not returning leaving graduating alumni next quarter", execOnly: true }`. Run `npx vitest run src/lib/portal-find.test.ts src/lib/admin-nav.test.ts` (and any nav guard tests); fix whatever they require.
- [ ] **Step 2: Input card.** Warning callout (accent tint) that archiving removes people from their current-quarter team and clears their open tasks, so run it after the quarter closes. Shared `Textarea` for the paste, a file input that reads a `.csv` into the same box, a date input "Count responses from" defaulting to Dec 1 of the current year, and a quiet (outline) "Review" button. Parse errors and `buildReview` errors show inline in plain words, and no groups are drawn.
- [ ] **Step 3: Review lists.** Four sections with counts in the heading. Not continuing: each row has a checkbox (ticked), name, role, a `Badge` ("Said no" / "No response"), the response comment if any, and a reason select (Graduated / Left, empty by default); above the list a "Set reason for all ticked" select. Needs a look: same row, unticked, with the reason badge ("Exec", "No response, leads a team", "Unclear answer", "Shares a name with another member"). Unmatched names: the sheet name and answer, a member select (active members not already matched) or "Ignore"; choosing a member re-runs `buildReview` with `assignments`. Continuing: a collapsed list with name and comment, no checkboxes. Every list sits in a box with `max-h-[60dvh] overflow-auto` and `min-w-0` children.
- [ ] **Step 4: Archive button.** Destructive style per the rulebook (white fill, red outline and text, never filled; the page's one lime button stays "Add members"): "Archive N members". Disabled until N > 0 and every ticked row has a reason, with a line beside it saying what's missing ("Pick Graduated or Left for 3 people"). Click opens `useConfirm` with the title "Archive N members?" and one sentence naming the consequence (moves them to Archived or Alumni, removes them from this quarter's teams). On finish: toast the success count; failed people stay listed with their error text; successes disappear and `router.refresh()` reloads members.
- [ ] **Step 5: Verify.** Run `npm run typecheck`, `npm run lint`, `npm test`, and the section 10 checks from `docs/ui-rulebook.md`; all clean. Then run the dev server, sign in as an exec, open People > Next quarter, paste the real sheet (the user's paste from the conversation) and check the groupings by eye: the 3 duplicate-submitters appear once, the September-only people are under Not continuing, execs are unticked. **Do not click Archive against real data while testing.** Also paste 500 lines and confirm the Archive button stays on screen.
- [ ] **Step 6: Commit** `git add -A src docs && git commit -m "people: review the continued-interest form and archive members who aren't returning"` (check `git status` first so the unrelated untracked planning files at the repo root are not added).
