# Tournament mode — design notes

Status (Dec 11, 2026): T1 to T7, v22 and T8 batches 1–3 and 5 are merged; T8 batch 4 (the rules
rehearsal) is for review. Physical/venue checks are still manual: see the event-day checklist in
`docs/RUNBOOK.md` (section k). Originally written 2026-12-01 (decision D44 in `docs/SPEC.md`).
Details marked **Open** await organizer decisions.

## Why

A municipal inter-barangay pickleball tournament (Kapatid Cup 2026) wants to use Pilaball on the day of the
event. Existing tools (Reclub, KeepaScore, Challonge, pickleball.com) cover registration and brackets;
organizers in the Philippines still run the day itself on paper. Pilaball's angle is **day-of operations**:
calling matches to courts, score entry, and a live public board on any phone, with no app and no sign-in for
players and spectators.

## Product rules (approved)

- **Tournament desk (D44).** Platform admins create tournaments, manage the event, call matches,
  assign scorers and correct saved results. T1 draft access uses `private.platform_admins` and its
  existing database checks. T3 adds a court-scoped exception to the original admin-only plan for
  live point entry and initial result submission. Club organizer status grants no tournament permissions.
- **Public board.** Players and spectators open a public live board by link or QR: courts now, up next,
  pool standings, bracket. Read only, no sign-in (same pattern as the player courts view). T5 also
  includes a fullscreen layout for one shared TV covering all courts at the event.
- **Numbers are settings, not code.** Team count, teams per pool, teams advancing per pool are stored per
  tournament. Kapatid Cup: 32 teams, 8 pools of 4, top 2 to a Round of 16, then QF, SF, Final (63 games).
  - Uneven pools differ by at most one team (30 teams in pools of 4 → some pools of 3).
  - A knockout field that is not a power of two uses byes for the top seeds.
  - Limits at first: 4 to 64 teams.
- **Teams are editable until the draw.** After the draw the list is locked. T4 applies the
  explicitly reviewed withdrawal/retirement/forfeit policy and preserves actual played scores.
- **Scoring from multiple courts.** A signed-in scorer uses their own phone to add points as play
  progresses and submit a final result for matches on their assigned court. The desk can score any
  court and correct finalized results. Every update uses the same tournament and match records.
- **The desk calls each match.** The app proposes the next match for a free court; a person taps Call.

## T1 implementation for review (D44)

The working tree implements private draft setup and roster management at `/admin/tournaments`.
Only platform admins can open it, including admins without a club. The existing `/admin` page
links to Tournaments and provides Sign out. Admins without a club land on the tournament list
after sign-in.

- Require a tournament name (1–120 characters); date and court count are optional. Drafts allow
  0–64 roster entries; the four-team minimum belongs to a later draw, not draft saving.
- Each entry has a team/barangay name and 1–64 player names (1–100 characters each). This is a
  storage safety limit, not a decision that an entry is a pair or a squad.
- Paste one entry per line: `Team name | Player 1 | Player 2 | …` (no header). Preview rows can be
  corrected before saving. Invalid rows block the entire import. Imports append to the saved
  roster and run in one database transaction; an error rolls back every inserted row.
- Possible duplicates (normalized team names or repeated player names, including saved entries)
  are warnings requiring review in the UI. They are not unique database constraints: different
  people may share names. Existing roster rows also display the warnings.
- Every read/write RPC reuses the existing platform-admin check. Both tables have RLS enabled
  and no direct client access. Edits lock the parent draft and compare its revision, so a stale
  screen must reload instead of silently overwriting another admin's changes.
- Registration and the ₱300 payment are verified outside Pilaball; the organizers supply the
  confirmed roster. The fee basis and event-day registration policy remain unconfirmed.
- T1 has no payment tracking, public registration, arrival check-in, pool allocations, matches,
  scoring settings, tiebreakers, bracket, or public board. Those need their later phase decisions.

Migrations: `supabase/migrations/20261205120000_tournament_drafts.sql` and
`supabase/migrations/20261205120100_tournament_creator_on_delete.sql`. The follow-up clears the
creator reference when an account is deleted and preserves the draft and roster. Apply both
locally for review with `npx supabase migration up --local`, then `npm run db:types`. Remote
application remains Kenji's responsibility after SQL review. T1 refreshes the desk screen after
a successful Server Action.

## T1b roster upload for review (D44)

> **Updated in T7 step 13 (Dec 2026).** The Excel/CSV template downloads and the
> `roster-template` route are removed: uploads read any organizer's list, and the column mapping
> is shown before the preview. See [T7 screens and routes](#t7-screens-and-routes-batches-ad).
> The limits, privacy, extraction safety, review gate and import RPC below are unchanged.

Draft tournaments offer **Upload a list** alongside **Paste a list**. Admins can upload `.xlsx`,
UTF-8 `.csv`, `.docx` or text-based `.pdf` files laid out either as one team per row or one player
per row with a team column. Empty trailing player cells are omitted; internal empty player cells
remain validation errors. Flexible pairs/squads use the existing roster rules.

Extraction runs in memory on the app server, using ExcelJS, csv-parse, fflate, fast-xml-parser
and PDF.js. No external AI/OCR service, document transfer to another provider, or persistent file
storage is introduced. PDF.js requires Node 22.13 or newer (CI uses Node 22). The package lock
includes patched cross-spawn and an ExcelJS-scoped UUID override compatible with its v4 API.
PDF worker/font/CMap assets are included explicitly in Next.js server traces.

Limits: 3 MB per file, 100 preview rows, 200 physical spreadsheet/source rows, 65 columns,
10 worksheets, 20 PDF pages, 100,000 extracted text characters, and 12 MB ZIP expansion.
Complex files exceeding these limits should be split or pasted instead.

Headers are detected from common names (Team, Barangay, Club, Player 1, Captain, Partner, First
name, Last name and their Taglish forms); numbering, contact, payment and notes columns are left
out by default, and a list without a header is read as team, then players. Since T7 the organizer
confirms or changes that mapping before the preview, so unmapped columns and missing headers are
no longer flagged per row. Paragraphs, multiline cells, formulas, non-text cells, and merged cells
in player columns are still flagged (a team cell merged over its players is the "one player per
row" layout).
Formulas are not evaluated. Unstructured text starts with blank team/player fields for manual
grouping. Text PDF columns are inferred only when a recognizable header is present, and every
PDF row requires comparison with its source. Names are not spell-corrected, autocompleted, or
Unicode-normalized. Source sheet/row, Word table/paragraph/part and PDF page/row are retained in
the preview, with extracted text and a temporary local link to the original document.

**OCR is not included.** A PDF page without selectable text blocks extraction of the whole file,
including mixed text/scanned PDFs, so no page silently disappears. The screen directs admins to
export a searchable PDF, remove blank pages, or paste the list.

The preview shows team and player-entry counts and supports editing, adding and removing rows.
All marked extraction issues require explicit review; duplicates are checked against both the
upload and saved roster. Every data edit or file replacement clears prior acknowledgements.
The server repeats the review, admin, draft and revision checks. Saving appends through the
existing atomic `admin_import_tournament_teams` RPC, which enforces the 64-team total, revision
and post-draw lock. Extraction/parsing failures never write roster data. Uploaded documents and
source metadata are not retained after import; only reviewed team/player names are stored.
No database migration is needed for T1b.

## T2 pool draw for review (D44)

Open an admin tournament and choose **Pool draw**. Configure pool count and teams advancing per
pool. A draw requires 4–64 confirmed roster entries, at least two entries per pool, and qualifiers
that every pool can supply. The screen shows balanced pool sizes and fixture counts before drawing.
The proposed Kapatid Cup example is 32 teams, eight pools, two qualifiers; it is not a fixed format.

Random and manual previews are browser state only: neither changes the saved roster or revision.
Changing configuration clears the preview. A slot's accessible team selector swaps with the chosen
team's previous slot, preserving both exact coverage and balanced sizes. Regenerating a random
preview is allowed until confirmation. Reloading discards an unconfirmed preview.

Confirmation explicitly locks the roster, draft details, pool assignments and draw settings.
`admin_confirm_tournament_draw` locks the tournament row, checks the preview revision and validates
all assignments against that event's roster. It saves pools, ordered membership, generated fixtures
and the drawn status in one transaction. The database generates its own circle-method fixtures;
it never accepts a browser-supplied fixture list. Odd pools have idle rounds, not fake opponents.

A request UUID and its original revision/payload make exact confirmation retries idempotent.
A changed payload under the same UUID is rejected; a competing different confirmation cannot
replace a saved draw. T1's shared draft guard rejects all subsequent roster/detail edits.
The new admin state RPC returns roster, revision, status, pools and fixtures in one snapshot.
All new tables have RLS and no direct client access. New RPCs check platform-admin authorization;
no court-scorer permissions or public reads are introduced.

Migration: `supabase/migrations/20261206120000_tournament_pool_draw.sql`. Only local Supabase is
used for implementation verification; Kenji reviews and applies the remote migration.
Required examples: 32/8 → 48 fixtures; 30/8 → six pools of four and two of three, 42 fixtures;
4/1 → six fixtures. Expand **Round-robin fixtures** within a pool to see opponents and idle rounds.
Fixtures refer to roster entries, with no pair/squad, category lineup, scoring or knockout decisions.

## T3 tournament desk and court scoring (D44)

After confirming a draw, open **Tournament desk** at
`/admin/tournaments/[id]/desk`. Platform admins retain event control without club membership.
Assigned signed-in scorers open `/tournaments/[id]`; `/tournaments` lists their assignments.
A scorer with no club lands there after sign-in. Share the scoring link with existing club users.
No tournament controls are granted by club organizer status.

### Event operations and arrival

Configure 1–64 courts, minimum rest (0–86,400 seconds), points to win (1–99), winning margin
(1–10), games needed to win (1–5), and rally/side-out point awarding. The best-of-three-to-11,
win-by-two sample is **provisional**, not a confirmed event rule. The desk must explicitly confirm
valid scoring settings before a match starts. Scorers award points under those rules; serving,
server order and faults are not automated. Each started match stores its own rules snapshot.
Later event changes do not alter that match, including final-result corrections.

Check-in records arrival only; organizers still handle registration and ₱300 payment externally.
A called/playing team's arrival cannot change. A call can be cancelled only before play begins.
The roster and pool draw remain locked throughout T3.

### Calls, scoring and corrections

Scheduled fixtures are ordered by round, pool and fixture ID. The first eligible fixture is
marked as the suggestion; the desk explicitly chooses a court and calls it. Database eligibility
requires both teams arrived, neither reserved, and configured rest elapsed since either team's
latest actual finish. Ineligible rows explain arrival, team use or rest. The database checks these
conditions again inside Call, locks the event and reserves the court and both teams atomically.
An active-court unique index and team-reservation primary keys also prevent duplicate use.

The desk assigns one signed-in scorer by email per event/court; replacing or clearing that
assignment takes effect on subsequent reads, score writes and retries. Scorers see matches on
their own courts, no private player lists or audit history, and cannot call/cancel matches,
change settings/arrival, manage assignments or correct finalized results. Admins can score any court.

Start play snapshots the current confirmed rules. Large labeled +1 controls award points; −1
corrects the current game's accidental point, with the same audit trail. Complete a game before
starting the next. Each match is an ordinary contest between two registered entries, containing
one or multiple games. No category lineups or squad tie scoring are inferred. A terminal game
must stop at its first winning point, including deuce; the database rejects negative scores,
extra points, skipped incomplete games and extra games after a match is decided.

Finalization is explicit, validates the saved game results, records the match winner and actual
finish time, and releases the court/teams. Finish time is the server-accepted finalization time;
an offline finalization keeps the court reserved until replay and conservatively starts rest
when accepted. Desk corrections require a reason and a complete valid
replacement game list under the original rules; they update the saved winner but preserve the
actual finish/rest clock. Audit records contain actor, request/payload, time and before/after values.
No standings or knockout propagation happens in T3.

### Synchronization and offline replay

Authorized open screens fetch a checked database snapshot automatically every two seconds and
on reconnect. Polling intentionally rechecks current court assignments on each read; no public
Realtime/table access is added. T5 can consume the same persisted game scores/results through
its future public access boundary. Hidden Next.js screens pause their polling effects.

Score actions use the existing localStorage outbox and replay machinery, in a separate key per
signed-in user/event. A UUID is persisted **before** the first send. Each match's queued actions
chain expected score revisions. Exact accepted retries return their recorded result once;
permissions are checked before recognizing a retry. A stale revision, changed permission or
match-state failure durably blocks that match's dependent actions, including across reloads.
Other matches may continue. The user reviews the latest saved score and discards that match's
pending actions before retrying manually; the app never rebases conflicting points silently.
The screen shows server-confirmed scores and separate pending counts while offline. Browser
Web Locks serialize tabs where available; request IDs/revisions protect all clients regardless.
As with the existing outbox, unavailable localStorage falls back to memory for the current page.
Desk operations require a connection. Settings forms retain their loaded revision; explicit
**Reload saved state** reloads fields after a conflicting edit.

### SQL and local walkthrough

Migration: `supabase/migrations/20261207120000_tournament_desk.sql`.
It adds operational columns, arrival timestamps, fixture state/game/rules/result storage,
reservations, scorer assignments and score audit/request records. New tables have RLS with no
client table access. Checked SECURITY DEFINER RPCs use an empty search path:
`admin_tournament_desk`, `tournament_desk_state`, `tournament_scorer_events`, `tournament_score`.
Existing T1/T2 RPCs retain their admin and draft locks. Database types are regenerated locally.
Kenji reviews/applies the migration remotely; implementation uses only local Supabase.

For a safe local exercise, draw four dummy teams in one pool. Configure two courts, zero rest,
one game to three with margin one, and explicitly confirm these **test** rules. Mark all four
arrived and call the two first-round fixtures to different courts. Sign in two dummy scorers,
assign their emails, and open the shared scoring link on two phones. Start both matches, add a
point on each, reload and verify persistence. Take one phone offline, queue a point, reconnect,
then finalize a completed match. Try a desk correction with a reason. Rehearse revocation and
conflicting offline edits before using the app at an event.

No-show, withdrawal, retirement, time-limit and squad-category rules remain **unresolved**.
T3 applies no automatic penalties or forfeits. Older design sketches proposing automatic
withdrawal forfeits are not implemented; that behavior requires an organizer decision.
T4 owns standings/tiebreakers/advancement; T5 owns public phone/TV views.

## T4 standings, qualification and knockout (D44)

Open **Standings and knockout** from a drawn tournament or the tournament desk:
`/admin/tournaments/[id]/advancement`. Only platform admins may read, preview or confirm these
operations. Court scorers retain their T3 court scope and do not receive advancement controls.
The existing untracked `work/` directory is unrelated to T4 and is preserved.

### Verified preset and supported settings

Preset: **USA Pickleball 2026 — round-robin operations subset**, version `2026-15B4-v1`, verified
2026-12-02 against the [official 2026 rulebook](https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf)
and the [official approved rule-change record 2073](https://rules.usapickleball.org/view/rule-changes-view-all/entry/2073/?sort%5Bid%5D=desc).
The saved policy records name, version, source, verification date and implemented sections
15.B.4.a–f, 15.B.5, 22.K, 23.A.4 and 23.B.4. It does **not** claim full rulebook/sanctioning
compliance, officiating, serving, time-outs, technical-penalty automation or ratings submission.
Kapatid Cup settings remain provisional until explicitly reviewed and confirmed.

The preset orders counted match wins, then head-to-head wins, overall point difference,
tied-group point difference, difference against the next win tier, and total points scored.
The original equal-win group remains the reference throughout; head-to-head is not restarted
on a reduced subset. Within this implementation, the next-win-tier reference is the nearest
higher win total, or the next lower total for a top tie, aggregated over that tier if several
entries share it. This interpretation is displayed for organizer review. Remaining equal vectors
stay unresolved until an audited director order; UUID/name display ordering never breaks a tie.
The screen exposes each criterion's numeric value and the separating criterion.

Supported custom settings reorder or omit these five tiebreakers; select exclusion or retained
results for exceptional outcomes; choose next-eligible or director-selected same-pool replacements;
choose reviewed cross-pool or manual pairing; enable third place; and override scoring per stage.
The screen lists differences from the software preset. Pairing/replacement defaults and seed-tier
ordering are local event settings, not additional claims about federation rules. Pairing policy
and third-place inclusion lock when the bracket is confirmed. T3 scoring snapshots remain intact.

Unequal pools qualify by their own finish positions and saved T2 qualifier count. Cross-pool seed
tiers use pool position and pool number, with manual reviewed slot swaps. No cross-pool raw point
or point-difference comparison, normalized win-percentage ranking or borrowing places from another
pool is implemented. A pool unable to provide its configured number of eligible qualifiers blocks
confirmation. At least two total qualifiers are needed for a knockout.

### Standings and exceptional outcomes

Standings are computed from the current finalized fixture records, never saved as a mutable table.
They show played/won/lost, points for/against and difference. Under the preset, a pool entry affected
by withdrawal, retirement or match forfeit is ineligible and all of its pool results are omitted
from counted standings. Actual played scores remain stored. The custom retained-result policy
keeps prior results and counts administrative match wins with their separate reported scores.
A withdrawal still makes that entry ineligible for qualification under either policy.

Exceptions are explicitly scoped to pool or knockout. A knockout forfeit does not retrospectively
erase pool results. Withdrawal is disallowed while that entry is playing in the selected stage;
retirement identifies the affected current/upcoming contest. The desk supplies a reason and reviews
impact before confirmation. Retirement retains completed games and the actual retiring-side points;
its administrative report supplies the opponent's required winning points and remaining games.
Match-forfeit reports use zero for the forfeiting side; unplayed withdrawal reports use zero-zero.
These reports are separate from `games`, the actual played scores. No points-to-win are guessed:
required scoring settings must exist. Reservations are released and unplayed results invent no court
or rest interval. No time-limit, game-forfeit/technical-penalty or category-based squad engine is added.

Director tie orders are bound to the current pool-result/rule fingerprint and resolve only rows
otherwise tied under the selected criteria. They cannot override higher wins or criterion values.
Director replacements select exactly T2's qualifier count from eligible entries in that pool.
Corrections invalidate outdated rulings/replacements rather than silently reusing them.

### Qualification, byes and progression

Every relevant pool must be settled, all ties resolved and replacements current before confirmation.
The preview shows qualifiers, seed tiers, explicit empty bye slots and first opponents. Accessible
selectors swap assignments, preserving exact coverage. The cross-pool suggestion tries to delay
pool-mate meetings; cross-pool policy rejects same-pool first opponents when multiple pools exist.
Every first-round pair must contain at least one qualifier. Two qualifiers create a direct final.

A confirmed bracket is a topologically ordered graph of winner/loser sources. A bye settles a node
without a fixture or played score. Actual ready contests use the existing T3 fixture table, court
calls, rest checks, assignments, score revisions, outbox, finalization and score audit. Each accepted
finalization advances its winner; semifinal losers feed optional third place. The final's saved
winner is exposed as champion. Third place with fewer than four entrants may be settled by a bye;
a two-team final has no fabricated third-place contest.

### Impact, corrections and concurrency

Rules, exceptions, tie decisions, replacements, bracket confirmation and post-qualification result
corrections go through **preview → explicit review acknowledgement → confirmation**. Preview runs the
real database mutation in a rolled-back subtransaction: no draft result, reservation or roster change
leaks out. Its fingerprint binds both the reviewed payload and all current event/match revisions.
Editing the form clears the preview. Saved changes during review make confirmation stale.
A request UUID makes exact confirmations idempotent; conflicting payloads/revisions are rejected.
All operations serialize on the event, following T3's lock order, and save audit before/after snapshots.

A corrected source result updates safe downstream slots, cancels obsolete unstarted calls, releases
reservations and flags changed contests. The desk must explicitly review those participants before
calling again. If qualification becomes unresolved, knockout calls are blocked until it is settled.
A director-held qualification review does not reject final score submissions from already-playing
contests: those results persist and release reservations while advancement waits for current rulings.
Once affected downstream play starts, confirmation requires a reasoned director resolution. The
supported resolution **retains already-started contests and their actual participants/results**, while
recording expected versus played participants. Automatic annulment, replay, reseeding an already-played
contest or deleting a played record is not implemented. The T3 correction link opens the reviewed T4
flow after bracket confirmation; direct old-style RPC correction cannot bypass it.

The T4 admin read model refreshes every three seconds. T3 desk/scorer screens keep their two-second
synchronization and permission checks. T5 can later publish a whitelisted read model; no public
phone board, TV page or public table access is introduced here.

### Migration and safe local exercise

New migration:
- `supabase/migrations/20261208120000_tournament_advancement.sql`

It adds event policy/qualification state, bracket-source nodes, stage-scoped exceptional outcomes,
director rulings and advancement audit/idempotency records, all behind RLS and checked RPCs. Existing
T3 RPC signatures remain: their private implementations are wrapped for stage scoring/progression,
and old private entry points cannot be invoked by clients. Once T4 rules are confirmed and results
exist, scoring changes must use reviewed stage overrides; ordinary T3 court/rest operations remain available. Database types are regenerated locally.
No previously shipped migration is edited. Kenji applies the reviewed migration remotely.

Locally: start Supabase, apply migrations with `npx supabase migration up --local`, and run
`npm run dev`. Draw four dummy entries into two pools, one qualifier per pool. Configure confirmed
T3 test scoring (one game to two, win by one, zero rest), check all entries in and finish both pool
matches. Open the T4 screen, review/confirm the preset with a reason, suggest slots and explicitly
confirm the two-team final. Assign a signed-in scorer, call/start/score/finalize it through T3 and
observe the champion. Separately preview a pool-score correction and examine the changed path before
confirming. Repeat with a started final to inspect the required director resolution.

## T5 public phone board and TV (D44)

T5 adds explicit publishing for a drawn event. Open a tournament as a platform admin, then
**Public tournament board**. Enable the public board and save to get a stable link, locally
generated QR, and **Open TV display**. Turning publication off blocks the next database read,
including requests that ask whether the version is unchanged. Republish retains the same link.
Drafts cannot be published. No club membership is required for the admin.

Team/barangay names are public by default. Player names are absent from the public JSON until
an admin enables them and explicitly acknowledges public display. Disabling that setting removes
them from subsequent snapshots. Previously seen or downloaded public information cannot be
retracted from a spectator's device; an offline screen keeps its last view with a delayed label.

### Public boundary and update flow

Migration `supabase/migrations/20261209120000_tournament_public_board.sql` adds the private-access
`tournament_publications` table with RLS and no direct anonymous/authenticated table grants.
The two admin publication RPCs recheck `private.assert_platform_admin()`. The dedicated
`get_tournament_public_board(code, known_version)` RPC is read-only and accepts only the random
public code; it rechecks enabled/drawn state on every request. It returns an explicit whitelist,
with opaque team/match/node references. Account IDs, court scorer assignments, arrival data,
audit records, private reasons/notes, revision tokens and request IDs never enter the projection.

A source write marks the event's cached projection dirty. Deferred database triggers rebuild it
at transaction end, after T4 propagation, so a rolled-back impact preview cannot become public.
Each committed score action updates the public version. Normal point actions reuse the derived
T4 standings/bracket cache; finalized/corrected results and director decisions recompute it.
Spectator reads fetch the saved projection rather than running the private T4 model per viewer.
Changing publication settings uses its own revision, so points do not stale the settings form.

Both `/t/[code]` and `/t/[code]/tv` use `/t/[code]/data`. This endpoint always calls Supabase with
an anonymous client, even if organizer cookies are present, and responds with `Cache-Control:
no-store`. Unchanged versions return a small acknowledgement. There are no public table or
Realtime subscriptions. This is **polling**: a new check is scheduled two seconds after the
previous request completes, with immediate checks after online/focus recovery. Rapid score
changes can be coalesced into the latest saved snapshot; the board is not an action replay.

The shared poller allows only one request at a time, times out stalled requests, invalidates old
lifecycle/reconnect requests, and rejects older versions and cross-event responses. Temporary
failures retain the saved view and last successful check time with a delayed indicator. A
successful unavailable response removes the event view. Reconnecting fetches current data.
Hidden Next.js screens stop polling through effect cleanup. Later T6 still needs spectator load
and venue-network rehearsal; this cache is a starting point, not a capacity claim.

### Phone and TV behavior

> **Superseded in T7 step 14 (Dec 2026)** for the layout: tabs are now Courts · Pools · Bracket and
> the TV rotates by default. See [T7 screens and routes](#t7-screens-and-routes-batches-ad). The
> data rules below (what counts as a game, a result, a suggestion) are unchanged.

The five labeled views are **Courts · Up next · Results · Standings · Bracket**. Courts prioritize
active matches. Current-game points, games won from played scores, and the saved match winner
are separate. Results distinguish actual games from administrative reported scores and include
entry-level withdrawals. Standings, unresolved ties, qualifiers, byes, optional third place,
director-review flags and champion come from T4. Bracket rounds use a tap-accessible selector
instead of a wide bracket canvas. Both dictionaries and the existing device language/theme
behavior are reused.

Up next shows confirmed court calls separately from suggested matchups. Suggestions are the
first 80 scheduled candidates in round order, excluding withdrawn or invalid bracket routes;
arrival, rest and the desk still decide actual calls. There are no promised start times.

The dedicated TV route has no organizer shell or event controls. It pages two courts/match cards
at a time and two standings chunks at a time (up to three entries per chunk); eight pools and
larger court counts remain navigable. It includes manual page controls, optional 12-second
auto-paging, and a user-triggered fullscreen action with a browser fallback message. Connect a
laptop by HDMI, select the TV input and enter fullscreen. Scores use the existing 88px number
token, names 28px, and supporting TV copy 20px or larger. Long opt-in player lists are limited to
two lines on TV; the phone board retains the full names. Actual readability at the venue still
needs the T6 physical-device rehearsal.

### Local verification (2026-12-02)

- `npm run lint`: passed, zero errors; four existing unused-variable warnings in `qa/scratch/`.
- `npm run typecheck`: passed.
- `npm test`: 744 tests passed in 80 files.
- `npm run build`: passed; the final Playwright runs also built and served the production app.
- `npm run test:db`: 1,951 assertions passed in 42 files, including 65 T5 assertions.
- `npm run test:e2e`: final full run 111 passed (5.1 minutes). The first full run had 110
  passes and one timeout navigating Queue → Courts in the existing `outbox-conflict` test;
  that test passed in the full rerun. Its implementation was not changed.
- Final targeted `npx playwright test e2e/tournament-public-board.spec.ts --workers=1`: all three
  scenarios passed against a fresh build, including the final all-view director
  review banner. Signed-out phone widths 320/360/390/430 and desktop 1920×1080 were exercised.
- `npm run db:types`: regenerated against the local stack; generated trailing whitespace cleaned.
- `git diff --check`: passed. Original T7 roadmap preserved; unrelated `work/` untouched.

Measured latency is **accepted scorer RPC response → Playwright-observed public render**, not
server commit timing or a capacity benchmark. The final full run measured phone 1,787/2,291ms
and TV 1,787/2,291ms. The final focused run measured phone 1,800/1,797ms and TV 1,801/1,797ms.
Each run samples one point on each of two courts, observed on both public screens. Corrections,
next-game changes, finalization, reload persistence, offline recovery, stale-response rejection,
unpublishing, name opt-in, eight-court/pool paging, T4 byes/third place/champion and administrative
scores were also verified. Unit tests cover overlapping/restarted requests and stale versions;
database tests cover nested-field filtering, authorization, cross-event isolation, rolled-back
previews, cached standings, ties, director decisions and entry-level withdrawals.

No required check remains blocked. Venue Wi-Fi, physical QR scanning/HDMI readability, and large
spectator load remain T6 rehearsal work. Automated checks use local dummy events and browser
contexts, not physical phones or a physical TV. No remote migration, commit, push or deployment
was performed. The migration and implementation are left uncommitted for Kenji's review.

### Important files and safe local walkthrough

- `src/lib/tournament/public-board/`: public types, anonymous server reader, shared phone/TV
  presentation, request scheduler and browser hook.
- `src/app/t/[code]/`: signed-out phone, TV and no-store data routes.
- `src/app/(organizer)/admin/tournaments/[id]/board/`: admin publication page, explicit name
  acknowledgement and server action; the parent tournament page links here.
- `src/lib/i18n/dict/public-board.ts`: English/Taglish copy.
- `supabase/tests/database/42_tournament_public_board.test.sql`,
  `src/lib/tournament/public-board/poller.test.ts`, and `e2e/tournament-public-board.spec.ts`:
  database boundaries, update sequencing and integrated dummy-event scenarios.

Use the **local** Supabase stack and the repository's local environment settings. Apply the
migration locally with `npx supabase migration up --local`, regenerate types with `npm run db:types`, then run `npm run dev`. Use a dummy drawn tournament and signed-in local admin.
Publish with player names off. Open its public phone link in a signed-out window and its TV
link in another window. Assign dummy signed-in scorers to two courts from the desk, call their
matches, and save points: both public screens update without manual refresh. Try a correction,
next game and finalization. Disconnect/reconnect one public window to see saved-data recovery.
Unpublish from the admin page: both online public views become unavailable. No remote migration,
publication, commit or deployment is required for this exercise.

## T6 full rehearsal and local spectator load (D44)

The repeatable T6 suite exercises 32 dummy teams through 48 pool matches, 16 qualifiers and
15 knockout matches, with independent standings/advancement checks and two assigned scorer
browsers. Separate cases cover a played third-place contest, exact ties and director decisions,
queued-action reload/revocation, shared-team call contention, and corrections before/after
started downstream play. Scores are compressed test settings, not event duration or rule approval.

Local-only load cases use the actual public polling endpoint with 10, 50 and 100 total viewers,
including real phone/TV browser renderers and a desk plus two scorer browsers. A fresh-server
60-second 100-viewer repeat is retained alongside the short runs. These measurements do not
establish production or venue capacity. Printed QR, physical HDMI/readability, connectivity,
power, sleep and sound checks remain explicitly awaiting manual verification.

One bracket-preview performance issue was reproduced and fixed: a conflict-free seeded layout
now returns without searching swaps that cannot improve its zero conflict cost. Seeds, rules,
authorization and audit behavior remain intact. No schema or remote migration is introduced.
Broader navigation work remains T7; its roadmap below is preserved.

Commands, measurements, exact verification results, limitations and the event checklist:
[T6 rehearsal report](qa/tournament/T6-REHEARSAL.md). Run `npm run test:tournament:rehearsal` and
`npm run test:tournament:load` only with the local app/database configuration. Changes remain
uncommitted for review; no remote migration, deployment or service-plan change is part of T6.

## Data model (sketch — refine in T1)

| Table | Holds |
| --- | --- |
| `tournaments` | name, event date, court count, scoring settings, status (draft, drawn, live, done), public code, created_by |
| `tournament_teams` | tournament, name (barangay), player names, seed or order, checked_in_at, withdrawn_at |
| `tournament_pools` | tournament, label (A, B, …) |
| `tournament_pool_teams` | pool, team |
| `tournament_matches` | tournament, stage (pool, r16, qf, sf, final, third), round, pool (null in knockout), team_a, team_b (null until known), court, status (scheduled, called, playing, done, forfeit), score_a, score_b, winner, next_match, next_slot (a or b), called_at, finished_at |

Standings are **computed** from done matches, never stored, so a correction can't leave them stale.
Follow the existing patterns: RLS on, writes only through SECURITY DEFINER RPCs with `search_path = ''`,
pgTAP tests for every RPC, Realtime on the tables the public board reads.

## Court scorers and one shared TV (T3–T6)

- **Permissions.** The desk grants and revokes a scorer assignment for a specific event and court.
  The database checks the current assignment and the match's current court when a scorer reads
  scorer-only details, records a point, or submits a result, including after a reassignment or reconnect. A scorer
  has no access to draft setup, match calls, other courts' write controls, or saved score corrections.
- **Live points and final results.** During play, the scorer taps +1 for the team that scored.
  The live score updates after each accepted tap. The scorer can fix an entry mistake before
  finalizing. The final result is a separate submission that validates the event's scoring rules
  and updates standings or bracket advancement. Later corrections go through the desk.
- **Simultaneous submissions.** Different courts can score concurrently. For the same match, a
  point or result update applies against the current score revision. Retrying an accepted action
  returns its saved outcome without adding another point or duplicating a result. Conflicting
  or stale actions show the latest score for review. The audit log records who changed the score
  and when.
- **One source for both displays.** The public phone board and fullscreen TV view read the same
  published event data. Each committed point automatically refreshes the affected court's live
  score on both views. A final result or correction also refreshes any affected standings and
  bracket. On reconnect both views fetch the latest snapshot. The TV can run from a laptop
  connected over HDMI.
- **Board content.** Show current matches by court with live scores, completed match scores,
  up next, and standings. Confirm which sections should share the TV screen and whether the
  knockout bracket should also appear on the TV.

## How the features work

- **Round robin in a pool of 4** (3 rounds, 6 games): R1 1v4, 2v3 · R2 1v3, 4v2 · R3 1v2, 3v4. Use the
  circle method generally (pools of 3 get a bye each round).
- **Next match for a free court:** both teams checked in, neither team on a court, neither team just
  finished (rest), earliest round first so all pools move evenly. The desk taps Call; reuse the existing
  "You're up" call and Tagatawag read-aloud.
- **Pool ranking:** wins; tie → head-to-head (two teams) → point difference → points scored. **Open:** the
  organizers' tiebreaker, three-way ties.
- **Knockout:** seeded from pool results, 1st of one pool vs 2nd of another (A1 v B2, B1 v A2, …) so pool
  mates meet as late as possible. Each match knows `next_match` and `next_slot`; a result moves the winner
  forward. **Open:** confirm pairing, third-place match.
- **Weak signal:** use the existing outbox pattern for pending score actions and replay them in
  order. The scorer sees which actions are pending. The board keeps the latest server-confirmed
  score until new updates sync. A conflict stops replay for that match so the desk can reconcile it.

## Phases

| Phase | Scope | Depends on open answers |
| --- | --- | --- |
| T1 | Tables, admin gate, create a tournament, add/edit/remove teams (paste a list), admin UI entry point | Little |
| T2 | Draw into pools (random or manual), round-robin schedule generation | No |
| T3 | Day of: check-in, next-match suggestion, court calls, scorer assignments, live point entry, final results and desk corrections | Scoring format and who will score on event day |
| T4 | Standings, tiebreakers, knockout bracket, advancement, byes, third place | Yes |
| T5 | Public live phone board and fullscreen TV view for one event, with automatic per-point updates, finalized results and reconnect | Final TV layout and public name policy |
| T6 | Rehearse two scorers adding points on different courts, competing edits to one match, finalization and TV recovery after disconnect. Load test spectators | — |
| T7 | Tournament UI/UX audit, navigation redesign and implementation, followed by task-based usability checks | Kenji's review of the proposed flow |
| T8 | Tournament rules flexibility (draft D47, `docs/design/t8-rules/PROPOSAL.md`, RD-1–RD-15 approved): per-game rules and "Game over?" (batch 1), game difference (2), knockout draws (3), rehearsal (4), player categories (5) | RD-5, RD-10, RD-11, RD-12 are settings, confirmed with the organizers later |

## T7 usability and navigation

Kenji's hands-on feedback on 2026-12-02: tournament screens are confusing and difficult to
navigate. After T5 and T6, run a dedicated usability phase and finish it before event readiness
is signed off.

- Observe the full path from creating a draft and importing teams through drawing pools,
  check-in, court calls, scoring and qualification. Record confusing labels, missing navigation,
  repeated steps and screens that require excessive scrolling.
- Propose clear navigation appropriate to event preparation, the live desk, assigned scorers,
  and public viewers. Keep frequent event-day actions readily reachable and put advanced rule
  settings and exceptional-result controls behind clearly labeled entry points.
- Show the current event stage and the next available action. Use plain-language labels,
  consistent back links, and clear saved, pending, offline and conflict feedback.
- Review the proposed flow with Kenji, then implement it using the existing design tokens,
  responsive shell and English/Taglish copy patterns.
- Verify on phone and desktop that a teammate can locate a tournament, import teams, confirm
  a draw, check arrivals, call a match, record points, and find standings and the public board.
  Record where help is needed, refine the flow, and rerun the affected functional checks.

The agreed sequence is feature completion, rehearsal, then navigation and usability refinement.
Any blocking usability finding discovered during T5 or T6 is addressed in its current phase.

### T7 screens and routes (batches A–D)

Built Dec 2026 from `docs/design/t7-tournament-ux/PROPOSAL.md` (D46). Product rules and RPCs are
unchanged. T7 migrations: `20261210120000_tournament_scorer_emails` (PD-9) and
`20261211120000_tournament_public_board_qualifiers` (the TV board: one key added to the public
snapshot's event, below).

| Screen | Route | What it is for |
| --- | --- | --- |
| Tournaments | `/admin/tournaments` | The list, by stage; **+ New** opens a short sheet (name, date, courts) |
| Event home | `/admin/tournaments/[id]` | Stage (Teams → Draw → Pool play → Knockout → Results), one Next card, rows to Teams, Draw, Desk, Public board |
| Event details | `/admin/tournaments/[id]/details` | Name, date, court count (draft only) |
| Teams | `/admin/tournaments/[id]/teams` | Draft: **Upload a list** (default), **Paste a list**, **Add one team**. After the draw: read-only, by pool |
| Draw | `/admin/tournaments/[id]/draw` | Preview pools, confirm; then back to the home |
| Desk › Courts | `/admin/tournaments/[id]/desk` | A card per court: Call to Court N, Choose another match, Start, Score, ⋯; Waiting to play; Latest results |
| Desk › Arrivals | `/admin/tournaments/[id]/desk/arrivals` | Search, All / Not here / Here, by pool, Undo |
| Match | `/admin/tournaments/[id]/matches/[match]` | Score, history, Cancel call, Fix result (steppers; the T4 review once the knockout exists) |
| Desk › Standings | `/admin/tournaments/[id]/standings` | Stage card, pool tables, bracket; `?match=` opens the Match screen; the old `/advancement` URL redirects here |
| Confirm knockout | `/admin/tournaments/[id]/standings/knockout?step=1–3` | Rules → Seeds → Review (PD-11) |
| Exceptions | `/admin/tournaments/[id]/standings/exceptions` | Withdrawal, retirement, forfeit; tie order; replacements; matches to review; decisions log |
| Desk › Setup | `/admin/tournaments/[id]/setup` (+ `/scoring`, `/rest`, `/courts`, `/scorers`, `/log`) | One short form each (pattern C) |
| Board page | `/admin/tournaments/[id]/board` | Publish switch, player names (same consent rule), big QR, Copy link, Open phone board, Open TV display, small preview |
| My tournaments | `/tournaments` | A scorer's events, each with its court ("Kapatid Cup · Court 2") |
| Scorer | `/tournaments/[id]` (`?court=N`) | One court: big buttons, Undo, Fix score, Start game N, Send final result (PD-5–PD-8) |
| Phone board | `/t/[code]` | "● Live · updated 7:45 PM" (details behind a tap); tabs Courts · Pools · Bracket (PD-13) |
| TV | `/t/[code]/tv` | Design v15: header with the event and Live · stage · progress; the drawn court is the scoreboard, 6 courts a page (3 × 2; 2 × 2 up to 4); a Now calling banner for 10 s on each desk call (rotation waits); Pools and progress (stage bar, Live courts, 4 pools a page, "Top N of each pool advance to the …"); a Follow on your phone slide (large QR, short link from `NEXT_PUBLIC_SITE_URL`); the bracket in pages once the knockout exists (T7-QA-01). Rotation Courts 20 s → Pools 10 s a page → Follow 8 s → Bracket 10 s a page, with Pause, paused on focus and with reduced motion. The whole board scales to the screen from a 1280×720 layout. Controls only after the mouse moves, in their own row; the TV follows the device's theme (PD-12). Superseded in v22-9 (UD-12): manual views, no rotation, the board's own language and theme; see "v22-9 Public board and TV" |

**Teams import (step 13).** The upload route (`/admin/tournaments/[id]/roster-file`) returns the
file's tables as found (`extractSource` in `src/lib/tournament/upload/extract.ts`). The page detects
the header, the team and player columns and the layout (`detectMapping` in
`src/lib/tournament/upload/layout.ts`): one team per row, or one player per row where a blank team
cell continues the team above and a team listed again is gathered. The organizer can change the
layout and columns, then **Preview teams** (`applyMapping`). A **First row is column headings**
switch is always shown, preset from detection (`withHeader`); when no headings were recognized, the
page shows row 1's values ("Row 1 will be a team: …"), so unfamiliar headings such as
"Delegation, Starter One, Starter Two" don't become a team unnoticed (T7-QA-02). Paste and upload share one preview
(`RosterPreview.tsx`): "32 teams · 64 players · 0 problems", one line per team, only rows with a
problem or a duplicate open as fields, and **Save N teams** in the sticky footer. Save stays
enabled and says what to fix when pressed (PD-15). The same checks (`checkRoster`, `reviewError`)
run again on the server, and saving still goes through `admin_import_tournament_teams`. Made-up
lists in both layouts live in `src/lib/tournament/upload/fixtures.ts`; real master lists will be
added there later with fake names.

**Public board and TV (step 14).** `src/lib/tournament/public-board/Board.tsx` (phone shell, Live
status, TV rotation) and `views.tsx` (court cards with the drawn court, Up next, Latest results,
pool tables, bracket). The TV's QR is made on the server (`qrSvg`, no external service) and passed
in; it sits in a column of its own on the right, so it never covers a court, a pool or a match.
The TV bracket is paged by `bracketPages` (T7-QA-01): rounds of up to 4 matches sit side by side (up
to 4 rounds a page); a bigger round gets pages of 8 (4 × 2). For 16 qualifiers that is "Round of 16",
then Quarterfinal to Final; 4–64 teams work the same way. Each bracket page shows for 10 s. The
2-second polling and the snapshot are T5's and unchanged.

**TV board redesign (design "v15 · TV board").** The TV's own parts are in
`src/lib/tournament/public-board/tv.tsx` (`TvCourt`, `NowCalling`, `StageBar`, `LiveCourts`,
`FollowSlide`), with the plain logic in `tv-model.ts` (`courtPages`, `nextHere`, `stageProgress`,
`advanceLine`, `newCalls`), tested in `tv-model.test.ts`. **Scale:** the TV is laid out once at
1280×720 with the token sizes and drawn at `zoom` = the screen's size over 1280×720 (`Board.tsx`,
`TV_BASE`), so 1920×1080 is the same layout 1.5× larger: event title 45 px, scores 96 px, team names
on the court 30 px, pool and Live courts rows 27 px. The drawn court (MiniCourt with `fill`)
carries each team's name and the current game's score on its half, white on the green court in both
themes, the leader in lime; before a score there is "vs", never a dash. A free court shows "Next
here" with the desk's next suggestion. **Now calling:** the TV compares each new snapshot with the
last one; every match newly called joins a queue (lowest court first), and the first shows for 10 s
on an amber banner (`bg-warn-dot` with `text-on-accent`, 5.17:1, the same in both themes) inside a
polite live region, with the courts page holding that court on screen. The banner is drawn 1.25×
on top of the board's scale (at 1080p: team names 56 px, "Go to Court N" 28 px, the court number
120 px), the loudest thing on screen; the court cards drop the player-name line while it shows.
Rotation waits while it shows and then gives that page its full 20 s; it interrupts any slide,
the Follow slide too. With reduced motion the banner appears without sliding in. Matches already
called when the TV opens aren't announced (they show "Starting soon"). **Pools and progress:** the
stage bar shows every stage: Pool play x / y, then each knockout round, from the bracket once it
exists, else from the qualifiers per pool × pools (16 → Round of 16, Quarterfinal, Semifinal,
Final; a third-place match is never a stage of its own), else one "Knockout" part. The current stage
fills with its progress, later ones are muted. The footer tells spectators "Top N of each pool
advance to the <first knockout round>" (TL "Top N ng bawat pool ang papasok sa <round>"; since TV
themes, "<round>: top N of each pool", see below); the
director-review notice stays in the header. Rank shows "–" until the team has a finished match (the
phone board too). Live courts rows wrap "A vs B" to two lines. On the TV a tie shows ("May tabla
pa") only once its pool is complete. The qualifiers per pool come from the snapshot's
`event.qualifiers_per_pool` (the draw setting, added by migration `20261211120000`, which rebuilt
the published boards of drawn tournaments), so every stage and the footer line show from the start
of pool play; boards without the key fall back to the qualifiers list (once the rules are
confirmed), else one "Knockout" part and no footer line. The pgTAP test
`44_tournament_public_board_qualifiers` checks the key, that the event has no other new field, and
that anon and authenticated can't run `private.t5_refresh`. **Follow on
your phone:** a slide of its own after Pools, 8 s once a cycle: a QR about half the screen tall, the
short link under it and one line on what the phone board shows. `Page.tsx` builds the link from
`canonicalOrigin()` (`NEXT_PUBLIC_SITE_URL`, then Vercel's production host, then
`http://localhost:3000`), never from the address the TV was opened on. The header has no QR (too
small to scan from the stands); the phone board and the board admin page keep theirs.
`e2e/tournament-public-board.spec.ts` checks every slide, the Follow slide included, at 1920×1080
and 1280×720, in both themes and in English and Taglish: every card inside the screen, clear of the
header, footer and controls, nothing cut off inside it; and the rotation order Courts → Pools →
Follow → Bracket. Physical QR scanning, HDMI and reading distance at the venue stay manual checks.

**QA follow-ups (Dec 5, 2026).** Codex's report and evidence are in
`docs/qa/tournament/QA-REPORT-2026-12-05.md` and `QA-EVIDENCE-2026-12-05/`. Fixed: T7-QA-01 (TV
bracket pages, QR column), T7-QA-02 (headings switch), T7-QA-03 (the sync chip counts every point a
conflict stopped, as the scorer screen's explanation does), the Teams toast now sits above the
sticky Save footer, the T6 rehearsal (`qa/tournament/rehearsal.spec.ts`) runs on the T7 screens, and
flake F-01 (Standings stage card locator scoped to the visible page).

## T8 tournament rules (D47, batches 1–5)

T8 makes a squad event like Kapatid Cup 2026 possible without making it the standard
(`docs/design/t8-rules/PROPOSAL.md`, RD-1 to RD-15). Every setting is optional. With the
defaults, an event behaves as it did in T7. Nothing in the code or the defaults names Kapatid; the
tests call it "Dummy Cup".

### What each setting does

| Setting | Where | What it does | Default |
| --- | --- | --- | --- |
| Scoring presets, incl. **Best of 5 to 11** | Setup › Scoring | Points, win by and games to win the match. Rally or side-out is under More options. | Chosen by the desk; play can't start until "Organizers confirmed these rules" is ticked |
| **Games** list: a name and its own scoring per game | Setup › Scoring › Games | A game can have a name ("Game 1 · Intermediate Doubles") and its own points, win by and rally / side-out ("Game 5 · Deciding game · to 21"). Games without their own rules follow the event's. "Deciding game" names the last game. | No names; every game the same |
| **"Game over?"** for one game | The game's sheet in the Games list | The game doesn't end at its target. The scorer's phone asks "Game over?" ("Game over" or "Keep playing") and asks again after each new winning score. "Not over? Reopen game" until the next game starts or the result is sent. | Off |
| **"Game over?" for every game** | Setup › Scoring › More options | The same question for every game of the match. | Off |
| **Different scoring for knockout rounds** (was "Scoring by stage") | Standings › Confirm knockout › Change rules | The knockout uses its own scoring, with the same Games list. "Copy event scoring" starts from the event's. | The event's scoring |
| **How ties are broken** (tiebreakers), up to 7, each once | Standings › Confirm knockout › Change rules | After wins, the order the table uses ("Check 1", "Check 2", …). T8 adds **Games won minus lost** (game difference) and **Winner between 2 tied teams** (only when exactly two teams share the win total; with three or more the next criterion decides, no restart). A tie left after the last one is decided by the director's tie order (the "committee", Standings › Exceptions). | T4's five; no G± |
| **G±** column | Standings, phone board, TV Pools | Shows only when Game difference is in the order. | Hidden |
| **First matches: never two teams from the same pool** | Confirm knockout › Change rules | The bracket, a typed draw and Draw for me all refuse a same-pool pair ("Both from Pool A"). | On for new rules; saved rules keep T4 behaviour |
| **Pool winners play pool second places** | Confirm knockout › Change rules (with 2 per pool) | Refuses two pool winners in one first-round match ("Both won their pool"). | Off |
| **Later rounds: Set from the start / Draw each round** | Confirm knockout › Change rules | Draw each round: every later round except the final and third place starts empty ("Drawn after the quarterfinals" on the boards). When a round is done, Standings says "Draw the semifinals". | Set from the start |
| **Matchups: From a bowl draw / Draw for me** | Confirm knockout, step 2 | Type the first round from the bowl, or let the app draw on the desk's device. Problems show in words under each match; Review won't go on until they're fixed. | By pool finish (suggested order) |
| **Draw the next round** | Standings › Draw the … | Enter the pairs in the order drawn (physical), or Draw for me (app). Reason, Preview, Confirm; the audit says which. "Redraw" until a match of that round is called. | — |
| **Play a match for third place** | Confirm knockout › Change rules | The semifinal losers play for third. | Off |
| **Player categories** (0–8 labels) | Setup › Teams › Player categories | Quick add chips (Beginner, Intermediate, Advanced) add a common label in one tap; any other label can be typed. One label per player: from the file's Category column, "Name (Label)" in Paste, or a select per player in Add one team / Edit. Only on drafts: they can't change after the draw. | None |
| **"Each team has…"** rule | Setup › Teams › Player categories | E.g. 3 Intermediate + 3 Beginner. A team that breaks it gets a warning in words ("2 Intermediate, 4 Beginner — rule says 3 + 3") on screen 09's checks and the roster. It never blocks Save. | Off |

Confirm knockout's three steps are **Rules → Matchups → Review** (the plain-language copy of
polish batch A; PD-11's "Seeds" step is now "Matchups"). Each step's Reason starts filled in
("Pool play finished. Confirming the knockout with the saved rules.", and it names any rule changed
from the standard); it stays required, editable, and is logged as typed.

Public boards: game names, the deciding game's target, G± and "Drawn after…" are public.
Player categories never are. Player names stay behind the board's opt-in.

### Batch 1: per-game rules, game names and "Game over?"

Draft D47, RD-1 to RD-15 (`docs/design/t8-rules/PROPOSAL.md`). Migrations
`20261212120000_tournament_game_rules` and `20261212120100_tournament_player_categories` (the
categories columns only; nothing reads them until batch 5). pgTAP `45_tournament_game_rules` and
`46_tournament_player_categories`.

- **Rules JSON v2.** Event settings, a stage override and each match's `scoring_rules` snapshot may
  carry `confirm_end` (every game) and `per_game` (`[{game, name?, points?, margin?, format?,
  confirm_end?}]`, only the keys a game changes). They are added to a snapshot only when used, so a
  match without them follows T3 exactly. `private.t8_game_rules` / `t8_game_winner` decide each
  game; their TS twins are `gameRules` / `gameWinner(game, rules, n)` in `src/lib/tournament/desk.ts`.
- **"Game over?"** A confirm-end game doesn't end at its target: the scorer's sheet asks ("Game over"
  or "Keep playing", asked again after each new score). `end_game` sets `"end": true` on the game,
  `reopen_game` removes it ("Not over? Reopen game"); both are `tournament_score` kinds, so they queue
  offline like points. A confirmed game takes no point changes until reopened.
- **Setup › Scoring.** Presets gain Best of 5 to 11. The Games list has one row per possible game
  (name, its own scoring, Game over?) and a "Deciding game" shortcut; rules for games a shorter match
  can't reach block Save with words. "Ask the scorer 'Game over?' for every game" is under More
  options. Every Setup save now sends `confirm_end` and `per_game` too (an older tab that leaves them
  out keeps the saved values). The knockout rules' Scoring by stage has the same list and "Copy event
  scoring" (the event's per-game rules come from the desk state).
- **Desk and boards.** Court cards, the scorer header ("Game 5 of 5 · Deciding game · to 21 · games
  2–2"), the final-result summary and the match screen name the games. The correction form shows each
  game's own target and accepts a Game over? game past it (24–21); the log says "Game over" and
  "Reopened". The phone board and TV show "Game 5 · Deciding game · to 21". The public snapshot has no
  `end` flag, so the boards count games won from finished games only while a match is played (as the
  desk does).

### Batch 2: game difference and head-to-head (2 teams)

Draft D47, RD-5 to RD-7. Migration `20261213120000_tournament_game_difference` (replaces
`t4_validate_rules`, `t4_pool` and `t5_derived` from their latest bodies; only marked lines differ).
pgTAP `47_tournament_game_difference`.

- **Two new tiebreakers**, usable in any order with T4's five, up to 7, each once:
  `game_difference` (games won − lost in the counted pool matches, administrative scores included,
  RD-6) and `head_to_head_pair` (head-to-head only when exactly two eligible teams share the win
  total; with three or more it is 0 for everyone, so the next criterion decides). T4's
  `head_to_head` and the preset are unchanged; there is still no restart after a partial split (RD-5).
  Example (pool of 5, A beat B and C, B beat C, all on 2 wins): the preset ranks A, B, C; pair →
  games → points ranks B, C, A.
- **Standings rows** gain `games_won`, `games_lost`, `game_difference`; the public board also gets
  the event's `tiebreakers`. The tie basis (director orders) has the same inputs as T4, so saved
  director orders still apply.
- **Rules form**: 7 tiebreaker slots; a key used in one slot isn't offered in another. Labels "Game
  difference" and "Head-to-head (2 teams)" (TL "Head-to-head (2 team lang)"), also in "Separated by".
- **G±** (RD-7): Standings, the phone board and the TV Pools tables show a G± column only when the
  order includes `game_difference`; the Standings row detail adds "Games 9–4". The TV Pools footer is
  unchanged. `src/lib/tournament/advancement/rules.ts` keeps `PRESET_TIEBREAKERS` (T4's five) apart
  from `TIEBREAKERS` (all seven).

### Batch 3: knockout draws

Draft D47, RD-8 to RD-12. Migration `20261214120000_tournament_knockout_draw` (replaces
`t4_validate_rules` from 20261213120000, `t4_apply` and `t4_propagate` from 20261208120000 and
`t5_source` from 20261209120000; only marked lines differ). pgTAP `48_tournament_knockout_draw`.

- **New rule keys** (absent keys keep T4's behaviour, so saved events don't change):
  - `avoid_same_pool`: "First knockout round: never two teams from the same pool". Absent means on
    for `cross_pool` and off for `manual`. New rules start with it on (the Confirm knockout form adds
    it while the rules aren't confirmed yet).
  - `different_positions`: "Pool winners play runners-up" (shown with 2 going on from each pool).
  - `knockout_draw`: `fixed` (default) or `each_round` ("Later rounds: Draw each round"). Changing
    it, or the two pairing keys, after the bracket exists is refused (`bracket_shape_locked`).
- **Seeds** (step 2 of Confirm knockout): "Seed order" (tap two slots to swap, as before) or "Enter
  a draw" (Match N: [Team] vs [Team]). Problems show in words under each match: "Same pool (A)",
  "Both pool winners", "Dummy A1 is in two matches". "Draw for me" makes a valid random draw on the
  desk's device (`crypto.getRandomValues` with rejection sampling, byes to the best seeds) and shows
  it before Review; the server checks the same rules again. Code:
  `src/lib/tournament/advancement/knockout-draw.ts`.
- **Draw each round**: later rounds except the final and third place start with `{"draw":true}`
  sources and no match. Once the round before is decided, Standings says "Quarterfinals done. Draw
  the semifinals." with the draw as its main button (`/standings/draw`, `RoundDrawFlow.tsx`). The
  desk enters the pairs from the bowl, or taps "Draw for me", then Review (reason, Preview,
  Confirm). The advancement action is `round_draw` with
  `{round, pairs:[[node,node]…], method:"physical"|"app", reason}`, audited like the other actions.
  "Redraw the semifinals" stays on Standings until a match of that round is called
  (`round_draw_locked` after that).
- **Redraw and review**: a redraw moves teams in unplayed matches, which T4's propagation flags
  `needs_review` (blocking Start). The draw is itself reviewed and audited, so `round_draw` clears the
  flag on that round's scheduled matches whose teams are exactly the drawn ones and still eligible.
  A later result correction still flags as before.
- **Public**: until the draw, the phone board and the TV show "Drawn after the quarterfinals" (TL
  "Bubunutin pagkatapos ng quarterfinals"); the public source is `{"draw":true}` with no team.

### Batch 4: the rules rehearsal and the TV pool tables

No migration. Spec: `e2e/tournament-rules-rehearsal.spec.ts` (default suite). It runs the full
Kapatid-style event from the proposal like the T6 rehearsal: most matches through the RPC
helpers (one local transaction per match), the key steps through the v22 screens.

- **The event.** 32 teams of 6 ("Dummy Barangay Team 01" … "Team 32") uploaded from a CSV with
  a Category column. Labels Intermediate / Beginner with the 3 + 3 rule. Team 07 is 2 + 4: one
  advisory on screen 09, and Save still saves all 32. 8 pools of 4, top 2 go on.
- **Scoring.** Best of 5, side-out to 11 win by 2. Setup › Scoring names game 1 "Intermediate
  Doubles", and makes game 5 the "Deciding game", rally to 21 with "Game over?".
- **The scorer's phone.** The desk calls Team 05 v Team 06 from Courts. The phone plays it to 2–2,
  then game 5 to 21–19 ("Keep playing"), 22–20 ("Keep playing") and 23–21 ("Game over"). One
  point is tapped while offline ("1 point not sent yet") and syncs when the phone is back.
- **Tiebreakers.** Head-to-head (2 teams) → game difference → point difference, then the
  committee. Pool C is a 3-way tie on 2 wins that game difference splits (09 +4, 11 +3, 10 +2).
  Pool D stays tied on everything, and the director's tie order (14, 15, 13, 16) decides it.
- **Knockout.** Round of 16 by "Enter a draw" with winners v runners-up: 01 v 02 is refused
  ("Same pool (A)", and Review says "Fix the problems under the matches first."), then corrected.
  Quarterfinals drawn by hand, semifinals by Draw for me (the audit says physical, then app).
  Third place and final played; the champion shows on the phone board and the TV.
- **The TV**, manual the whole time: opens on Courts; Now calling over Courts on the desk's call;
  the court card shows "Team 05" (screen readers hear "Dummy Barangay Team 05"); game names
  while the match is played; "Drawn after the round of 16" (8) and "… quarterfinals" (4) on the
  bracket's second page; then ← → through every view and page at 1920×1080 and 1280×720 with
  `expectSlideFits` (now in `e2e/support/tv.ts`, shared with the T5 spec).
- **Archive.** Setup › Archive tournament: the desk says it's archived and offers no calls; the
  phone board and the TV still open, with the champion.
- **A second test** fills the TV with long names that share no first word ("Alpha Dummy
  Riverside Heights Volunteers" …) and checks the Pools fallback below at both sizes.

The names end in "Team 01" because a card keeps a word with a letter (`names.ts`): with plain
"Dummy Barangay 01" the card would show "Barangay 01".

**TV pool tables (changed in batch 4, Kenji's decision of Dec 11, 2026).** The rehearsal found that
real-length names ("Dummy Barangay Team 01", "Barangay San Nicolas") wrapped to 3 lines in the TV's
pool tables, so each table showed places 1–2 and cut 3–4, at 1080p and 720p. Two changes:

1. The TV pool tables hide the event's shared prefix with the court cards' rule (`cardNames`):
   "Dummy Barangay Team 01" shows as "Team 01", "Barangay San Nicolas" as "San Nicolas". The full
   name is still in the row for screen readers. The phone board's Pools, the desk's Standings and
   the bracket keep full names. This changes the v22-9 note below for the TV pool tables only.
2. Safety net: if a pool table would still cut rows (long names with nothing shared), the TV
   measures it and drops to 2 pools a page, then 1, keeping the same pool on screen
   (`TvBoard` in `src/lib/tournament/public-board/Board.tsx`; the grid carries
   `data-pools-per-page`). With the long names above it ends at 1 a page (Pools · 1 / 8).

The upload hint now states the real limits (it used to say "100 extracted rows"): up to 200 rows
in the file, 100 teams per file, and 64 teams in a draft (`UPLOAD_LIMITS` in
`src/lib/tournament/upload/types.ts`; a unit test in `extract.test.ts` keeps the words and the
numbers together).

Run it alone: `npx playwright test e2e/tournament-rules-rehearsal.spec.ts --workers=1 --retries=0`
(against a running `npm run start`). Screenshots go to `test-results/t8-b4/`. The event-day
checklist for helpers is in `docs/RUNBOOK.md` (section k).

### Batch 5: player categories (RD-13)

The columns came in batch 1 (`20261212120100_tournament_player_categories`). Migration
`20261216120000_tournament_player_categories_rpcs` lets the RPCs read and write them. pgTAP:
`51_tournament_player_categories_rpcs`.

| Function | Started from | Change |
|---|---|---|
| `admin_update_tournament` | `20261205120000_tournament_drafts` | dropped and recreated with optional `p_player_categories`, `p_team_composition`, `p_category_renames` |
| `admin_save_tournament_team` | `20261205120000_tournament_drafts` | dropped and recreated with optional `p_player_categories` |
| `admin_import_tournament_teams` | `20261205120000_tournament_drafts` | optional `"categories"` per row |
| `admin_get_tournament_state` | `20261206120000_tournament_pool_draw` | a team carries `categories` only when it has some |
| `private.t8_team_categories` | new | checks one roster's labels |

- **Rules.** An event has 0–8 labels, checked by `t8_valid_categories`: 1–40 characters, no repeats
  in any case. The optional rule ("Each team has… 3 Intermediate + 3 Beginner") uses those labels,
  each with a count of 1 or more (`t8_valid_composition`). There is no stored team size, so the
  rule's total must be 64 or less (the roster limit).
- **A player's label** matches the event's labels in any case and is stored in the event's spelling.
  An unknown label, or a list whose length differs from the players', refuses the whole save or
  import (`invalid_player_categories`). Blank means "not set". A team whose labels are all blank
  stores `null`, the same as a legacy team.
- **Rename and remove.** `p_category_renames` (`{"old":"new"}`) carries the saved teams' labels across
  a rename. A removed label becomes "not set" on every team.
- **Only on drafts.** The writes go through `lock_tournament_draft`. An archived event refuses them
  with `tournament_archived`, even before the draft check.
- **The rule only warns.** A team that breaks it saves. Setup › Teams shows a warning chip in
  words ("2 Intermediate, 4 Beginner — rule says 3 + 3"). Screen 09's checks list it as a problem,
  and Save stays open.
- **Screens.**
  - Setup › Teams has a "Player categories" section (`CategoryFields.tsx`): add, rename and remove
    labels, and the "Each team has…" switch with a stepper per label.
  - "Add one team" and the review's open row have one select per player.
  - Upload asks for a Category column in the mapping only when the event has labels. It works in
    both layouts (a team's cell may list several, split on `,` `;` `/` `|`).
  - Paste reads "Name (Label)" for known labels only.
  - The code is in `src/lib/tournament/roster.ts` (`compositionCheck`, `compositionText`) and
    `src/lib/tournament/upload/layout.ts` (`Mapping.category`).
- **Public.** No public function changed. Categories never reach the board or the TV, with or
  without player names (pgTAP 51 checks it).

Specs: `e2e/t8-categories.spec.ts`. The behaviour test sets the labels and a rule, uploads a file
with a Category column, sees one advisory, saves, and fixes the team from Teams. The `@fit` test
covers Teams with the categories section and one chip. Screenshots go to `test-results/v22/t8-b5/`.

## v22-2 shared chrome (D48)

Open play and tournament screens now share the v22 chrome: a 52 px transparent TopBar with a
named glass Back pill and 44 px icon circles, ink-on-selected-fill tab bars, an opaque sync pill,
and glass bottom toolbars. Glass is .78 in light and .86 in dark, with an opaque fallback when
filters are unavailable or the device requests reduced transparency/more contrast. Glass is
restricted to floating controls, not match data or forms.

`BottomSheet` keeps its native modal dialog and adds a floating medium detent, a full-height large
phone detent, a persistent ×, keyboard focus wrapping, and a swipe-down shortcut on its header.
Its body scrolls independently of the header. `ActionMenu` reuses this sheet on phones and a
compact dialog on desktop. Court menus keep the same Match and Cancel call actions.

The current routes, tab counts, centre Add players action, event data and RPCs are unchanged.
The later v22 batches own Home's navigation changes, the five-tab event shell and screen layouts.
Teams' add-method picker, Arrivals' filters and public phone-board views use `SegmentedTabs`
(tablist/tab with arrow-key navigation). Settings choices remain radio groups. Members, walk-in
member lookup and Arrivals use the shared capsule `SearchField`.

For a safe component exercise, open `/design-system`, scroll to Chrome, open either sheet, scroll
its dummy list, then close with ×, Escape or a downward drag on the header. No database is involved.
Verification screenshots and glass measurements belong in `test-results/v22/v22-2/`.

## v22-3 Home and Settings (D48, UD-1–3)

Signed-in club staff, platform admins and assigned scorers enter the same Home route. A
clubless admin or scorer can open Settings from their avatar and sign out there. Club actions
appear for club members. The tournament tile opens the admin list for platform admins, the
assigned court for a scorer with one event and one court, or My tournaments for other scorers.

Home uses the Manila date, the verified account's first name and the club subtitle. The live
tournament hero uses the saved desk stage for a drawn event with confirmed rules and a
pending final. When multiple events qualify, the hero shows the newest one. The tile gives an
exact event total and a live indicator. Recent sessions shows four rows, with See all
expanding the existing ten-session history. Repeat appears only on the newest finished
session in Recent sessions and copies it via the D18 form. Upcoming uses plain session links.

The phone club tab bar is retired. Members and Settings have a Back pill, and the desktop
sidebar keeps the club links. Settings shows the name and email in a static account row.
Authorization and event data still come from the existing Supabase membership checks and RPCs.

## v22-4 Tournaments list (D48, UD-6–8, UD-16)

Platform admins open Tournaments from Home. Search matches event names across the selected
Active, Drafts or Archived view. Each row shows its date, court count and phase. An event with one
pool and one qualifier is Finished when its eligible pool fixtures are done. Events with more than
one qualifier still need a settled final.

Drafts can be permanently deleted after reviewing the event name and team count. Drawn events can
be archived when no match is called or playing. An unfinished event has an explicit warning. Each
swipe action is also in the row's actions menu. The event's own menu and Setup offer archive, and
the Archived list offers Move back to Active.

Archived events retain their fixtures, standings and scores. The desk and advancement are
read-only. A published board stays public and its settings remain editable. Restoring brings
the event and its saved results back to Active. All three actions use platform-admin RPCs.
The database checks the revision and enforces the read-only state in the write transaction.

Migration `20261215120000` makes `public.tournament_score` a thin archive wrapper. The scoring
body from `20261208120000` moved unchanged to `private.tournament_score_pre_archive`, which
calls `private.tournament_score_t3`. Make future scoring changes in those private functions.
Keep the public wrapper as the archive check and delegation point.

The archive guards allow two auth-cleanup exemptions only in nested triggers
(`pg_trigger_depth() > 1`):

- The tournament guard lets foreign-key cleanup clear `archived_by` and `created_by`.
- The related-row guard lets cleanup remove the deleted user's scorer assignment and clear audit `actor` references while preserving the audit rows.

## v22-5 Overview and event navigation (D48, UD-8, UD-13, UD-14)

Once a draw is confirmed, the same five phone tabs link to Overview, Courts, Arrivals, Standings
and Setup. The bar stays visible while scrolling those screens. On desktop, the event sidebar
replaces club navigation and stays in place on Teams, Draw, Public board and Event details.

Overview shows the event name, date and configured courts, a single next action, progress and
arrivals. Each event destination uses the same unique icon across the phone bar, sidebar
and Overview rows. Captions show the current match stage and how many teams still need to
arrive. The desktop layout shows courts currently playing and assigned scorers, along with
the matches on court. Public
board settings are linked from Overview. Scorers are in Setup. Archived Overview shows the
read-only notice and offers Move back to Active in the event menu.

A pools-only event has one pool and one qualifier. Overview and Standings show Done after its
eligible fixtures finish. A confirmed qualifier supplies the champion. Until advancement rules
are confirmed, a sole leader by wins can also be shown without applying a tiebreaker. A tie
without a resolved winner points admins to Standings. This batch uses the existing read RPCs.

Local verification passed lint, typecheck, the production build and 986 unit tests in 93 files.
After review, full Playwright passed 148/148 in 8.9 minutes with three workers and zero retries. Open-play
Dry Run passed in 1.1 minutes. One earlier run lost Dry Run trace files when another run started
before teardown. A separate run found that the open-play archive test could reload while the
last row was optimistically hidden. The test now waits for Undo to become enabled before
checking persistence on reload.

Screen 03 and W1 passed 32 cases at 360, 390, 430 and 1440 px, 100% and 200% text, in
English and Taglish and both themes with a long name. The check also compared all nine icon
shapes across surfaces and verified the localized stat captions. The minimum computed tab-label contrast
over the hero is 4.86:1 in light mode and 7.44:1 in dark mode. Screenshots and logs are in
`test-results/v22/v22-5/`.

## v22-6 Courts and Arrivals (D48, UD-10, UD-11)

Courts shows the desk's save status and counts by court state. All, Free, Playing and
Called filter the cards without changing the suggested matches. An eligible suggestion
can be called from the card, with Choose another match in ⋯. A free court without a
ready suggestion shows a Choose match capsule. The picker gives the reason each
blocked match has to wait. The ⋯ on a called court contains
Read aloud and Cancel call. Playing cards show the current game and its scores, the
scorer assignment, and changes still in the desk device's outbox. Desktop shows three
columns when there is room, and a single visible court fills its column.

Arrivals groups teams into Not here yet and Here. Search matches team and player names.
A check circle records arrival and offers Undo. A called or playing team remains
locked, with the court and reason shown. Recorded arrival times use Asia/Manila time.

The database still decides whether a team can be called, started or checked in. Desk
changes use `admin_tournament_desk`; scoring actions use the existing outbox and
`tournament_score`. The desk refreshes with `tournament_desk_state` after actions and
every two seconds. This batch has no migration.

The screen 04–06 and W2 fit check covers 192 views using dummy events with one and six
courts at 360, 390, 430 and 1440 px, at 100% and 200% text, in English and Taglish and
both themes. A long team name in a waiting reason previously widened the court grid
and moved touch targets. The test includes a guaranteed waiting team with a long
unbroken name and checks overflow before opening the picker.
Run it with `npm run test:fit -- e2e/v22-courts.spec.ts` against local Supabase.
Screenshots go to `test-results/v22/v22-6/`.

Local verification passed lint, typecheck, the production build and 986 unit tests in 93 files. The focused
Playwright run passed 5 of 5, including the fit matrix. The full Chromium suite ran
against local Supabase with three workers and one retry. It passed 148 tests on the
first attempt and the last two on retry (150 total, 10.2 minutes). Both retries were
in Open Play's `wait-for-call.spec.ts`: All off missed the walk-in confirmation for
Cy even though he was in the queue, and Winners stay timed out waiting for Add
walk-in. One earlier full run hit a five-second timeout waiting for the All off
player's queue position. Both tests passed all three isolated runs each.

The release review added a neutral Choose match action for free courts without a ready
suggestion. The updated branch passed lint, typecheck, build, 987 unit tests in 93 files,
the 192-view fit matrix and all 150 Playwright tests on the first attempt (9.3 minutes).

## v22-7 Standings and Setup (D48, T8)

Standings has separate Pools and Knockout views. The native pool picker shows how
many fixtures in that pool have finished. The table shows the configured advance
line and the saved tiebreak order. The qualifier check uses the saved results, and
G± appears when Game difference is in the rules. The Knockout view groups matches
by round. Confirm knockout, Draw and Redraw use a hero action when available.
Archived events keep their saved standings and bracket for reference.

Confirm knockout keeps Rules, Seeds and Review. The rule sheet has seven tiebreak
slots, and the first-round and later-round draws use the same labeled team
pickers. Preview, acknowledgment, stale-state validation and confirmation still
use the existing advancement actions.

Setup groups settings under Event, Teams, People and Records. Scoring, rest and
court count use their existing Save buttons. The named Games list, Game over?
and Copy event scoring are available in the existing forms. The archive action
has its own row and footnote. This batch has no migration.

Run the local fit checks with `npm run test:fit -- e2e/v22-standings-setup.spec.ts`.
The matrix covers 360, 390, 430 and 1440 px at 100% and 200% text, in English and
Taglish and both themes, with pools of four and five and G± on and off. Screenshots
go to `test-results/v22/v22-7/`.

Final local verification passed lint, typecheck, the production build and 989
unit tests across 93 files. Full Playwright passed 153 of 153 on the first attempt
in 11.6 minutes, including the fit matrix and archived Standings regression.
The fit matrix saves 352 screenshots. Its cases run in sequence after concurrent
matrix requests hit the local PostgreSQL statement timeout (57014).

## v22-8 Scorer and Teams (D48)

Scorers see their court, pool or knockout round, current game and game tally. A named game
shows its target, and the leading score pad uses lime. Game over, Start game and Send final
result use the shared sheet. Undo, Fix score, the outbox and the count of unsent points still
use the same scoring operations.

Teams keeps Upload, Paste and Add one team. The upload shows the file name, size and source
row count, with a collapsed column mapping once the preview is ready. The preview puts rows
needing a look before the other teams, and Fix opens that row's existing editor. Save stays
in the glass footer. The advisory review counts teams and players, compares team sizes with
the event's configured total or the list's most common size, and calls out names that repeat
across teams even when their accents differ. It preserves the original spelling.
When team sizes are equally common, the review uses the larger of the tied sizes.

The event total can use the sum of the existing composition counts. Category-by-category
matching stays in T8 batch 5. Suggestions do not add any save gates. Existing roster
limits, required fields, extraction review and duplicate acknowledgement still apply and
the server repeats them before the same import RPC. This batch has no migration.

The screen 09–10 fit tests are in `e2e/v22-scorer-teams.spec.ts`. They use a 32-team dummy
file with two advisory rows and a scorer on a named deciding game, both saved and with three
unsent points. Screenshots go to `test-results/v22/v22-8/`.

## v22-9 Public board and TV (D48, UD-9, UD-12)

Migration `20261215120100_tournament_board_display.sql` adds the board's display:
`display_locale` (`en` or `fil`, default `en`) and `display_theme` (`light` or `dark`, default
`light`) on `tournament_publications`. `admin_set_tournament_board_display` saves both with the
settings revision check, marks the board dirty (not the derived standings) and refreshes the
snapshot at once. The snapshot's `event.display` carries them to the public board. The two
functions it replaces, `admin_get_tournament_publication` and `private.t5_refresh`, start from
their latest bodies (20261209120000 and 20261212120000), with only the display lines added.
pgTAP: `supabase/tests/database/50_tournament_board_display.test.sql`.

Screen 11 (`/admin/tournaments/[id]/board`, "‹ Overview"): a Published switch with its
footnote; Display (Language pop-up, Theme Light · Dark, Player names with the consent form);
Share once published (Copy link, Show QR code in a sheet, Open TV view ↗ in a new tab). There
is no phone preview (backlog 5).

Board display (UD-9): the TV always shows the board's language and theme. On a phone they are
the starting values, and a viewer's own EN | TL or theme switch wins on that device. The page
sets `data-page-lang` and `data-page-theme` (with `data-page-theme-force` on the TV) on
`<html>` before paint, and `src/lib/theme/theme.ts` and the I18n provider respect them.

Back to event (backlog 3): Open TV view and the TV's phone link carry `?desk=<event id>`. The
server shows "Back to <event>" only when the signed-in user is a platform admin of that event
(`admin_get_tournament_publication` returns the same board code). It is a top bar on the
phone and sits top right on the TV. Nobody else sees anything.

TV (§6, UD-12; supersedes PD-12): no auto-slide. It opens on Courts, and the bottom row has
the view buttons (Courts · Pools · Follow on your phone · Bracket), a ‹ Pools · 1 / 2 › pager
when a view has pages, Fullscreen and Open phone board. ← → step through every page, and Home
goes back to Courts. Up to 16 courts show on one screen (1 × 1, 2 × 1, 2 × 2, 3 × 2, 4 × 2,
4 × 3, 4 × 4); above 16 they spread over pages (17 is 9 + 8). Cards get denser from 9 courts.
A desk call shows the Now calling banner over the current view for 10 s without changing the
view. T8 game names and the "Drawn after…" placeholders are unchanged.

Court-card names (TV and phone board): when every team in the event starts with the same
word(s), the cards hide them ("Barangay San Nicolas" → "San Nicolas"; case and trailing
punctuation are ignored, so "Brgy." = "brgy"). Every name keeps a word with a letter ("Team 1"
stays whole). The full name stays for screen readers on the card, and everywhere else
(Standings, Pools, the bracket, Now calling, Up next). **Changed in T8 batch 4:** the TV's pool
tables use the same rule, with a fewer-pools-a-page safety net (see T8 › Batch 4); the phone
board's Pools and the desk's Standings keep full names. The rule is `cardNames` in
`src/lib/tournament/public-board/names.ts`. On the TV a team name may use 2 lines. If either
name on a card needs more, both drop one type step, and only then end in "…". A called court
shows one "vs" on the net between the two names.

Specs: `e2e/v22-board-tv.spec.ts` (@fit for screen 11 and the TV at 1280×720 and 1920×1080 for
2, 6, 8, 12, 16 and 17 courts, EN and TL, light and dark; behaviour for the board display and
Back to event). The TV specs that stepped the slide clock now use the buttons and keys.
Screenshots go to `test-results/v22/v22-9/`.

### TV themes: Line court and Night court, and the Now calling marker (no migration)

One TV layout, two looks chosen by the board's theme (UD-9; the TV forces it, a phone may
override it). Layout, sizes, paging and polling are unchanged; the phone board doesn't change.

- **Light, "Line court":** a white court in faint lines (outline `#c9cec6`, side and service lines
  `#dde1d9`, kitchen `#f1f9e1`) with a solid ink net, the one strong line. Names and players in
  ink; the leading score ink, the other `#858b86`, a tie both ink. Lime is never text on white.
- **Dark, "Night court":** the green court (`#24583d`, kitchen `#2e6b4a`), white lines (side 45 %,
  service 30 %) and a solid white net; names white, the leading score lime, the other white 55 %,
  a tie both white.
- The colours are TV-only variables on `.tv-board` in `globals.css` (re-lit for
  `data-theme="dark"`); `MiniCourt` draws them only with `tone="tv"` (open play keeps its court).
  Lines have an even width at any size (`vector-effect: non-scaling-stroke`). Each half's name,
  players and score sit on a backing in the court's own fill, so no line crosses them.
- **A called court:** a 3 px amber ring (`warn-dot`) and the meta line "Go to Court N" ("Pumunta
  sa Court N").
- **Now calling marker (D2):** the 10 s banner is unchanged. After it, while a match is still
  `called` on a court, the header shows "Now calling: Court 4" or "Now calling: Courts 4 and 7"
  (`courtsText`), top right, amber with dark text. The court is Large Title (51 px on 1080p). It is
  not a live region (the banner already announced the call) and has no motion. It sits out of the
  flow over the header's right side (left of Back to event for an admin), so the header never
  changes size and nothing below it moves; a long event name goes under it while a match is
  called. It goes when the match starts (`callingCourts`).
- **Players (D3):** on full cards a pair's names (17 px, 25.5 px on 1080p) are never cut; if a half
  doesn't fit, the team names step down first. Names break only between words; a word too wide
  for its half steps the names down first. The step is measured again when the court's size
  changes (the TV's zoom applies after the first layout). The DreamBreaker order keeps "+N".
- **Pools:** white panels in light; dark green panels (`#1a3326`) with white text in dark, where
  muted text, separators and chips are re-lit for the green. The stat columns are 48 px, so the
  longest names ("San Francisco B", "Bagumbayan B") keep one line at 1280×720 and 1920×1080. The
  footer's advance line names the stage first ("Round of 16: top 2 of each pool"), so the
  controls row never cuts it off.
- Contrast for every new pair is checked from `globals.css` in
  `src/lib/tournament/public-board/tv-theme.test.ts`. The amber ring is 2.93:1 on a white card:
  it is decorative, next to the "Called" word and "Go to Court N".
- **Meta line (review fix):** the games count comes first, "Games 1–0 · Game 2 · Beginner",
  "Games 2–2 · Game 5 · DreamBreaker · to 21", so only the tail (a game name, "to 21") is ever cut.
- **Letter suffixes (review fix):** on screen, a team's last word of 1–2 characters ("A", "B", "II")
  is joined to the word before it with a no-break space (`keepSuffix` in `names.ts`, used by
  `CardName`, TV and phone), so "Bagumbayan A" never wraps to "Bagumbayan" / "A". When the joined
  name is still too wide for a TV half, both names drop a third type step (full cards: 20 → 17 →
  15 px at 720p) before any word may break; `v22-board-tv.spec.ts` fails if a suffix sits alone on
  a line. Display only:
  stored names, search and sorting are unchanged, a no-break space is read as a space, and when a
  prefix is hidden screen readers get the plain full name.

### TV polish (no migration)

Five TV-only changes approved by Kenji (TP1–TP5). The phone board doesn't change; nor do the
database, RPCs, polling, the theme setting, paging or the Now calling banner and marker.

- **TP1, team names only before the lock:** a TV court card no longer shows the whole roster
  under each team. After the line-ups are locked it shows the current game's pair, as before.
- **TP2, the controls hide themselves (replaces "the controls row is always there"):** the
  controls row (views, the ‹ 1/2 › pager, Fullscreen, Open phone board) and an admin's "Back to
  event" show for 8 s after the TV opens, then hide. A pointer move or press, a touch, the wheel or
  **any key** (a remote's arrows and OK) brings them back; they hide again 5 s after the last
  activity. They never hide while keyboard focus is inside them (focus-visible, so a mouse click
  doesn't pin them), while a pointer is over them, or while the fullscreen error shows. Hidden is
  opacity 0, `visibility: hidden` and no pointer events: they stay in the page and keep their
  place, so the board never moves. The arrow keys page while they are hidden. With reduced motion
  they show and hide without a fade. Timers: `auto-hide.ts`; wiring: `useAutoHideControls` in
  `Board.tsx` sets `data-controls="hidden"` on the board straight from the event listeners (a Tab
  from a hidden row finds it visible before the browser moves focus); look: `globals.css`.
- **TP3, Up next:** the Courts footer shows "Up next" and up to 3 matches in 3 equal columns, each
  the teams as on the cards (shared prefix hidden, `keepSuffix`), cut only at the column's edge,
  and under it "Court 7, when it's free" (the free court `nextHere` gives it) or "Waiting for a
  court" (`upNextItems`). None: "No matches waiting." The footer row is one fixed height (44 px at
  720p, so 66 px at 1080p) in every view, 8 px more than before (the courts grid went from 554 to
  546 px at 720p); the Pools footer keeps its advance line. The footer line takes the whole width;
  the controls sit over its right end on the page's colour while they show, so most of the time
  (controls hidden) the three matches show whole. *Replaced by TQ4 (Later) and TQ2 (the controls
  moved to the top) in TV polish 2.*
- **TP4, Night court page:** in the dark theme the whole TV is green: page `#12261b`, cards and
  panels `#1a3326`, white text, muted `#a3aea6`, chips `#2c4637`. The court drawing, the amber
  marker and the lime Playing pill are unchanged; the light theme is unchanged. Every text and
  background pair is checked in `tv-theme.test.ts`.
- **TP5, a free court:** the same drawn court at 35 % opacity, with "Next here" and the match (up to
  2 lines), or "Available", centred on a backing in the card's colour. The "Free" pill stays. Above
  12 courts (compact cards) it stays the text-only card.

### TV polish 2 (no migration)

Five more TV-only changes approved by Kenji (TQ1–TQ5). The phone board, the database, RPCs, polling,
the theme setting, paging, the Now calling banner and marker, and the auto-hide timing (TP2) don't
change.

- **TQ1, Back in the controls:** an admin's "‹ Back" (accessible name "Back to <event>") is the first item
  of the controls pill, with a hairline divider after it. The header keeps no space for it: the event
  name starts at the courts' left edge for everyone.
- **TQ2, the controls in the header's second line (Kenji's follow-up decision: the controls never cover
  a court card, the Later row or the Now calling marker, even while shown):** the pill takes the place of
  "● Live · updated … · Pool play · …". While the controls show, that line is hidden and the pill is in
  its spot; when they hide, the line comes back (a crossfade; instant with reduced motion). Same timing
  and holds as TP2. The pill is compact: 32 px buttons at 720p and short TV labels (Back, Follow,
  Fullscreen, Phone board; the accessible names stay whole). Measured at 1280×720 and 1920×1080 with the
  longest event name in the fixtures and the marker shown: the line is 25 px tall and the pill 34 px, so
  it starts 2 px above the line (2 px clear of the name) and ends 5 px above the courts; the room from
  the name's left edge to the marker is 928 px (EN) / 914 px (TL) and the pill is 521 / 610 px with
  Back. The header is 70 px with the controls shown or hidden and the courts grid stays 546 px (no
  reserved row, plan B not needed). On Pools the pill never touches the stage bar. On the TV the live
  line is plain text now (no Update details or Check now: any touch or key puts the controls in its
  place, so it could not be pressed); the TV checks for updates every 2 s and "Updates delayed" stays loud.
- **TQ3, glass on the pill only:** the card's colour at 80 % (light) or 82 % (dark), a 16 px backdrop
  blur and a 1 px hairline (`--tv-glass`, `--tv-glass-border`, `[data-tv-glass]` in `globals.css`).
  Without `backdrop-filter`, or with reduced transparency or more contrast, it is the opaque card. Its
  text is checked over the worst colour behind it, solid (the lime Playing pill, the white and green
  courts, the net, the page, the cards, the amber call, the hero badge, white and black;
  `tv-theme.test.ts`): light 11.55:1 (selected button 10.09:1), dark 7.68:1 (selected 5.53:1). The
  fullscreen error sits inside the pill on the opaque card. Nothing else on the board is glass.
- **TQ4, Later (replaces TP3's Up next):** the Courts footer shows "Later" ("Mamaya"): the queue minus
  every match a free court card already shows as "Next here" (`laterQueue`, over all the event's courts),
  so no match is on screen twice and each one says "Waiting for a court". 3 a set in 3 equal columns
  (`laterSets`); more than 3 make sets that change every 8 s, with "1/3" (read as "Set 1 of 3"). One set
  doesn't page; an empty queue leaves the row empty at its height (44 px at 720p), so the courts never
  move. No scrolling or marquee: a set swaps, with a short fade only when motion is allowed. Not a live
  region. The paging stops while the controls show, and a set gets its full 8 s after they hide. The
  Pools footer keeps its advance line.
- **TQ5, a letter stays with its name:** on a TV court card a 1–2 character last word ("A", "II") is
  never split from its name. At the smallest type step such a name still breaks only between words; if
  it doesn't fit even then, one more step cuts the base on one line and keeps the letter: "Pinagbuha…
  A" (`splitSuffix` in `names.ts`, `ClippedName` in `tv.tsx`). Screen readers get the plain full name.
- **Pools › Live courts:** team names keep a 1–2 letter last word with the word before it (`keepSuffix`),
  so "San Roque A" never ends a line with "A" alone. Display only.

## Open questions (asked to the organizers)

1. What a barangay team is: one doubles pair, or a squad playing several categories (men's, women's,
   mixed) per tie. **This changes the data model** (a "tie" holding several games); design T1 so a team has
   a list of players and a match can later hold several games.
2. Scoring: points per game (11, 15, 21), one game or best of three, rally or side-out.
3. Pool tiebreakers. 4. Round of 16 pairing. 5. Third-place match.
6. Date, start time, venue, court count, one day or more. 7. Time limit and rest between games.
8. Late arrival and forfeit rule. 9. Team list source and format. 10. Who draws the pools.
11. Venue internet. 12. Public display of player names (Data Privacy Act; mention it at registration).
13. Who scores per court and who is on the desk? 14. Which information should stay on the shared TV:
    current matches, standings, or both? Should it also show recent results or the knockout bracket?

## Risks

- Supabase free plan limits concurrent Realtime connections; a crowd watching the board may hit it. Load
  test in T6 and consider the Pro plan for the event.
- Vercel Hobby is non-commercial; if the event becomes paid work, move to Pro first.
- A new feature failing in front of a municipal crowd: dry run with real devices before the day.
