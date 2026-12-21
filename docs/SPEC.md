<!-- Exported from the Pilaball Build Spec (Claude Docs) on 2026-12-01. The Claude Docs copy is the working copy; re-export and replace this file when the spec changes. -->

# Pickleball Open Play Queue — Build Spec v0.1

> **This file is an export.** The source of truth is the Build Spec in Claude Docs ("Pickleball
> Open Play Queue — Build Spec v0.1"). Change the spec there, then re-export and replace this file.
> The export is from 2026-12-01. Since then only the D48 row (added by hand in v22-10, mirroring the
> Claude Docs row plus the as-built notes) has been copied in; D45–D47 are not in this copy yet.

Nov 23, 2026 · @Kenji

## Document control

v0.4 is a draft. Approved decisions are listed in Product decisions.

| Version | Date | Change |
| --- | --- | --- |
| 0.4 | 2026-11-25 | D21 app name Pilaball |
| 0.3 | 2026-11-24 | Positioning and competitors; D15 singles courts, D16 positioning, D17 Tagatawag; Phase 4b added; Tagatawag added to Phase 6 |
| 0.2 | 2026-11-23 | TV or tablet court display dropped for the pilot (D13); the court view moves to players' phones (D14) |
| 0.1 | 2026-11-23 | First draft: scope, rules, screens, architecture, data model, Phases 0–7 |

How this doc is kept:

- Approved decisions are authoritative. A later change bumps the version and gets a row in the running log.
- A shipped phase is never edited. Fixes and changes become a new phase or a follow-up item.
- UI copy is Taglish. Code, tables and identifiers are English.

## Product overview

A mobile-first web app that runs open play at the court: it enforces the queue and rotation rules for the organizer and tracks who has paid. It works alongside Reclub, not instead of it.

**Problem (from the club survey, 2 responses as of 2026-11-23):**

- Both respondents run open play with physical paddle stacking, even though both use Reclub for sign-ups.
- Both track payments through GCash screenshots in the group chat.
- The founder/head organizer named the hardest part: enforcing open-play rules and paddle stacking.

**Pilot scope:** one club, free, 101–300 members, open play 2–4 times a week. Feedback from the pilot decides what changes next.

**In scope for the pilot:**

- Organizer: club setup, sessions, live court and queue control, walk-ins, payment tracking, session summary, member list
- Player: check-in by QR without an account, live queue position, called alert, pause and leave
- A "Mga court" view on each player's phone: who is playing and who is next (D14)

**Not in scope (non-goals):**

- Club discovery and event sign-ups (Reclub already does this)
- Handling or processing money. Payments go straight to the club's GCash; the app only records them.
- Court booking for venues, leagues, tournaments, DUPR sync, native mobile apps, and a TV or tablet court display (D13)

## Positioning and competitors

**Positioning (D16):** the paddle stack that older players can use, with a list of who has paid. It is for clubs that want the rule everyone already knows ("sino ang nauna") made fair and visible, without an algorithm, and without GCash screenshots in the group chat.

What the app is known for:

- **Payments as a main feature.** GCash reference at check-in, cash marked "Natanggap na", duplicate references flagged, a reminder message, and at the end of the night one screen that shows who has not paid (Phase 5).
- **Built for older players.** Taglish, large text, tap only, no download and no account for players (NF1–NF8).
- **Fair without explanation.** First come, first served, the same rule as paddles, visible to everyone on their own phone.
- **Tagatawag.** The organizer's phone reads each call aloud, so players who are resting and walk-ins without a phone still hear it (D17, Phase 6).

Competitors, as of 2026-11-24:

| App | What it does | How this app differs |
| --- | --- | --- |
| PickleQ | Browser-based open play for clubs, strong in the Philippines; QR or kiosk check-in, queue on players' phones, auto-matchmaking by skill, DUPR export (paid Venue Pro); free club creation | First come, first served instead of an algorithm; payment tracking (not mentioned for PickleQ); designed for older players |
| Picklr Lab, PaddleStack, Pickleball Rotator | iOS apps for session rotation and balanced teams | No download; players follow the queue on their own phone |
| Pickleheads | Round robins, leagues, tournaments, Stripe payments (US) | Open play only, GCash and cash |
| CourtReserve | Facility management: booking, memberships (US, about $499 a month and up for large plans) | Free for the pilot, one job done well |

Not doing, so the app does not become a copy: skill-based matchmaking, DUPR, tournaments, court booking, paid memberships.

To validate in the pilot: ask the club whether they have tried PickleQ or another app and why they did not keep it, and whether they prefer "sino ang nauna" or the app choosing opponents by skill.

## Users and roles

Only organizers sign in. Players never create an account; they join a session from its link or QR code.

| Role | Signs in | Can do | Device |
| --- | --- | --- | --- |
| Owner | Yes | Everything below, plus club settings, GCash details and adding co-organizers | Phone |
| Co-organizer | Yes | Create and run sessions, add walk-ins, confirm payments, manage members | Phone |
| Player (guest) | No | Check in to one session, see own queue position and the Mga court view, pause, leave | Own phone |

A player is tied to one device per session by an anonymous session token. If they switch phones, the organizer can find them in the queue and act for them.

## Product decisions

All twenty decisions are settled. Approved rows are not reopened without new evidence.

| # | Decision | Status | Choice |
| --- | --- | --- | --- |
| D1 | Product focus | Approved | Open Play Queue Manager for clubs, used alongside Reclub |
| D2 | Rollout | Approved | Free pilot with one club; improve from its feedback before anything else |
| D3 | Money | Approved | Track only. Players pay the club's GCash or cash; the app never holds money |
| D4 | Visual design | Approved | Ink & Lime, minimalist, from the Figma "v2 · Premium" page plus the 7 added screens |
| D5 | Usability for older players | Approved | Rules in Non-functional requirements (big text, labelled buttons, tap only, Back on every screen) |
| D6 | Survey direction | Approved | Queue and rules first; payments second; venue booking later |
| D7 | Clubs | Approved | Built for many clubs from the start (every table keyed by club); one pilot club first |
| D8 | Platform | Approved | Installable web app (PWA) now; wrap it as a native app only if the pilot shows a need |
| D9 | Stack | Approved | Next.js + TypeScript + Tailwind, Supabase (Postgres, Auth, Realtime), Vercel |
| D10 | Organizer sign-in | Approved | Email magic link or Google sign-in |
| D11 | Partners on court | Approved | The app calls the next 4; the four decide partners on court, as with paddle stacking. Only "winners stay" asks the organizer to tap the two winners |
| D12 | Player details collected | Approved | Display name and level only; no phone number in the pilot |
| D13 | Court display | Approved | No TV or tablet display in the pilot; the pilot club's players use only their phones |
| D14 | Where players see the courts | Approved | A "Mga court" view on the player's phone, one tap from Pwesto |
| D15 | Singles courts | Approved | The organizer sets each court as doubles or singles; no player opt-in. A player who does not want singles uses "Hindi pa ako handa" (Phase 4b) |
| D16 | Positioning | Approved | The paddle stack older players can use, with a list of who has paid. No matchmaking, DUPR or tournaments |
| D17 | Tagatawag | Approved | The organizer's phone reads each call aloud, on by default with a switch (Phase 6) |
| D18 | Fewer steps (Phase 5b) | Approved | Permanent club QR; "Ulitin ang huling session"; returning players check in with one tap; 30-second "Ibalik" on finishing a game, removing a player and confirming a payment |
| D19 | Audience and UI standard | Approved | The app is for general users, not mainly older players. UI follows current platform standards: body 15px, secondary 13px, compact buttons 36–40px with 44px touch areas, main buttons 50–54px, floating bottom tab bar, one job per screen, no boxes inside boxes. Replaces the larger NF1–NF2 sizes once the v5 design is approved; NF3–NF8 (words with icons where needed, back link, status in words, contrast, feedback) stay |
| D20 | Language | Approved | English by default. Settings › Language switches to Taglish (the current copy). For players, the check-in and Pwesto screens follow the same choice through a small language switch |
| D21 | App name | Approved | The app is called Pilaball ("pila" + pickleball); "Open Play Queue" was the working name. A WIPO Global Brand Database search on 2026-11-25 found no "Pilaball" mark. In code the name lives in one place (APP\_NAME plus the language files), so the Sign in redesign uses it from the start. Until it is registered the name is shown with ™, never ®. Plan, in budget order: free handles and a pilaball.vercel.app address now; a domain and an IPOPHL trademark filing (Class 42) before public marketing |
| D22 | Logo and Sign in | Approved | Logo A "the player": the i in pilaball is a person whose head is a lime ball; wordmark is lowercase "pilaball" with the ball as the i's dot. Sign in uses the dark court hero ("Open play, one fair line."), Google as the one main action, email behind "Use email instead", and four states: Sign in, Email, Check your email (same phone and browser), Link expired. Terms and Privacy Policy pages are linked under the buttons |
| D23 | Winners stay with few waiting | Approved | Amends BR11 (QA-03). In Winners stay, when fewer than 2 players are waiting and everyone goes off, the losers go back in line ahead of the winners, so a winner sits out. Example: 5 players in doubles → the waiting player, both losers and one winner play next. With 2 or more waiting nothing changes: winners stay for at most 2 wins in a row. Changing the rotation mid-session no longer resets the win count |
| D24 | Pay first means paid before joining the line | Approved | Amends BR6. With pay first on, a player joins the line only when the organizer confirms the payment (Received for GCash, or Cash). Until then they wait in a "To confirm" list and hold no place. A GCash reference alone no longer makes a player callable. Their place starts at confirmation time, which also stops people reserving a place by checking in from home. With pay first off, nothing changes |
| D25 | Matchmaking: level, mix and winners | Approved | Amends D11 (club feedback: the same four kept playing together; clubs expect level matching). Levels are whole numbers 1–5 shown with a pickleball icon, matching the stars in the club's app; the player picks at check-in, it is saved on Members, and the organizer can correct it; "Not set" fits any group. Three presets per session: Mixed (default: everyone within ±1 level, avoid recent partners and opponents), Same level (same level only) and Fair line (the old pure queue). The longest-waiting player is always in the next group; the rest come from the next 8 waiting; nobody is skipped more than twice. With no level match the court waits and the organizer can "Call mixed". The app suggests balanced teams on the court (one tap to swap) and the winner is one tap on a side, with Skip, in every preset. Matchmaking ships only after a simulated busy session shows waits and games stay fair |
| D26 | Clear calls | Approved | The line never visibly reorders: lists keep true queue order with real place numbers, and the predicted next group is tagged "Next" in place (players skipped for level show why). New setting "After a game": Wait for me (default for new sessions and clubs) leaves the court empty after Done and the organizer taps Call; winners who stay remain on court and Call fills the other side. Call next automatically keeps the old behavior, and existing sessions keep it until changed |
| D27 | Match log and Standings | Approved | Staff see every finished game (More › Games & standings) and can correct it: Left won / Right won / No result, and for doubles Fix teams (same four players, another pairing). A correction changes the record only; courts, the queue and streaks stay as they are, and it is logged with who, before and after. Standings for everyone in the session (players read-only): wins first, then fewer losses; ties share a rank; a game with no result counts as a game but not a win or loss. Games cut off by End session count as finished with no result, so their winner can be set afterwards. Summary CSV gains Wins and Losses |
| D28 | Brand-neutral payments | Approved | Settings has one Payment section: default fee, payment method (GCash, Maya, Bank transfer, or Other with a name), account name and number, and Cash accepted (on by default). Every "GCash" label names the club's method; "Reference number" replaces "GCash reference". New sessions copy the club's payment details (read-only in the New session form). Existing clubs became GCash with cash accepted. Cash off is enforced in the app, not the database |
| D29 | Balanced teams preset | Approved | New matchmaking choice after Mixed (Taglish "Pantay na teams"). A doubles group is valid when the best pairing's team totals differ by at most 1 and the levels are at most 3 apart (1 and 5 never share a court); unknown levels count as the group's average. Staying winners are one team and the newcomers must be within 1 of them. Singles follow Mixed. Score: repeats ×10 + team difference ×5 + queue positions; longest-waiting player still required, skip cap 2. No valid group: "No even teams right now. Call mixed to start anyway." Skip reason: "Skipped to keep teams even." Existing sessions and club defaults unchanged |
| D30 | Level descriptions | Approved | The level picker is a list, one row per level with its balls and a plain meaning, and the chosen level's meaning shows under it (check-in, walk-in, members, organizer's level sheet). 1 new to pickleball; 2 can rally and keep score, still learning the kitchen; 3 steady rallies, dinks and net play; 4 strong all-round, few errors; 5 tournament level. One source in the dictionary, English and Taglish. "Not sure" unchanged |
| D31 | Invite-only organizers (pilot) | Approved | Signing in stays open; creating a new club needs the signed-in email on private.organizer\_allowlist (added by the owner of Pilaball in the SQL editor, see docs/ops/invite-only.md). Joining an existing club by its invite link needs no allowlist. Existing staff were added by the migration. Not on the list: /club/new shows "Pilaball is invite-only for now" with the contact email (NEXT\_PUBLIC\_CONTACT\_EMAIL, when set) and Sign out. Players are not affected |
| D32 | Organizer invite links and admin page | Approved | Admins (private.platform\_admins, added once in the SQL editor) get /admin, linked from Settings: create single-use invite links (7-day expiry, optional note), see their status (Unused, Used by, Expired, Revoked), revoke unused ones, and add or remove allowlist emails. Others see not-found. /start/\<token>: sign in, Continue adds the email to the allowlist and opens the create-club form; already allowed keeps the link unused; used, expired, revoked and invalid each get a friendly screen that never names who used it |
| D34 | Appearance: dark theme | Approved | Dark values re-light the existing tokens (design: UI canvas v9); no new hues, lime unchanged and used as sparingly as in light. Surfaces that are dark on purpose (Live card, You're up, court display, sign-in hero) stay dark via a hero token. Per device: System (default), Light, Dark; organizers in Settings › Appearance, players with a sun/moon button next to EN/TL. QR always on a white tile |
| D35 | Archive past sessions | Approved | Ended sessions only (never draft or live) can be archived by any staff from Home › Past (⋯ › Archive, short collapse animation, Undo toast) or the session summary, and restored from Settings › Archived sessions (a list with Restore; Home no longer shows an Archived section). Data is untouched. Deleting ended sessions is not offered during the pilot |
| D36 | Center "+" Add players | Approved (after Phase 13) | Option B from UI canvas v10: session tab bar Courts · Queue · + · Payments · More. The + opens an "Add players" bottom sheet with Walk-in and Show QR (labeled). The Walk-in and QR buttons leave the header; Games & standings gets a link at the top of Courts and stays in More. The fan (option A) was not chosen |
| D37 | Refined More sheet | Approved (after D36) | UI canvas v11. Show QR and Games & standings leave More. Game rules (After a game, Next game, Who plays together) become rows showing the current value; tapping one opens a drill-in list with one-line descriptions and ‹ More. One hint for the group: "Changes apply from the next game." "This phone" groups Read calls aloud. Session details is a row. End session sits apart at the bottom (red text on white) with a confirm that says what happens |
| D38 | Locked partners | Planned (Phase 17) | From a TikTok organizer: groups of four are usually random, but some pairs practicing for tournaments want to be "locked in" as partners for every game. The organizer locks two players in the Queue; they are always on the same team, called only when both are up (no jumping the line), and return to the line together. Opponents are chosen as usual (random, balanced by level when Balanced teams is on); no pair-vs-pair preference. If one rests, the other may play solo with a random partner until the partner is back in line (confirmed by the organizer, 2026-11-30); leaving unlocks; locked pairs skip singles courts. No groups of four |
| D39 | Responsive shell (W1) | Approved | Phone (<640px) unchanged. Tablet 640–1023px: content in a 720px column, sheets 560px wide. Desktop ≥1024px: 256px sidebar with + Add players and the N shortcut, sheets open as dialogs, More becomes Session settings. Mobile stays the priority (design: UI canvas v12). Shipped in PR #29; the commit message calls it D38, which is locked partners in this table |
| D44 | Tournament mode (admin only) | Approved (planned T1–T6) | First use: Kapatid Cup 2026, a municipal inter-barangay tournament. Creating and running tournaments is for platform admins only (private.platform\_admins), checked in the database, not only hidden in the UI; clubs never see it. Players and spectators still open the public live board by link or QR, with no sign-in. Team count, pool size and teams advancing per pool are settings, not code (Kapatid Cup: 32 teams, 8 pools of 4, top 2 to a Round of 16); uneven pools differ by at most one team, non-power-of-two brackets use byes; 4 to 64 teams at first. Teams are editable until the draw; post-draw withdrawals and administrative outcomes follow the explicitly confirmed T4 event policy, preserving actual played scores. D40–D43 are reserved for the on-hold P1/P2 proposals |
| D48 | Final UI direction v22 · Apple feel (whole app) | Approved 2026-12-06 (design 2026-12-05). Built in 10 batches (Dec 2026): v22-1 Foundations (PR #48); v22-2 Chrome (PR #49); v22-3 Home + Settings (PR #50); v22-4 Tournaments list, delete and archive with migration 20261215120000 (PR #51; public.tournament\_score is now an archive wrapper around private.tournament\_score\_pre\_archive); v22-5 Overview and shell (PR #52); v22-6 Courts, Choose match, Arrivals (PR #53); v22-7 Standings and Setup (PR #54); walk-in link fix (PR #55); v22-8 Scorer and Teams with advisory upload checks, plus offline walk-in stays on the form and no longer queues in the outbox (product decision, PR #56); v22-9 Public board and TV with migration 20261215120100 board display (PR #57); v22-10 clean-up (dead code, docs, /design-system). Large fit checks run with npm run test:fit. Next migration must be later than 20261215120100. Proposal and as-built list: docs/design/v22-apple/PROPOSAL.md | Replaces the D19 look (v5 "Clean 2026") and the unadopted tournament-polish proposal. Spec: docs/design/v22-apple/README.md and canvas page v22. System font (SF Pro on Apple devices, Inter elsewhere); Space Grotesk for the wordmark only (UD-4). iOS type scale: large title 34, title 22, section 20, body 17, subhead 15, footnote 13, tab labels 11 (capped at 15 at large text); standings tables 15 and may scroll sideways at large text; every button label may wrap. 8-pt spacing; cards and lists radius 22, hero 26, floating sheet 36, controls capsules. Glass only on floating chrome (tab bar, back pill, toolbar circles, bottom toolbar) at .78 light / .86 dark with opaque fallbacks for no backdrop-filter and reduced transparency; no muted text or tint links on glass (UD-5). One floating event tab bar Overview · Courts · Arrivals · Standings · Setup, selected = ink + fill; Back pill names its destination; actions in glass circles, never in the tab bar. Home: avatar opens Settings (account row at the top, no profile page); tiles New session · Members (+ Tournaments for admins and scorers, full width when third); club tab bar retired on phones (UD-1); Repeat on the newest recent session (UD-2); admins and scorers without a club get the same Home with their cards instead of redirects (UD-3). Tournaments: Active · Drafts · Archived, swipe actions always also in the ⋯ menu (UD-16); drafts hard-deleted with a confirm sheet (UD-7); Archive = read-only through guard triggers, only after the draw, not while a match is on court, restore any time, public board unaffected (UD-6). Venue not stored yet: meta shows date · courts (UD-8). Board language and theme stored per board; TV always follows it, phones start with it and a viewer's own switch wins (UD-9). Arrivals uses a check circle per team (UD-10). Segmented views are tabs, settings are radio groups (UD-11). TV: no auto-slide, Courts by default, manual buttons and arrow keys, all courts on one screen, pages over 16 courts, desk calls show a banner without switching view (UD-12; supersedes PD-12). Desktop sidebar inside an event shows the event only (UD-13). No tab-bar shrink on scroll in the first build (UD-14). Open-play session tab bar kept, restyled (UD-15). Responsive shell is D39 (not D38). **As built (approved in review):** Setup without "Changes save automatically" or a generic Save footnote; offline walk-in option A (stays on the form, not queued); a neutral "Choose match" capsule on free courts without a suggestion and "Choose another match" in the court menu; one icon per event destination and captions on Overview stats; Teams offers Upload · Paste · Add team (advisory upload checks); a scorer with one court lands on it; the Home tiles stack at large text; screen 11 is "Public board" with "‹ Overview"; TV: one controls row (view buttons, a ‹ Pools · 1/2 › pager, Fullscreen, Open phone board) with the admin's Back to event at the top right, 1 court in a 1×1 and 2 courts in a 2×1 grid, court-card names drop the leading words every team shares ("Barangay San Nicolas" → "San Nicolas"; full names elsewhere), names may take 2 lines and shrink a step before an ellipsis, a called court shows one "vs" |

**D44 follow-up (planned for T3–T6).** Platform admins run the tournament desk. Signed-in court
scorers can record points during play and submit final results for their assigned event and court.
The desk handles final-result corrections. Each saved point updates the public phone board and the
event's fullscreen TV view. See
[court scorers and the shared TV](TOURNAMENT.md#court-scorers-and-one-shared-tv-t3t6).

**D44 T5 implementation for review.** Drawn events can be explicitly published with a stable
link/QR and signed-out phone/TV pages. Player names require deliberate admin opt-in. A dedicated
read-only database projection filters private data and is checked using two-second polling;
unpublishing blocks subsequent reads. See [T5 behavior and local walkthrough](TOURNAMENT.md#t5-public-phone-board-and-tv-d44).

## Business rules

The queue is first come, first served; a player is skipped only while unpaid (when pay-first is on) or paused, and keeps their place. Each rule has an ID so tests can point at it.

**Sessions**

- BR1 — A session is draft, live or ended. A club has at most one live session at a time.
- BR2 — A session stores: name, start and end time, number of courts (1–8), points per game (11, 15 or 21), rotation rule, pay-first on or off, fee, and the club's GCash name and number.
- BR3 — Starting a session creates Court 1 to Court N, all empty. The organizer fills each one with the same "call next" action.
- BR4 — Ending a session marks everyone as left, freezes the numbers for the summary and closes check-in.

**Queue**

- BR5 — Queue order is the time a player joined or re-joined, oldest first.
- BR6 — A player is eligible when queued, not paused, and either paid (paid or pending) or pay-first is off.
- BR7 — Calling a court takes the first 4 eligible players in order. Ineligible players keep their place and are skipped.
- BR8 — With fewer than 4 eligible players, the court stays empty and the organizer sees how many more are needed.
- BR9 — The app calls 4 players to a court; partners follow D11.

**Rotation**

- BR10 — "All four off": when a game ends, its 4 players re-join the end of the queue in the order they were called.
- BR11 — "Winners stay": the organizer taps the two winners. Winners stay for up to 2 games in a row, then all four go off; losers re-join the queue.
- BR12 — Each finished game adds 1 to every player's game count.

**Payments**

- BR13 — At check-in a player picks GCash (enters a reference number, status pending) or cash (status unpaid until the organizer taps "Natanggap na").
- BR14 — Pending counts as paid for the queue, so the line keeps moving; the organizer confirms it later against their GCash.
- BR15 — Reference numbers are accepted with spaces or dashes and stored as digits only. A repeated reference in one session is flagged to the organizer.
- BR16 — Every payment change records who made it and when.

**Pause, leave, called**

- BR17 — Pause keeps the player's place; paused players are skipped. Resuming returns them to the same place.
- BR18 — Leaving removes the player from the queue. Checking in again puts them at the end.
- BR19 — A called player who taps "Hindi pa ako handa" alerts the organizer, who swaps in the next eligible player. The player returns to the front of the queue.

**Walk-ins and the court view**

- BR20 — The organizer can add a walk-in with name, level and payment status. They join the end of the queue.
- BR21 — The Mga court view on players' phones shows each court's players, the next 4 eligible as "Maghanda na", the next 2 after them, and holds labelled "bayad muna".

## Screens and navigation

The app has 16 screens: 12 are designed, 4 still need a design (sign in, create club, club settings, Mga court). Player and display routes are public and need no sign-in.

| Screen | Route | Who | Design | Phase |
| --- | --- | --- | --- | --- |
| Sign in | /login | Organizer | To design | 1 |
| Create club | /club/new | Organizer | To design | 1 |
| Club settings (GCash, defaults, co-organizers) | /settings | Owner | To design | 1 |
| Home (live, upcoming, past sessions) | / | Organizer | Done | 2 |
| Bagong open play | /sessions/new | Organizer | Done | 2 |
| Live na open play | /s/\[id\]/live | Organizer | Done | 3 |
| Magdagdag ng walk-in | /s/\[id\]/walk-in | Organizer | Done | 3 |
| Ipakita ang QR | /s/\[id\]/qr | Organizer | Done | 3 |
| Check-in | /j/\[code\] | Player | Done | 4 |
| Pwesto sa pila (queued, called, paused) | /j/\[code\]/me | Player | Done (3 states) | 4 |
| Bayad | /s/\[id\]/payments | Organizer | Done | 5 |
| Mga court (who is playing, who is next) | /j/\[code\]/courts | Player | To design (from the TV display layout) | 6 |
| Tapos na ang session | /s/\[id\]/summary | Organizer | Done | 7 |
| Mga member | /members | Organizer | Done | 7 |

"Ikaw na!" and "Nagpapahinga" are states of the Pwesto screen, not separate pages.

**Design references:** Figma file "Pickleball Open Play Queue — UI", page "v2 · Premium" (Ink & Lime, 6 screens), and the Claude design canvas page "Main · Court Blue" (all 13 screens). The 7 screens only on the canvas get Ink & Lime colors when built.

## Architecture

One Next.js app serves every screen, and Supabase holds the data, sign-in and live updates; this is the D9 recommendation, chosen because Kenji already uses Supabase and Vercel.

\[embedded content: architecture · 3 screens, 1 app, Supabase\]

Queue changes happen inside Postgres functions, then Realtime pushes them to every open screen within 2 seconds (NF9).

- **Stack:** Next.js (App Router) + TypeScript + Tailwind; Supabase Postgres, Auth and Realtime; Vercel hosting; Vitest and Playwright for tests.
- **Auth:** organizers sign in (D10). Players get an anonymous Supabase sign-in tied to their phone, so row-level security works without an account.
- **Weak signal:** the organizer's taps are stored on the phone and sent in order when the connection returns; the server rejects a tap that no longer fits the queue and the screen explains why.
- **PWA:** the app can be added to the home screen and keeps a cached shell, so it opens even on weak signal.

## Data model

Ten tables, every one tied to a club through club\_id or session\_id. Queue and payment changes go through database functions, never direct row edits from the browser.

| Table | Key fields | Notes |
| --- | --- | --- |
| clubs | id, name, gcash\_name, gcash\_number, default\_fee, default\_points, default\_rotation | One row per club. Also city. Only owners update, and only the settings columns. gcash\_number is stored as 11 digits. Built in Phase 1. Separate table club\_invites (token, expires\_at, used\_by, revoked\_at): single-use links, 7 days, owners only |
| club\_staff | club\_id, user\_id, role (owner, organizer) | Who can manage the club. Changed only through create\_club, accept\_invite and remove\_staff (the last owner cannot be removed). Built in Phase 1 |
| members | id, club\_id, display\_name, level, dues\_status, notes | Club roster; a walk-in can be saved as a member |
| sessions | id, club\_id, name, starts\_at, ends\_at, status (draft, live, ended), courts\_count, points\_to, rotation, pay\_first, fee, join\_code, display\_token | join\_code is short for the QR link; display\_token is kept for a TV display later (D13) |
| courts | id, session\_id, label, current\_game\_id, winner\_streak | Created when the session starts |
| session\_players | id, session\_id, member\_id (optional), display\_name, level, status (queued, playing, paused, left), queue\_at, games\_played, device\_id, is\_walk\_in | queue\_at sets the order (BR5) |
| games | id, session\_id, court\_id, number, player\_ids, winner\_ids, started\_at, ended\_at | player\_ids holds the 4 called players in call order; winner\_ids holds the 2 winners in winners stay. No fixed teams, because players pick partners on court (D11). Built in Phase 3 |
| payments | id, session\_player\_id, method (gcash, cash), reference\_digits, amount, status (unpaid, pending, confirmed), updated\_by, updated\_at | One per player per session (BR13–BR16) |
| events | id, session\_id, actor, type, payload, created\_at | Audit trail for every queue and payment change |

**Access rules (row-level security):**

- Club staff can read and change their own club's rows only.
- A player gets an anonymous sign-in on their phone. They can read their session's queue (names, order, status) and change only their own row, through functions: join, pause, resume, leave, not ready.
- The Mga court view uses the player's own session access; it only reads and cannot change anything.
- call\_next, finish\_game, add\_walk\_in and set\_payment are Postgres functions that lock the session's rows, so two taps at once never call the same player twice.

## Non-functional requirements

Every screen must pass the usability rules below before a phase is done; they come from usability research with users over 60 and are checked in each phase's review.

**Usability for older players (NF1–NF8)**

- NF1 — Body text at least 16 px; main labels 17–18 px. Nothing a player must read is under 14 px.
- NF2 — Tap targets at least 48 px tall; main actions 56 px, with space between neighbours.
- NF3 — Every button has words. An icon never stands alone.
- NF4 — Tap only. No swipe-only, long-press-only or hidden menus.
- NF5 — Every screen except Home and the player's own queue screen has a labelled "Bumalik".
- NF6 — Status uses words and an icon, never colour alone ("✓ Bayad", "! Hold · bayad muna").
- NF7 — Text contrast at least 4.5:1; control borders at least 3:1.
- NF8 — Every tap gives clear feedback: a visible message after calling a court, confirming a payment or joining the queue.

**Performance and reliability**

- NF9 — A queue change shows on every open screen within 2 seconds on a normal mobile connection.
- NF10 — On weak signal, the organizer's taps are kept and sent when the connection returns. The screen says "Offline — ise-save pagbalik ng signal".
  An offline Walk-in submission keeps the entered details on the form for the organizer to retry after reconnecting.
- NF11 — First load of the check-in page under 3 seconds on a mid-range Android phone on 4G.

**Privacy**

- NF12 — Collect only display name and level from players (D12). No phone numbers or emails in the pilot.
- NF13 — State on the check-in page what is collected and why, in one sentence. Follow the Data Privacy Act of 2012; confirm details before charging clubs.
- NF14 — GCash reference numbers are visible only to club staff.

## Phased build plan

Eight phases, each small enough to test on its own; the pilot starts after Phase 7. A phase is done only when all of its acceptance criteria pass.

**Done means, for every phase:** lint, typecheck, tests and build pass; touched screens meet NF1–NF8; the phase is demoed on a real phone; Kenji commits it.

### Phase 0 — Foundation

- **Objective:** a deployed, empty app with the design system and checks in place.
- **Scope:** Next.js + TypeScript + Tailwind project; Supabase dev and prod projects; Ink & Lime tokens; base components (Button, StatusLabel, Card, Input, BackLink, PageShell); Vitest, Playwright and CI; Vercel preview deploys.
- **Acceptance:** the deployed URL shows a component sheet matching Figma; CI runs green on a pull request.

### Phase 1 — Organizers and clubs

- **Objective:** an organizer can sign in and set up a club.
- **Scope:** sign in with Google and with an email magic link (D10), create club, club settings (GCash, default fee, points, rotation), add a co-organizer through an invite link (no email needed), row-level security.
- **Acceptance:** a test proves club A's staff cannot read or change club B's data; the owner can add and remove a co-organizer.

### Phase 2 — Sessions

- **Objective:** sessions can be created, started and ended.
- **Scope:** Home screen, Bagong open play screen, BR1–BR4, join\_code and display\_token.
- **Acceptance:** a club cannot have two live sessions; ending a session closes check-in; Home shows live, upcoming and past sessions.

### Phase 3 — Queue engine and Live screen

- **Objective:** the organizer can run a full open play from one phone.
- **Scope:** courts, session\_players and games tables; call\_next, finish\_game (both rotation rules) and add\_walk\_in functions; Live, Walk-in and QR screens; realtime updates.
- **Acceptance:** BR5–BR12 and BR20 each have a passing database test; two taps on "Tapos na" at once never call the same player twice; a change shows on a second phone within 2 seconds (NF9).

### Phase 4 — Player check-in and queue view

- **Objective:** a player can join and follow the queue on their own phone without an account.
- **Scope:** anonymous sign-in, Check-in screen, Pwesto screen with queued, called and paused states, pause, resume, leave and not ready (BR17–BR19), sound and vibration when called where the browser allows.
- **Acceptance:** a first-time player joins in under 60 seconds; 2 players aged 50+ complete check-in without help in a hallway test.

### Phase 4b — Singles courts

- **Objective:** a court can run singles as well as doubles.
- **Scope:** court format per court (D15) in Bagong open play and on an empty court in Live; singles calls 2; winners stay keeps 1 winner for up to 2 wins in a row; "Kalaban mo" on the player's phone.
- **Acceptance:** all earlier doubles tests still pass; singles rotation has passing database tests; a mixed session never puts anyone on two courts.

### Phase 5 — Payments

- **Objective:** the organizer always knows who has paid without the group chat.
- **Scope:** payment choice at check-in, Bayad screen, "Natanggap na", duplicate reference flag, "Paalalahanan" (copy or share a reminder message), pay-first skipping.
- **Acceptance:** BR13–BR16 have passing tests; a player can never read another player's reference number (NF14).

### Phase 5b — Fewer steps

- **Objective:** a regular session needs fewer taps from the organizer and from returning players (D18).
- **Scope:** permanent club QR (/c/\[code\]) that opens the club's live session; "Ulitin ang huling session" on Home; one-tap check-in for returning players; 30-second "Ibalik" on finishing a game, removing a player and confirming a payment.
- **Acceptance:** a returning player checks in with one tap plus payment; a session can be set up in two taps from Home; a game finished and undone within 30 seconds leaves the queue exactly as before.

### Phase 6 — Mga court view and call alerts

- **Objective:** every player sees who is playing and who is next on their own phone, and does not miss being called.
- **Scope:** Mga court screen (courts, "Maghanda na", next 2, holds), one tap from Pwesto; stronger called alert: sound, vibration, screen kept awake while waiting, and a push notification where the phone allows; Tagatawag: the organizer's phone reads each call aloud, on by default with a switch (D17).
- **Acceptance:** the view updates within 2 seconds (NF9); in a test with 10 phones, every called player sees the alert within 5 seconds.

### Phase 7 — Summary, members and pilot readiness

- **Objective:** the app is ready for the pilot club's real sessions.
- **Scope:** session summary and Excel/CSV export; Mga member screen with dues status and "save as member"; offline handling for organizer taps (NF10); error and empty states; a one-page guide for the pilot club; an in-app feedback link.
- **Acceptance:** a full dry run (3 courts, 18 test players, 90 minutes) finishes with no blocking bug.

## Upcoming phases

The plan after the pilot launch, as of 2026-12-01, in build order. Phases 8–14, W1 and the handover docs are done (D25–D37, D39). Each phase runs on its own branch with the same definition of done; the report ends with "Para kay Kenji".

**Change of plan (2026-12-01):** a municipal inter-barangay tournament wants to use Pilaball. Tournament mode becomes the focus, behind an admin/per-club feature flag. Phase R finishes as planned; P1, P2 and Phases 15–17 below are on hold until tournament mode is specified. Waiting for the tournament's date, format and size.

### Phase R — Mobile responsiveness

- **Status:** in progress (branch phase-r-mobile). No database change.
- **Objective:** every screen works on any phone, 320–430px wide, portrait and landscape, English and Taglish, light and dark.
- **Scope:** audit with screenshots at 7 viewports and a short-keyboard case; fix P0–P2 findings with existing tokens; findings in docs/qa/2026-11-mobile-responsive.md. Copy or behavior changes are listed as product decisions, not made.
- **Acceptance:** no horizontal scroll, no clipped text, 44px targets, last item reachable above the tab bar, sheet buttons visible on short screens; new e2e/mobile-responsive.spec.ts; tablet and desktop (D39) unchanged.

### Phase P1 — Polish

- **Status:** waiting for Kenji's approval of D40 and D41. Includes a migration (db push).
- **Objective:** remove two small frictions found in use.
- **Scope:** (a) D40, proposed: skeletons show only what is always on the screen (Home: title, New session and Repeat last, a neutral list; no dark live card), and appear only after about 300ms; the same rule checked on every skeleton. (b) D41, proposed, amends BR13 and BR15: the GCash reference becomes optional; 4 or more digits accepted; GCash without a reference shows as "Pending · no ref" with name and amount, and still counts as paid for the line (BR14). (c) Runbook: the CLI no longer asks for the password on db dump; the Vercel function region must stay Seoul (icn1), next to Supabase (ap-northeast-2).
- **Acceptance:** Home loads with no card appearing and disappearing, with and without a live session; check-in with GCash and no reference works; pgTAP covers the new reference rule.

### Phase 15 — Refined More sheet

- **Status:** ready (D37, design: UI canvas v11).
- **Objective:** a clean, minimal More sheet now that QR and Games & standings live in the center "+" and the header.
- **Scope:** remove QR and Games & standings from More; keep session management (session details, End session) in a clearer order; on desktop it is Session settings.
- **Acceptance:** every action that left More is still one tap away; End session keeps its confirmation.

### OP1 — Open-play organizer control

- **Decision (Kenji, Dec 20):** The organizer is the final authority. Player self-service remains available.
- **Scope:** Staff Not here and Replace, guarded Undo, and one-tap pause/remove on waiting rows. Not here swaps queue places with the incoming player or cancels the unplayed call when no one is eligible. Ordinary breaks retain their original place under BR17, and the existing self-flagged swap follows BR19.
- **Source:** [OP1 decisions and implementation](specs/OP1-organizer-control.md). Court closure, the timer and tournament mode are outside OP1.

### Phase 15b — Edit session details

- **Status:** waiting for the organizer: which details, and whether while live.
- **Objective:** an organizer can fix a session's settings after creating it (organizer feedback, 2026-11-30).
- **Scope:** an Edit entry from More › Session details; draft sessions edit everything; live sessions edit only what is safe (to be decided per field: courts, points, fee, rotation, call mode, matchmaking, payment details).
- **Acceptance:** edits respect the rules already in play (no removing a court with a game on it, fee changes don't rewrite recorded payments); every edit shows on other phones within 2 seconds (NF9).

### Phase 16 — Game timer

- **Status:** waiting for the tie rule.
- **Objective:** organizers who play timed games can see and act on time.
- **Scope:** session setting Off, 10, 12 or 15 minutes, changeable while live (applies to games that start after the change); a countdown on each court; at zero, "Time's up" with sound or vibration on the organizer's phone and the winner picker asking who is ahead; the game never ends by itself.
- **Acceptance:** the countdown survives a reload and a second phone; changing the setting leaves running games alone.

### Phase 17 — Locked partners

- **Status:** ready (D38).
- **Objective:** two players practicing together are always on the same team.
- **Scope:** lock and unlock two players in the Queue; called together, return together; opponents chosen as usual; if one rests, the other plays solo until the partner is back; locked pairs skip singles courts.
- **Acceptance:** a locked pair is never split while both are in line; the matchmaking simulation still passes.

### Waiting or on hold

- **Faster input:** waiting to learn which step is slow (adding players, recording payments or setting up a session), and whether the organizer uses the Members list.
- **Slots per session (0/16):** waiting for the pilot club.
- **Phase 8.2 — Front door:** needs a contact email.
- **W2 and W3 — Full desktop view:** after mobile work.
- **Sponsor placement:** waiting for Kenji to choose app-wide or per club; candidate spots are a "Supported by" line on My place, the courts view and standings.

## Pilot and feedback plan

The pilot runs 4 weeks with one club and at least 4 real open-play sessions; the club gets the app free in exchange for feedback, one testimonial if they like it, and permission to name them as a case study.

1. **Before week 1:** sit with the organizer for 30 minutes to set up the club, confirm D11 and the rotation rule, and print the QR.
2. **First session:** Kenji attends, watches without helping unless asked, and notes every moment someone hesitates.
3. **After each session:** a 5-minute talk with the organizer (what was annoying, what was missing) and the in-app feedback link for players.
4. **End of week 4:** review with the organizer: keep using, change, or stop.

**What we measure**

| Signal | How we see it | Good sign |
| --- | --- | --- |
| They keep using it | Sessions run in the app per week | Every open play night, without reminders |
| The queue runs on its own | Organizer interventions per session (manual swaps, re-orders) | Falling week to week |
| Players can self-serve | Share of players who check in themselves vs walk-ins | Rising week to week |
| Payments are clear | Unpaid amount left at session end | Lower than before the pilot |
| They want more | The club asks for features or asks about price | Any unprompted ask |

Feedback goes into the running log; changes become new phases, not edits to shipped ones.

## Risks, open questions, running log

The biggest risk is building more than one club needs before the pilot proves the core; scope stays at Phases 0–7 until pilot feedback is in.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Weak signal at courts | Taps lost, screens out of date | Organizer taps saved and resent (NF10); display reconnects on its own |
| Phones block sound or vibration | Player misses being called | Called screen, push notification where allowed, the Mga court view and the organizer calling names out loud all show the same call |
| Only 2 survey answers so far | Building for the wrong problem | Pilot measures real use; keep reading new survey answers |
| Reclub adds a similar queue | Less reason to switch | Stay close to the pilot club; payments and the live court view set it apart |
| One student developer | Phases slip | Small phases; no new features during the pilot, only fixes |
| Player data | Privacy complaints | Name and level only (NF12–NF14) |
| Figma Starter limit (20 tool calls a month) | Design updates stall | Edit by hand, use the Claude canvas, or apply for the Figma Education plan |

**Open questions**

- [ ] Answer D7–D12 in Product decisions
- [ ] Pick the pilot club and book a 30-minute talk with its organizer
- [ ] Does the pilot club use "winners stay" at all, or only "all four off"?
- [ ] Does the pilot club need separate queues by level in the first month?

**Running log**

| Date | Entry |
| --- | --- |
| 2026-11-25 | UI cleanup built on branch ui-cleanup (de664d4, fbcbd27), CI green: 469 unit, 37 e2e (3 workers), 749 database tests; no migration. v5 layout, session tab bar, mini courts, English default with en/fil dictionaries and a parity test. Audit after: total height 48,477 → 31,651 px, boxes 200 → 98, Courts 2,445 → 1,089 px, 9 font sizes across all screens. Field borders #878C88 (≥3:1 on every background they sit on). CLAUDE.md updated to the v5 rules. Realtime fixes: refetch on rejoin, one topic per screen, no refetch while offline. Ready to merge; no db push needed |
| 2026-11-25 | v5 design approved for build: English default with a language setting (D20), Settings screen, mini pickleball court on Courts and You're up (names in service boxes in call order; in winners stay the staying pair on one side). Pre-set pairs considered and left out of the pilot: open play norms are individual rotation; ask the pilot club whether they queue as individuals, pairs or groups of four, and if pairs, build an optional "Join with a partner" session setting after the pilot. UI cleanup prompt given (branch ui-cleanup); design files go in docs/design/v5/ |
| 2026-11-25 | Phase 7 merged (PR #9). UI audit on branch ui-audit (32 screenshots): Live about 2.9 screens long with 15 buttons, repeated counts, inconsistent status words and heading sizes, no nav bar. Kenji: the app is for general users, not mainly older players; follow current standards (D19). Positioning D16 keeps payments and paddle-stack fairness; "built for older players" becomes "simple for everyone". v5 · Clean 2026 drawn on the design canvas: Home, session tabs Courts · Pila · Bayad · Iba pa, Check-in, Pwesto, Ikaw na. Awaiting Kenji's review before the UI cleanup build |
| 2026-11-24 | Phase 6 merged (PR #8). Phase 7 built on branch phase-7-pilot-ready (ba92efb), CI green: 465 unit, 34 e2e, 749 database tests; compressed dry run (3 courts, 18 players, 15 games, pay\_first, singles court, undo, swap, offline replay) passes. SQL reviewed, safe to push: members are staff-only (weakness check passed), walk-in resends are idempotent through client\_id (never readable by clients), cleanup runs daily at 03:00 Manila via pg\_cron. To confirm on the cloud: that the cleanup is allowed to delete anonymous auth users (run it once by hand). Accepted: after a session ends, whoever played at least one game or paid is expected to pay; members have no delete in the app. All build phases done; next is a real-phone dry run and the hallway test before the pilot |
| 2026-11-24 | Phase 5b merged (PR #7). Phase 6 built on branch phase-6-courts-alerts (7483046), CI green: 431 unit, 31 e2e, 695 database tests; no migration. Web push left out of the pilot, as proposed (Kenji ran the prompt without it). Acceptance: 10 player phones (browser contexts) all reached "Ikaw na!" in 0.4–1.0 s, under the 5 s limit. Mga court reads only columns Pwesto already reads; no reference, user\_id or device\_id. Wake lock, the 10-second alert repeat and foreground behaviour are unit-tested only and need a real-phone check, along with how Tagatawag pronounces Filipino names |
| 2026-11-24 | Phase 5 merged (PR #6). Phase 5b built on branch phase-5b-fewer-steps (5dabaa8), CI green: 395 unit, 28 e2e, 695 database tests. SQL reviewed, safe to push. Undo is guarded twice: the action must be the session's latest event, and a per-session change counter (triggers on session\_players, courts, games, payments) must be unchanged, so a walk-in, a check-in or ending the session blocks it. Rotation logic moved unchanged into private.finish\_game\_rotate. Minor follow-up: private.session\_changes keeps a row for deleted sessions (no foreign key); harmless, clean up later. Proposed for Phase 6: leave web push notifications out of the pilot (permission prompts and home-screen install add friction for older players); sound, vibration, screen kept awake and Tagatawag cover the call |
| 2026-11-24 | Phase 4b merged (PR #5). Phase 5 built on branch phase-5-payments (e706bcf), CI green: 363 unit, 23 e2e, 627 database tests. SQL reviewed, safe to push; the recreated join\_session, add\_walk\_in and checkin\_preview keep working for the current live app because the new parameters have defaults. NF14 proven over tables, functions and Realtime; one writer (private.set\_payment) keeps both statuses and the event log in step; eligibility shared by database and app through one test fixture (36 cases). Accepted: payments can be settled after a session ends; duplicate references are flagged on the Bayad screen only. Change for Phase 5b: the walk-in form requires an explicit payment choice instead of defaulting to "Mamaya na magbabayad", so a walk-in is never held by accident |
| 2026-11-24 | D18 changed (Kenji): players tapping "Tapos na" dropped from Phase 5b. Players who just finished a game will simply tell the organizer, the same as with paddles, so the organizer keeps the one big "Tapos na" button. Revisit only if the pilot shows the tapping is a burden |
| 2026-11-24 | Phase 4 merged to main (PR #4). Phase 4b built on branch phase-4b-singles (42ee3f4), CI green: 292 unit, 20 e2e, 555 database tests, all earlier doubles tests unchanged. SQL reviewed, safe to push; the new create\_session parameter has a default, so the current live app keeps working if the push lands before the merge. Decision (Kenji): no singles opt-in; the organizer sets each court's format and players who don't want singles use "Hindi pa ako handa". Follow-up: rename the rotation option "Lahat ng apat aalis" so it also fits singles courts |
| 2026-11-24 | Phase 4 built on branch phase-4-players (310b32d), CI green: 278 unit, 19 e2e, 491 database tests; check-in page usable in 0.7 s on emulated 4G. SQL reviewed, safe to push. Players are tied to their anonymous user through session\_players.user\_id (never readable by clients); Realtime payloads proven free of display\_token, device\_id and user\_id. Accepted: players of an ended session can still read it; swap puts the newcomer in the replaced player's spot. Known for the pilot guide: opening the QR link in a different browser creates a second entry, which the organizer removes. Follow-ups: Phase 5 must add the payment condition to both private.eligible\_players and the client isCallable(); CAPTCHA on anonymous sign-ins and cleanup of old anonymous accounts, Phase 7. Cloud settings before merge: allow anonymous sign-ins, anonymous rate limit about 300 per hour per IP |
| 2026-11-24 | Decision (Kenji): courts can be doubles or singles, set per court. Added as Phase 4b (after Phase 4, before Phase 5): court format, singles calls 2, winners stay keeps 1 winner (up to 2 wins in a row), and a "Puwede ako sa singles" opt-in so singles courts only call players who agreed. Phase 4 runs unchanged first |
| 2026-11-24 | Phases 2 and 3 merged to main (PR #2, #3) and live on Vercel (pickleballsystem-delta.vercel.app). Google sign-in set up and working on a phone: Google Cloud project "Open Play Queue", External audience in Testing (test users only), scopes openid, email and profile, web client secret rotated after setup. Before the pilot: add the pilot organizers as test users or publish the app to production |
| 2026-11-24 | Phase 1–3 migrations applied to the cloud project PickleBallSystem (mxuocqvpkchzthjigrhp). Phase 1 had not been applied earlier: this CLI version's db push targets the local stack unless --remote is passed, and the folder wasn't linked. Always use --remote and check migration list --remote before and after. The link has to run in Cursor's own terminal, because the Claude Code ! command can't take a password prompt |
| 2026-11-24 | Phase 3 built on branch phase-3-queue (e62ef7a, stacked on phase-2-sessions), CI green: 254 unit, 16 e2e, 411 database tests. SQL reviewed, safe to push together with Phase 2. Games store player\_ids and winner\_ids instead of team\_a and team\_b (D11). Scope changes: walk-in payment options and the pay\_first part of BR6 move to Phase 5; organizer pause, resume and remove added for walk-ins. Winners stay: a pair may win up to 2 in a row; with fewer than 2 waiting, all four re-join (winners first). Decision: push to the cloud after Phase 3 at the latest, so Realtime and QR check-in can be tested on real phones. To verify in Phase 4: Realtime payloads leave out display\_token and device\_id |
| 2026-11-24 | Phase 2 built on branch phase-2-sessions (d172837), CI green: 211 unit, 12 e2e, 246 database tests. SQL reviewed, safe to push. BR1 enforced by a partial unique index (one live session per club), draft → live → ended enforced by trigger, display\_token not readable by clients, anonymous sessions refused. Accepted additions: "Simulan ang session" creates and starts in one step; is\_checkin\_open callable by signed-out visitors (returns true or false only); unknown and other-club sessions give the same error. Follow-ups, not blocking: an upper limit on the fee to catch typos; drafts whose start time has passed still show under Mga susunod na session |
| 2026-11-24 | Phase 1 done: SQL reviewed, migration pushed to the cloud project, PR #1 merged to main. Review fixes: invite\_preview no longer leaks the club name on spent links; anonymous sessions (players, Phase 4) cannot create clubs or accept invites. 128 unit, 6 e2e, 108 database tests pass. Custom Taglish magic link template skipped: new free-plan projects can't edit templates without custom SMTP, so the default template is used (link must open in the same browser) until Phase 7. Phase 2 started; Bagong open play has "Simulan ang session" (starts now) and "I-save muna" (saves a draft for Mga susunod na session) |
| 2026-11-24 | Phase 1 built and verified on a local Supabase stack: lint, typecheck, 120 unit tests, build, 6 e2e, 71 database tests (RLS and functions) all pass; full sign-in → club → invite → remove flow tested in a browser. Additions accepted: column-level grants, list\_club\_staff and invite\_preview functions. Waiting: SQL review, migration pushed to the cloud project, Google provider setup |
| 2026-11-24 | Phase 1 started. Supabase's built-in email only reaches the project's own team members (2 emails an hour), so pilot organizers sign in with Google; magic link works for Kenji now and for everyone once custom SMTP is set up before the pilot (Phase 7). Co-organizers join through an invite link |
| 2026-11-24 | Phase 0 done: pushed to GitHub (Densya12/pickleballsystem), CI set up, deployed on Vercel, text-sm (14px) restored for chips and hints, CLAUDE.md added |
| 2026-11-23 | Phase 0 built locally, all 5 checks pass (lint, typecheck, 17 unit tests, build, e2e). Changes accepted: text-placeholder #717773 (4.58:1), new danger token #B42318, BackLink 48 px, typecheck runs next typegen first. Next.js 16 with cacheComponents: server code reading Supabase cookies must sit inside Suspense |
| 2026-11-23 | D7, D9, D10, D12, D14 approved; D8 and D11 approved; all decisions settled |
| 2026-11-23 | v0.2: the pilot club's players use only phones, so the TV display is dropped (D13) and the court view moves to phones (D14) |
| 2026-11-23 | Spec v0.1 drafted |
| 2026-11-23 | Design explored in versions v1 to v4; minimalist Ink & Lime chosen (D4, D5) |
| 2026-11-23 | Survey: 2 responses; direction set to the open-play queue, then payments (D1, D6) |
