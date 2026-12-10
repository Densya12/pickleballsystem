# v22 · Final UI direction (Apple feel, usability first)

Status: **Built (v22-1 to v22-10, Dec 2026).** Approved by Kenji on 2026-12-05 as the final UI/UX
design for Pilaball, phone and web (D48). The deviations approved during review are listed in
[PROPOSAL.md › As built](PROPOSAL.md#10-as-built-v22-1-to-v22-10); `/design-system` shows every
shared component as built.
Source: design canvas page "v22 · Final (Apple feel)". The screenshots in `img/` are that page.
This replaced the earlier tournament-polish proposal (not adopted; see "Earlier proposal" below).

The design keeps Pilaball's identity (Ink & Lime tokens, light and dark) and borrows the platform
conventions people already know from iOS 26 / Apple's Human Interface Guidelines. It is not a
clone of iOS: it is a web app (PWA) that also runs on Android and desktop.

## Goals

1. **Easy to understand**: one type scale and one spacing rule on every screen, so nothing looks
   "slightly off".
2. **Easy to navigate**: one tab bar per event, a Back that names where it goes, actions in the top
   corners, never in the tab bar.
3. **Easy to use**: big targets (44 px+), the main action within thumb reach, sheets for focused
   tasks, words (not colour alone) for status.

## Foundations

### Font

- System font stack: `-apple-system, BlinkMacSystemFont, "SF Pro Text", <Inter>, system-ui, sans-serif`
  (display sizes may use `"SF Pro Display"` first). On iPhone and Mac this renders SF Pro; on
  Android and Windows, Inter (already loaded through `next/font`).
- Space Grotesk is retired from the UI. Keep it only if the `pilaball` wordmark/logo needs it
  (check `src/components/brand`).
- Numbers that change (scores, counts, times) use `font-variant-numeric: tabular-nums`.

### Type scale (iOS Dynamic Type defaults)

| Role | Size / line height | Weight | Used for |
|---|---|---|---|
| Large title | 34 / 41 | 700 | The page title under the nav bar (Home, Tournaments, Courts, Setup…) |
| Title 2 | 22 / 28 | 700 | Card titles (hero "2 courts are free", "Kapatid Cup 2026" on Home) |
| Title 3 | 20 / 25 | 600 | Content section headers ("Recent sessions"), sheet stat titles |
| Headline | 17 / 22 | 600 | Emphasised row text, button labels |
| Body | 17 / 22 | 400 | List rows, form fields, main text |
| Subhead | 15 / 20 | 400–600 | Row subtitles, status labels, segmented controls |
| Footnote | 13 / 18 | 400–600 | Meta lines, captions, settings-style section headers (uppercase) |
| Caption | 11 / 13 | 500–600 | Tab bar labels only |
| Display | 34 (court scores), 128 (scorer) | 700 | Big tabular numbers only |

This changes D19's scale: body goes from 15 to 17, and page titles from 28 to 34. It applies to
the whole app, open play included. Long text in tables and dense desktop views may keep Subhead
(15) where 17 does not fit; say where in the proposal.

### Spacing (8-pt)

- Screen margin 16; title block margin 20.
- Gap between cards 12; gap between sections 28 (grouped lists: 16 above an uppercase header).
- Card padding 16 (lists) to 20 (hero).
- Touch targets at least 44 × 44 (pills, circles, rows). Rows are 52 tall, 60 with a subtitle.

### Shape

- Cards and grouped lists 22; hero 26; floating sheet 36; buttons, chips, segmented controls,
  search fields and tab bar are capsules (999).
- Icon squares in lists: 30 × 30, radius 8 (Settings-app style).

### Colour

Existing tokens only (`globals.css`, light and dark). New semantic tokens the design needs:

| Token | Light | Dark | Use |
|---|---|---|---|
| glass | rgba(255,255,255,.66) | rgba(40,44,41,.66) | Floating tab bar, back pill, toolbar circles, bottom toolbar |
| glass line | rgba(255,255,255,.85) | rgba(255,255,255,.10) | Inner 0.5 px edge of glass |
| tint | #3F7A12 (= success text) | #C9F26B (= accent) | Text buttons and links: "See all", "Replace", "Fix", picker chevrons |
| separator | rgba(17,20,18,.12) | rgba(236,238,234,.13) | Inset list separators |
| selected fill | rgba(17,20,18,.07) | rgba(236,238,234,.14) | Selected tab capsule, selected sidebar item |

Lime stays for the one main action on a screen and for "live". The selected tab is ink, not lime
(HIG: prefer a monochrome tab bar when content is colourful).

### Glass (Liquid Glass style)

`backdrop-filter: blur(24px) saturate(1.8)` + the glass token + a soft shadow, with fallbacks:
- `@supports not (backdrop-filter)` → opaque surface;
- `prefers-reduced-transparency: reduce` → opaque surface.

Glass is for floating chrome only (tab bar, back pill, toolbar circles, bottom toolbar). Data,
forms and cards stay opaque so they are always readable.

## Components

| Component | Behaviour |
|---|---|
| **Nav bar** | 52 tall. Leading: back pill. Trailing: glass circles (44) for actions (+, ⋯, close) or a status pill ("All saved"). |
| **Back pill** | Glass capsule, chevron + the destination's name ("‹ Tournaments"). iOS 26 shows a chevron only; we keep the name for clarity. |
| **Large title** | Optional uppercase kicker (date, venue) above, optional subtitle below ("4 playing · 1 called · 2 free"), optional trailing control (avatar on Home). On scroll it may collapse into the nav bar (small centred title). |
| **Event tab bar** | Floating glass capsule, 16 from the sides, 64 tall, 26 above the bottom (respect `safe-area-inset-bottom`). Five tabs: Overview · Courts · Arrivals · Standings · Setup. Icon 22 + label 11. Selected: ink, heavier stroke, selected-fill capsule; `aria-current="page"`. May shrink on scroll down and return on scroll up. Never hidden on these five screens. Width is capped at viewport − 32 so it never overflows a narrow phone. |
| **Inset grouped list** | Surface background, radius 22. Each row: optional icon square, title (17), optional subtitle (15 muted), trailing value/status/control, chevron when it navigates. The separator starts at the text, not under the icon. |
| **Section headers** | Settings-style screens (Setup, Public board): 13 uppercase muted, with an optional 13 footer under the group. Content screens (Home): 20 semibold with a trailing tint link ("See all"). |
| **Segmented control** | Capsule track (chip), selected segment = surface + small shadow. `role="tablist"`. |
| **Search field** | Capsule, 44 tall, magnifier + placeholder. |
| **Hero card** | Dark (hero token), radius 26, kicker with a live dot, Title 2, a 4 px progress line, one sentence, one full-width lime capsule (50). One per screen at most. |
| **Stat tile** | Surface, radius 22: label 13, value 28 bold tabular, sub 13, optional 4 px progress. |
| **Court card** | "Court N" + status in words with a dot. Two team lines: name 17 (leader 600) and score 34 bold tabular (trailing score muted). Footer line above a separator: meta 13 + one small capsule action ("Call"). |
| **Sheet** | Medium detent = floating, inset 8 from the sides and bottom, radius 36, grabber, close (×) glass circle leading, centred title + subtitle. Large detent = edge to edge. Background dim is light. Escape and swipe down close it; the × is always there. |
| **Switch** | iOS switch, 51 × 31, live colour when on. |
| **Swipe actions** | Rows may reveal actions on swipe (Archive, Delete). Every swipe action is also in a visible menu (⋯) or button: swipes are shortcuts, never the only way. |
| **Bottom toolbar** | Glass strip for a screen's one main action when there is no tab bar (Teams: "Save 32 teams"). |

## Screens (phone)

| # | Screen | What changes from today |
|---|---|---|
| 01 | Home | Kicker date + large title "Hi, Kenji". **Avatar (initial) replaces the gear** and opens Settings. Live tournament card (hero style), two equal tiles (New session, Tournaments), "Recent sessions" with See all. No tab bar on Home. |
| — | Settings | **New account row at the top** (initial, name, email). Everything else stays. No separate profile page. |
| 02 | Tournaments | Back "Home", + (New tournament) in the top right. Search. Segmented Active · Drafts · Archived. Rows: name, date · venue, status in words. Swipe left: Archive (finished) / Delete (drafts), also in the event's ⋯ menu. Footer line explains it. |
| 03 | Event · Overview | Back "Tournaments", ⋯ menu. Kicker date · venue, large title = event name. Hero = the stage's next action ("Step 3 of 5 · Pool play", "2 courts are free", Go to Courts). Two stat tiles (Matches, Arrived). Grouped rows: Teams, Draw, Public board (Live), Event details. Tab bar. |
| 04 | Courts | "All saved" status, large title + counts, segmented All · Free · Playing · Called, court cards. A single court fills its column (no half-empty grid). |
| 05 | Choose match | Floating medium sheet: × , "Court 3 / Choose who plays next", rows with Call or a reason ("Pitpitan rests 4 more min" · Wait), footnote. |
| 06 | Arrivals | Search, "Not here yet · 2" and "Here · 30" groups, one circle per team (44 target) to mark here / undo, footnote. |
| 07 | Standings | Segmented Pools · Knockout, pool picker (pop-up "Pool A ⌃⌄"), table # · Team · W–L · +/– (G± when the event ranks by games), an **"Advance line"** row in words, footnote with the rule ("Top 2 teams in each pool advance…"). T8 prompts ("Draw the semifinals") live here. |
| 08 | Setup | "Changes save automatically". Groups: Event (Event details, Rules), Teams (Teams, Draw), People (Scorers), then a separate **Archive tournament** row in red with a footnote. Public board is not in Setup (it is on Overview). |
| 09 | Teams upload | Back "Setup". File row (name, size, rows) with Replace; result card "30 of 32 look right" (ring); "Needs a look · 2" rows with Fix; footnote on what was checked; glass bottom toolbar "Save 32 teams". |
| 10 | Scorer | No tab bar (the scorer lands on their court). Back "My courts", Saved. Large title "Court 2", subtitle pool · game · games. Two full-width score buttons (leader lime), 128 px numbers, Undo and Fix score capsules. T8's "Game over?" sheet uses the sheet component. |
| 11 | Public board settings | Back "Overview". Published (switch) + footnote. Display: Language (pop-up), Theme (Light · Dark), Player names (switch). Share: Copy link, Show QR code, Open TV view ↗. **No phone preview.** |

Dark versions: Home, Overview and Scorer are drawn; every screen must work in dark from the same
tokens.

## Web (desktop, 1024 px+)

- Sidebar (248) in iPadOS/macOS style on the subtle background: "‹ Tournaments", event name
  (Title 3) with "Live · Pool play", the five sections, then "Event": Teams, Draw, Public board;
  account at the bottom.
- Content in one large page-coloured surface (radius 20); large title (34) with a kicker line and
  trailing actions ("All saved", "Open TV view ↗").
- Overview: bento grid (hero 2×2, four stat tiles, "On court now" list, event rows).
- Courts: segmented filter + a 3-column grid of court cards.
- The sidebar stays on Teams, Draw and Public board pages so the event context is never lost.

## Behaviour that comes with the design (backlog)

These are part of the v22 build, from the manual test list:

1. Avatar → Settings with an account row (no profile page).
2. Delete drafts / archive finished tournaments (needs a migration; next migration must be later
   than the latest in `supabase/migrations/`).
3. "Back to event" bar on the public board for admins.
4. TV: no auto-slide. Courts by default, manual buttons and arrow keys; all courts fit on one
   screen. (Supersedes PD-12 in D46.)
5. No phone preview in board settings.
6. Language and theme stored per board (needs a migration).
7. Styled file field (above).
8. Smarter upload checks: team count, players per team, a player in two teams, composition
   ("30 of 32 look right"; only problems listed).
9. Navigation: Home card for admins and scorers, one event tab bar, Back bar on the board, scorer
   lands on their court.
10. Scorers stay in Setup.
11. Public board is on Overview, not in Setup.

## Earlier proposal (tournament-polish)

Not adopted (it kept Space Grotesk and the 4-tab desk). Its audit findings that still apply are
folded in above: a single court should fill its column; the floating bar must fit narrow phones;
scorer identification sits below the match and its actions; the sidebar stays on Teams/Draw/board
pages. Its folder (`docs/design/tournament-polish/`, never committed) was deleted in v22-10.

## Accessibility checklist (every screen)

- Contrast: text 4.5:1, large text and controls 3:1, in light and dark (check text on glass over
  the busiest content behind it).
- Status always has words, not only colour (Playing, Called, Free, Advance line).
- Icon-only buttons have `aria-label`; selected tab `aria-current`; segmented `role="tab"` +
  `aria-selected`; switches `role="switch"` + `aria-checked`; sheets `role="dialog"` +
  `aria-modal` + focus trap + Escape.
- Respects `prefers-reduced-motion` (no tab bar shrink animation) and `prefers-reduced-transparency`.
- Works at 200 % text zoom without cutting off actions; tested at 360, 390 and 430 px wide, short
  landscape, and 1440 px desktop.

## Sources

- Apple Human Interface Guidelines, Tab bars: https://developer.apple.com/design/human-interface-guidelines/tab-bars
- Apple Human Interface Guidelines, Sheets: https://developer.apple.com/design/human-interface-guidelines/sheets
- Generator used for the canvas boards (for reference only): `gen22.py` on the design canvas.
