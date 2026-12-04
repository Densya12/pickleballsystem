# Phase R: mobile responsiveness audit (2026-11-30)

Phones from 320 px to 430 px, portrait and landscape, English and Taglish. Layout only: no copy,
logic, database or migration changes. Facts first, then the fixes.

## Method

- **Script:** `scripts/ui-audit/mobile-audit.spec.ts` with the checks in `scripts/ui-audit/mobile-checks.ts`
  (run: `AUDIT_PHASE=before|after PORT=3100 npx playwright test -c scripts/ui-audit/playwright.config.ts mobile-audit`,
  local Supabase stack). It seeds a club through the app's own screens; the 140 bulk walk-ins go
  through the same `add_walk_in` RPC as the organizer, in the local database only.
- **Viewports:** 320×568, 360×800, 375×667, 390×844, 430×932, landscape 667×375 and 844×390
  (Pixel 7 user agent, touch). Short-keyboard case 360×340 for every screen with a text input.
- **Languages:** every screen in English and Taglish. Dark: one spot check (Courts, 320×568); the
  layout is the same by construction (tokens only).
- **Stress data:** club "Samahan ng mga Manlalaro ng Pickleball sa Lungsod ng Pasig"; live session
  "Biyernes ng Gabi Open Play sa Covered Court ng Barangay" with 8 courts, ₱10,000 fee and pay first;
  players "Maria Fernanda Dela Cruz-Santiago", "Juan Miguel Ramos-Villanueva III",
  "Ma. Concepcion Bautista-Macaraeg", "Francisco Emmanuel Delos Reyes"; 144 players, place in line 3 digits.
- **Screens (32):** Login, Login (email), Club new, Home (live + draft + past), New session, Courts,
  Queue, Payments, Games and standings, Add players sheet, More sheet, Walk-in, Session QR, Summary,
  Members, Member edit, Settings, Archived sessions, Admin, Guide; players: Club QR entry, Check-in,
  My place (queued, called, held, paused), Courts (player); Invite, Start, Terms, Privacy; Courts (dark).
  451 screen × viewport × language checks in all (16 of them keyboard runs).
- **Checks** on each: (a) no horizontal scroll; (b) no clipped, cut-off or overlapping text, display
  numbers fit; (c) targets ≥ 44 px and not overlapping; (d) the last item scrolls above the tab bar
  (and its raised +) or sticky footer; (e) open sheets fit, scroll inside, last button reachable;
  (f) a focused input stays visible and uncovered at 360×340.
- **Results:** `docs/qa/r-mobile-before.json`, `docs/qa/r-mobile-after.json`.

## Findings (before)

| # | Screen | Viewport | Problem | Sev. | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Courts | 320, 360, 375, 390 portrait, Taglish | The page scrolls sideways (74, 33, 18, 3 px): "Tawagin ang susunod na 4" can't wrap next to "Gawing Singles" and runs off the card and screen. | P1 | [320](img/r-before-courts-320x568-tl.png), [390](img/r-before-courts-390x844-tl.png) |
| 2 | Add players sheet, More sheet (on Courts) | 320–390 portrait, Taglish | Same cause as #1: the page behind is wider than the screen, so the sheet is too; its title, options and Cancel ("Huwag") run off the right edge. | P1 | [Add players](img/r-before-add-players-sheet-320x568-tl.png), [More](img/r-before-more-sheet-320x568-tl.png) |
| 3 | Home | 320, 360 portrait, Taglish | The page scrolls sideways (44, 4 px): "Bagong open play" and "Ulitin ang huli" don't fit side by side; Repeat last is cut off at the edge. | P1 | [320](img/r-before-home-320x568-tl.png), [360](img/r-before-home-360x800-tl.png) |
| 4 | New session, Member edit (and every segmented control) | all | Segmented choices ("Games to", Level, …) are 36 px tall: under the 44 px target. | P2 | [New session](img/r-before-new-session-320x568.png), [Member edit](img/r-before-member-edit-320x568.png) |
| 5 | My place (called): You're up | all, both languages | "Not ready yet" is 40 px tall: under the 44 px target. | P2 | [320](img/r-before-my-place-called-320x568.png) |
| 6 | Settings | all | The long club name in "Club details" is truncated with no way to see it in full there (the Club details page shows it). | P3 | [320](img/r-before-settings-320x568.png) |

**Per severity:** P0 0 · P1 3 · P2 2 · P3 1. **All 6 fixed.**

Nothing was found for: the last item above the tab bar (d), sheets on short screens including both
landscape phones (e), the focused input at 360×340 (f), display numbers at 320 px (3-digit place in
line, Court 8), and every other screen in both languages.

### Not problems (false positives of the first run, the checks were corrected)

- **Payments:** 5,894 rows: the rows inside the closed "Paid" `<details>` aren't rendered but still
  have a box ("cut off", "last item under the tab bar"). Trimmed from the before JSON (count kept).
- **Switches (50×30)** in New session, Settings and the More sheet: the whole 48 px row (the label)
  is the tap target.
- **Login 360×800:** "Terms" / "Privacy Policy" overlap: "Privacy Policy" wraps onto two lines and
  its bounding box covers "Terms"; the line boxes don't touch. [Screenshot](img/r-before-login-360x800.png)

## Fixes

| # | Fix | File |
| --- | --- | --- |
| 1, 2 | The court card's action row wraps (`flex-wrap`); the call / Need more / Call mixed button stays on the right (`ml-auto`). When both fit, nothing moves. | `src/app/(organizer)/s/[id]/_components/CourtCard.tsx` |
| 3 | Home's two buttons wrap (`flex-wrap`, `min-w-fit flex-1`): side by side when they fit, stacked when they don't. Same in the Home skeleton. | `src/app/(organizer)/page.tsx`, `src/components/skeletons/OrganizerSkeletons.tsx` |
| 4 | Segmented choices get `touch-target` (a 44 px tap area, no visual change); the radio input sits above that area (`z-10`), as the chips already do. | `src/components/ui/RadioGroup.tsx` |
| 5 | "Not ready yet" gets `touch-target`. | `src/app/j/[code]/me/PlayerView.tsx` |
| 6 | Truncated Settings values carry the full text in `title`. | `src/app/(organizer)/settings/page.tsx` |

No new tokens, font sizes or colors; no copy changes.

## After

The same audit (with the corrected checks): **0 findings** in 451 checks.
Before / after, Taglish at 320×568:

| Problem | Before | After |
| --- | --- | --- |
| #1 Courts | [before](img/r-before-courts-320x568-tl.png) | [after](img/r-after-courts-320x568-tl.png) |
| #2 Add players sheet | [before](img/r-before-add-players-sheet-320x568-tl.png) | [after](img/r-after-add-players-sheet-320x568-tl.png) |
| #3 Home | [before](img/r-before-home-320x568-tl.png) | [after](img/r-after-home-320x568-tl.png) |

(The after shots come from `e2e/mobile-responsive.spec.ts`, which uses smaller seed data.)

## P3 polish not fixed

- Court chips show the first word of a name, so "Ma. Concepcion Bautista-Macaraeg" reads "Ma." on
  the mini court. That is a copy rule (first name), not layout; left for Kenji.

## Limits of this audit

- The keyboard case is a short viewport (360×340), not a real on-screen keyboard; iOS Safari's
  visual viewport isn't emulated. Worth one check on a real iPhone and Android phone.
- Landscape phones (667 and 844 px wide) get the tablet layout (D39: 720 px column, 560 px sheets),
  as designed.
