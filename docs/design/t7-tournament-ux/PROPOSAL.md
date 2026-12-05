# T7 proposal: tournament navigation, UI/UX, and app-wide polish

Dec 4, 2026 · **approved by Kenji Dec 4, 2026 with changes (see [Kenji's answers](#kenjis-answers-dec-4-2026))** · based on [AUDIT.md](AUDIT.md) and [REFERENCE-polish.md](REFERENCE-polish.md)

Prototype: [prototype.html](prototype.html) (open in a browser; one file, no network).

## In short

- **One tournament home** that always shows the stage (Teams → Draw → Pool play → Knockout →
  Results) and one "Next" card with the one main button for that stage.
- **The live desk becomes four tabs**, as in open play: **Courts · Arrivals · Standings · Setup**.
  Courts is the default and the place to call matches; settings, scorer accounts and the score log
  move to Setup.
- **A real scorer screen**: one court, two big score buttons that show the score, Undo, a clear
  sync chip, and it works in landscape.
- **Confirming the knockout becomes 3 short steps** (Rules → Seeds → Review), with the reason
  field and the impact on the same screen as the Confirm button.
- **Shared patterns first (A–D)**, built once in `src/components/ui/` and used by open play and
  tournament screens alike: calm skeletons, a sticky top bar, save feedback near the button, and
  Philippine mobile numbers in any common format.
- **UI and routing only**, except one optional migration to show scorer emails instead of IDs
  (PD-9). Every tournament rule, RPC, saved record and old URL keeps working.

## Checking the reference against the audit

| Reference item | Audit says | Proposal |
| --- | --- | --- |
| T1 Tournament home with stage and next action | **Confirmed** (T7-01): the home looks the same from draw to champion | As proposed. Stage is worked out from saved data; no new status column. The roster moves to a Teams screen |
| T2 Desk tabs Courts · Arrivals · Standings · Setup | **Confirmed** (T7-02/03): 27–55 screens, jump links broken | As proposed, as real routes so Back, reload and links work |
| T3 Courts: one card per court, Call on a free court | **Confirmed, and worse than expected** (T7-04): the court for Call is picked in the scorer form | As proposed, plus the court is fixed by the card you tap. "Choose another match" opens a list |
| T4 Arrivals: search, toggle, "28 of 32 here", Undo | Confirmed (QA-01 overflow lives here) | As proposed, grouped by pool, names wrap |
| T5 Scorer: one court, big +1, Undo, auto next game, landscape | Confirmed (T7-18/19) | **Changed:** no automatic next game. "Start game 2" becomes the main button so a stray tap can't skip a game (PD-7) |
| T6 One sync status | Confirmed (T7-15/16) | As proposed, plus "Sending" and showing not-yet-sent points (PD-6) |
| T7 Standings by pool, clear qualifier step, visual bracket, Exceptions entry | Confirmed (T7-09/14) | As proposed, with the 3-step knockout flow |
| T8 Public tabs Courts · Pools · Bracket, TV auto-rotate | Confirmed (T7-21/23) | As proposed. Up next and latest results fold into Courts. TV shows 4 courts a page and a QR |
| C1 Copy fixes | Confirmed, plus more (see AUDIT) | As proposed, EN and TL together |
| A–D | Confirmed (A-1, B-1, C-1/2/3, D-1) | As proposed, details below |
| E More sheet | Not needed for the event | On hold, out of T7 (Kenji, Dec 4) |

## Screen flow

```mermaid
flowchart TD
  L[Tournaments<br/>list with stage chips] --> H[Tournament home<br/>stage · Next card · rows]
  H --> TM[Teams<br/>add · paste · upload]
  H --> DR[Draw<br/>preview → confirm]
  H --> DESK
  H --> PB[Public board<br/>publish · QR · TV]
  subgraph DESK[Live desk · tab bar / sidebar]
    C[Courts] --- A[Arrivals] --- S[Standings] --- SU[Setup]
  end
  C --> MS[Choose another match<br/>sheet]
  C --> MD[Match<br/>score · fix result · cancel call]
  S --> KO[Confirm knockout<br/>1 Rules → 2 Seeds → 3 Review]
  S --> EX[Withdrawal, retirement,<br/>forfeit · tie order]
  SU --> SR[Scoring rules] & SC[Scorers] & ED[Event details] & LOG[Score log]
  SU --> PB
  SL[Scorer: my tournaments] --> SS[Scorer screen<br/>one court]
  PB -.link / QR.-> PUB[Public phone board<br/>Courts · Pools · Bracket]
  PB -.HDMI.-> TV[TV display<br/>auto-rotate · QR]
```

Every screen has a Back link naming its parent in a sticky top bar (pattern B): tabs and the
Teams, Draw and Public board screens go "‹ Kapatid Cup" (the tournament home); the home goes
"‹ Tournaments"; sub-pages go to their tab ("‹ Setup", "‹ Standings").

### Routes

All existing URLs keep working; old ones redirect.

| Screen | Route | Notes |
| --- | --- | --- |
| Tournaments | `/admin/tournaments` | List rows with a stage chip; "+ New" opens a sheet |
| Tournament home | `/admin/tournaments/[id]` | Stage, Next card, rows. No roster |
| Teams | `/admin/tournaments/[id]/teams` | Draft: add, paste, upload. After the draw: read-only, by pool |
| Draw | `/admin/tournaments/[id]/draw` | Unchanged route; sticky "Review and confirm draw" |
| Desk › Courts | `/admin/tournaments/[id]/desk` | Default tab (same URL as today) |
| Desk › Arrivals | `/admin/tournaments/[id]/desk/arrivals` | |
| Desk › Standings | `/admin/tournaments/[id]/standings` | `/advancement` redirects here, keeping `?match=` |
| Confirm knockout | `/admin/tournaments/[id]/standings/knockout` | Steps 1–3 as `?step=` |
| Exceptions | `/admin/tournaments/[id]/standings/exceptions` | Withdrawal, retirement, forfeit, director tie order |
| Match | `/admin/tournaments/[id]/matches/[match]` | Score, history, Fix result (the T3/T4 correction), Cancel call |
| Desk › Setup | `/admin/tournaments/[id]/setup` | Rows: Scoring rules, Rest, Courts, Scorers, Public board, Event details, Score log |
| Public board admin | `/admin/tournaments/[id]/board` | Unchanged route |
| Scorer | `/tournaments`, `/tournaments/[id]` | Unchanged routes; new screen |
| Public | `/t/[code]`, `/t/[code]/tv` | Unchanged routes and data endpoint |

## The screens

### 1. Preparing the tournament

**Tournaments list.** Rows: name, date, stage chip (Draft, Draw, Pool play, Knockout, Done).
"+ New" (top right) opens a sheet with name, date and courts. Scorers see their own list at
`/tournaments` with their court ("Kapatid Cup · Court 2").

**Tournament home** (prototype screen 1). Top to bottom:

1. Sticky top bar: "‹ Tournaments", and the event name once the title scrolls away.
2. Title and one line: date · 4 courts · 32 teams.
3. **Stage stepper:** Teams → Draw → Pool play → Knockout → Results. Done steps get a check,
   the current one is ink, later ones muted; each has its word (never color alone).
4. **Next card**, one main button, worked out from saved data (no DB change):

| Saved state | Next card | Main button |
| --- | --- | --- |
| Draft, fewer than 4 teams | "Add at least 4 teams to draw pools." | Add teams |
| Draft, 4+ teams | "32 teams ready." | Preview the draw |
| Drawn, scoring not confirmed | "Set the scoring rules before the first match." | Set scoring rules |
| Drawn, scoring confirmed, pool matches left | "Pool play · 20 of 48 done · 2 on court" | Open desk |
| Pool play done, knockout not confirmed | "Pool play is done. Check qualifiers and confirm the knockout." | Confirm knockout |
| Knockout running | "Knockout · Quarterfinals · 2 on court" | Open desk |
| Final finished | "Champion: Brgy. Burgos" | Open public board |
| Director review pending (T4 flags) | "A result change needs your review." | Review (opens Standings) |

5. **Rows** (secondary, each with its status on the right): Teams (32 teams · Locked),
   Draw (8 pools), Desk (Courts, Arrivals, Standings, Setup), Public board (Published / Not
   published). Before the draw only Teams, Draw and Event details show.

**Teams** (draft). The list, then one "Add teams" button opening a sheet with three labeled
choices: **Type a team**, **Paste a list**, **Upload a file**. The paste and upload previews start
with a summary ("32 teams · 64 players · 0 problems") and show each team as **one line**; only
rows with a problem or a duplicate open as fields (others have Edit). "Save 32 teams" sits in
the sticky footer. Same validation and the same import RPC; only the layout changes.

**Draw.** Same editor; "Review and confirm draw" moves to the sticky footer; after confirming, it
returns to the tournament home, which now shows "Set scoring rules".

### 2. Running the live desk

Tab bar on phones and tablets (floating pill, like open play): **Courts · Arrivals · Standings
· Setup**. On desktop the sidebar shows an event block (name, stage chip, the four tabs and
Public board), like the session block in open play. Each tab's sticky top bar has "‹ Kapatid Cup"
and the **sync chip** at the right.

**Courts** (default; prototype screen 2). One card per court, in court order:

| Court state | Card shows | Actions |
| --- | --- | --- |
| **Free** | "Up next: Brgy. Luna vs Brgy. Rizal · Pool C · Round 2" | **Call to Court 4** (lime, the row action); "Choose another match" (text button → sheet) |
| Free, nothing callable | Why, by name: "Waiting for Brgy. Narra to arrive" / "Brgy. Luna rests 4 more min" | Choose another match |
| **Called** | Teams, "Called 2 min ago", scorer | Read aloud · Start · ⋯ (Cancel call) |
| **Playing** | Teams with big score, "Game 2 of 3 · games 1–0", "Scorer: ana@example.com" | Score (opens the scorer screen for this court) · ⋯ (Match) |

Below the cards: **Waiting to play** (next 5 matches with their reason, "See all 28"), and
**Latest results** (last 5, "See all" → Standings). Each free court suggests a different match,
never one sharing a team with another suggestion. The database still re-checks arrival, rest and
use on Call, so nothing about eligibility changes. "Choose another match" lists every scheduled
match: callable ones first with "Call to Court 4", the others greyed with their reason by name.

**Arrivals.** Search, "28 of 32 here", filter chips **All · Not here · Here**, grouped by pool
(A–H). Each row: team name (wraps, fixing QA-01), players, a Toggle labeled "Here". A team that
is on court shows a "Playing" chip and a disabled toggle with the reason. After each change: a
toast "Brgy. Luna marked here · Undo".

**Standings** (prototype mentions it as a tab). Pool chips A–H; a compact table per pool: rank,
team, W–L, ±, and a "Qualifies" chip on the top 2 (words, not color). Tap a team for the
tiebreak detail (today's "Ranking criteria and values"). A stage card on top says what's next:
"Pool play · 30 of 48 done", or "Pool play is done · **Confirm knockout**". Once the bracket
exists, a **Bracket** view: rounds side by side, scrolling sideways on phones, each match a small
card with scores. A quiet row at the bottom: "Withdrawal, retirement or forfeit".

**Confirm knockout** (3 steps, one screen each, progress "Step 1 of 3"):

1. **Rules.** A summary of the preset and anything changed ("USA Pickleball 2026 round-robin
   subset · no changes"). "Change rules" opens today's full form. The reason field and **Confirm
   rules** sit at the bottom, and the impact preview appears right above them, not 8,000 px down.
2. **Seeds.** Qualifiers with seeds and the suggested Round of 16 (already filled). Swap by
   tapping two slots. **Review bracket**.
3. **Review.** Before → after (standings, qualifiers, bracket), the acknowledgment checkbox, the
   reason, **Confirm knockout**. Then a toast, and the home's stage moves to Knockout.

The same "preview → review → confirm" screen serves exceptions, tie orders and result fixes, so
the T4 safety rules (preview fingerprint, explicit acknowledgment, stale check, reason) don't
change. Only where things appear changes.

**Setup.** Rows showing the current value, each opening a short form with a sticky Save
(pattern C):

| Row | Value shown | Form |
| --- | --- | --- |
| Scoring rules | "Best of 3 to 11 · win by 2 · side-out · Confirmed" | Presets + Custom (PD-4); "Organizers confirmed these rules" |
| Rest between matches | "10 min" | 0 · 5 · 10 · 15 min · Other (PD-3); still saved in seconds |
| Courts | "4" | |
| Scorers | "2 of 4 courts" | One row per court: email (or Assign), Change, Remove |
| Public board | "Published" | Opens the board page |
| Event details | name, date | |
| Score log | "Latest 100 changes" | Today's audit list |
| Rules still to decide | (the "No-show, withdrawal…" notice) | Moves here from the desk top |

**Match** (from a court's ⋯ or any result). Score by game, who scored, history for this match,
**Fix result** (number steppers per game instead of a "11, 8" text area; reason; preview →
confirm through T4 when the bracket exists), **Cancel call** before play.

### 3. Operating the scorer screen

Prototype screen 3. `/tournaments/[id]` opens straight on the scorer's court (a court switcher
appears only if they have more than one).

- **Top bar:** "‹ My tournaments", "Court 2", sync chip.
- **Header line:** "Pool C · Round 2 · Game 2 of 3 · Games 1–0".
- **Two big score buttons**, one per team, filling the width: team name, the current game's
  score in display size, "Tap to add a point". Accessible name: "Add a point for Brgy. Malinis,
  now 7".
- **Undo last point** (this device's last tap) and "Fix score" (shows the per-team −1 controls).
- **Game won:** a banner "Game 2 to Brgy. Malinis, 11–7" and the main button **Start game 3**.
- **Match won:** a summary sheet (games, winner) with **Send final result**, replacing the browser
  `confirm()`.
- **Nothing on court:** "Waiting for the desk to call the next match on Court 2" and the
  suggested next pairing.
- **Landscape:** the two score buttons side by side at full height; header in one line.
- Desk-only features leave this screen: Read aloud, Finished list, rules sentence.

### 4. Viewing the public phone board and TV

- **Phone:** title, a small status ("● Live · updated 7:45 PM"; tap for details and Check now),
  EN | TL and the theme button. Segmented tabs **Courts · Pools · Bracket**.
  - **Courts:** each active court as a card with the drawn pickleball court (`MiniCourt`) carrying
    the two team names, the big score, "Game 2 · games 1–0". Then **Up next** (called and
    suggested, as today) and **Latest results**.
  - **Pools:** pool chips A–H, compact table, "Qualifies" chips.
  - **Bracket:** rounds side by side with sideways scroll, round names ("Quarterfinals"), champion
    banner.
  - The "Updates delayed" state stays prominent, as today.
- **TV:** no controls on screen (they appear on mouse move). 4 courts a page at 1080p, Pools
  2–4 at a time, Bracket fitted to the screen. **Auto-rotate on by default**: Courts 20 s, then
  Pools and Bracket 10 s each, pausing on focus and with reduced motion (PD-12, as approved). A QR and the short link
  in a corner.
- **Admin board page:** publish switch, player-name opt-in (unchanged rules), then a big QR,
  **Copy link**, **Open phone board**, **Open TV display**, and a small live preview.

### Tablet and desktop

| Width | Layout |
| --- | --- |
| Phone < 640 | As above; nothing about open-play phones changes |
| Tablet 640–1023 | Same tabs in a 720 px column; Courts in 2 columns; scorer buttons stay full width |
| Desktop ≥ 1024 | Sidebar event block replaces the tab bar. Courts: court cards in a 2–3 column grid with "Waiting to play" and "Latest results" in a right column. Standings: pools in a grid, bracket fully visible. Setup forms use the `readable` width |

## Shared patterns A–D (built once, used everywhere)

### A. Loading skeletons (approves the proposed D40 (a))

- **Rule:** the skeleton is the screen's permanent chrome (top bar, static title, tab bar, buttons
  that are always there) plus a neutral list. Never draw something that might not exist: the dark
  live card, notices, empty states, chips.
- **Delay:** skeleton blocks appear after **300 ms** (today 150 ms), in `globals.css`, for both
  normal and reduced motion. A fast load goes straight to content.
- **Home:** title, New session and Repeat last, and three neutral rows. No dark card.
- **Every skeleton** in `src/components/skeletons/`, the session screens and the tournament screens
  is checked against the rule; the tournament screens get real per-screen skeletons instead of
  the shared form-fields one.
- Refetches keep current content, as today.

### B. Sticky top bar

- `PageShell`'s `top` row becomes a sticky bar: `position: sticky; top: 0`, page background,
  padding from `env(safe-area-inset-top)`, so every page gets it.
- Left: Back (`BackLink`). Right: the page's actions. Center: a **small title** that appears
  once the large title has scrolled out of view (watched with an `IntersectionObserver`; a short
  fade, none with reduced motion). The large `h1` stays the page heading; the small title is
  `aria-hidden`.
- A hairline under the bar **only after scrolling** (the same observer).
- `scroll-padding-top` equals the bar height, so focused fields and jump targets are never hidden
  behind it (WCAG 2.4.11).
- Pages with a tab bar keep it at the bottom; desktop keeps the sidebar.

### C. Save feedback

- **SaveButton** (`src/components/ui/`): Save → "Saving…" (disabled only while the request runs) →
  **"Saved ✓"** for 2 s → Save.
- **Toast:** the existing `FloatingToast` with "Saved" for 3 s, `aria-live="polite"`, no focus
  change, above the sticky footer or tab bar.
- **Field errors** next to the field (`Input` already does this), then scroll to and focus the
  first one (`useFocusFirstError`, already used by New session and Check-in).
- **Network, conflict and other errors** right above the Save button (`role="alert"`), not at the
  top of the page. Conflicts offer "Reload" there.
- **Sticky Save** (`PageShell`'s existing sticky `footer`) on long forms: Club details (which also
  holds Payment, since Settings › Payments redirects there), member new and edit, and the
  tournament forms (Scoring rules, Scorers, Event details, Public board, Teams import).
- **Save stays enabled.** Validation runs on press and shows what's missing; a required checkbox
  (e.g. the player-name consent) gets its error next to it.
- One-tap desk actions (Mark here, Call, Start) don't use Save: the change shows in place, plus a
  toast with Undo where it can be undone (arrivals).

### D. Philippine mobile numbers

- One parser, `src/lib/phone/ph-mobile.ts`, used by the form (as you type) and by the Server
  Action (on save):
  - Accepts `0917 123 4567`, `+63 917 123 4567`, `639171234567`, `9171234567`, with spaces,
    dashes, dots or brackets.
  - Saves all of them as **`09171234567`**. The stored format and the `^09[0-9]{9}$` constraint
    stay the same.
  - Errors: too short or too long → "Enter 11 digits, like 0917 123 4567. +63 works too." A number
    that isn't a mobile (e.g. `02 8123 4567`) → "That looks like a landline. Use a mobile number
    that starts with 09." No network-prefix checks.
- **PhoneInput**: `type="tel"`, `inputMode="tel"` (the keypad with +), spaces as you type
  (`0917 123 4567`, or `+63 917 123 4567` when typed with +63).
- **Where:** the account number in Club details › Payment when the method is GCash or Maya (the
  app's only phone number; players and members have none, D12/NF12). Bank and Other keep the
  4–30-digit rule.

### E. More sheet (on hold, out of T7)

D37 is approved and Phase 15 is "ready". It isn't needed for the event, so it is the last,
optional step: rows with current values, drill-ins, End session apart at the bottom, as D37
describes. No rule changes.

## Common tasks, before and after

| Task | Before (measured) | After |
| --- | --- | --- |
| **1. Find a tournament and import teams** | Admin → Tournaments (create form above the list) → event → scroll past Add and Upload to Paste → paste → Preview roster → 13.6 screens of fields → Save import at the bottom | Tournaments (stage chips) → event → Next: **Add teams** → Paste a list → "32 teams · 0 problems", one line each → **Save 32 teams** (sticky) |
| **2. Preview and confirm the draw** | Home: tap "Pool draw" among 4 equal buttons → set pools → Random preview → scroll 5 screens → Review and confirm → confirm; you stay on the draw page | Home Next: **Preview the draw** → set pools → Random preview → **Review and confirm draw** (sticky) → confirm → back on home, Next: Set scoring rules |
| **3. Check arrivals and call a match** | Desk opens on settings → scroll 1.5 screens → find the team among 32 → Mark arrived. To call onto Court 3: scroll 4.1 screens to Court scorers, pick Court 3 there, scroll to Scheduled (6.5 screens), find an eligible row, Call | **Arrivals** tab → search or "Not here" → toggle. **Courts** tab → Court 3 card already shows the next match → **Call to Court 3** → Read aloud |
| **4. Assign a scorer and record points** | Scroll to Court scorers → pick court → type email → Assign → the list shows a UUID. Scorer opens link → scrolls to the court card → taps "+1" under small score text | Setup › Scorers → Court 2 → email → Save → "Court 2 · ana@example.com" (PD-9); also "Scorer: none · Assign" on the court card. Scorer opens My tournaments → lands on Court 2 → taps the team's big score button |
| **5. Find standings and confirm the knockout** | Desk → "Standings and knockout" (11 screens): type a reason at the top → Preview rule confirmation → scroll ~8,000 px → tick → Confirm → scroll to qualifiers → Suggest → Preview bracket → scroll again → tick → Confirm (10 taps, results always off-screen) | **Standings** tab (pool chips) → stage card **Confirm knockout** → Step 1 Confirm rules → Step 2 Review bracket (pre-filled) → Step 3 tick + reason + **Confirm knockout**: every result appears where you tapped |
| **6. Open and manage the public board** | Home → Public tournament board → checkbox → Save publication settings → URL text, buttons, QR | Home row "Public board · Not published" → **Publish** switch → big QR, Copy link, Open phone board, Open TV display, preview |
| **Open play: save Club details** | Save → button goes back to "Save"; "Saved." is 933 px above, out of view | Save → **"Saved ✓"** on the button + "Saved" toast |
| **Open play: number with +63** | `+63 917 123 4567` → "Use 11 digits starting with 09" | Accepted, shown as you type, saved as `09171234567` |
| **Open play: Back from the bottom of a long page** | Scroll back to the top | Back is always in the sticky top bar |

## Product decisions for Kenji

Each one changes behavior or wording that people will notice. My recommendation is first.

| # | Decision | Recommendation |
| --- | --- | --- |
| PD-1 | Desk tabs: **Courts · Arrivals · Standings · Setup**, with Scorers in Setup and the scorer's name on each court card | Yes |
| PD-2 | Calling: each free court suggests one match (different matches on different courts), with "Choose another match"; or always pick from a list | Suggest per court, as in the reference |
| PD-3 | Rest shown in minutes with presets **0 · 5 · 10 · 15 · Other** (still saved in seconds) | Yes |
| PD-4 | Scoring presets: **Best of 3 to 11 (win by 2)**, **1 game to 11**, **1 game to 15**, **1 game to 21**, **Custom**; rally/side-out under "More options". "Organizers confirmed" stays required | Yes |
| PD-5 | Scorer: one tap = +1, **Undo last point** (this device), "Fix score" for −1 per team. No serve tracking | Yes |
| PD-6 | Offline points: show them on the score right away, marked "Not sent yet" with the "Offline · 2 waiting" chip; or keep showing only saved scores (today, T3) | Show them, marked. Conflicts still stop and ask, as today |
| PD-7 | Next game: automatic (reference) or a big **Start game 3** after a game is won | Big button, no automatic move: an accidental extra tap can't start a game |
| PD-8 | Final result: a summary sheet **Send final result** instead of the browser confirm; desk renames "Finalize match and release court" to "Send final result" | Yes |
| PD-9 | **Show scorer emails (QA-02). Needs one small migration**: today the desk state returns only the scorer's user ID. A new migration (timestamp after `20261209120000`) would redefine the latest `tournament_desk_state` (T4 version) so its assignments include `email` **only when the caller is a platform admin** (today a scorer receives only their own assignment, without email, and that stays), with pgTAP tests for both roles. Alternative without DB: remember the email typed on this device, which breaks on another phone or after a reload elsewhere | Do the migration; I'll show you the SQL before anything else |
| PD-10 | Pools named **A–H everywhere** (display only; the database keeps numbers) | Yes |
| PD-11 | Knockout confirmation as 3 steps (Rules → Seeds → Review) with the reason next to Confirm. The reason stays required (it's the audit record) | Yes |
| PD-12 | TV: **auto-rotate on by default** (Courts 20 s → Pools 10 s → Bracket 10 s) with a QR corner; or one view chosen by the desk | Auto-rotate on, with Pause |
| PD-13 | Public status simplified to "● Live · updated 7:45 PM"; details and "Check now" behind a tap | Yes |
| PD-14 | The "No-show, withdrawal… need an organizer decision" notice moves from the desk top to Setup › Rules still to decide | Yes |
| PD-15 | Save buttons stay enabled and validate on press (pattern C), including roster import and the player-name consent | Yes |
| PD-16 | One word, **team**, in all tournament copy (no "entry"/"fixture"); "match" for a contest, "game" inside it | Yes |
| PD-17 | Phone numbers: reject landlines with their own message; no network-prefix check | Yes |
| PD-18 | Pattern A is the proposed **D40 (a)**: approve D40 (a) now; D41 (optional GCash reference) stays out of scope | Yes |
| PD-19 | Record the approved T7 decisions as **D46** (D45, tournament scorers per court, is already in the Claude Docs spec; `docs/SPEC.md` is a stale export) | Draft row below; Kenji adds it to the Claude Docs spec and re-exports |
| PD-20 | Stage is **derived** from saved data (no new status column); "Results" means the final has a winner | Yes |

### Kenji's answers (Dec 4, 2026)

- **D46, not D45.** D45 (tournament scorers per court) already exists in the Claude Docs spec;
  `docs/SPEC.md` is a stale export and is not edited here. The draft row is below.
- **PD-9 approved.** Before it goes into the build, Kenji sees the SQL: a new migration after
  `20261209120000`; `email` only when `private.is_platform_admin()`; `search_path = ''`;
  schema-qualified `auth.users`; grants unchanged (if the return type changes, drop and re-grant
  explicitly); pgTAP for admin (sees emails), scorer (own assignment only, no email) and anon
  (denied).
- **PD-6 approved, stricter:** points not yet sent must **look** different, not only carry a label
  (the number is drawn in an outline style with a dashed border on the button, plus the "N not
  sent yet" words). If a conflict drops them, the scorer screen says so in plain words, e.g.
  "2 points from this phone weren't saved because the desk changed the score. The score shown is
  the saved one. Check it and add the points again if they're missing."
- **PD-3 / PD-4 approved** as presets plus Custom; the real Kapatid Cup rules are not waited for.
- **PD-12 approved**, with Courts staying longer than Pools and Bracket (20 s vs 10 s).
- **Everything else** (PD-1, 2, 5, 7, 8, 10, 11, 13–18, 20) approved as recommended.
- **Step 15 (More sheet) is out of T7**, on hold.

### Draft D46 row (for the Claude Docs spec)

The row below records PD-1 to PD-20 as approved on Dec 4, 2026 (PD-19 is this row). Each decision
carries its PD number so it can be checked against the table above.

| ID | Decision | Status | Notes |
| --- | --- | --- | --- |
| D46 | Tournament navigation and app-wide polish (T7) | Approved (Dec 4, 2026; built in T7 batches A–D) | **Home and stage.** The tournament home shows the stage, derived from saved data with no new status column (Teams → Draw → Pool play → Knockout → Results; Results once the final has a winner) (PD-20), and one Next card with that stage's main button. **Desk.** Four tabs as routes: Courts · Arrivals · Standings · Setup; Courts is the default; scorers, settings and the score log live in Setup; each court card names its scorer (PD-1). Platform admins see each scorer's email; a scorer still sees only their own assignment, without an email (migration 20261210120000_tournament_scorer_emails) (PD-9). Each free court suggests its next match, different matches on different courts, with "Choose another match" (PD-2). Rest in minutes with presets 0 · 5 · 10 · 15 · Other, still saved in seconds (PD-3). Scoring presets Best of 3 to 11 (win by 2), 1 game to 11, 15 or 21, and Custom; rally or side-out under More options; "Organizers confirmed" still required (PD-4). The "No-show, withdrawal, retirement… need an organizer decision" notice moves from the top of the desk to Setup › Rules still to decide (PD-14). **Scorer.** One court; one tap = +1; Undo last point (this device); Fix score for −1 per team; no serve tracking (PD-5). Points not yet sent show on the score right away, drawn differently (not only labelled) and counted ("Offline · 2 waiting"); if a conflict drops them, the screen says so in plain words (PD-6). After a game, a big "Start game N", never an automatic move (PD-7). The last game opens a "Send final result" summary instead of the browser's confirm; the desk's "Finalize match and release court" becomes "Send final result" (PD-8). **Standings and knockout.** Confirming the knockout is 3 steps, Rules → Seeds → Review, with the reason (still required, it is the audit record) next to Confirm (PD-11). Pools are named A–H everywhere; the database keeps numbers (PD-10). **Public board and TV.** Courts · Pools · Bracket; the status reads "● Live · updated 7:45 PM", with details and Check now behind a tap (PD-13). The TV auto-rotates by default, Courts 20 s, Pools 10 s, Bracket 10 s, with Pause and a QR corner (PD-12). **Words.** Tournament copy says team, match (a contest) and game (inside a match), never entry or fixture (PD-16). **App-wide patterns.** Skeletons draw only what is always on the screen and appear after about 300 ms (D40 (a), PD-18); a sticky top bar with Back, actions and a small title; save feedback at the button ("Saved ✓", a toast, errors by the field or above Save, sticky Save on long forms), with Save disabled only while saving, including roster import and the player-name consent (PD-15); Philippine mobile numbers accepted as 0917…, +63 917…, 63 917… or 917… and stored as 09XXXXXXXXX, with the database rule unchanged, landlines rejected with their own message and no network-prefix check (PD-17). D41 (optional GCash reference) and the More sheet (D37) are not part of T7 |

## Order of implementation

Small steps; each ends with lint, typecheck and unit tests passing, and its e2e updated. Shared
patterns first, then the tournament screens. Nothing here starts before you approve.

| Step | What | Size |
| --- | --- | --- |
| 1 | **A** Skeleton rule: 300 ms delay, Home without the live card, check every skeleton; update `e2e/skeleton.spec.ts` | S |
| 2 | **B** Sticky top bar in `PageShell` (+ small title, hairline, scroll padding); unit test + responsive e2e | M |
| 3 | **C** `SaveButton`, save toast, form error above Save, sticky footer; Club details and member new/edit; "Saved ✓" e2e | M |
| 4 | **D** `ph-mobile` parser + `PhoneInput`; Club details account number; unit tests for the 4 formats, landline, length; e2e with `+63` | S |
| 5 | Copy and small fixes: EN+TL copy (C1, PD-16), Pool A–H, Back labels, jump-link bug (T7-03), QA-03, QA-04, ₱300 | S |
| 6 | Stage model (pure function + tests) and the **tournament home**; Teams screen split from home | M |
| 7 | Desk shell: tab routes, desktop sidebar event block, sync chip component (desk and scorer) | M |
| 8 | **Setup** tab and its forms (scoring presets, rest minutes, courts, scorers, details, score log) with pattern C. **PD-9 migration here, after you see the SQL** | M |
| 9 | **Courts** tab: court cards, Call to Court N, Choose another match sheet, reasons by name, Match screen with Fix result steppers | L |
| 10 | **Arrivals** tab (search, filter, toggles, Undo toast, wrapping names: QA-01) | S |
| 11 | **Scorer screen** (portrait + landscape, Undo, game/match banners, Send final result sheet, pending display) | M |
| 12 | **Standings** tab, 3-step knockout flow, bracket view, Exceptions screen; `/advancement` redirect | L |
| 13 | Teams import layout (one-line rows, problems expanded, sticky Save), **upload any organizer's list** and the Teams form fixes; see [Step 13 decision](#step-13-decision-kenji-dec-5-2026) | M |
| 14 | **Public board, TV and board admin page** | M |
| 15 | ~~E: More sheet~~ **On hold, out of T7** (Kenji, Dec 4) | — |
| 16 | Full checks (lint, typecheck, test, build, test:e2e, test:db), the six teammate tasks on phone and desktop, update `docs/TOURNAMENT.md`, report | — |

**Batches (Kenji, Dec 4).** Four reviewable batches. Each stops with a "Para kay Kenji" report so
Kenji can commit, open a PR and merge before the next one starts:

| Batch | Steps | Notes |
| --- | --- | --- |
| A | 1–4 | Patterns A–D |
| B | 5–8 | PD-9 migration in step 8, only after Kenji approves the SQL |
| C | 9–12 | Courts, Arrivals, Scorer, Standings |
| D | 13–14 | Teams import, public board and TV; step 16's full checks close each batch |

Existing e2e tests that use today's labels and section names (tournament desk, advancement,
public board, rehearsal) are updated in the same step that changes the screen; their assertions
about rules and results stay as they are.

### Step 13 decision (Kenji, Dec 5, 2026)

Recorded during Batch C; **built in Batch D (step 13)**, not before.

- **Upload is the main way to add teams**, and it must work with **any organizer's existing list**,
  not only our format.
- **Detect the layout** of the uploaded sheet: one team per row, or one player per row grouped by a
  team column.
- **Show the detected column mapping** (which column is the team, which are players) and let the
  organizer change it **before** the preview.
- **Remove the Excel/CSV template downloads.** Instead, one help line on how a list can be laid out.
  **Paste stays.** Typing a team by hand moves behind **"Add one team"**.
- **Real master lists Kenji collects are test fixtures only** (with fake names), never the spec.

From Kenji's testing of the Teams page (fix in step 13; not a one-line change, so not done in
Batch C):

- The empty "Add team" form shows field errors before any Save attempt.
- "Save team" looks disabled until the fields are valid.
- Both break pattern C / PD-15: errors appear only after pressing Save, and Save stays enabled
  (disabled only while saving).

## Accessibility and quality checks for every step

From the ui-ux-pro-max rules and checklist, plus CLAUDE.md:

- Tab bars are `nav` with `aria-current`; the sync chip and toasts are `aria-live="polite"` and
  never take focus; errors use `role="alert"` next to their control.
- Status words everywhere (Free, Called, Playing, Here, Not here, Qualifies, Saved, Sending,
  Offline, Conflict), never color alone; icons `aria-hidden` beside words.
- Touch targets ≥ 44 px; one main button per screen; score buttons ≥ 120 px tall in portrait.
- Sticky bars never cover the focused control; safe areas on top bar, footer and tab bar.
- Long names wrap (`overflow-wrap: anywhere`) and buttons wrap at 320 px; no horizontal scroll.
- 320 px, 390 px, landscape, tablet, desktop; English and Taglish; light and dark; reduced motion.
- Tokens only (no new colors or sizes); `bg-hero` for dark-on-purpose surfaces; QR on `bg-qr`.
