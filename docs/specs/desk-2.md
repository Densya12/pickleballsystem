# Desk 2.0 — laptop desk redesign (third January exception)

Approved by Kenji on Dec 22, 2026 (AGENTS.md rule 4). Design: the canvas "Pilaball TV — design options"
(https://claude.ai/artifact/Ez6ZwZMgbHs8fFnSmiRnKs): board I-Arrivals (section I) and boards J13 Overview,
J14 Courts, J15 Standings, J16 Setup (section J). The mockups are the target for layout, hierarchy and
wording; the app's own tokens, components and i18n (English + Taglish) stay the source of truth.

## Why
On event day the desk is read in a glance, standing up, by directors who did not build it. Today the cards
carry three lines of small text each, the scorer's email, long repeated words ("Coming up · Pool B ·
Round 1", "Sample Team 17"), and Arrivals is a card grid that jumps when a card opens. Desk 2.0 keeps every
action and every fact, and says each one once, short, in a predictable place.

## Hard limits (all phases)
- UI only. No new columns, RPCs, migrations or authorization changes. Use only what `DeskState`,
  `DeskMatch` and the existing page loaders already return. If a design element needs data that doesn't
  exist (example: who is serving), leave it out and say so in the PR.
- Laptop only (>= 1024 px, the sidebar is visible). Phones and tablets below 1024 px render exactly as
  today; prove it with the existing @fit phone screenshots.
- Keep every action, link, keyboard shortcut, aria name, live region and `data-*` / test id the e2e suite
  relies on. Move them; don't remove them. Update tests only where the layout changed, never to hide a
  missing behaviour.
- Status is always a word plus a colour, never colour alone. Contrast >= 4.5:1 for text, 3:1 for
  meaningful dots and control edges. Targets >= 44 px. Reduced motion respected.
- Team names: use the existing `cardNames()` helper (src/lib/tournament/public-board/names.ts; ArrivalsPanel and
  DrawEditor call its result `shortName`) everywhere on the desk (no repeated
  "Sample" prefix). Full names stay in aria labels and menus.
- One PR per screen, in this order. Deadline for the last review: Jan 10, 2027. A screen not ready by
  then is dropped until after the event; never rush one into the freeze (Jan 22).

## D2-1 Courts (board J14)
- Grid: 4 columns at >= 1280 px, 3 at 1024–1279. Cards of one height per row; nothing wraps letter by letter.
- Playing card: "Court N" (headline) and the status chip; two team lines, each `short name · games won
  (muted, small) · current points (large, tabular)`; the leading side is semibold. Footer: one muted line
  `Pool A · R2 · G2` (stage short form for knockouts, e.g. `QF · G3`), and on the right the scorer chip.
- Scorer chip: a 24 px circle with initials. `DeskState.assignments` has only the email, so the initials are
  the first two letters of the email's local part, uppercased. The full email shows in the chip's tooltip
  (hover and keyboard focus) and in the court's ⋯ menu, never as card text. No scorer: a warn chip
  "+ Scorer" that links to Setup › Scorers (same aria label as today's Assign link).
- Free card: muted "Next", then `Team 7 vs Team 15` and `Pool C · R2`; the lime Call button full width at the
  bottom (existing call action, attendance note kept under the button text). Called card: the same layout,
  "Called · N min" (warn at >= 10 min, as today) and the existing Start button.
- Below the grid: "Waiting for a court", one row per waiting match: number, `Team 18 vs Team 17`,
  `Pool A · R2`, and on the right one chip: "Ready" or the hold reason shortened to a chip
  (e.g. "⏸ Team 17 on Court 1") with the full sentence as the chip's accessible name.
- The page status line under the title: "6 of 8 playing · 3 matches waiting".

## D2-2 Arrivals (board I-Arrivals)
- Replace the card grid with one table-like list: columns Team · Pool · Players · Status · action.
  Players = one dot per rostered player (filled = here, ring = missing), with an sr-only "5 of 6 here".
  Status = "All 6 here" (ok, check icon) or "5 of 6 · missing Vera Rivera" (warn). Action = the lime
  "All here" for incomplete teams, a quiet "Players" toggle for complete ones.
- A row opens in place, full width, showing the player chips in a 3-column grid (44 px tall), plus one
  short line "Tap a name to mark them here or not here." The "Keep at least one player checked in while
  the team is on court" rule shows only when someone tries to uncheck the last player of a team on court.
- Filters on one row: the search field, then a segmented control "All · Missing N · Complete N"; the pool
  filter as a segmented control "All · A … H" on the next row. Replace the native status <select> on laptop.
- Undo: one bar at the bottom of the content area (reuse FloatingToast; it already follows the sidebar with
  `sidebar-push`), e.g. "Saved: Team 12, 5 of 6 here · Undo 29s · ×". Nothing inside the list moves when it
  appears. Same 30 s window, same disabled rules as today.
- Header: title, the status line "31 of 32 teams complete · 191 of 192 players", a thin progress bar.
  Footer note shortened to "Arrival only. Registration and payment stay outside the app."

## D2-3 Overview (board J13)
- Under the header: a stage stepper (Setup · Draw · Pool play · Round of 16 … · Finals) from the existing
  stage logic; done = check, current = lime, next = muted, each with its word.
- Four stat tiles in one row (the existing Stat data): Matches done, Courts playing, Teams arrived, Needs you.
- "Needs you": one list built from existing data, oldest first, each row = icon tile, one-line title, one
  detail line, one action button: court without a scorer (→ Setup › Scorers), team missing players
  (→ Arrivals for that team; replaces the separate held-arrivals block on laptop), match called >= 10 min
  ago and not started (→ Courts), match with `needs_review` (→ the match screen). Empty state: "Nothing
  needs you right now."
- "On court now": the existing playing/called list as compact rows `C1 · Team 12 vs Team 17 · Pool A · G2`
  with the score on the right, and "All courts" linking to Courts.
- Keep the next-step button and the event menu; the TV link stays in the header.

## D2-4 Standings (board J15)
- A segmented pool filter "All pools · A … H". Pools as cards in a 2-column grid, each a table:
  # · Team · W · L · Games · ±, tabular numbers; ± green/red with its sign.
- Advancing rows: a 4 px left bar plus the word in an sr-only cell ("advancing"); a legend under the grid:
  "Advancing if pool play ended now. Ties: …" using the existing tiebreak wording.
- Header actions keep Exceptions and the knockout/draw links that exist today.

## D2-5 Setup (board J16)
- One checklist card: a row per existing setup item (Courts, Scoring rules, Teams and line-ups, Scorers,
  Rest between matches, Draw), each = status-tinted icon tile, title, one detail line from existing data,
  a status chip ("Done" / "1 to fix" / "1 to assign"…), chevron. A progress bar and "4 of 6 done" in the header.
- "Latest changes": the three newest change-log entries, "See all" → Setup › Log.

## Done means (each phase)
lint, typecheck, unit, build, full e2e, `test:fit` for the touched screen (laptop and phone), new or updated
e2e for the new layout at 1440×900 and 1280×800 with the sidebar open and collapsed, before/after screenshots
in `work/desk-2/<screen>/` (not committed), a PR that says "No migration", and the "Para kay Kenji" section.
