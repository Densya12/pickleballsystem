# v22 · Apple feel: build proposal (Batch C, draft D48)

Status: **Built (v22-1 to v22-10, Dec 2026); D48.** The audit below records the proposal baseline:
branch `phase-v22` from `main` at `9eff353` (T8 Batches 1–3 merged). Build notes in §9 record the
first batches; §10 "As built" lists every deviation from this proposal approved during review.

Source of truth for the look: [`README.md`](README.md) and [`img/`](img/) (v22, approved 2026-12-05).
It replaced the tournament-polish proposal (not adopted; the README lists the findings that were kept; its folder was deleted in v22-10).

This proposal is draft **D48 "v22 UI (Apple feel)"**. It amends:

- **D19:** type scale, shapes and buttons;
- **D34:** new colour and glass tokens, same hues;
- the **responsive shell** (D39 in SPEC; see A-5);
- **D46:** five event tabs, Public board out of Setup, and PD-12 superseded by a manual TV.

D44 (tournaments are for platform admins only) does not change.

What was checked for this proposal (read, run or measured, not assumed):

- every file named in §1;
- the local database schema and RPCs (`\d`, `pg_get_functiondef`);
- the two SQL drafts in [`sql/`](sql/): applied and smoke-tested **inside `begin … rollback`** only, 53/53 checks pass (with R1 and R2 from the review). The existing T8 smoke still passes 33/33 with both drafts applied;
- glass contrast, computed in §3.

---

## 1. Audit: v22 against today

### 1.1 Foundations

| v22 foundation | Today (file) | Verdict |
|---|---|---|
| **Font:** system stack (SF Pro on Apple, Inter elsewhere) | `layout.tsx` loads Inter (`--font-inter`) and Space Grotesk 500/600 (latin + latin-ext). `globals.css`: `--font-sans: Inter, ui-sans-serif, system-ui`; `--font-display: Space Grotesk` | **Change.** `--font-sans` becomes `-apple-system, BlinkMacSystemFont, "SF Pro Text", var(--font-inter), system-ui, sans-serif`; large titles use `"SF Pro Display"` first. `--font-display` is removed. **52 `font-display` uses in 28 files** and **3 `title-large` uses** move to the new roles |
| Space Grotesk "only for the wordmark" | `components/brand/Wordmark.tsx` (Space Grotesk 600, dotless ı). Used on Home (top row), login, legal pages, `/c/[code]`, the design-system page and skeletons | **Keep for the wordmark only** (UD-4). v22 Home has no wordmark, so it stays on login, legal and the club join page |
| **Tabular numbers** for changing numbers | `tabular-nums`: 22 uses in 9 files (scores, standings) | **Reuse and extend**: stat tiles, counts, times, money, the TV |
| **Type scale** (iOS Dynamic Type) | D19 tokens in `globals.css`: xs 12, sm 13, body 15, lg 17, xl 20, 2xl 28, 3xl 30, display-court 64, display-number 88. Tailwind's own sizes are off (`--text-*: initial`) | **Change** (§2) |
| **Spacing** 8-pt: margin 16, title 20, card gap 12, section gap 28, rows 52/60 | `PageShell`: `px-4` plus `px-1` on the title = 16/20 ✓. Lists `min-h-12` (48). Sections `gap-6` (24) | **Change:** rows to 52/60 (`min-h-13`/`min-h-15`), sections to 28 (`gap-7`), cards 12 (`gap-3`) |
| **Shape:** cards 22, hero 26, sheet 36, capsules, icon squares 30/r8 | `--radius-card 20`, `--radius-group 18`, `--radius-button 16`, `--radius-control 12`. Sheet `rounded-t-[24px]`. Buttons lg 16 / md 14, pills round | **Change** the tokens (card 22, group 22, add hero 26, sheet 36, icon 8). Buttons become capsules. Form fields keep 12 |
| **Colour:** existing tokens plus glass, glass line, tint, separator, selected fill | Ink & Lime tokens, light and dark (D34). `hairline #eeeeea`. No tint, glass or selected token. Selected tab = `bg-primary` (ink pill) | **New tokens** (§3). Lists move from `hairline` to `separator`. Selected tab becomes ink text on `selected` fill, not an ink pill |
| **Glass** with fallbacks | One `backdrop-blur` (tab bar `bg-surface/95 backdrop-blur`), top bar `bg-page/95 backdrop-blur-sm`, no fallbacks | **New** `glass` utility with `@supports` and reduced-transparency/contrast fallbacks (§3) |
| **Motion**, reduced motion | `prefers-reduced-motion` already stops animations globally (`globals.css`) | **Reuse.** No tab-bar shrink in the first build (UD-14) |
| **Dark** from the same tokens | Every colour is a token re-lit under `[data-theme="dark"]` | **Reuse.** New tokens get dark values; the hero token stays dark in both themes |

### 1.2 Components

| v22 component | Today | Verdict and files |
|---|---|---|
| **Nav bar** 52, back pill leading, glass circles or status pill trailing | `ui/TopBar.tsx`: sticky row, `min-h-11` (44), `bg-page/95 backdrop-blur-sm`, hairline after scroll, small title that fades in. Used by `PageShell.top` | **Change:** 52 tall. The bar itself becomes transparent and its *items* become glass (back pill, circles), as drawn. The small title stays (it already collapses the large title) |
| **Back pill** "‹ Tournaments" | `ui/BackLink.tsx`: chevron + name, no background, truncates long names | **Change:** glass capsule, 44 tall, Body 17. Keeps the name and the truncation |
| **Glass circles** (+, ⋯, ×) 44 | `ui/IconButton.tsx`: 40/36 round, `surface` or `outline`, `touch-target` | **Change:** add `look="glass"` and `size="lg"` (44) |
| **Status pill** "All saved" | `_desk/SyncChip.tsx`: Saved / Sending… / Offline · 2 waiting / 1 not sent, `role="status"` | **Change** the look only (accent-soft capsule with a dot); words and states unchanged |
| **Large title** with kicker and subtitle | `ui/PageShell.tsx`: `eyebrow` (13 muted), `title` (`title-large`: 28, or 30 with `titleSize="xl"`), `subtitle` (13), `titleSkeleton` | **Change:** title 34 bold; `eyebrow` becomes the **kicker** (Footnote 13, uppercase, semibold); subtitle becomes Subhead 15; new `trailing` slot (avatar on Home); `titleSize` is removed |
| **Event tab bar** (5 tabs, glass, 64 tall, 16 from the sides, `aria-current`) | `nav/TabBar.tsx` (floating pill, items 84 px, selected = ink pill, labels `text-xs`). `_desk/DeskFrame.tsx › DeskTabBar`: Courts · Arrivals · Standings · Setup | **Change** `TabBar`: glass, selected = ink plus `selected` capsule, labels Caption 11, width `min(100vw − 32px, …)`. `DeskTabBar` gains **Overview** first (5 tabs) |
| Open-play tab bars | `nav/MainTabBar.tsx` (Home · Members · Settings); `nav/SessionTabBar.tsx` (Courts · Queue · [+] · Payments · More, D36) | **MainTabBar is retired on phones** (v22 Home has no tab bar; UD-1). **SessionTabBar is kept**, restyled by `TabBar` (UD-15) |
| **Inset grouped list** (22, icon squares, separator from the text) | `ui/List.tsx`: `ListGroup` (radius 18, `divide-hairline`, full-width dividers), `ListRow` (`min-h-12`), `RowText` (medium + 13 detail) | **Change:** radius 22, 52/60 rows, separators inset to the text, `RowText` title Body 17 and detail Subhead 15. **New** `icon` prop (30×30 square, r8) and `value` (trailing muted Body) |
| **Section headers** (settings style 13 uppercase + footer; content style 20 + "See all") | `List.tsx › SectionLabel` (13 semibold muted), `Section` | **Change** `SectionLabel` to the settings style. **New** `footer` on `Section` and a `ContentHeader` (Title 3 + tint link) |
| **Segmented control** `role="tablist"` | `RadioGroup look="segmented"` (native radios, used for form choices). Ad-hoc `aria-pressed` button groups: Arrivals filter, public board views, Standings pool chips | **New** `SegmentedTabs` (tablist/tab/`aria-selected`) for **views and filters**. `RadioGroup look="segmented"` stays for **settings** such as Theme Light · Dark (UD-11) |
| **Search field** capsule 44 | `ui/Input.tsx` with `type="search"` and a visible label (Arrivals) | **New** `SearchField`: capsule, magnifier, the label kept for screen readers (`sr-only`) |
| **Hero card** (dark, 26, kicker with live dot, Title 2, 4 px progress, one lime capsule) | Home `LiveCard` (bespoke, `rounded-[22px] bg-hero`); event home `Card` with "Next" (white) | **New** `HeroCard`, used by Home (live session, live tournament) and the event Overview |
| **Stat tile** | Home `Stat` (on the hero only) | **New** `StatTile` (label 13, value 28 bold tabular, sub 13, optional progress) |
| **Court card** | `_desk/CourtCard.tsx` (court title `font-display text-xl`, score `font-display text-2xl`, Call / Score buttons, More sheet) | **Change** the layout to the drawn card: names 17, scores 34 tabular, a footer with meta 13 and one small capsule. A single court fills its column (kept finding) |
| **Sheet** (floating medium detent, × leading, centred title; large edge to edge; Escape and swipe down close) | `ui/BottomSheet.tsx`: native `<dialog>` (focus trap, Escape, scrim, focus return), grabber, left title `font-display text-xl`, phone full width with top corners 24, desktop centred dialog | **Change:** medium detent inset 8 with radius 36; × glass circle leading; centred title and subtitle; `size="large"` edge to edge. **New:** drag the grabber down to close (pointer events, with reduced motion respected). The × is always there. 12 callers keep the same API |
| **Switch** 51×31 | `ui/Toggle.tsx` `switchClassName` 50×30, on = `live` | **Tiny change** to 51×31; on stays the live colour |
| **Swipe actions** with a visible menu | None. CLAUDE.md: "Tap only: no swipe-only actions" | **New** `SwipeRow` (Tournaments list only, UD-12) and **new** `ActionMenu` (the ⋯ menu as an action sheet on phones, a popover-style dialog on desktop) |
| **Bottom toolbar** (glass, one main action, no tab bar) | `PageShell.footer` (sticky, `bg-page/95 backdrop-blur-sm`) | **Change:** glass strip, capsule main button |
| **Status words** with a dot | `ui/StatusChip.tsx` (chip, 9 kinds); desk courts have their own words | **Change:** a dot plus word variant for lists and court cards (Live, Ready, Finished, Free, Playing, Called); the chip variant stays for open play (Unpaid, Resting…, the CLAUDE.md status words) |
| Icons | `ui/icons.tsx` (35 icons) | **New** Calendar, Trophy, Shuffle (Draw), Monitor (Board), Link, File, ChevronUpDown (pop-up), Trash; `ArchiveIcon`, `SearchIcon`, `MoreIcon`, `ExternalIcon` exist |

### 1.3 Shell, the `(desk)` group and `_desk/*`

| Area | Today | Verdict |
|---|---|---|
| `components/shell/DesktopSidebar.tsx` (≥ 1024 px) | 256 px, white surface, BrandMark + club name (`font-display`), club items (selected = ink pill), Admin › Tournaments for admins, event block (stage chip, name, Courts · Arrivals · Standings · Setup · Public board), session block, user at the bottom | **Change.** 248 px on the subtle background; selected = `selected` fill (not ink). **Inside an event the sidebar shows only the event** (W1/W2): "‹ Tournaments", name (Title 3) + "Live · Pool play", the five sections, then "Event": Teams, Draw, Public board; the account at the bottom (UD-13). Open play keeps the club + session blocks, restyled |
| `shell/SidebarContext.tsx`, `types.ts` | `useSidebarEvent` / `<SidebarEvent>` register the event (id, name, stage label) | **Reuse.** `SidebarEventInfo` gains `live: boolean` for "Live · Pool play" |
| `[id]/(desk)/layout.tsx` | One `DeskProvider` (desk state, refreshed every 2 s) for Courts, Arrivals, Standings, Setup | **Reuse.** Overview is `[id]/page.tsx`, outside `(desk)`. It reads the desk state on the server; it doesn't need the 2 s refresh. Teams, Draw and Board stay outside too (they register the sidebar event themselves, as Board and the home already do) |
| `_desk/DeskFrame.tsx` | `PageShell` with "‹ {event}" + SyncChip, title = tab name, `DeskTabBar`, action-error toast | **Change:** no back pill on Courts, Arrivals, Standings and Setup. The tab bar is the navigation there, and the top right shows only the status pill (as drawn). Overview carries "‹ Tournaments". The title stays the tab name; the subtitle gets the counts |
| `_desk/CourtsPanel.tsx`, `CourtCard.tsx`, `ChooseMatchSheet.tsx` | Court cards in a 2-column grid (sm) plus side lists (xl); "Choose another match" sheet | **Change** (§4, screens 04 and 05) |
| `_desk/ArrivalsPanel.tsx` | Search, All · Not here · Here (`aria-pressed`), grouped by pool, one switch per team, Undo toast | **Change** (§4, 06): "Not here yet · 2" / "Here · 30" groups, a circle per team. Pool and time move into the subtitle |
| `_desk/SetupLists.tsx`, `SetupForms.tsx`, `GameRulesList.tsx` | Setup rows (Event, Scoring, Rest, Scorers, Score log…) | **Change:** groups Event (Event details, Rules) · Teams (Teams, Draw) · People (Scorers), then Archive (§4, 08) |
| `_desk/ScorerScreen.tsx`, `MatchScreen.tsx` | Two big buttons (`font-display text-display-number`, 88), Undo, Fix score, sheets | **Change** (§4, 10) |
| `_standings/*` | StandingsScreen (stage card, pool chips, tables, bracket), sub-pages | **Change** (§4, 07). The T8 flows (KnockoutFlow, RoundDrawFlow) only pick up the new components |

### 1.4 Findings while auditing (not in the spec, worth knowing)

- **A-1** `e2e/support/organizer.ts` waits for `heading level 1 = club name` after creating a club. v22 Home's title is "Hi, Kenji", so this one helper (used by most open-play specs) changes in the Home batch.
- **A-2** Home today **redirects** a platform admin without a club to `/admin/tournaments`, and a scorer to `/tournaments`. v22's Home card for admins and scorers (backlog 9) replaces both redirects (UD-3).
- **A-3** There is **no venue** in the database. The screens show "Dec 12 · Pickleball Central" (UD-8).
- **A-4** The Tournaments list sits under `/admin/tournaments` with "‹ Admin". v22 says "‹ Home"; the Admin page stays reachable from Settings.
- **A-5** CLAUDE.md calls the responsive shell **D38**; `docs/SPEC.md` lists D38 = Locked partners and **D39 = Responsive shell**. Fixed in the CLAUDE.md update (§9).
- **A-6** `Button` has `whitespace-nowrap`. At 17 px and at 200 % text, grid buttons (WinnerPicker, Scorer Undo / Fix score, the Home tiles) would overflow, so labels must be allowed to wrap (§2).
- **A-7** At the spec's glass alpha (.66), muted and secondary labels fail 4.5:1 over the dark hero or a lime button (§3, UD-5).
- **A-8** Board settings (`[id]/board/PublicationForm.tsx`) show a phone preview in an `<iframe>`; v22 removes it (backlog 5).
- **A-9** The TV rotates (`public-board/Board.tsx`, `SLIDE_SECONDS`), with Pause and a QR slide, 6 courts a page. v22 replaces this with a manual TV (§6).
- **A-10** (found for R2) An event with **one pool and one qualifier** has no knockout: T4 needs 2–64 qualifiers for a bracket (`invalid_bracket`). Its pool decides it. `admin_tournament_list` calls it finished (§5.1). The app's `lib/tournament/stage.ts` still shows "Confirm knockout" for it and the advancement model has no `champion`; v22-5 (Overview hero) shows "Finished · {pool winner}" for this shape.

---

## 2. Type scale: 15 → 17 body, 28 → 34 titles, Space Grotesk retired

### 2.1 Tokens (`globals.css`)

Tailwind v4 lets a size token carry its line height, weight and tracking, so each role becomes one class:

| New token (class) | Size / line | Weight | Replaces | Use |
|---|---|---|---|---|
| `text-large-title` | 34 / 41 | 700 | `title-large` (28), `text-3xl` (30), page `text-2xl` | Page title (PageShell only) |
| `text-title1` | 28 / 34 | 700 | stat `text-2xl` | Stat tile values |
| `text-title2` | 22 / 28 | 700 | hero `font-display text-xl` | Hero and card titles |
| `text-title3` | 20 / 25 | 600 | `text-xl` | Content sections ("Recent sessions"), sheet stats, sidebar event name |
| `text-headline` | 17 / 22 | 600 | `text-lg` | Emphasised rows, button labels |
| `text-body` | **17** / 22 | 400 | `text-body` (15) | Rows, fields, main text |
| `text-subhead` | 15 / 20 | 400 | `text-sm` where it's a row subtitle, status, segmented | Row subtitles, status labels, segmented controls, dense tables |
| `text-footnote` | 13 / 18 | 400 | `text-sm` (meta), `text-xs` (12) | Meta lines, captions, uppercase section headers |
| `text-caption` | 11 / 13 | 500 | `text-xs` in tab bars | Tab bar labels **only** |
| `text-display-score` | 34 / 1 | 700 tabular | court `font-display text-2xl` | Court-card scores, TV scores |
| `text-display-scorer` | 128 / 1 | 700 tabular | scorer `text-display-number` | Scorer buttons |
| `text-display-court`, `text-display-number` | 64, 88 | 700 | unchanged | Open play: You're up, place in line |

How they are applied:

- **One codemod commit** maps the old classes to the new ones by role: `text-xs`, `text-sm`, `text-lg`, `text-xl`, `text-2xl`, `text-3xl`, `font-display`, `title-large`. That is 55 + 283 + 27 + 32 + 12 + 14 + 52 + 3 uses.
- The old names are **deleted in the same batch**, with no aliases. Tailwind silently ignores an unknown class, so a guard test (`src/app/type-tokens.test.ts`) fails on any old size class, `font-display`, or a `text-[..px]` in `src/`. That makes the "one scale" rule checked, not just written.
- The default mapping keeps sizes where the role is the same: `text-sm` 13 → `text-footnote` 13. Each component then moves to its v22 role (for example `RowText` detail → Subhead 15). So most of the visible change comes from a few shared components, not from 283 edits.
- `body` in `@layer base` becomes 17 / 22. The `h1–h4` rule (600, 1.2) is removed; headings take their role class.

### 2.2 Where 17 risks overflow (checked by reading the layouts)

Open play:

- `s/[id]/page.tsx`: court cards and the 2-column stats strip.
- `s/[id]/_components/WinnerPicker.tsx`: two buttons per row with team names.
- Queue rows (name, level chip, actions) and `PaymentsView.tsx` (name, amount, method, Received).
- `components/games/StandingsTable.tsx`: a table.
- `sessions/new/NewSessionForm.tsx`: 2 columns from 400 px.
- Members list and member detail (level chips).
- `j/[code]/me/PlayerView.tsx` and `j/[code]/courts/CourtsView.tsx`: player screens with long Taglish lines.
- `SessionTabBar`: 5 slots on 360 px; the labels shrink to 11, so they fit better than today.
- Home past-session rows and Settings value columns (`max-w-[45%] truncate`).

Tournaments:

- `_standings/parts.tsx › PoolTable` (# · Team · W–L · ± · G±);
- `public-board/views.tsx` tables;
- `_standings/KnockoutFlow.tsx` and `RoundDrawFlow.tsx` "Match N" selects, already truncated at 15;
- `_desk/GameRulesList.tsx` (2 columns), `ScorerScreen.tsx` (Undo / Fix score), `StageSteps.tsx` (5 columns; replaced by the hero's "Step 3 of 5").

App-wide: `Button` `whitespace-nowrap` (A-6). Buttons inside grids and full-width buttons may wrap to two lines; compact capsules (Call, See all) keep one line, and their row must give them room.

### 2.3 Where Subhead 15 stays

- **Table cells** in Standings, the public board phone tables and open play's Games standings. Team names stay 17 only where a table has 3 columns or fewer.
- **Segmented controls** and **status words**.
- **Row subtitles**.
- **The desktop sidebar** items and the dense desktop lists ("On court now", Payments on desktop).
- The TV has its own larger scale, unchanged by this (§6).

### 2.4 How it is checked

1. **A screenshot matrix** for every screen touched in each batch:
   - 360 × 740, 390 × 844, 430 × 932 and 1440 × 900;
   - EN and TL;
   - light and dark;
   - **200 % text**: the root font size set to 200 % before load, which is what the browser's text-size setting does with rem tokens.

   Screenshots go to `test-results/v22/<batch>/<screen>-<width>-<lang>-<theme>[-200].png`.
2. **An automatic overflow check** in e2e (`e2e/support/layout.ts › expectNoOverflow`):
   - no element wider than its container unless it scrolls on purpose (tables, the bracket);
   - every button and link fully inside the viewport;
   - no clipped text outside an allow-list of `truncate` elements (BackLink, sidebar names).
3. **Short landscape** (844 × 390) for the scorer and sheets.
4. The guard test in §2.1, plus the existing unit tests.

---

## 3. Glass

### 3.1 Tokens

| Token (`globals.css`) | Light | Dark | Use |
|---|---|---|---|
| `--background-color-glass` | rgba(255,255,255,**.78**) | rgba(40,44,41,**.86**) | Tab bar, back pill, toolbar circles, bottom toolbar |
| `--border-color-glass` | rgba(255,255,255,.85) | rgba(255,255,255,.10) | 0.5 px inner edge |
| `--text-color-tint` | #3F7A12 | #C9F26B | Text buttons and links ("See all", "Replace", "Fix") |
| `--border-color-separator` | rgba(17,20,18,.12) | rgba(236,238,234,.13) | Inset list separators (replaces `hairline` in lists) |
| `--background-color-selected` | rgba(17,20,18,.07) | rgba(236,238,234,.14) | Selected tab capsule, selected sidebar item |
| `--background-color-glass-solid` | `surface` | `subtle` | The fallback |

**Why .78 / .86 and not the spec's .66 (UD-5).** These are worst-case contrasts for text on glass, where the content behind is a solid block: the dark hero, a lime button, the page or a card.

| Glass alpha | Light ink | Light secondary | Light muted | Dark ink | Dark secondary | Dark muted |
|---|---|---|---|---|---|---|
| .66 (spec) | 8.44 | **3.58** | 2.27 | **4.43** | 2.68 | 1.69 |
| .78 / .86 (proposed) | 11.44 | 4.86 | 3.08 | 8.06 | 4.87 | 3.07 |

So, on glass:

- selected labels are ink, unselected labels are **secondary**, and **muted is never used**;
- tint links are not placed on glass.

The blur makes the real background softer than these solid blocks, so the numbers are a safe floor. Each glass screen still gets a check in e2e: computed colours under the bar with the hero scrolled beneath it.

### 3.2 Utility and fallbacks

```css
@utility glass {
  background-color: var(--background-color-glass-solid);            /* default: opaque */
  box-shadow: inset 0 0 0 0.5px var(--border-color-glass), var(--shadow-float);
  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    background-color: var(--background-color-glass);
    -webkit-backdrop-filter: blur(24px) saturate(1.8);
    backdrop-filter: blur(24px) saturate(1.8);
  }
  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    background-color: var(--background-color-glass-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
```

- `prefers-contrast: more` is added because `prefers-reduced-transparency` isn't reported by every browser yet. Either setting gives the opaque surface.
- Print has no glass (`print:hidden` chrome).

**Where glass is allowed:** only floating chrome. That means the tab bars, the back pill, the toolbar circles (+, ⋯, ×), the bottom toolbar and the sheet's × circle. **Never** on data, forms, cards, sheets' bodies, the TV, or the public board's content.

A unit test fails if `glass` appears in a file outside `components/ui/{TopBar,BackLink,IconButton,PageShell,FormFooter,BottomSheet}`, `components/nav/*` and `components/shell/*`.

---

## 4. Screen by screen

The routes are today's; no route moves. "Desk" means `src/app/(organizer)/admin/tournaments/`.

| # | Screen | Route | Files | What changes | Data |
|---|---|---|---|---|---|
| 01 | **Home** | `/` | `(organizer)/page.tsx`, `components/skeletons/OrganizerSkeletons.tsx`, `_components/HomePast.tsx` | Kicker = date, title "Hi, {first name}", **avatar circle → `/settings`** (aria-label "Settings"). Live session and live tournament as `HeroCard`s. Tiles in a 2-column grid: New session · Members · Tournaments (admins and scorers) (UD-1). "Recent sessions" with See all (the past list; archive stays in each row's menu, D35). Upcoming drafts stay as their own section. **No tab bar** on phones (UD-1). Admins and scorers without a club get Home too, with their cards (UD-3) | `getHomeSessions`, `getLiveState`; `admin_tournament_list` (live tournament, "1 live · 3 total"); `tournament_scorer_events` (scorer card) |
| — | **Settings** | `/settings` | `settings/page.tsx` | **Account row at the top**: initial, name, email, not tappable (no profile page). Back pill "‹ Home". The groups stay (Club, App, Admin for admins, Guide, Sign out), in the v22 list style | `requireClub` user; email from claims |
| 02 | **Tournaments** | `/admin/tournaments` | `page.tsx`, `NewTournament.tsx`, `Skeleton.tsx`, new `TournamentList.tsx` (client: search + segments + swipe) | "‹ Home", + circle (New tournament). `SearchField`. `SegmentedTabs` Active · Drafts · Archived. Rows: name, date · courts, status word with dot (Live / Ready / Finished / Draft). Swipe left: Archive (finished) or Delete (drafts), also in each event's ⋯ menu; a footnote explains it. Delete and Archive confirm in a sheet that names the event | **`admin_tournament_list`** (§5, migration 1) |
| 03 | **Event · Overview** | `/admin/tournaments/[id]` | `[id]/page.tsx`, `StageSteps.tsx` (removed), `Skeleton.tsx` | "‹ Tournaments", ⋯ (Event details, Archive or Delete, Open TV view). Kicker date · courts; large title = event name. **Hero** = the stage's next action: "Step 3 of 5 · Pool play", the title from today's Next text, progress, one lime capsule (today's `nextHref`). Two `StatTile`s (Matches 18/48, Arrived 30/32). Rows with icon squares: Teams, Draw, **Public board (Live)**, Event details. **Event tab bar (Overview selected).** Drafts (before the draw) show the hero and rows without the tab bar, since the desk doesn't exist yet | `admin_get_tournament_state`, `tournament_desk_state`, `admin_get_tournament_publication` (as today) |
| 04 | **Courts** | `[id]/desk` | `_desk/DeskFrame.tsx`, `CourtsPanel.tsx`, `CourtCard.tsx`, `DeskSkeleton.tsx` | Status pill only (no back). Title "Courts", subtitle "4 playing · 1 called · 2 free". `SegmentedTabs` All · Free · Playing · Called. Court cards as drawn (Call capsule on free courts; Score on playing ones stays in the footer). One court fills its column. The waiting and results lists move under the cards (phones) or to the right column (desktop, as today) | desk state |
| 05 | **Choose match** | sheet on Courts | `_desk/ChooseMatchSheet.tsx` | Medium floating sheet: ×, "Court 3 / Choose who plays next"; rows with Call, or the reason in words and "Wait"; a footnote "Called teams also appear on the public board" | desk state |
| 06 | **Arrivals** | `[id]/desk/arrivals` | `_desk/ArrivalsPanel.tsx` | Subtitle "30 of 32 teams are here". `SearchField`. Groups "Not here yet · 2" and "Here · 30" (the pool and next match time, or "Arrived 9:12", as the subtitle). A **circle per team** (native checkbox drawn as a 44 circle, UD-10); a team on court can't change and says why (`team_busy`, as today). Undo toast kept. Footnote | desk state (`arrived_at`) |
| 07 | **Standings** | `[id]/standings` (+ sub-pages) | `_standings/StandingsScreen.tsx`, `parts.tsx`, `StandingsSubPage.tsx`, `ExceptionsScreen.tsx` | Status pill "Live". Subtitle "Pool play · 8 pools". `SegmentedTabs` Pools · Knockout. **Pool picker** = a native `<select>` drawn as "Pool A ⌃⌄" (accessible, no custom popover) with "5 of 6 played". Table # · Team · W–L · ± (G± when ranked by games, T8 RD-7), qualifiers with a check, **"Advance line"** row in words. Footnote with the rule. The T8 prompts ("Draw the semifinals") stay in a card above | `admin_tournament_advancement` |
| 08 | **Setup** | `[id]/setup` (+ sub-pages) | `_desk/SetupLists.tsx`, `SetupForms.tsx`, `setup/*/page.tsx` | Subtitle "Changes save automatically". Groups: **Event** (Event details, Rules), **Teams** (Teams 32, Draw 8 pools), **People** (Scorers 6 of 6). Then **Archive tournament** (red, with a footnote) → confirm sheet → `admin_archive_tournament`. Rest, Courts and the Score log stay inside Rules / Event details. **Public board leaves Setup** (backlog 11) | desk state; migration 1 |
| 09 | **Teams upload** | `[id]/teams` | `teams/page.tsx`, `UploadRoster.tsx`, `RosterPreview.tsx`, `lib/tournament/roster.ts`, new `ui/FileField.tsx` | "‹ Setup" (or "‹ Overview" for drafts). **Styled file field**: a row with the file name, size and rows, and Replace (the native input stays inside, labelled). Result card "30 of 32 look right" (ring). "Needs a look · 2" with Fix (opens that row). Footnote on what was checked. **Glass bottom toolbar "Save 32 teams"**. Smarter checks (backlog 8): team count, players per team (T8 composition when set, else the usual size), a player in two teams (case- and accent-insensitive), composition by category. Only problems are listed. The server action re-checks | `roster.ts` (client and server); no DB change |
| 10 | **Scorer** | `/tournaments/[id]` | `_desk/ScorerScreen.tsx`, `MatchScreen.tsx`, `(organizer)/tournaments/[id]/page.tsx` | No tab bar. "‹ My courts", status pill. Large title "Court 2", subtitle "Pool A · Game 2 of 3 · Games 1–0". Two full-width score buttons (leader lime), 128 numbers, "Tap to add a point". Undo and Fix score capsules. T8's "Game over?" and "Send final result" use the new sheet. A scorer with one court opens on it from Home (backlog 9) | desk state |
| 11 | **Public board settings** | `[id]/board` | `board/page.tsx`, `PublicationForm.tsx`, `board/actions.ts` | "‹ Overview". **Published** switch + footnote. **Display**: Language (pop-up English · Taglish), Theme (Light · Dark, `RadioGroup look="segmented"`), Player names (switch, with today's consent sheet). **Share**: Copy link, Show QR code, Open TV view ↗. **No phone preview** (backlog 5) | `admin_get/set_tournament_publication`; **`admin_set_tournament_board_display`** (§5, migration 2) |
| W1 | **Overview, web** | `[id]` at ≥ 1024 | `DesktopSidebar.tsx`, `[id]/page.tsx` | Event sidebar (UD-13). Content in one page-coloured surface (radius 20). Kicker + large title + "All saved" + "Open TV view ↗". **Bento**: hero 2×2, four stat tiles (Matches, Arrived, Courts 4/6, Scorers 6/6), "On court now" list, event rows | as 03 + desk courts/scorers |
| W2 | **Courts, web** | `[id]/desk` at ≥ 1024 | `CourtsPanel.tsx`, `CourtCard.tsx` | Segmented filter + **3-column grid** of court cards (scorer's name in the footer); the waiting and results lists stay in a right column from 1280 px | desk state |

The sidebar stays on Teams, Draw and Public board (they register `<SidebarEvent>`), so the event context is never lost (kept finding).

---

## 5. Behaviour that comes with the design (backlog)

| # | Item | Plan | DB |
|---|---|---|---|
| 1 | Avatar → Settings with an account row | Screens 01 and Settings | — |
| 2 | **Delete drafts / archive tournaments** | Screens 02, 03 (⋯), 08 | **Migration 1** |
| 3 | "Back to event" bar on the public board for admins | Admin links to the board add `?desk=<id>`. `/t/[code]` shows a small top bar "‹ Back to {event}" only when the viewer is a platform admin (checked on the server inside `<Suspense>`). The event id in the URL gives nothing to anyone else. The TV shows it in the controls row | — |
| 4 | TV: no auto-slide | §6 | — |
| 5 | No phone preview in board settings | Screen 11 | — |
| 6 | **Language and theme per board** | Screen 11; the board reads `event.display` | **Migration 2** |
| 7 | Styled file field | Screen 09 (`ui/FileField.tsx`) | — |
| 8 | Smarter upload checks | Screen 09 (`roster.ts`) | — |
| 9 | Navigation: Home card for admins and scorers, one event tab bar, Back bar on the board, scorer lands on their court | Screens 01, 03–08, 10; item 3 | — |
| 10 | Scorers stay in Setup | Screen 08 | — |
| 11 | Public board on Overview, not in Setup | Screens 03, 08; sidebar "Event" group | — |

### 5.1 Migration 1: `20261215120000_tournament_archive.sql` ([migration](../../../supabase/migrations/20261215120000_tournament_archive.sql))

- `tournaments.archived_at`, `archived_by` (FK `auth.users`, on delete set null), and check `archived_at is null or status = 'drawn'`.
- **Read-only when archived, without copying any T3–T8 function body.**
  - One `BEFORE` trigger, `private.tournament_refuse_archived()`, runs on every table the desk, scorers and advancement write: teams, pools, pool teams, fixtures, bracket nodes, exceptions, director orders, advancement actions, scorers, score actions and reservations. It raises `tournament_archived`.
  - `private.tournament_archive_guard()` on `tournaments` allows only the archive fields (and the revision) to change while archived, and refuses a delete.
  - `tournament_publications` is not guarded, so publishing, board settings and T5's refresh keep working.
- `public.admin_delete_tournament(p_id, p_revision)`: drafts only, through the existing `private.lock_tournament_draft` (admin, draft, current revision). Teams cascade.
- `public.admin_archive_tournament(p_id, p_revision, p_archive)`:
  - archive needs the draw and no match on a court (`tournament_busy`);
  - archive and restore are both idempotent;
  - errors: `tournament_stale`, `tournament_not_drawn`, `tournament_not_found`, `invalid_archive`.
- `public.admin_tournament_list()`: id, name, date, courts, revision, **phase** (`draft` · `ready` · `live` · `finished`), `archived_at`, team count, matches done and total, `updated_at`. The old `admin_list_tournaments()` stays, unchanged. The phase is worked out like T7's stage:
  - **finished**: the final is settled; or (R2) the event is **pools only** (one pool, one qualifier, so no bracket is possible) and every pool match is played, not counting a withdrawn team's matches;
  - two pools with one qualifier each still have a final to play, so they stay **live** after the pools.
- **R1, reads stay reads.** Every read RPC is `stable`; none writes a guarded table on an archived event (checked in the smoke with a fingerprint of all 12 guarded tables, for the admin, the assigned scorer and anon): `tournament_desk_state`, `admin_tournament_advancement` (Standings), `admin_get_tournament`, `admin_get_tournament_state`, `admin_get_tournament_publication`, both lists, `tournament_scorer_events`, `get_tournament_public_board`, and T5's refresh (it writes only `tournament_publications`, which is not guarded). The one volatile "read", `admin_preview_tournament_advancement`, is a write intent: it applies the change and rolls it back, only when the admin presses the main button. On an archived event the guard refuses it with `tournament_archived`, which is the intended answer; nothing needed fixing. In v22-4 the Standings prompts are hidden when archived, and `tournament_archived` gets its own message in the advancement and desk error dictionaries (en and fil).
- Pattern: `security definer`, `search_path=''`, `perform private.assert_platform_admin()`, tables stay RPC-only, and `revoke all … from public, anon, authenticated` + `grant execute … to authenticated` restated at the end.

### 5.2 Migration 2: `20261215120100_tournament_board_display.sql` ([migration](../../../supabase/migrations/20261215120100_tournament_board_display.sql))

- `tournament_publications.display_locale` (`en` | `fil`, default `en`) and `display_theme` (`light` | `dark`, default `light`), each with a check.
- `public.admin_set_tournament_board_display(p_id, p_revision, p_locale, p_theme)`:
  - shares `settings_revision` with publishing, so two admins can't overwrite each other (`publication_stale`);
  - refuses unknown values (`invalid_publication`);
  - marks the board dirty but **not** `derived_dirty`, so standings aren't rebuilt for a display change.
- `public.admin_get_tournament_publication`: **body of 20261209120000 (its only definition) plus `locale` and `theme`**.
- `private.t5_refresh`: **body of 20261212120000 (the latest) plus one key**, `event.display = {locale, theme}`, in the public snapshot. Existing published boards are rebuilt at the end (same pattern as 20261212120000).
- The diff against both sources was checked by script: only the marked lines differ.
- Frontend: `PublicBoard.event.display?`. The TV always uses it. On a phone it is the starting language and theme; a viewer's own EN | TL or theme switch on that device still wins (D20, D34; UD-9).

### 5.3 Checked locally (inside `begin … rollback` only)

The proposal results below used both SQL drafts. Since v22-9 both are migrations: apply them
locally (`npx supabase migration up`), then run the smoke inside a transaction that rolls back.

```bash
{ echo "begin;"; cat docs/design/v22-apple/sql/smoke.sql; echo "rollback;"; } \
  | docker exec -i supabase_db_PickleBallSystem psql -U postgres -q -v ON_ERROR_STOP=1
```

- **53/53 checks pass** ([`sql/smoke.sql`](sql/smoke.sql)): delete, archive, read-only, **R1** (archived reads for admin, scorer and anon write nothing; a control check proves the fingerprint sees a write), restore, list phases, board display, **R2** (pools only = finished, a knockout refused; two pools = live after the pools), organizer refused, anon has no EXECUTE.
- The **T8 smoke** (`docs/design/t8-rules/sql/smoke.sql`) still passes **33/33** with both drafts applied.
- Rollback removes the dummy data. The locally applied migrations stay in place.

### 5.4 pgTAP per role (written in the build batch, next to each migration)

**`49_tournament_archive.test.sql`:**

- anon: no EXECUTE on the 3 RPCs or the 2 trigger functions.
- authenticated organizer (club owner, not admin): `not_admin` on list, delete and archive.
- tournament scorer: `not_admin`. Scoring an archived event's match is refused (`tournament_archived`); after restore it works.
- platform admin:
  - delete: a stale revision is refused; a draft is deleted with its teams; a drawn event is refused;
  - archive: refused for a draft, while a match is called, and while one is playing; it saves `archived_by`; it is idempotent;
  - while archived: desk call, settings, arrival, correction, advancement confirm and scorer assign are refused, and the event can't be deleted; publishing still works;
  - after restore, everything works;
  - list: draft, ready, live and finished phases, and the counts; pools only (one pool, one qualifier) = finished once its pool is played, a two-pool event = live after its pools (R2);
  - R1: while archived, each read RPC (desk state as admin and as the assigned scorer, advancement model, `admin_get_tournament`, `admin_get_tournament_state`, board settings, both lists, scorer events, the public board as anon, T5's refresh) answers and leaves the guarded tables unchanged; the advancement preview is refused with `tournament_archived`;
  - no table grants.

**`50_tournament_board_display.test.sql`:**

- anon: no EXECUTE on the setter. `get_tournament_public_board` shows `event.display`, and doesn't show it on an unpublished board.
- organizer and scorer: `not_admin`.
- platform admin: defaults; invalid language and theme; stale revision; saved values; `derived_builds` unchanged; the snapshot version bumps; publishing keeps the display.
- Regression: T5 tests 44–45 pass unchanged.

---

## 6. TV (supersedes PD-12 in D46)

- **No auto-slide.** It opens on **Courts**. Buttons: Courts · Pools · Bracket · Follow (QR), plus page buttons when a view has pages. Keys: **← →** move through views and pages; **Home** goes back to Courts.
- The controls row stays visible on a TV with no mouse? Today it appears only after the mouse moves. Proposed: **always a quiet row at the bottom** (they are the only way to change view now), with `aria-pressed` on the current view.
- **All courts on one screen.**
  - Layout: 1–4 courts 2 × 2; 5–6 courts 3 × 2; 7–8 courts 4 × 2; 9–12 courts 4 × 3; 13–16 courts 4 × 4 (compact cards: names and score only).
  - It must fit at **1280 × 720 and 1920 × 1080** (today's board scales from a 1280 × 720 layout).
  - Above 16 courts the courts get pages with buttons (UD-12).
- **Now calling:** a desk call shows the banner for 10 s over whatever view is shown; the view doesn't change by itself (UD-12).
- The language and theme come from the board (migration 2), not the TV's device.
- Files: `lib/tournament/public-board/Board.tsx` (`TvBoard`, `tvSlides`, `SLIDE_SECONDS` removed), `tv.tsx`, `tv-model.ts` (+ tests), `views.tsx`.
- e2e: no `clock.runFor` stepping; click the buttons and press the keys; check with `scrollHeight <= clientHeight` that every court is on screen, at both sizes, for 6, 8, 12 and 16 courts.

---

## 7. e2e and screenshots

**Rules for every batch:**

- Screenshots go to `test-results/v22/…`, **never `docs/qa/img/`**.
- Dummy names, `example.com` emails.
- The full suite (`npm run test:e2e`) runs in every batch, because the foundations touch every screen.

**New specs (one per batch):**

- `v22-foundations`: the overflow matrix of §2.4 on the main open-play and tournament screens, and the glass contrast checks.
- `v22-home-settings`: avatar → Settings, account row, tiles by role (organizer, admin, scorer, admin without a club).
- `v22-tournaments`: search, segments, swipe **and** ⋯ menu for Archive and Delete, read-only archived event, restore.
- `v22-event`: five tabs with `aria-current`, Overview hero and tiles, Courts filter, a single court filling its column, Arrivals circles, the Standings advance line, Setup without Public board, the desktop sidebar on Teams, Draw and Board.
- `v22-board-tv`: board display per board (TV follows it; a phone's own switch wins), no preview, Back to event for admins only, manual TV at 1280 × 720 and 1920 × 1080.

**Existing specs whose selectors depend on today's UI** (found by grep, updated in the batch that changes the screen):

| What changes | Specs |
|---|---|
| Home title = club name (helper `support/organizer.ts`) | most open-play specs through `createClubFrom`; the helper changes once |
| MainTabBar (Members / Settings links) | `brand`, `members`, `responsive-shell`, `t7-patterns`, plus 12 specs that open `/settings` by link (`auth`, `appearance-archive`, `balanced`, `invite-only`, `fewer-steps`, `language`, `organizer-invites`, `payment-method`, `payments`…) |
| Desk tab bar (5 tabs, Overview), back pill | `t7-tournament-desk`, `t7-courts`, `tournament-desk`, `tournament-public-board`, `responsive-shell`, `skeleton` |
| `aria-pressed` filters → `role="tab"` | `roster-upload`, `tournament-advancement`, `tournament-drafts`, `tournament-public-board` |
| Arrivals switches → circles | `t7-courts`, `tournament-desk`, `tournament-public-board` (others' `switch` uses are real settings and stay) |
| TV rotation (`clock.runFor`, Pause, slide indicator) | `tournament-public-board`, `tournament-tiebreakers`, `tournament-knockout-draw` |
| Board preview iframe | `tournament-public-board`, `t7-tournament-desk` |
| Tournaments list "‹ Admin", list rows | `tournament-drafts`, `organizer-invites`, `t7-tournament-desk` |
| Session chrome (glass `TabBar`, sheet ×) | `support/live.ts` keeps `navigation "Session"`; `session-tabs`, `add-players` (sheet names unchanged) |

Selectors stay **by role and name** (no new test ids), so most specs only change where the words or roles change.

---

## 8. Product decisions for Kenji

| ID | Decision | Options | Recommendation |
|---|---|---|---|
| **UD-1** | Without the Home · Members · Settings tab bar, where do Members and Settings live on a phone? | (a) Home tiles + avatar; (b) keep the tab bar on club screens | **(a)**: tiles New session · Members, plus Tournaments for admins and scorers, in a 2-column grid. The avatar opens Settings; Members and Settings get "‹ Home". Desktop keeps the club items in the sidebar |
| **UD-2** | "Repeat last" (D18) has no place in the drawn Home | (a) a "Repeat" capsule on the newest Recent sessions row; (b) a third tile | **(a)**: still one tap, next to the session it repeats |
| **UD-3** | Home for admins and scorers **without a club** (today: redirects) | (a) the same Home with their cards (live tournament, "Your court: Court 2 · Kapatid Cup"); (b) keep the redirects | **(a)**. A scorer with exactly one assigned court lands on that court from the card |
| **UD-4** | Space Grotesk | (a) wordmark only (login, legal, join page); (b) replace the wordmark with an SVG and drop the font | **(a)** now; (b) later if the font download matters |
| **UD-5** | Glass opacity | (a) spec .66; (b) .78 light / .86 dark, secondary labels | **(b)**: (a) fails AA for labels over the hero or lime (§3) |
| **UD-6** | What does Archive mean? | Read-only, only after the draw, not while a match is on court, restore any time, the public board untouched | **As drafted.** If the event isn't finished, the confirm sheet says so in words ("Kapatid Cup isn't finished. Archive anyway?") |
| **UD-7** | Delete drafts | Hard delete with a confirm sheet naming the event and its team count, no undo | **Yes**: drafts have no results; drawn events can only be archived |
| **UD-8** | Venue ("Pickleball Central") isn't stored | (a) show date · courts now, venue later; (b) add a `venue` field in migration 1 | **(a)**. The design only needs a meta line; a venue field is a small migration on its own when wanted |
| **UD-9** | Board language and theme | TV always follows the board; phones start with it, and a viewer's own switch wins on their device; defaults English, Light | **Yes**. Light by default suits daylight venues; today the TV follows the device theme (PD-12) |
| **UD-10** | Arrivals control | (a) circle (checkbox) per team as drawn; (b) keep the switch | **(a)**, with today's Undo toast and `team_busy` message kept |
| **UD-11** | Segmented control semantics | Views and filters = `tablist`; settings (Theme Light · Dark) = radio group | **Yes** (screen readers hear "tab, selected" for views and "radio button" for a setting) |
| **UD-12** | TV edge cases | More than 16 courts: pages with buttons; a desk call shows the banner without switching view | **Yes** |
| **UD-13** | Desktop sidebar inside an event | (a) event only (W1/W2); (b) club + event as today | **(a)**: "‹ Tournaments" leads back out |
| **UD-14** | Tab bar shrinking on scroll | Allowed by the spec | **Not in the first build** (motion and layout risk); revisit after the pilot |
| **UD-15** | Open-play session tab bar | Keep Courts · Queue · [+] · Payments · More (D36), restyled | **Keep** |
| **UD-16** | Swipe actions | Tournaments list only, always with the ⋯ menu | **Yes**. CLAUDE.md "no swipe-only actions" stays true |

---

## 9. Build order (small batches, each releasable)

Each batch:

- passes every CLAUDE.md check (lint, typecheck, unit, build, full e2e; `test:db` when it has a migration);
- updates `docs/TOURNAMENT.md` or the SPEC note it touches;
- ends with "Para kay Kenji".

Migrations move from `docs/design/v22-apple/sql/` to `supabase/migrations/` unchanged, unless your review changes them; you push them.

| Batch | Contents | DB |
|---|---|---|
| **v22-1 Foundations** | (1) **A small first commit**: add the "Project rules" lines below the `END:nextjs-agent-rules` marker in `AGENTS.md` (text below). (2) Type tokens and the codemod (§2.1), font stack, Space Grotesk for the wordmark only. Colour and shape tokens. `Button` capsules and wrapping. `List` / `RowText` / `SectionLabel`, `Toggle` 51×31, status dot-and-word. Guard tests. Overflow fixes from the matrix. `/design-system` page. (3) **CLAUDE.md UI rules → v22** (text below) | — |
| **v22-2 Chrome** | `glass` utility and fallbacks. TopBar 52, back pill, glass circles, SyncChip pill. `TabBar` (all bars, selected = ink + fill). `BottomSheet` floating and large detents with swipe-down. Glass bottom toolbar. `SegmentedTabs`, `SearchField`, `ActionMenu`. Open play and tournaments get the new chrome; no screen layouts change yet | — |
| **v22-3 Home + Settings** | Screen 01 (UD-1 to UD-3), Settings account row, MainTabBar retired on phones, Members and Settings with "‹ Home". `support/organizer.ts` helper | — |
| **v22-4 Tournaments list** | Screen 02, ⋯ menu, `SwipeRow`, delete and archive sheets; Setup's Archive row | **Migration 1** + pgTAP 49 |
| **v22-5 Event: Overview and shell** | 5-tab event bar, screen 03, W1, the event sidebar (UD-13), Public board out of Setup | — |
| **v22-6 Event: Courts and Arrivals** | Screens 04, 05, 06, W2 | — |
| **v22-7 Event: Standings and Setup** | Screens 07, 08 | — |
| **v22-8 Scorer and Teams** | Screens 09 (file field, smarter checks, bottom toolbar), 10 | — |
| **v22-9 Board and TV** | Screen 11, Back to event bar, board display, the manual TV (§6) | **Migration 2** + pgTAP 50 |
| **v22-10 Clean-up** | Delete `docs/design/tournament-polish/` (README says it can go). `docs/design/v22-apple/` becomes the look's source of truth. D48 into SPEC. Final CLAUDE.md pass. Dead code removed; `/design-system` shows every component (§10) | — |

### 9.1 AGENTS.md (first commit of v22-1)

Appended below the `<!-- END:nextjs-agent-rules -->` marker, leaving the generated block above it untouched:

```markdown
## Project rules
The project rules are in CLAUDE.md. Every agent (Codex included) reads and
follows all of CLAUDE.md before any task.
```

### 9.2 CLAUDE.md: "UI rules (v5 'Clean 2026', D19)" → "UI rules (v22 'Apple feel', D48)"

Applied in v22-1, then completed in v22-2 for the chrome. Proposed text, replacing the section:

- **Source of truth:** `docs/design/v22-apple/` (README + img). Its rules win over older design folders.
- **Type:** one scale, as role tokens in `src/app/globals.css`:
  - `text-large-title` 34 for page titles (PageShell only);
  - `text-title1` 28 (stats), `text-title2` 22 (hero and card titles), `text-title3` 20 (content sections);
  - `text-headline` 17 semibold, `text-body` 17;
  - `text-subhead` 15 (row subtitles, status, segmented controls, dense tables), `text-footnote` 13 (meta, uppercase section headers), `text-caption` 11 (tab bar labels only);
  - display sizes only for big numbers.

  The font is the system stack (SF Pro on Apple, Inter elsewhere). Space Grotesk is for the wordmark only. Changing numbers use `tabular-nums`. No other size exists, no `text-[..px]`, no `font-display`; a test checks this.
- **Glass** (`glass` utility) only on floating chrome: tab bars, back pill, toolbar circles, bottom toolbar. Never on data, forms or cards. It falls back to opaque without `backdrop-filter`, and with reduced transparency or more contrast. On glass, text is ink or secondary, never muted.
- **Buttons:** capsules. The main button is 50–54 px and lime or ink, **one per screen**. Compact capsules are 36–44 px with a 44×44 touch area. Icon-only buttons are 44 circles with an `aria-label`. Labels may wrap; nothing is cut.
- **Lists:** inset grouped lists, radius 22, rows 52 (60 with a subtitle), separators inset to the text, optional 30×30 icon squares. Settings-style headers are 13 uppercase; content headers are 20 with a tint link. No boxes inside boxes.
- **Navigation:**
  - The nav bar is 52 px: a back pill naming the destination ("‹ Tournaments"), and actions as glass circles in the top corners, never in the tab bar.
  - One floating glass tab bar per context: inside an event **Overview · Courts · Arrivals · Standings · Setup**; inside a live session **Courts · Queue · [+] · Payments · More**.
  - Home has no tab bar; the avatar opens Settings.
  - The selected tab is ink on the selected fill, with `aria-current="page"`.
- **Sheets:** `BottomSheet` (native dialog). The medium detent floats; the × is always there; Escape and swipe down close it.
- **Status:** a word with a dot, never colour alone (Live, Ready, Finished, Free, Playing, Called, Advance line). The open-play status words stay as they are (Unpaid, Resting, Not ready, To check, Paid, Received, with their Taglish).
- **Segmented controls:** a `tablist` for views and filters (`SegmentedTabs`); a radio group for settings.
- **Swipe** is only a shortcut: every swipe action is also in a visible ⋯ menu or button.
- **Unchanged:** contrast (text ≥ 4.5:1, controls and boundaries ≥ 3:1), skeleton first loads, the dark theme from tokens (`bg-hero` surfaces stay dark, QR on `bg-qr`), and the responsive shell (**D39**: phones never change; `PageShell` widths `readable` / `wide` / `narrow`; the desktop sidebar from 1024 px, event-only inside an event).

### 9.3 Build notes: v22-1 Foundations (merged)

Built as planned in §2.1 and §9 (AGENTS.md lines, type roles and codemod, system font, Space Grotesk
for the wordmark only via `font-wordmark`, colour and shape tokens, capsule buttons, `List` /
`RowText` / `SectionLabel` / `Section footer`, `Toggle` 51×31, `StatusChip look="dot"`, the guard
test `src/app/type-tokens.test.ts`, `/design-system`, CLAUDE.md UI rules, D38 → D39 in CLAUDE.md
and in 17 code comments). Where it differs, and why:

- **Every button label may wrap**, compact capsules included (not only lg and md). The matrix found
  "Tawagin ang susunod na 4" and "Ilagay ang reference number" leaving a 360 px screen at 200 %
  text. At normal size they still fit on one line.
- **Caption is capped at 15 px** (`min(0.6875rem, 15px)`), as iOS caps tab bar labels. Uncapped,
  five tabs at 200 % text broke "Courts" into "Co/urt/s".
- **Tab bars never leave the screen**: capped at the viewport − 32 px, tabs shrink and labels wrap.
  The rest of the tab bar redesign stays in v22-2.
- **Standings pool tables** use Subhead 15 and scroll sideways on purpose at large text sizes
  (min width 17 rem), as §2.3 allows for tables.
- **Smaller overflow fixes** from the matrix: the Arrivals filter shrinks; the segmented control's
  labels shrink and break as a last resort; the level badge may wrap (max 40 % of the row).
- **Kept the `h1–h4` base rule** (weight 600): removing it would make every heading without a role
  class regular weight. Role classes override it anyway.
- **`PageShell`**: `titleSize` removed (one 34 title); the eyebrow is the kicker (Footnote, uppercase,
  semibold); the subtitle is Subhead 15. The rest of the large-title work (collapse, trailing slot)
  is v22-2.
- New status words for the dot look: Ready / Handa na, Finished / Tapos na, Free / Bakante,
  Called / Tinawag (the last three as in the desk dictionary).
- **Checked:** `e2e/v22-foundations.spec.ts` runs the §2.4 matrix (360/390/430 × EN/TL ×
  light/dark × 100/200 % text) on 17 screens, 408 screenshots in `test-results/v22/v22-1/`. Its
  checker (`e2e/support/layout.ts`) is itself tested with a deliberately broken box.

### 9.4 Build notes: v22-2 Chrome (merged)

Branch `phase-v22-2` from updated main `cff2d30`. Chrome only (D48 / UD-5, UD-11, UD-15):

- Added `glass` with the approved .78/.86 tokens, positive feature detection for both filter
  spellings, opaque default, reduced-transparency and more-contrast fallbacks. Guarded its use
  to shared floating chrome; `FormFooter` is included because it is the existing form toolbar.
- `TopBar` uses a 52 px row with a transparent strip; its Back and collapsed title are individual
  glass pills. `IconButton`/`IconLink` provide 44 px glass circles. The hero-specific theme control
  retains its contrasting treatment on the always-dark hero.
- All `TabBar` consumers use ink + selected fill and secondary labels. The viewport cap is 32 px
  narrower than the phone. The open-play centre action retains its 56 px size and behaviour.
  No new event tab or Home/navigation redesign is included (v22-3/v22-5).
- `BottomSheet` adds medium/large detents, a separate scroll body, persistent localized ×,
  native modal/Escape/return, explicit keyboard wrapping and header swipe-down. Long match subtitles
  scroll with the body, leaving the title and × within reach. No swipe-only action.
- Added `SegmentedTabs`, `SearchField`, and `ActionMenu`; integrated existing view/filter/search
  controls and the court's existing menu without changing their actions. Settings remain radios.
- `/design-system` now includes a localized interactive Chrome reference, with dummy sheet rows
  and glass over hero/lime fixtures. `PageShell` also accepts an optional title trailing slot;
  product screens do not use it until their later batch.
- `e2e/v22-chrome.spec.ts` checks 24 reference combinations, 48 sheet combinations, focus return,
  focus trap, ×/Escape/swipe, short landscape, contrast and fallbacks. The full v22 foundations
  matrix is reused via `V22_SCREENSHOT_BATCH=v22-2`. The fit checker exempts reachable vertical
  scroll-body rows only from vertical clipping checks; hidden content without a scroller is
  still a failure, and horizontal/control checks remain active.

Verification results and repeat commands: [V22-2-VERIFICATION.md](V22-2-VERIFICATION.md).
Generated screenshots and logs are in `test-results/v22/v22-2/` (665 screenshots).
The final full browser run passed all 139 tests in 9.3 minutes with three workers, no retries;
unit tests passed all 984 tests in 93 files. The desktop Add players links explicitly close
their persistent sidebar sheet on accepted navigation, fixing a regression found in that run.
No SQL, authorization, scoring or other data rule changes.


### 9.5 Build notes: v22-3 Home + Settings

Branch `phase-v22-3` from `85f06b0` (v22-2 merged). Implements D48 and UD-1–3.

- The date uses the Manila timezone. The greeting and avatar come from the verified account
  details. An account without a name sees “Hi there” or “Kumusta” with the email's
  initial. Named greetings fit within two lines, with the full name in the heading's
  accessible name.
- Club tiles show alongside the tournament tile when the account has both roles. A clubless
  account with tournament access gets the same Home and an account row in Settings.
  Members shows the club's exact count or a localized empty message. The Taglish
  New session tile uses only “Bagong open play”. At larger text sizes the tiles stack
  when there is too little room for two columns of readable labels.
- An admin hero uses the desk's stage calculation for the newest drawn event with confirmed
  rules and a pending final. Home stops its desk reads once it finds that event. The tile
  uses a separate exact count and indicates whether a live event is available. A single-court
  scorer gets a direct link with `?court=N`.
- Upcoming appears above Recent sessions when there are drafts. Both use the content
  heading style. When the date badge crowds a draft title, the date moves into the
  row's detail line. Recent sessions previews four rows from the existing history limit.
  “See all” reveals that history. Repeat appears only on the newest finished row in
  Recent sessions and uses the existing D18 copy form. Upcoming rows are single links.
- The club bottom bar gives way to Home's Members tile and Settings avatar. Session and event
  tabs continue to follow their own designs. There is no database migration for this batch.

Initial verification on local Supabase and Chromium with dummy accounts.

- Lint, typecheck and standalone build passed. Unit passed 984 tests across 93 files.
- First full run: 135 passed, 7 failed (8.0 min). Updated six stale Home selectors and
  waited for the scorer's saved Game 2 before the test's second client scored.
- Second full run: 142 passed (8.6 min).
- After the tournament count/read optimization, the focused admin/scorer test passed
  in 10.6 s. The final full run had 141 passed and one timeout (9.4 min, three workers).
- Fit passed at 360/390/430 px, 100/200% text, EN/TL and light/dark. This includes
  all 48 long-name Home and Settings captures and the full-width third tile check.

**Known flake.** The open-play Dry Run (`e2e/dry-run.spec.ts`) timed out once while
opening Add walk-in during the member walk-ins. The Queue remained visible after the
sheet closed and the heading never appeared within 5 s. It passed both earlier full runs
and an isolated rerun (1 passed in 1.2 min). The cause was unconfirmed. Dry Run now retains
a trace on failure to capture the navigation and network events if it recurs.

After the review fixes:

- Lint, typecheck and standalone build passed. Unit passed 984 tests across 93 files.
- Full Playwright passed 143/143 in 9.8 min on the final version, with three workers and
  zero retries. Dry Run passed in 1.1 min, and the Add walk-in timeout did not recur.
- Home and Settings passed all 96 combinations across 360/390/430 px, 100/200% text,
  light/dark and EN/TL, with long names and with no name. The browser checks the full
  accessible greeting, section order, member counts and tile geometry.
- Final evidence is in `test-results/v22/v22-3/`, with 764 screenshots and logs.

Final UD-2 follow-up verified that Repeat appears only beside the newest finished
session in Recent sessions. Upcoming uses a single link per draft. At 390 px in
Taglish, the test title fits in two lines at standard text size. Lint, typecheck,
build, and all 984 unit tests passed. The focused run passed all 13 tests, including
96 Home and Settings fit cases. The full run passed 143/143 in 8.3 min, including
Dry Run. Updated screenshots and logs are in the same evidence folder.

### 9.6 Build notes: v22-4 Tournaments list

Branch `phase-v22-4` from main at `0aea881`. Implements D48 and UD-6–8 and UD-16.

- Screen 02 has the Home back pill, New tournament, search, and Active, Drafts and Archived.
  The list requests every page of the admin RPC so the API's 1,000-row response limit can't
  hide archived events. Date, courts and the phase appear on each row. At 200% text the
  filters stack, with Up and Down arrow navigation. At the standard size the filters
  remain horizontal.
- Swipe and the row menu lead to the same confirmation. Draft deletion names the roster's
  team count and is permanent. Archiving warns on unfinished events. Overview has the event
  menu and Setup has an Archive row. Archived has Move back to Active.
- The archive migration follows `20261214120000_tournament_knockout_draw.sql`. Before moving,
  the draft matched the reviewed Git blob `b27254be96b90b1972943d665eb7becac29993c5`. Its
  list phases, including R2, are unchanged.
- Two archive defects found in local verification required SQL changes. The guards allow the
  existing auth foreign keys to clear deleted-account references and remove a deleted scorer's
  assignment while retaining scores and audit rows. The score RPC reports `tournament_archived`
  for new requests from authorized scorers before revision or match-state checks can mask it.
  Previously accepted requests still follow the existing replay checks.
- pgTAP 49 fingerprints all 12 guarded tables for R1. It also checks R2 with remaining
  matches, a withdrawn entry, all matches completed, and a two-pool event still awaiting a
  final. Browser checks cover deletion, archive, restore, public access and the read-only desk.
  The fit matrix checks single-line filter labels, keyboard navigation, a title within
  two lines and overflow at 360/390/430 px, 100/200% text, EN/TL and light/dark.
  The 72 screenshots go to `test-results/v22/v22-4/`.

Local verification used Supabase and mobile Chromium with dummy accounts.

- `npm run lint`, `npm run typecheck`, `npm run build` and `npm run db:types` exited 0.
- `npm run test` passed 984 tests in 93 files. `npm run test:db` passed 2,244 assertions
  in 49 files, including 75 in the archive suite.
- `PORT=3106 npm run test:e2e` passed 147/147 with three workers and zero retries in
  8.7 minutes. Open-play Dry Run passed in 1.1 minutes. The focused run
  (`npm run test:e2e -- e2e/v22-tournaments.spec.ts`) passed 4/4 in 29.0 seconds.
- The v22 smoke passed 53/53. The T8 smoke passed 33/33 with and without the board-display
  draft. Each ran inside `begin … rollback`. The archive migration stayed applied locally
  and the board-display setter was absent after rollback.

## 10. As built (v22-1 to v22-10)

v22 shipped in ten batches: PR #48 (v22-1) to PR #57 (v22-9), then v22-10 (clean-up). Both
migrations are in `supabase/migrations/`: `20261215120000_tournament_archive.sql` (v22-4, pushed)
and `20261215120100_tournament_board_display.sql` (v22-9). Where the build differs from the
sections above, this list wins. Kenji approved each item in review.

**Foundations and chrome**

- Glass is .78 opaque in light and .86 in dark, not the spec's .66 (UD-5). It falls back to
  opaque without `backdrop-filter`, with reduced transparency and with more contrast. Text on glass
  is ink or secondary.
- Every button label may wrap, the main button included; nothing is cut or leaves the screen.
- Caption (tab bar labels) is capped at 15 px at large text, and so are the tab bars.
- Standings tables use Subhead 15 and may scroll sideways at large text.
- The h1–h4 base rule in `globals.css` was kept.
- No tab bar shrink on scroll (UD-14).
- Each destination has one icon everywhere (event bar, sidebar, Overview), from `EventIcon`.
  Overview's stats have word captions (PR #52).

**Home and lists**

- The Home tiles stack in one column at large text.
- Tournaments: swipe opens the same action as the ⋯ menu (UD-16, `SwipeRow`).

**Event screens**

- Free courts without a ready suggestion show a neutral "Choose match" capsule, and the court
  menu offers "Choose another match" (PR #53).
- Setup has no "Changes save automatically" line and no generic Save footnote (PR #54).
- A scorer with exactly one court lands on it (`?court=N`).
- Teams offers **Upload · Paste · Add team** (Taglish: Upload · I-paste · Magdagdag). Upload
  checks are advisory: team count, players per team, a player in two teams, and the composition
  ("30 of 32 look right"; only problems are listed) (PR #56).
- Offline walk-in (option A): a walk-in added offline stays on the form with its message. It is
  not queued in the outbox (PR #56).

**Public board and TV**

- Screen 11 is titled "Public board", with "‹ Overview".
- The TV has one controls row in the footer: the view buttons, a "‹ Pools · 1/2 ›" pager,
  Fullscreen and Open phone board. An admin's "Back to event" sits at the top right.
  **TV polish (TP2, Dec 2026) replaces "always there":** the row and Back to event hide after 8 s
  without activity and come back on any key, pointer or touch (`docs/TOURNAMENT.md`, TV polish).
  **TV polish 2 (TQ1–TQ3, Dec 2026):** the controls are now one compact glass pill (the TV's only
  glass) in the place of the header's second line, the live line, which comes back when they hide;
  an admin's "‹ Back" is the pill's first item. The controls never cover a court card, the Later row
  or the Now calling marker. The footer holds the "Later" ticker (`docs/TOURNAMENT.md`, TV polish 2).
- Court grids: 1 court fills a 1×1 grid and 2 courts a 2×1 grid. Larger events use the grids in §6.
- Team names on court cards (TV and phone board) hide the words every team shares at the start,
  e.g. "Barangay" ("Barangay San Nicolas" → "San Nicolas"; `public-board/names.ts`). Full names
  stay in Standings, the bracket and the accessible names. A name may take 2 lines and shrinks one
  step before an ellipsis.
- A called ("Starting soon") court shows one "vs" between the two names.

**v22-10 clean-up**

- Deleted the untracked `docs/design/tournament-polish/` and `docs/qa/tournament-ui-polish/`.
- Removed dead tokens, icons, helpers and i18n keys, and Space Grotesk weight 500 (the wordmark
  uses 600 only). The list is in the v22-10 report.
- `/design-system` shows every shared component as built: the type roles and display sizes (Caption in
  the tab bars), chrome, the event and session tab bars, `EventIcon`, toolbar circles,
  `SwipeRow`, `SyncChip`, `FormFooter` with `SaveButton`, `SavedToast`, `CopyButton`,
  `PhoneInput` and `FileField`.

---

## Para kay Kenji

**Ano ang sinasabi ng proposal, sa simpleng salita.**

- Ang buong app (open play at tournaments, phone at web) ay lilipat sa v22.
  - Mas malaking text: 17 ang body, 34 ang title.
  - System font: SF Pro sa iPhone, Inter sa iba.
  - Salamin (glass) lang sa mga lumulutang na kontrol.
  - Iisang itsura ng listahan, button at sheet.
- Bawat event ay may limang tab: Overview, Courts, Arrivals, Standings, Setup.
- Dalawang bagay ang kailangan ng database:
  - pagbura ng draft at pag-archive ng tournament;
  - sariling language at theme ng bawat public board.

  Nakasulat na ang SQL sa `docs/design/v22-apple/sql/` at na-test sa local database, pero naka-rollback lahat, kaya walang nabago.
- Hinati ang build sa 10 maliliit na batch. Pundasyon muna, para bawat isa ay puwedeng i-release nang mag-isa.

**Unang basahin:**

1. **§8, mga desisyon (UD-1 hanggang UD-16)**. Lalo na:
   - UD-1: saan na ang Members kung wala nang tab bar sa Home;
   - UD-5: bakit mas makapal ang glass kaysa sa spec;
   - UD-6: ano ang ibig sabihin ng Archive.
2. **§2, type scale**: ang listahan ng mga screen na puwedeng sumikip sa 17 px, at paano natin iche-check.
3. **§5 at ang dalawang SQL file**: lalo na ang trigger na ginagawang read-only ang archived na tournament.

**Isang concept: design tokens.**

Ang token ay isang pangalan para sa isang desisyon sa disenyo. Halimbawa, ang `text-body` ay "ang laki ng normal na text", at ang `--background-color-surface` ay "kulay ng card". Hindi nagsusulat ang mga screen ng "15px" o "#ffffff". Ang sinusulat nila ay ang pangalan (`text-body`, `bg-surface`).

Kaya kapag binago natin ang value ng token sa iisang lugar, `src/app/globals.css`, halimbawa ang `--text-body` mula 15 papuntang 17, lahat ng screen na gumagamit ng `text-body` ay sabay-sabay na lalaki. Hindi na kailangang galawin ang daan-daang file.

Ganito rin gumagana ang dark mode. Iisa ang pangalan ng token, pero iba ang value sa ilalim ng `[data-theme="dark"]`. Kaya kapag dark mode, nagbabago ang lahat ng kulay nang sabay.

Kaya rin may guard test sa plano. Kapag may sumulat ng `text-[16px]` o ng lumang pangalan, babagsak ang test. Walang screen na lalabas sa iisang scale.
