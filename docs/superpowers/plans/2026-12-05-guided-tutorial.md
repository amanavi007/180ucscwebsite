# Guided Tutorial Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the sidebar-only first-sign-in tour with a "Get set up" checklist on Home plus 2 to 3 stop page tours, working for members who have no project team yet.

**Architecture:** Per-user tutorial state lives in one `profiles.tutorial_state` jsonb column. A pure module (`src/lib/tutorial.ts`) turns that state plus two derived facts (profile submitted, has team) into checklist rows. Tours are data (`src/lib/tours.ts`) run by one engine component, started by a `?tour=` address parameter or the Help menu.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` first; this version differs from older ones), Supabase (migrations applied via the SQL editor, `db push` fails), vitest (node environment, no component tests), Tailwind theme tokens.

**Spec:** `docs/superpowers/specs/2026-12-05-guided-tutorial-design.md`. Read `docs/ui-rulebook.md` and run its section 10 checks before finishing.

## Global Constraints

- Theme tokens only, never color names or hex. One lime (`Button` default) button per page. Status is a word in a chip (`Badge`). Nothing under 12px. Nothing grows past the screen: cap heights and scroll inside (rulebook section 4).
- Checklist is exactly four rows, in this order: `signin`, `slack`, `profile`, `meetings`. Tours have at most 3 stops.
- The project team is never a checklist row. It is a separate card: **Waiting** (no membership in the active quarter) or **assigned** (membership, until the project tour is seen).
- Profile counts done when submitted, not approved. Slack is self-reported. `meetings` is done when the `calendar` tour is finished.
- No Slack or email nudge on team assignment.
- Clicking outside a tour never ends it. Escape and "Pause" keep the place.
- Existing members (`onboarding_completed_at` not null) see neither the welcome nor the checklist.
- Never add Claude attribution to commits (project memory rule). Commit to main when done; do not ask twice.
- Exec checklist and Finance/Outreach tours are out of scope.

## Review Focus

- A member with no team at all: Home, Tasks and the Projects tour must not be empty, broken or blocking the checklist. Test: `computeTutorial` with `hasTeam: false` reaches `finished` with four steps done.
- A tour stop whose target is missing from the page (an exec sees different markup, or the board has no card of theirs): the stop is skipped, and if none remain the tour closes. Test: `resolveStops`.
- A member assigned a team while already signed in: the card flips from Waiting to assigned on the next Home render with no extra state. Test: same state, `hasTeam` true.
- Rapid double-click on Next must not move past the last stop (the old tour had this bug fixed with a clamp; keep it). Test: `clampStep`.
- A member who already completed the old tour: no welcome, no checklist. Test: `computeTutorial` with `hidden_at` set returns `visibility: "hidden"`.

---

## File Structure

- Create `supabase/migrations/20261205000001_tutorial_state.sql`: column plus backfill.
- Modify `src/lib/supabase/database.types.ts`: `tutorial_state` on `profiles` Row/Insert.
- Create `src/lib/tutorial.ts` (+ `.test.ts`): types and pure logic.
- Create `src/lib/tours.ts` (+ `.test.ts`): tour definitions and stop helpers.
- Create `src/lib/data/tutorial.ts`: loads the two derived facts and builds the view model.
- Create `src/actions/tutorial.ts`: server actions that patch `tutorial_state`.
- Create `src/components/tutorial/page-tour.tsx`: spotlight engine (replaces `src/components/layout/onboarding-tour.tsx`).
- Create `src/components/tutorial/tour-host.tsx`: reads `?tour=`, runs the tour, handles pause and finish.
- Create `src/components/tutorial/welcome-dialog.tsx`, `get-set-up-card.tsx`, `project-team-card.tsx`, `help-menu.tsx`.
- Modify `src/components/layout/app-shell.tsx`, `sidebar-nav.tsx`, `nav-links.ts`, `src/app/portal/(app)/layout.tsx`, `page.tsx` (Home), `home-sidebar.tsx`, `tasks/tasks-view.tsx` or `tasks/page.tsx`, and the pages that get `data-tour` markers.
- Delete `src/components/layout/onboarding-tour.tsx`; remove `completeOnboarding` from `src/actions/onboarding.ts`.

---

### Task 1: State column, migration, types

**Files:**
- Create: `supabase/migrations/20261205000001_tutorial_state.sql`
- Modify: `src/lib/supabase/database.types.ts` (profiles Row near line 79, Insert near 94)

**Interfaces:**
- Produces: `profiles.tutorial_state: Json` (Row), optional on Insert.

- [ ] **Step 1:** Write the migration: `alter table public.profiles add column tutorial_state jsonb not null default '{}'::jsonb;` then `update public.profiles set tutorial_state = jsonb_build_object('hidden_at', now()) where onboarding_completed_at is not null;` Add a one-line comment that `profiles_update` already lets users update their own row, so no policy change is needed.
- [ ] **Step 2:** Add `tutorial_state: Json` to profiles Row and `tutorial_state?: Json` to Insert in `database.types.ts` (use the file's existing `Json` type; if it has none, `unknown`-free alternative: `{ [key: string]: unknown }`).
- [ ] **Step 3:** Run `npx tsc --noEmit`. Expected: no new errors.
- [ ] **Step 4:** Commit `tutorial: state column and backfill`. The user applies the migration in the Supabase SQL editor; tell them in the final summary.

### Task 2: Pure checklist logic

**Files:**
- Create: `src/lib/tutorial.ts`
- Test: `src/lib/tutorial.test.ts`

**Interfaces:**
- Produces:
  - `type TourKey = "profile" | "projects" | "project" | "calendar"`
  - `interface TutorialState { welcomed_at?: string; slack_joined_at?: string; finished_at?: string; hidden_at?: string; tours?: Partial<Record<TourKey, string>> }`
  - `parseTutorialState(raw: unknown): TutorialState` (tolerates null, arrays, junk: returns `{}`)
  - `mergeTutorialState(state: TutorialState, patch: Partial<Omit<TutorialState, "tours">> & { tours?: Partial<Record<TourKey, string>> }): TutorialState` (tours merge key by key)
  - `type StepKey = "signin" | "slack" | "profile" | "meetings"`
  - `interface ChecklistStep { key: StepKey; label: string; description: string; done: boolean; isNext: boolean; badge: "Done" | "In review" | null }`
  - `type ProjectCard = "waiting" | "assigned" | null`
  - `interface TutorialView { showWelcome: boolean; visibility: "checklist" | "finished" | "hidden"; steps: ChecklistStep[]; doneCount: number; projectCard: ProjectCard; allDone: boolean }`
  - `computeTutorial(input: { state: TutorialState; profileSubmitted: boolean; profileApproved: boolean; hasTeam: boolean; now: Date }): TutorialView`

- [ ] **Step 1: Write failing tests** in `tutorial.test.ts`:
  - `parseTutorialState(null)`, `("x")`, `([])` all equal `{}`.
  - `mergeTutorialState({tours:{profile:"a"}}, {tours:{calendar:"b"}})` has both tours.
  - fresh state `{}`: `showWelcome` true, `visibility` `"checklist"`, `doneCount` 1 (signin), first undone step (`slack`) has `isNext` true and only it.
  - `profileSubmitted && !profileApproved` gives profile step `done: true`, `badge: "In review"`; approved gives `badge: "Done"`.
  - `welcomed_at` set: `showWelcome` false.
  - `hidden_at` set: `visibility: "hidden"` and `showWelcome` false (existing member).
  - all four done (slack_joined_at, profileSubmitted, `tours.calendar`) and `hasTeam: false`: `allDone` true, `projectCard: "waiting"`.
  - `finished_at` 25 hours before `now`: `visibility: "hidden"`; 2 hours before: `"finished"`.
  - `hasTeam: true`, no `tours.project`: `projectCard: "assigned"`; with `tours.project`: `null`.
- [ ] **Step 2:** Run `npx vitest run src/lib/tutorial.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the module. Step copy (exact): signin "Sign in" / "You're in."; slack "Join Slack" / "Announcements, your project team and quick questions."; profile "Set up your profile" / "Photo, major and LinkedIn. It shows on our Our Team page."; meetings "Learn how meetings work" / "See when you meet and how to check in." `isNext` is the first step with `done` false. `visibility`: `hidden_at` set → hidden; `finished_at` older than 24h → hidden; `finished_at` set → finished; else checklist.
- [ ] **Step 4:** Run the test file. Expected: PASS.
- [ ] **Step 5:** Commit `tutorial: checklist logic`.

### Task 3: Tour definitions and helpers

**Files:**
- Create: `src/lib/tours.ts`
- Test: `src/lib/tours.test.ts`

**Interfaces:**
- Consumes: `TourKey` from `src/lib/tutorial.ts`.
- Produces:
  - `interface TourStop { target: string; title: string; body: string }` (`target` is a `data-tour` value; the engine selects `[data-tour="<target>"]`)
  - `interface TourDef { key: TourKey; path: string; stops: TourStop[] }`
  - `TOURS: Record<TourKey, TourDef>`; `tourForPath(pathname: string): TourKey | null`; `tourHref(key: TourKey): string` (returns `${path}?tour=${key}`)
  - `resolveStops(stops: TourStop[], exists: (target: string) => boolean): TourStop[]`
  - `clampStep(index: number, length: number): number`

- [ ] **Step 1: Write failing tests:** every tour has 1 to 3 stops; targets are unique within a tour and non-empty; titles and bodies non-empty and bodies at most 160 chars; `tourForPath("/portal/projects/abc")` is `"project"`, `"/portal/projects"` is `"projects"`, `"/portal/profile"` is `"profile"`, `"/portal/calendar"` is `"calendar"`, `"/portal/admin"` is `null`; `tourHref("profile")` is `"/portal/profile?tour=profile"`; `resolveStops` drops stops whose target does not exist and returns `[]` when none do; `clampStep(5, 3)` is 2, `clampStep(-1, 3)` is 0, `clampStep(0, 0)` is 0.
- [ ] **Step 2:** Run `npx vitest run src/lib/tours.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Stops (plain, short copy in the rulebook voice):
  - `profile` (`/portal/profile`): `photo` "Add a clear headshot" / "It shows on our Our Team page once an exec approves it. You can crop it here."; `details` "Add your major and LinkedIn" / "A short bio is optional. It shows when someone hovers over your photo."; `save` "Save to submit" / "An exec reviews it, usually within a few days. Later changes are reviewed the same way."
  - `projects` (`/portal/projects`): `board` "Every client project this quarter" / "Each card shows its status and who the PM is."; `mine` "Your own project has a highlight" / "Once an exec adds you to a team, your project is marked here." (this stop is skipped automatically when absent, so no-team members get one stop).
  - `project` (`/portal/projects/[id]`, so `path` is `/portal/projects` and `tourForPath` matches the prefix `/portal/projects/`): `team` "Your team" / "These are the people you work with this quarter."; `pm` "Your project manager" / "Ask them first when you are unsure what to do."; `tasks` "Your tasks" / "Everything assigned to you on this project, with due dates."
  - `calendar` (`/portal/calendar`): `meetings` "Meeting days" / "Your chapter meets on these days. Deadlines and events show here too."; `checkin` "Checking in" / "Your PM logs attendance for the team. Use the Check in button on Home to see yours."
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit `tutorial: tour definitions`.

### Task 4: Data loader and server actions

**Files:**
- Create: `src/lib/data/tutorial.ts`, `src/actions/tutorial.ts`
- Test: extend `src/lib/tutorial.test.ts` is not needed; these are thin wrappers. Verified in Task 9.

**Interfaces:**
- Consumes: `getCurrentProfile`, `getActiveQuarter`, `getMyTeamProfileRow(profileId)` (`src/lib/data/team-page.ts`), `getMyProjects(userId, quarterId)` (`src/lib/data/projects.ts`), `computeTutorial`, `parseTutorialState`, `mergeTutorialState`.
- Produces:
  - `getTutorialView(): Promise<TutorialView>` in `src/lib/data/tutorial.ts` (`server-only`; `hasTeam` is `getMyProjects(...)` length above 0, and false when there is no active quarter; `profileSubmitted` is a team profile row with `pending_submitted_at` not null or `photo_path` not null; `profileApproved` is `photo_path` not null and `pending_submitted_at` null; wrap the two lookups so one failing query logs and falls back to false, like `safe()` in `home-sidebar.tsx`).
  - In `src/actions/tutorial.ts` (`"use server"`, each returns `ActionResult` from `src/actions/onboarding.ts`, checks the signed-in user, reads then merges then writes `profiles.tutorial_state`, then `revalidatePath("/portal", "layout")`): `markWelcomed()`, `markSlackJoined()`, `markTourSeen(key: TourKey)` (reject keys not in `TOURS`), `markChecklistFinished()` (sets `finished_at` only if unset), `hideChecklist()` (sets `hidden_at`), `reopenChecklist()` (clears `hidden_at` and `finished_at`).
- Gotcha from project memory: a `"use server"` file may only export async functions, so do not export types or constants from `src/actions/tutorial.ts`.

- [ ] **Step 1:** Implement the loader and the six actions as specified.
- [ ] **Step 2:** Run `npx tsc --noEmit` and `npx eslint src/actions/tutorial.ts src/lib/data/tutorial.ts`. Expected: clean.
- [ ] **Step 3:** Commit `tutorial: loader and actions`.

### Task 5: Tour engine and host

**Files:**
- Create: `src/components/tutorial/page-tour.tsx`, `src/components/tutorial/tour-host.tsx`
- Delete: `src/components/layout/onboarding-tour.tsx` (after Task 7 stops importing it)

**Interfaces:**
- Consumes: `TOURS`, `resolveStops`, `clampStep`, `markTourSeen`.
- Produces: `PageTour({ stops, run, onPause, onFinish }: { stops: TourStop[]; run: boolean; onPause: () => void; onFinish: () => void })` and `TourHost()` (no props; mounted once in `AppShell`).

- [ ] **Step 1:** Build `PageTour` from the existing spotlight (box-shadow ring, callout beside the target). Changes: target found by `document.querySelector('[data-tour="..."]')` and scrolled into view; remove the full-screen click-to-close layer (the dim shadow is `pointer-events-none`); buttons Back, Next ("Done" on last), a quiet "Pause" link; Escape calls `onPause`; arrows move; step changes go through `clampStep`; the callout is capped (`max-h`, scrolls) and clamped inside the viewport on small screens. Copy the stop counter chip ("1 of 3"). Use only theme tokens.
- [ ] **Step 2:** Build `TourHost`: reads `useSearchParams().get("tour")`; if it is a key in `TOURS`, waits one animation frame so the page has mounted, runs `resolveStops` against the DOM, and runs `PageTour` with the result (none left: call finish silently). Finish calls `markTourSeen(key)` then `router.replace("/portal")`. Pause calls `router.replace("/portal")` without marking. The Help menu's "Tour this page" uses the same path: `router.push(tourHref(key))`.
- [ ] **Step 3:** Run `npx tsc --noEmit`. Expected: clean.
- [ ] **Step 4:** Commit `tutorial: tour engine and host`.

### Task 6: Add `data-tour` markers to the pages

**Files:**
- Modify: `src/app/portal/(app)/profile/page.tsx` and `src/components/team/team-profile-form.tsx` (markers `photo`, `details`, `save`); `src/app/portal/(app)/projects/project-board.tsx` or `projects-view.tsx` (`board` on the list container, `mine` on the viewer's own card, which already has the "your own" highlight); `src/app/portal/(app)/projects/[id]/page.tsx` (`team`, `pm`, `tasks`); `src/app/portal/(app)/calendar/page.tsx` or its view (`meetings`, `checkin`; if the calendar has no check-in element, point `checkin` at the meeting-day legend).

- [ ] **Step 1:** Add `data-tour="<target>"` on the single wrapper element for each target named in `TOURS`. Read each file first; do not restructure.
- [ ] **Step 2:** Add a guard test `src/lib/tours.markers.test.ts` that, for every stop in `TOURS`, reads the source files above as text and asserts the string `data-tour="<target>"` appears in at least one of them (so renaming a marker fails a test).
- [ ] **Step 3:** Run `npx vitest run src/lib/tours.markers.test.ts`. Expected: PASS.
- [ ] **Step 4:** Commit `tutorial: page markers`.

### Task 7: Welcome dialog, shell wiring, remove old tour

**Files:**
- Create: `src/components/tutorial/welcome-dialog.tsx`
- Modify: `src/components/layout/app-shell.tsx`, `src/app/portal/(app)/layout.tsx`, `src/components/layout/nav-links.ts`, `src/actions/onboarding.ts`
- Delete: `src/components/layout/onboarding-tour.tsx`

**Interfaces:**
- Consumes: `getTutorialView`, `markWelcomed`, `TourHost`.
- Produces: `WelcomeDialog({ show, firstName }: { show: boolean; firstName: string })`.

- [ ] **Step 1:** `WelcomeDialog` uses the shared `Dialog`: title "Welcome to 180DC, {firstName}", text "Your portal is where your project, tasks and meetings live. We'll walk you through four quick steps. Nothing gets lost: they wait for you on Home.", main button "Let's go", quiet link "I'll look around first". Both call `markWelcomed()` and close. `showCloseButton={false}`.
- [ ] **Step 2:** In `layout.tsx`, call `getTutorialView()` and pass `showWelcome={view.showWelcome}` instead of `showOnboarding`. In `AppShell`, remove `tourRun`, `startTour`, `finishTour`, `tourSteps`, the `OnboardingTour` import and element and the `onReplayTour` plumbing (Task 8 replaces it); render `<WelcomeDialog>` and `<TourHost />`; `AttendanceMovedDialog` shows when `showAttendanceNotice && !showWelcome`.
- [ ] **Step 3:** Remove `tourDescription` from the `NavLink` interface and from every entry in `nav-links.ts`. Delete `completeOnboarding` from `src/actions/onboarding.ts` and delete `onboarding-tour.tsx`.
- [ ] **Step 4:** Run `npx tsc --noEmit` and `npx vitest run`. Expected: clean and green (fix any test that referenced `tourDescription`).
- [ ] **Step 5:** Commit `tutorial: welcome dialog, remove old tour`.

### Task 8: Home checklist, project card, Help menu

**Files:**
- Create: `src/components/tutorial/get-set-up-card.tsx`, `project-team-card.tsx`, `help-menu.tsx`
- Modify: `src/app/portal/(app)/page.tsx`, `src/components/layout/sidebar-nav.tsx`, `src/components/layout/app-shell.tsx`

**Interfaces:**
- Consumes: `TutorialView`, `tourHref`, `SLACK_INVITE_URL` from `src/lib/email/consultant-welcome.ts`, the actions from Task 4.
- Produces: `GetSetUpCard({ view }: { view: TutorialView })` (client), `ProjectTeamCard({ card, projectName, pmName }: { card: "waiting" | "assigned"; projectName: string | null; pmName: string | null })`, `HelpMenu({ onNavigate }: { onNavigate?: () => void })`.

- [ ] **Step 1:** `GetSetUpCard`: title "Get set up", chip "{doneCount} of 4 done", forest progress bar (`bg-foreground` on a `bg-muted` track), the four rows with a checkbox glyph, label, description and either a status chip (`Badge`) or one button. The `isNext` row gets the one lime button; others use the outline variant. Buttons: Slack "Join" opens `SLACK_INVITE_URL` in a new tab and calls `markSlackJoined()`; profile "Start" and meetings "Start" are links to `tourHref("profile")` / `tourHref("calendar")`. When `allDone`, call `markChecklistFinished()` once from an effect, and when `visibility === "finished"` render the one-line "You're set up. Nice work." card. Render nothing when `hidden`. The card is `bg-accent`, radius per rulebook, `max-h-[45dvh] overflow-auto`.
- [ ] **Step 2:** `ProjectTeamCard`: `waiting` renders a dashed-border card "Your project team", `Badge` "Waiting", text "An exec is still assigning teams. You'll see it here the moment they do.", outline button "See projects" linking to `tourHref("projects")`. `assigned` renders "You're on {projectName}. Your PM is {pmName}." with the one lime button "Meet your project" linking to the project page with `?tour=project` (build the href from the project id; pass `projectId` as an extra prop).
- [ ] **Step 3:** Home `page.tsx`: make the left column `flex flex-col gap-4`; above `ChatPanel` render `GetSetUpCard` and, when `view.projectCard` is set, `ProjectTeamCard` (use `getMyProjects` for the name and PM, `pmNames` from `src/lib/project-leads.ts`). The chat wrapper becomes `min-h-0 flex-1`. Skip all of it in the existing "No active quarter yet" early return.
- [ ] **Step 4:** `HelpMenu` (dropdown from the shared `DropdownMenu`, a `HelpCircle` button at the sidebar bottom in the old spot): "Tour this page" (disabled with a tooltip when `tourForPath(pathname)` is null; otherwise `router.push(tourHref(key))`), "Reopen \"Get set up\"" (`reopenChecklist()` then go Home), and a plain line "Need a person? Ask in Slack or email an exec." Replace the `onReplayTour` button and its prop in `sidebar-nav.tsx` and `app-shell.tsx`.
- [ ] **Step 5:** Run `npx tsc --noEmit` and `npx eslint src/components/tutorial src/app/portal`. Expected: clean.
- [ ] **Step 6:** Commit `tutorial: home checklist, project card, help menu`.

### Task 9: No-team empty states, verification, ship

**Files:**
- Modify: `src/app/portal/(app)/tasks/page.tsx` or `tasks-view.tsx`; `src/app/portal/(app)/home-sidebar.tsx` (Your projects block)

- [ ] **Step 1:** Tasks page empty state when the member has no team: "Your PM adds tasks once you're on a team." (keep the existing empty text for members who do have a team). Home column "Your projects" when empty: replace the empty box with the line "Your team is on its way." so it does not duplicate the Waiting card.
- [ ] **Step 2:** Run `npx vitest run`, `npx tsc --noEmit`, `npm run lint`. Expected: all green.
- [ ] **Step 3:** Run the rulebook section 10 checks in `docs/ui-rulebook.md` (token-only colors, one lime button per page, nothing under 12px, no growth past the screen).
- [ ] **Step 4:** Verify in the browser (the portal UI has never been visually checked, per project memory): start the dev server, sign in as a test member, reset their state with `update public.profiles set tutorial_state = '{}', must_reset_password = false where email = '<test email>'`, and confirm in order: welcome shows once; Home shows the checklist and, with no membership, the Waiting card; "Start" on profile runs the 3-stop tour and Pause returns Home without ticking; saving a profile submission shows "In review"; the Calendar tour ticks the last row; with all four done the card collapses to one line; Help reopens it; add a membership and the Waiting card becomes "You're on …"; an existing member (`hidden_at` set) sees none of it. Check a 375px-wide window and a very long project name: nothing overflows or hides the buttons.
- [ ] **Step 5:** Commit `tutorial: no-team empty states`, then push to main. Remind the user the migration (Task 1) must be applied via the SQL editor before the deploy works.

---

## Self-review notes

- Spec coverage: welcome (T7), four-row checklist and states (T2, T8), Waiting/assigned card (T2, T8), tours with pause and no outside-click close (T3, T5), Help menu replacing Replay (T8), empty states (T9), existing members unaffected (T1, T2), nothing for exec side or nudge (excluded).
- Spec correction made during planning: step 4 is "Learn how meetings work" (tour-based) because attendance has no member-side signal. The spec file was updated to match.
- Open item for the executor, not a decision: the exact fields that mean "profile submitted" are taken from `team_profiles` columns (`pending_submitted_at`, `photo_path`); confirm against `src/actions/team-page` behavior when implementing Task 4.
