# Guided tutorial revamp: design

Status: draft for approval. Mockups: `.superpowers/brainstorm/*/content/tour-mix.html` and `tour-no-team.html` (local, gitignored).

## Intent and why

The current first-sign-in tour is a spotlight over the sidebar only (`src/components/layout/onboarding-tour.tsx`). It runs once, and any outside click ends it. The user's observation: **people skip it, then get lost afterward.** It never leaves the sidebar, never shows the assistant, Home column or profile, and never says what to do first.

Goal: a new member always knows the next thing to do, and each page explains itself where they are standing.

Research (vendor data, directional only): shorter tours finish more (3 steps ~72% vs 7 steps ~16%); user-started tours beat timed pop-ups (67% vs 31%); checklists work because people finish what they start.

## Goals

- A **"Get set up" checklist on Home** that stays until done, so skipping the welcome loses nothing.
- **Short page tours (2 to 3 stops) on the real page**, started from a checklist row or from Help.
- Checklist rows **tick from real data**, not from clicking Next.
- Works when the member **has no project team yet** (access can be granted before assignment).
- Replaces the sidebar-wide tour and the "Replay tour" icon.

## Non-goals

- No Slack or email nudge when an exec assigns a team (decided).
- No role-picker wizard (direction C): too much to build and keep current.
- Exec checklist, and tours for heavy areas (Finance, Outreach, Recruiting), are **a later phase**. The user said they care little about the exec side right now.
- No tour analytics in v1.

## Anti-goals

- Anything where one stray click throws away the whole tour.
- A checklist item that depends on an exec (it would sit at "3 of 5" for weeks).
- More than ~5 checklist items or more than 3 stops per page tour.

## Constraints

- Follow `docs/ui-rulebook.md`: theme tokens only, one lime button per page, status as a word in a chip, nothing under 12px, nothing grows past the page. Run its section 10 checks.
- Next.js here differs from older versions: read `node_modules/next/dist/docs/` before writing code (per `AGENTS.md`).
- Existing members who finished the old tour must not see the new welcome or checklist.

## Approaches considered

| | What | Trade-off |
|---|---|---|
| A | Checklist on Home only | Fixes "skip", but each row still needs to explain its page |
| B | Per-page tour on first visit to each page | Fixes "lost", but nothing says where to go first |
| C | Role-picker welcome and personal plan | Most personal, most to build, still a closable pop-up |
| **A+B (chosen)** | Checklist as the spine, page tours as what rows open | Two parts to build, but each is small |

## The design

**1. Welcome (first sign-in only).** One short pop-up: "Welcome to 180DC, {first name}", button "Let's go", quiet link "I'll look around first". Both land on Home with the checklist visible. It shows only if the member has never seen the new onboarding.

**2. Checklist on Home**, above the assistant, four steps in this order (matches the welcome email):

| Step | Done when | Button |
|---|---|---|
| Sign in | Always done on arrival (they are signed in and past the password reset) | none |
| Join Slack | Member clicks "I joined" (no way to detect it; self-reported) | Join (opens the invite link) |
| Set up your profile | A team profile is submitted (not approved) | Start (opens My profile + tour) |
| Learn how meetings work | They finish the Calendar and check-in tour (attendance has no member signal: "present" is the default and the team's PM logs exceptions, so there is nothing to tick from) | Start (opens Calendar + tour); chip shows the next meeting time |

Rules: the next undone step gets the page's one lime button; others are quiet. A progress count ("1 of 4 done") plus a bar in forest. When done, it shows a one-line "You're set up" and disappears after a day. It can be hidden and reopened from Help.

**3. Project team: a "Waiting" card, not a step.** Because a team may not be assigned yet, the project is never a checklist item.
- No membership in the active quarter: a dashed card "Your project team", chip **Waiting**, text "An exec is still assigning teams. You'll see it here the moment they do", button "See projects" (Projects board tour that does not assume a team).
- Membership exists: the card becomes "You're on {project}. Your PM is {name}." with one button, "Meet your project", opening the 3-stop project tour (team, PM, tasks). Visible until they open it.
- No nudge is sent; the card appears on their next visit to Home.

**4. Page tours.** 2 to 3 stops, spotlight on real elements on the live page. Close controls: "Pause" (keeps the place, resumes from the checklist or Help), Escape, and Next. **Clicking outside does not end a tour.** Tours in v1: My profile (photo, major and LinkedIn, save to submit), Project (team version), Calendar and check-in, Projects board (works with no team). Each stop's copy lives next to the page it describes, replacing `tourDescription` on `NAV_LINKS`.

**5. Help menu** at the bottom of the sidebar (replaces "Replay tour"): Tour this page, Reopen "Get set up", and a line pointing to an exec / Slack for a human.

**6. Empty states for no-team members:** Tasks page ("Your PM adds tasks once you're on a team"), Home right column "Your projects" (the Waiting card instead of an empty box).

## Data and state (builder's call within these bounds)

- Existing: `profiles.onboarding_completed_at` (old tour). Reuse it as "has seen or finished the new welcome". A migration must treat everyone with it set as already welcomed, so no existing member sees the welcome or checklist (they get Help only).
- New per-user state is small: Slack "I joined" timestamp, "checklist hidden/finished" timestamp, "project tour seen" timestamp, and per-page tour seen flags. Put these in one place (a small column set or a jsonb) rather than a new table unless the builder finds a reason.
- Derived, not stored: profile submitted (team profile row), has team (membership row for the active quarter). The meetings step ticks from the Calendar tour-seen flag.
- All writes go through server actions that check the signed-in user, like `completeOnboarding` today.

## Left to the builder

Tour engine (extend the current spotlight component with a target selector per stop and pause/resume, or adopt a library; prefer extending, since it is small and already themed). Exact copy per stop, within the rulebook voice (plain, short). Component structure and file names. Test shape: unit tests for the derived-step logic and the "no team" branch; the rulebook's guard tests and checks.

## My calls (please check)

- Step 4 is "Learn how meetings work" (tour-based), not an attendance record, because attendance has no member-side signal. Corrected after reading the code, post-approval.
- Slack is self-reported; there is no signal to tick it from.
- Profile counts as done on submit, not on approval.
- Checklist disappears a day after completion; Help can reopen it.
- Existing members are not shown the new flow.
- Exec side is a later phase, no exec checklist in v1.
