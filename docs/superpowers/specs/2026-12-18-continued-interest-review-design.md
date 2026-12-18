# Continued-interest review (archive members who aren't returning)

Size: small-to-medium change (one admin page, one server action reusing archiveMember).

## Intent
After each quarter's "Are you planning to continue?" Google Form closes, an exec pastes the sheet into the portal, sees who is continuing and who isn't, and archives the non-returning members in one go, so teams are planned around who is actually coming back.

## Goals
- Paste the sheet (tab-separated, as copied from Google Sheets) or upload the CSV; no Google API.
- Only responses on or after a start date count (default Dec 1 of the current year; editable). Older rounds are ignored, so someone with only a September "Yes" counts as no response.
- Match by name only (case, spacing, accents, punctuation ignored); email in the sheet is never used, the portal's email stays the source of truth. Latest response per person wins, which handles duplicates and resubmissions.
- Sort every active member into: Continuing (latest answer Yes), Not continuing (answered No, or no response in the round), Needs a look.
- Needs a look: sheet names with no matching member (exec picks the member from a dropdown or ignores the row), and comments on continuing/not-continuing rows are shown beside the name.
- Execs are protected by default: never preselected for archiving, whatever they answered or didn't. PMs and SCs with no response also land in Needs a look rather than preselected.
- Per person, the exec picks Graduated or Left by hand (no default; the button stays disabled until every selected person has a reason). Graduated title/company/LinkedIn can be added later from the Members page.
- One button archives the selected group by calling the existing archiveMember logic per person (audit log, team removal, task cleanup all reused).
- Warning on the page: archiving removes people from their current-quarter team and clears their open tasks, so run it after the quarter closes.

## Non-goals
- No live Google Sheets link (possible later). No storing form answers or interests in the database. No auto-archiving without review.

## Anti-goals
- Never archive anyone the exec has not seen on screen and ticked. Never archive an exec by default. Never let a missing or mis-typed name silently archive the wrong person.

## Approaches considered
- A. Paste-and-review page (chosen by the user).
- B. Live Google Sheet link: no re-paste, but more setup and a fragile column contract.
- C. One-off script: no review step, not reusable, too risky with messy names.

## Left to the builder
- Where it lives (decided): a third tab, "Next quarter", on the People roster (`?tab=continuing`), exec-only like the rest. Not a sub-page: the rulebook caps depth at place and view. The Archive button is the destructive outline style.
- Parsing details: header-name detection (Timestamp, Name, the "continue" column, comments) rather than fixed positions; quoted multi-line headers.
- Bulk action: sequential archiveMember calls with per-person success/failure reported; a failure (e.g. last active exec) doesn't stop the rest.
- Tests for the parser/matcher (duplicates, different emails, cutoff, unmatched names, exec protection).
