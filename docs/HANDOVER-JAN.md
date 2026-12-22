# January hand-over (Kapatid Cup, Jan 24)

From Dec 24, Kenji and Codex run Pilaball without Claude. This guide is enough on its own: read it top to
bottom once. The batch-by-batch notes at the end are history, for when you need the detail of one change.

| Date | What happens |
|---|---|
| Jan 17–19 | Setup in the live app: event, teams, draw, rules, line-ups ([KAPATID-CUP-SETUP.md](KAPATID-CUP-SETUP.md)) |
| Jan 20–21 | Dry run with the real phones, scorers, TV and projector |
| Jan 22 | **Code freeze** and **backup**. No merges or `db push` until the event is archived |
| Jan 24 | Kapatid Cup: 32 teams, 8 pools of 4, 8 courts, top 2 to the Round of 16 |

Other documents:

- [docs/KAPATID-CUP-SETUP.md](KAPATID-CUP-SETUP.md): every setting, screen by screen, in order.
- [docs/RUNBOOK.md](RUNBOOK.md): release, rollback, backups, incidents, and the event-day checklist (section k).
- [docs/guides/](guides/): one-page printable guides for the scorer, the desk and the director (EN + Taglish).
- [docs/qa/2026-12-final-check.md](qa/2026-12-final-check.md): the last full test run before the hand-over,
  and the production smoke checklist.
- [CLAUDE.md](../CLAUDE.md): the project rules (Codex reads them too, through AGENTS.md).

[Approved decisions](#10-decision-log-do-not-change-without-kenji) ·
[January plan](#11-january-plan) · [PR review checklist](#12-pr-self-review) ·
[Codex: Desk 2.0 prompts](#13-codex-desk-20-prompts).

## 1. Hard rules for January

1. **No new features and no refactors.** Only fix a real bug that would hurt the event, as small as
   possible, with a test that shows it. The three approved exceptions are in [AGENTS.md](../AGENTS.md).
   The UI-only Matte public board redesign is done (merged in #80–#82), and so is the UI-only admin
   polish (design section G, [decision log](#admin-polish-kenji-dec-21-2026)). Desk 2.0, the laptop
   desk UI only, is the one still open; the Jan 10 review deadline now applies to it only
   ([spec](specs/desk-2.md), [decision log](#desk-20-kenji-dec-22-2026)).
2. **Agents never run `--remote` commands**: no `db push`, `db dump`, `migration list --remote`, `config push`,
   `link`. Only Kenji runs them, by hand, following section 3.
3. **Never update the Supabase CLI before the event.** It is 3.3.0 (`npx supabase --version`). The commands in
   this guide and the RUNBOOK were checked with that version. The CLI will say "A new version is available":
   ignore it until February.
4. **Never commit `work/`** (someone else's scratch folder), `.env.local`, backups, or any secret. The repo
   is public. Dummy data only, emails `@example.com`.
5. **Never merge without the release order** in section 3. The database goes first.
6. **Code freeze from Jan 22** until the event is archived.
7. Commit or push only when Kenji asks for it in that prompt.

Use one agent in the repo and on local Docker at a time. Start each task on a new branch from current
`main` in `~/PickleBallSystem`. Before editing, restate the task and list the files you expect to change.
If a product decision is open, give Kenji the options and a recommendation, then wait for his choice.
Keep fixes small and leave dependencies and the CLI pinned through the event.

## 2. What's built

These batches are merged into `main` through PR #87. The final check linked above covers an earlier
baseline. See the linked PRs and section 9 for the later verification.

| Batch | PR | What it does, in plain words | Migration |
|---|---|---|---|
| A · Pre-event polish | #61 | Plain-language Confirm knockout (Rules → Matchups → Review, Reason filled in). Quick-add chips for player categories. A scorer's account without a club gets a proper sidebar. Runbook: publish the board and print the QR in "The draw". | none |
| B · Scale rehearsal | #62 | Test code only: `npm run test:tournament:scale` plays a 32-team event with 8 scorer phones at once, the desk, the TV and 3 phone boards. | none |
| C · Scale fixes | #63 | The desk downloads only what changed (desk traffic from ~1.3 GB/h to ~44 MB/h). The public board keeps one shared copy per server. The TV "Now calling" banner groups calls and never covers the courts. Tabs never break inside a word. | `20261217120000_tournament_desk_poll` |
| T1 · Director unblock | #64 | Setup › Knockout rules row. Exceptions links to it while the rules aren't confirmed. Standings › "Needs a decision" lists every open decision across pools. The affected match defaults to the next unplayed one. Exact error words. | none |
| Tiebreak quotients | #66 | Two optional tiebreakers: Point quotient and Game quotient (all games). | `20261218120000_tournament_tiebreak_quotients` |
| T2 · Courts tells the truth | #67 | Courts names each absent team that is holding matches, with a link to its check-in. Waiting to play explains every hold. Called matches show their age (amber at 10 min). One set of words: Called / Coming up. | none |
| T3 · Compact Arrivals | #68 | One card per team, "All here" in one tap, Players for one-by-one check-in (5/6 is fine: the team can be called with a warning). Search and pool filters. | `20261219120000_tournament_player_attendance` |
| T4b · Bowl draw | #69 | Draw › Enter the bowl draw: tap teams into pools as the slips come out (Pool by pool, or One per pool). Undo, resume after a reload, swap in review, and a projector view. | none |
| T4 · Scorer and Setup | #70 | The scorer's game-end buttons never need a scroll. Game over, next game and the final result also queue offline. Setup › Scorers › Recently signed in (a picker instead of typing emails). DreamBreaker preset for game 5. Setup › Number of courts. | `20261220120000_tournament_recent_scorers` |
| Line-ups | #71 | Who plays each game: paste all teams' line-ups, fix one team, lock before the event (or automatically at the first match). After the lock a change needs a reason and is logged. Shown on the scorer, the desk, an A4 referee sheet, and (after the lock, with player names on) the public board and TV. | `20261221120000_tournament_lineups` |
| TV themes | [#73](https://github.com/Densya12/pickleballsystem/pull/73) | The organizer's board theme picks Light “Line court” or Dark “Night court.” Called cards get an amber ring and “Go to Court N.” The amber call marker stays after the 10-second banner while the court is still called. | none |
| TV polish | [#74](https://github.com/Densya12/pickleballsystem/pull/74) | Hid the roster before line-up lock, added auto-hide for TV controls, deepened Night court panels, and gave free courts a faded drawing and “Next here.” Introduced an Up next footer, replaced in #76. | none |
| TV header controls and Later | [#76](https://github.com/Densya12/pickleballsystem/pull/76) | Glass controls take the live status line's place in the header. Admin Back comes first. Later pages through three matches at a time and omits each free court's Next here. | none |
| Scorer court chips | [#77](https://github.com/Densya12/pickleballsystem/pull/77) | Court labels stay on one line in a sideways-scrollable row. The selected court scrolls into view. | none |
| Open play OP1 | [#78](https://github.com/Densya12/pickleballsystem/pull/78) | Staff can mark a called player Not here, replace court players, undo a change, and pause or remove a waiting player from the queue row. | `20261222120000_open_play_organizer_control` |
| Matte public board (TV + phone) | [#80](https://github.com/Densya12/pickleballsystem/pull/80) | The public board on the TV and on phones gets the Matte look, light or charcoal, following the organizer's theme. The TV shows eight courts in a 4×2 grid (paged for bigger events). Pools fit on two pages, and a Coming up ticker runs along the bottom. | none |
| Matte phone court card | [#81](https://github.com/Densya12/pickleballsystem/pull/81) | Phone court cards are simpler: the points sit on the team rows, with one line under them for games won, the game and its name, then the pool and round. | none |
| Coming-up ticker speed and pause rules | [#82](https://github.com/Densya12/pickleballsystem/pull/82) | The Coming up ticker moves at one set speed and keeps moving while the TV controls show. Space, hovering over it, or opening the QR pauses it. Reduced motion still shows still pages of three. | none |
| Admin polish (section G) | [#83](https://github.com/Densya12/pickleballsystem/pull/83) | On a laptop the sidebar collapses to an icon rail (Cmd/Ctrl+\\ too). Home gets a Tournaments tile for admins and scorers. The Tournaments page is redone, on phones too. | none |
| Sidebar motion | [#84](https://github.com/Densya12/pickleballsystem/pull/84) | The sidebar opens and closes smoothly: icons stay put, words clip and fade instead of wrapping, and the page content moves only once. | none |
| Desk top bar on a laptop | [#85](https://github.com/Densya12/pickleballsystem/pull/85) | On a laptop the sticky top bar no longer shows the big title through it. The small bar appears, solid, only once the title has scrolled away; the save chip sits beside the title until then. | none |
| Categories then upload | [#86](https://github.com/Densya12/pickleballsystem/pull/86) | A file chosen right after saving categories is no longer lost. Adding teams waits, with "Saving categories…" on screen, until the save has fully landed. | none |

Older work (open play, tournament mode T1–T8, the v22 "Apple feel" design) is described in
[docs/TOURNAMENT.md](TOURNAMENT.md) and [docs/SPEC.md](SPEC.md).

**Check before January:** the cloud database must have every migration up to
`20261222120000_open_play_organizer_control`. Kenji checks the Local and Remote columns as described
in section 3. If a merged migration is missing from Remote, use the recovery row in that section
before anyone relies on the affected feature.

## 3. How to release (Kenji only)

The same order as [RUNBOOK section b](RUNBOOK.md#b-release-checklist), with what to do when something
looks wrong. **The database goes first: `db push` before merge, never after.** The new app code expects
the new database.

1. **Review** the pull request: the diff, and every new file in `supabase/migrations/` (read the SQL).
2. **CI is green**: both jobs, `check` (lint, typecheck, unit, build) and `db` (pgTAP).
3. **See what the cloud database is missing.** From the repo folder, on `main` after `git pull`, then
   switch to the PR's branch:

   ```bash
   git checkout main && git pull
   git checkout <pr-branch> && git pull
   npx supabase migration list --remote
   ```

   The table has a Local and a Remote column. Expected: every row has both, except the PR's own new
   migration(s), which show only under Local, at the bottom.
4. **Only if the PR adds migrations**: back up first (section 6), then:

   ```bash
   npx supabase db push --remote --dry-run   # lists what would be applied: only the PR's migrations
   npx supabase db push --remote
   ```

   Type the database password when asked; never put it in the command. **Always write `--remote`**:
   without it the CLI pushes to the local database (it says "Local by default"), and the cloud stays
   behind.
5. **Merge** the pull request on GitHub. Vercel deploys `main` (about 2 minutes).
6. **Pull** the merged `main` on the Mac: `git checkout main && git pull`.
7. **Smoke test** the live site with the checklist in
   [docs/qa/2026-12-final-check.md](qa/2026-12-final-check.md#production-smoke-check-for-kenji-read-only-your-own-test-tournament) (read-only, on
   your own test tournament). Check Vercel › Deployments › the new deployment › Logs for errors.

**If `migration list` shows something unexpected, stop. Don't push, don't merge.**

| You see | What it means | What to do |
|---|---|---|
| A row with only **Remote** | The cloud has a migration this branch doesn't have (pushed from another branch or computer). | `git checkout main && git pull`, then update the PR's branch from `main` and look again. If it's still there, ask before doing anything. |
| Rows with only **Local** that are **not** in this PR | An earlier PR was merged without its `db push`. The live app is already ahead of the database. | Back up, then `db push --remote --dry-run`: it should list those older migrations first, then the PR's. Push. Then smoke test at once. |
| The PR's new migration is **older** than the newest Remote row | Its timestamp is too early. `db push` refuses (it would need `--include-all`). | Don't use `--include-all`. Rename the PR's migration file to a timestamp later than the newest one (it hasn't reached the cloud, so renaming is allowed), let CI run again, then start over at step 3. |
| An error, or a login / link prompt | The computer isn't signed in or linked. | `npx supabase login`, then `npx supabase link --project-ref <ref>` (the ref is in the dashboard URL). Never paste the password into a chat or a file. |

**Rollback** is in [RUNBOOK section c](RUNBOOK.md#c-rollback): the app rolls back in Vercel; the database
never rolls back, it is fixed forward with a new migration.

## 4. Migration rules (any new SQL)

Only for a real event-day bug, and never after Jan 22.

1. **A new file**, never an edit to one already pushed: `supabase/migrations/<timestamp>_<name>.sql`, with a
   timestamp **later than the newest file** (today `20261222120000`), e.g. `20261223120000_fix_….sql`.
2. **Start every `create or replace function` from its LATEST body.** A function is often replaced by several
   migrations. Find the newest:

   ```bash
   grep -ln "create or replace function public.tournament_desk_state" supabase/migrations/*.sql | tail -1
   ```

   Copy the whole function from that file, change only what you must, and **diff** before and after:

   ```bash
   diff <(sed -n '/function public.tournament_desk_state(/,/^\$\$;/p' supabase/migrations/<latest>.sql) \
        <(sed -n '/function public.tournament_desk_state(/,/^\$\$;/p' supabase/migrations/<new>.sql)
   ```

   Only your lines may differ. Starting from an older copy silently undoes later batches (for example the
   line-ups or the desk poll).
3. Keep the patterns: `security definer`, `set search_path = ''`, `private.assert_platform_admin()` for desk
   writes, the revision check, and the archive guard. RLS on, no direct grants on new tables.
4. **pgTAP tests** for the change in `supabase/tests/database/`, then `npm run test:db` and
   `npm run db:types`.
5. Apply locally with `npx supabase migration up` (local by default; never add `--remote`), or
   `npx supabase db reset` for a clean local start.
6. Kenji reads the SQL before `db push` (section 3).

## 5. Platform admins

Platform admins run the desk (Setup, Courts, Arrivals, Standings). Scorers are **not** admins: they only
need to sign in once and be assigned to a court. Only Kenji adds or removes admins, in Supabase dashboard ›
SQL Editor (never in the app or the repo):

```sql
-- Add a desk helper (they must sign in with this email).
insert into private.platform_admins (email) values (lower('helper@example.com'));

-- Who is an admin now?
select email, added_at from private.platform_admins order by added_at;

-- Remove a helper.
delete from private.platform_admins where email = lower('helper@example.com');
```

The helper reloads the app; Tournaments appears on Home. **After the event, remove every helper** and keep
only Kenji. More: [docs/ops/invite-only.md](ops/invite-only.md).

## 6. Backups

- **When:** before every `db push`, and on **Jan 22** (the code freeze), and again after the event.
- **Who:** Kenji, by hand, with the commands in [RUNBOOK section d](RUNBOOK.md#d-backups). **Agents never run
  dumps.**
- **Where:** `~/pilaball-backups/<date>/` on the Mac, **outside the repo folder**, plus one copy on a drive
  only Kenji has. A dump holds players' names and organizers' emails: **never share it**, never upload it to a
  chat, an AI tool or the repo.
- **Check it:** the three files (`roles.sql`, `schema.sql`, `data.sql`) exist and `data.sql` is not tiny
  (`ls -lh ~/pilaball-backups/<date>/`).

## 7. Known issues and quirks

| Quirk | What to do |
|---|---|
| **Mac sleep stops Docker** (local Supabase), and every test after it fails with timeouts. | Keep the lid **open** and the Mac **plugged in** during tests. If it slept: restart OrbStack, run `docker ps` (the `supabase_*` containers say "Up"), then `npx supabase start` if they don't. Run the long suites under `caffeinate -i` (e.g. `caffeinate -i npm run test:fit`). |
| **`test:fit` pages that "never loaded"** (the page title or the sign-in link times out) in the 50-minute full run. | Rerun only the failed cases: `PILABALL_FIT=1 npx playwright test --last-failed`. Record the full and isolated outcomes separately. Details in the final check. |
| **`test:db` must run on a quiet database.** It shares the local database with the browser tests. | Run it alone, never next to `test:e2e`, `test:fit` or the rehearsals. |
| **A hand-started server for the browser tests** needs `E2E_ALLOW_DELAY=1`. | `npm run build && E2E_ALLOW_DELAY=1 npm run start -- -p 3000`. Without it the skeleton test fails. Playwright reuses a running server on 3000. Never set it in Vercel. |
| **The rehearsal and scale runs start their own server on port 3106** and build first. | Stop your own server on 3000 first, so the machine is quiet. They need the local Supabase running. |
| **Each Playwright run empties `test-results/`.** | Copy screenshots you want to keep elsewhere before the next run (the scale run keeps its own under `test-results/scale-32/`). |
| **Supabase free plan:** 5 GB egress a month, and the project **pauses after 1 week without activity**. | Open the live app and sign in **at least once a week** (and the day before the event). If paused: dashboard › Restore (RUNBOOK section f). Batch C keeps a busy desk at ~44 MB/h; check dashboard › Usage once in January. |
| **Vercel Hobby** is for non-commercial use, and its region must stay Seoul (`icn1`), next to Supabase. | Don't change the region. |
| **Next.js keeps a hidden copy of a route** after navigation. | Tests must look at visible elements only (`.filter({ visible: true })`); a test that finds "two" of something usually found the hidden copy. |
| **Home reduced-motion sidebar e2e** | Fails about 2 in 13 runs on clean main. Rerun it alone. |
| **Setup Scoring e2e** | The full run can match a hidden copy of a control. It passes alone. Filter for visible controls if it recurs. |
| **Line-ups on the public board need Player names on** (the consent switch) and the line-ups locked. | Expected, not a bug: names are private until the organizers confirm consent. |
| **No Print button on the QR sheet** (audit TUX-10, never built). | Use a screenshot of Public board › Show QR code for printing. The TV has the same QR in its Follow on your phone modal (RUNBOOK section k). |
| **Scorer saves have timed out** in `e2e/tournament-game-rules.spec.ts`, including “Send final result” under heavy local load and on `main`. | Before the dry run, reset only the local database. Run the scorer spec five times alone and run the full E2E suite twice with the spec included. Record exactly which step failed and investigate any recurrence before the event. |
| **Scorer court picker at 390 px** was fixed in PR #77 and still needs the event-size spot-check. | Run `npm run test:fit -- e2e/v22-scorer-teams.spec.ts e2e/tournament-game-rules.spec.ts`. Open the scorer on a 390 px viewport with eight assigned courts and check that every chip stays on one line and the selected court is visible. |
| **Stale Turbopack CSS** can survive a rebuild. | Stop the local app server, clear the generated `.next` directory, then run a clean build. |
| **A resting mouse holds the TV controls open.** | Move the pointer away from the pill and move keyboard focus out of it to see the idle state. |
| **Konsi's answers to P1–P9 and player-name consent are pending.** | Kenji will pass on the answers. Use the [event setup sheet](KAPATID-CUP-SETUP.md#still-pending-konsi-ask-before-jan-17) and leave Player names off until consent is confirmed. |
| **Open play: Done then a walk-in, very fast**, can show "Not sent: … The lineup or queue changed". | The data is safe; tap again. Post-event backlog, not a January fix. |
| **Teams: the connection drops in the middle of a categories save**, and the roster stays locked with "Saving categories…". | Reload the page. This is the trade-off of [PR #86](https://github.com/Densya12/pickleballsystem/pull/86). |
| **e2e `desk-poll-latency` can miss its 2,600 ms limit** when the Mac is busy. | Rerun it alone before treating it as a bug (it passed 2/2 on main and on #84 when rerun). |

## 8. What NOT to do in January

- No new features, no refactors, no "while I'm here" clean-ups, no dependency updates (`npm update`,
  Next.js, Supabase CLI). The only exceptions are the ones approved in [AGENTS.md](../AGENTS.md):
  the Matte UI work and the admin polish are done (Matte merged in #80–#82), so Desk 2.0 is the only
  one still open, due for review by Jan 10.
- No `--remote` command by an agent, and no `supabase config push` by anyone.
- No edit to a migration that is already in the cloud.
- No merge without CI green and the release order. From Jan 22 until the event is archived,
  no merges or `db push`.
- Never commit `work/`, `.env.local`, backups, real names or real emails.
- Don't delete or "clean up" tournaments in production; archive them (RUNBOOK section l is for test events).

## 9. History, batch by batch

The notes written with each batch. Earlier batches (A, B, C) are summarised in section 2; their reports are
[docs/qa/2026-12-scale-32.md](qa/2026-12-scale-32.md) (B) and
[docs/qa/2026-12-scale-fixes.md](qa/2026-12-scale-fixes.md) (C).

### Batch T1: Director unblock (branch `t1-director`)

**Status:** merged (PR #64). No migration and no server change.

#### Decisions

- **PD-A:** option 1 plus the link from option 3.
  - The knockout rules get their own row in Setup.
  - Exceptions links straight to them while they aren't confirmed.
  - The draw is not blocked.
- **PD-B:** a team is callable when marked here (with the "5/6" warning). This is recorded here for the
  Arrivals batch; T1 doesn't build it.

#### What the director sees

**Setup › Knockout rules** (TUX-01)

- The row reads "Standard · Not confirmed yet" in amber, then "Standard · Confirmed". It says "Changed"
  when the rules differ from the standard ones.
- It opens Confirm knockout step 1. Back returns to Setup.
- Confirming during pool play stays on step 1. It says a withdrawal, retirement or forfeit can be recorded
  now, and offers "Back to Setup". The matchups open when pool play is done.
- **The rules can be confirmed only after the draw.** The server has no knockout model before then
  (`tournament_not_drawn`). Before the draw, the row says "You can confirm them after the draw".
- **Event-day checklist:** confirm "Standard rules" right after the draw, in the week before Jan 24.

**Draw page**

- Once the draw is saved, the page shows the same "Knockout rules" row, linking to step 1. Back returns to
  the draw.
- Before the draw it's a plain row with no link. The draw is never blocked.

**Exceptions › Record an outcome**

- While the rules aren't confirmed, the form is replaced by: "Confirm the knockout rules first. Then you
  can record a withdrawal, retirement or forfeit." It is followed by a "Knockout rules · Not confirmed yet"
  row that opens step 1. Back returns to Exceptions.
- The server rule is unchanged: every outcome needs the knockout rules (`advancement_rules_required`).

**Affected match** (TUX-06)

- The team's matches are listed in this order: playing, called, not played yet, then played ones (marked
  "played 2–0").
- The default is the next unplayed match, never a played one. If every match is played, "Choose a match"
  is shown.

**Standings › Needs a decision** (TUX-05). One list across all pools:

- "Knockout rules · Not confirmed yet", first;
- "Pool A · Tie to decide" with the tied teams, which opens that pool's tie order;
- "Pool B · 2 matches to review";
- "Pool C · Choose replacement qualifiers";
- near the end of pool play (3 or fewer matches left), "Pool B · 1 match left" with the teams, which opens
  Courts.

**Confirm knockout**

- It is offered only when nothing but the knockout rules needs a decision (its step 1 is the rules).
- Otherwise Standings says "Pool play is done. Decide these first."
- Step 2 lists the same pools when the server says it isn't ready.

**Error words**

- Server codes are now matched exactly (`src/lib/tournament/errors.ts`), never by a part of the code.
- The forfeit refusal used to say "Configure valid scoring settings…": the code
  `advancement_rules_required` contains `rules_required`. It now says "Confirm the knockout rules first:
  Setup › Knockout rules."
- Fixed in the same way: `useReview`, `KnockoutFlow`, `DeskContext`, `useSettingsSave`, `actions.ts`
  (roster and draw errors), `upload/access.ts` and `useTournamentDesk.ts`.

#### Files

- New:
  - `src/lib/tournament/errors.ts` (with test);
  - `src/lib/tournament/advancement/decisions.ts` (with test): `needsDecision`, `knockoutClear`,
    `affectedMatches`, `defaultMatch`;
  - `_standings/DecisionList.tsx`, `_standings/knockoutBack.ts`;
  - `e2e/t1-director.spec.ts`.
- Changed:
  - the Setup page and `SetupLists.tsx`;
  - the Draw page;
  - `StandingsScreen.tsx`, `ExceptionsScreen.tsx`, `KnockoutFlow.tsx`, `StandingsSubPage.tsx`;
  - the knockout page;
  - the dictionaries (`tournament-standings`, `tournament-flow`, `advancement`), EN and Taglish.
- Two existing tests changed, both for intended behaviour changes:
  - `e2e/tournament-rules-rehearsal.spec.ts`: its pools end with a tie under the standard rules, so
    Confirm knockout now waits. The test opens the rules from "Needs a decision" instead, and also checks
    that Confirm knockout isn't offered and that Pool D's tie is listed.
  - `qa/tournament/scale.spec.ts`: the rules are confirmed before play, so step 1 now stays put and says
    outcomes can be recorded. The test used to expect a jump to step 2.

#### Checks (local, Dec 14)

| Check | Result |
|---|---|
| `npm run lint` | 0 errors (2 warnings, in the untracked `work/` folder) |
| `npm run typecheck` | clean |
| `npm run test` | 101 files, 1085 tests passed |
| `npm run build` | passed |
| `npm run test:e2e` (default suite, no retries) | 149 passed |
| `npm run test:fit` (T1, v22-7 Standings/Setup, v22-4 Tournaments) | 5 passed |
| `npm run test:db` | 52 files, 2372 tests passed |
| `npm run test:tournament:rehearsal` | 5 passed |
| `npm run test:tournament:scale` | 1 passed, 24/24 checks |

#### Not in T1 (later batches)

- "Record a forfeit…" from the court card's ⋯ menu and the match page (TUX-06, second half).
- A shorter team picker than the 32-team dropdown.
- PD-B on Arrivals.

### Batch Tiebreak quotients

Organizers can add **Point quotient, all games** or **Game quotient, all games** anywhere in
Setup › Knockout rules › How ties are broken. The standard preset still uses its original five
criteria. Saved events use their existing order until an organizer previews and confirms a change.

Point quotient divides the points won by the points lost across counted pool games. Game quotient
divides the games won by the games lost. A team with zero points lost or zero games lost ranks ahead
of any finite quotient for that criterion. Two teams with a zero denominator stay tied on that
criterion, and the next selected criterion can separate them. Tiebreak detail shows three decimals
or `∞`. The database uses higher precision to rank, so rounding on screen does not create ties.

Both options reuse the pool totals that already account for forfeits and withdrawals under the
selected exceptions policy. Migration `20261218120000_tournament_tiebreak_quotients.sql` extends the
current rule validator and pool ranking. The existing advancement preview and confirmation apply
when a change affects qualification.

#### Local verification

- Lint completed with two existing warnings in `work/`. Typecheck and build passed.
- Unit tests passed (1,086 across 101 files). Database tests passed (2,394 across 53 files,
  including 22 quotient assertions). The locally generated database types matched the tracked types.
- The focused tiebreaker browser test passed. The default browser suite passed all 149 tests
  without retries. The full fit suite passed all 28 cases, including both new labels in the
  English and Taglish native selects at 390 px.
- The tournament rehearsal passed all six cases. Its new four-team pool changes the second
  qualifier when point quotient replaces the standard tiebreak order. The 32-team scale run
  passed all 24 checks.

### Batch T2 — Courts tells the truth

- Courts and Overview name each absent team that is holding a scheduled match (TUX-02),
  with its pool and held-match count. Tap a team to open its exact Arrivals entry. Check it
  in using the existing team-level control, then return to Courts to see the updated waiting list.
- Waiting to play starts with arrival holds and other blocked fixtures (TUX-18). Each row
  names the teams and explains the hold, including the local Manila rest-until time or the wait
  for a free court. Matches already suggested on a court card appear there once.
- Called fixtures display their age, highlighted in amber at 10 minutes (PD-C). The director
  still decides whether to wait, cancel the call, or record an outcome through Standings.
- For the last three or fewer pool fixtures, Overview names the teams, pool and next
  step. At 47/48, a last fixture held on arrival says which team isn't here (TUX-23).
  **Open Arrivals** opens that team's check-in. **Record a forfeit** opens Exceptions with the
  team, match, and outcome type selected. The director still reviews and confirms the outcome.
- **Called** / **Tinawag** means a court has been assigned. **Coming up** / **Susunod**
  means a suggested fixture. Desk, scorer, phone and TV use those words (TUX-12).
- A team becomes eligible on team check-in, subject to the existing rest and reservation
  rules (PD-B). Player-by-player attendance and its short-team warning are follow-up work.

No migration. The waiting summary uses the existing eligibility reasons and arrival state.
Courts refreshes them through the desk poll. The call clock uses the saved call timestamp.
The 390 px before and after screenshots are in `test-results/v22/t2-courts/`.

#### Local verification

- Lint completed with two existing warnings in `work/`. Typecheck and build passed.
- Unit tests passed (1,089 across 101 files), and pgTAP passed (2,394 across 53 files).
- The focused Courts, scorer and board run passed all nine tests. The rehearsal passed all six.
- Full e2e passed all 150 cases with zero retries. The first attempt timed out during server
  startup. The next passed 149 and could not reach the TV test through IPv4. The passing run used
  a local server verified with both `localhost` and `127.0.0.1`.
- Fit covered 28 of 28 cases across two runs. The initial run passed 26. The two cases interrupted
  during a Mac lid-close sleep interval passed in a separate run. Both Courts fit cases passed
  again after the final change to the reason shown for teams on different courts.
- The scale retry exited successfully and passed all 24 checks. The initial run also passed all
  24 checks and reported a Playwright worker shutdown error.
- After the last-match actions update, lint and typecheck passed again. All 1,091 unit tests,
  the 47/48 browser regression, and all three Courts and Overview fit cases passed.

### Batch T3 — Compact Arrivals

Arrivals shows one card per team, with its distinctive name, pool and attendance count. Open
**Players** to mark individual arrivals, or tap **All here** for the full roster. Partial cards
keep their player chips visible. Undo sits in the card flow so it can be reached without
covering the teams below it. Search supports team and player names, and Enter focuses the first
match. Pool and status filters re-sort the cards immediately. Otherwise the order refreshes
after 30 seconds without attendance or search activity.

Below 1024 px, Arrivals opens on **Not complete** and shows completed teams in an expandable
row. A newly completed card stays in place until it scrolls out of view or reaches 30 seconds,
with folding deferred during a pointer press or while the card has visible keyboard focus.
The pool chips stay in one scrollable row. A checkmark and the pressed state identify players
who are here. Laptop and desktop open on **All**.

Under PD-B, the first checked-in player makes the team eligible for a call subject to the
existing desk rules. Courts and the assigned scorer show the count and missing names.
A late player can check in while their team is on court. A reserved team must retain at
least one checked-in player. Public boards receive the spectator projection, which excludes
attendance data.

Migration `20261219120000_tournament_player_attendance.sql` stores one-based positions in
`tournament_teams.present_players`. The draw locks the roster order, so player names and duplicate
names can be kept separate from their positions. A null array represents the old team-level
record. The authenticated platform-admin desk RPC updates the position array and keeps the
existing `arrived_at` timestamp while the team has somebody present. The tournament revision
and previous attendance are checked together under the existing tournament lock. The team
table's existing RLS, revoked grants and archive trigger also protect the column.

`tournament_desk_state` projects roster attendance to admins and partial-team warnings to
authorized fixtures. The desk poll fingerprints those fields automatically. See
`src/lib/tournament/attendance.ts` for count and ordering logic and
`src/app/(organizer)/admin/tournaments/_desk/ArrivalsPanel.tsx` for the operator workflow.

#### Task 1b with the audit meter

The meter used the same 31-team shuffle, interaction costs, and final Courts visit as the audit.
Three teams checked in with five of six players. One team was still absent. The rehearsal
stopped at **28/32 teams complete · 183/192 players**. Checking in one missing player afterward
took one tap and zero scrolls on either screen.

| Viewport | Audit baseline taps / scrolls / estimate | Initial T3 | Reviewed T3 |
|---|---|---|---|
| Phone | 31 / 33 / 73 s | 37 / 50 / 97 s | 37 / 27 / 74 s |
| Laptop | 31 / 21 / 61 s | 37 / 13 / 60 s | 37 / 13 / 60 s |

The six extra taps open three cards and uncheck one missing player in each. The reviewed phone
layout cut 23 seconds from the initial T3 estimate and finished one second above the 73-second
target. A repeat run of the old phone screen measured 31 taps, 38 scrolls, and 78 s.
These are modeled interaction times.
Screenshots, meter JSON and logs are in `test-results/t3-arrivals/`.

#### Local verification

- Lint, typecheck and production build passed. Lint reported two existing warnings in `work/`.
- Unit tests passed (1,093 across 102 files). pgTAP passed (2,417 across 54 files).
- Full e2e passed all 151 tests with zero retries. All 28 fit cases passed.
- Rehearsal passed all six cases. The 32-team scale run passed 24/24 checks after recording
  three partial teams and one late team.
- After the phone refinements, lint, typecheck, build, all 1,093 unit tests, all 10 touched
  browser tests, and both Courts and Arrivals fit cases passed again. The 32-team scale
  rerun passed 24/24 checks.

### Batch T4b — Encode the bowl draw (D44, TUX-22)

The Kapatid Cup still draws the slips in person. **Draw › Enter the bowl draw** is the
main way to enter those results. The format steppers show the fixture and qualifier
counts before entry. They flag uneven pools and any pool that advances every team.

Choose **Pool by pool** to fill A1–A4 before B1, or **One per pool** to fill A1, B1,
C1 and so on before the second row. The lime slot is the next place. Tap any empty
place to move there. Tap an assigned team to return its chip, or use **Undo last**.
Available chips are ordered by distinctive team name and searchable by the full name.

The browser saves progress per tournament and offers **Resume draw** after a reload.
The draft belongs to the current tournament revision. Edits to the roster or event in
another tab can make it stale. **Open presentation view** opens the live pool grid in
a second tab of the same browser and profile. It updates from browser storage and
requires the same admin access as Draw.

In review, tap two teams to swap them and expand any pool to check its matchups.
**Let the app draw** uses the same review and lock flow. **Lock the draw** saves the
assignments and generates the matches through the existing
`admin_confirm_tournament_draw` RPC. It locks team edits, pool assignments and draw
settings. After successful confirmation the browser clears the draft and the saved
Draw page offers **Confirm the knockout rules**. No migration is needed.

The main entry screen is `DrawEditor.tsx` under
`src/app/(organizer)/admin/tournaments/`. `src/lib/tournament/bowl-draw.ts` contains
placement, undo and resume validation. `DrawPresentation.tsx` uses `useDrawSnapshot.ts`
to listen for changes from the entry tab.

#### Encoding measurement

| Browser viewport | Order | Team taps | Automated placement time |
|---|---|---:|---:|
| Laptop 1440×900 | Pool by pool | 32 | 1.33 s |
| Phone 390×844 | One per pool | 32 | 1.34 s |

The timing sums automated team-button interactions in the focused run. The final full
browser run measured 1.06 s for each order. At the audit's 1.2 seconds per tap, the
32 selection taps alone model 38.4 seconds. This excludes finding and reading
the names, passing the bowl, reload, review and confirmation. The same local run resumed
after team 16, swapped two teams, locked 48 pool fixtures and verified the saved assignments.
The 1920×1080 and 1280×720 browser shots show all eight pools in one viewport.
No physical projector or TV was used. Screenshots and check logs are in
`test-results/t4b-draw/`.

#### Local verification

- `npm run lint` passed with two existing warnings from untracked `work/` files.
  `npm run typecheck` and `npm run build` passed.
- `npm run test` passed all 1,098 tests across 103 files. The new tests cover cursor
  order, return, swap, undo, storage failure and invalid or stale snapshots.
- `npm run test:db` passed 2,417 assertions across 54 files on local Supabase.
- `npm run test:e2e -- e2e/tournament-draw.spec.ts` passed all six browser tests.
  `npm run test:fit -- e2e/tournament-draw.spec.ts` passed the Draw matrix at 360,
  390, 430 and 1440 px in both languages and themes at 100% and 200% text.
- The first full e2e run passed 151 of 152. The T8 rehearsal and its one-worker
  rerun on this branch lost the Pool C selection immediately after navigation.
  The same case passed on an unchanged build of main. Standings now enables
  its native pool picker when the client has hydrated. The focused T8 rerun
  passed with the original test steps and timeouts.
- The full fit suite passed 29 cases, including the new Draw matrix.
- `npm run test:tournament:rehearsal` passed all six tests. The main rehearsal
  encoded 32 teams through the bowl screen, completed 48 pool and 15 knockout
  fixtures, and matched the independently calculated standings and champion.
- `npm run test:tournament:scale` passed 24/24 checks with 32 teams, eight scorers,
  the desk, three phone boards and the TV.
- The browser rerun that overlapped with scale passed 148 of 152. It timed out
  on a scoring transition, a T8 scoring save, the TV bracket fit and the
  tiebreaker test. The next full run passed 150 of 152, including those four.
  Its two failures were in the draft suite. One timed out waiting for the
  roster removal confirmation. The other encountered a local Supabase Auth
  HTTP 500 at `/otp` because the transaction context was canceled. All three
  draft cases passed on the next one-worker run.
- Standings fit now scopes its assertions to visible controls and content
  because Next.js can retain a hidden copy of the route. Both G± variants
  and the Setup and knockout fit case passed again after narrowing those
  locators.
- The final sequential `npm run test:e2e` run passed 152/152 in 12.2 minutes
  with zero retries. The draft, scoring, T8 and TV cases all passed.

#### Projector and phone follow-up

- The projector fits the eight-pool draw at 1280×720 and 1920×1080, with team type
  roughly 42 px and 56 px respectively. It uses the same distinctive-name rule as entry.
- A new placement shows the team and pool for five seconds and highlights its slot.
  Undo clears both. Reduced motion keeps the highlight and removes the entrance animation.
- The phone uses a short **Presentation** label and keeps the placement order in the
  sticky team controls below the header. The runbook covers the extended-display setup
  and the day-before venue test.

### Batch T4 — Scorer and Setup (D44, TUX-08/09/19/20, PD-F)

- The scorer's game-end actions sit above Undo and Fix score in a fixed phone footer.
  Winning scores use smaller digits. The confirmation sheets keep their final
  action outside the scrolling score summary.
- An offline scorer can end a game, move to the next one or confirm the final
  result using the same ordered outbox as points. The device shows unsent changes
  until replay succeeds. The server still validates every action and revision.
- Setup › Scorers keeps email entry and adds **Recently signed in**. Search by
  name or email and choose an account to fill the existing assignment form.
  Each scorer signs in once at the dry run. The new migration
  `20261220120000_tournament_recent_scorers.sql` adds an admin-checked read RPC
  limited to 50 matching accounts from the last 14 days. The response includes
  only display names and emails.
- Game 5 has a **DreamBreaker** preset with Rally to 21, win by 2, and **Game over?**
  enabled. Apply it in Game 5's editor and review or edit the fields before saving.
- Setup › **Number of courts** opens the existing court count setting. The **Courts** tab
  still opens the live desk.

The 390×844 comparison used the audit's five-game scoring sequence, including Undo
in Game 2. The original audit method reproduced **12 scrolls (1,232 px)** on main.
That method reserves a 100 px bottom buffer. With actual visible tap targets on both
versions, the same sequence took **3 scrolls (320 px) before and 0 after**. Both runs
used 131 taps. Screenshots and check logs are under `test-results/t4-scorer-setup/`.
Run `npm run test:fit -- e2e/tournament-game-rules.spec.ts e2e/v22-scorer-teams.spec.ts`
to recheck reachability at 360, 390 and 430 px. The matrix covers both languages,
light and dark themes, and 100% and 200% text. Run `npm run test:e2e --
e2e/tournament-game-rules.spec.ts` to verify the picker, preset and offline replay.

The first full browser run recorded 140 passes and 14 timeouts after the Mac entered
lid sleep. The awake rerun passed 152 of 154. The projector test sampled 17 px before
Chromium applied the resized popup's font. A focused diagnostic measured the transient
17 px and then passed the original 55 px and 41 px minimums. The archive test matched
a hidden copy of Setup's archive note. The assertions now wait for the projector's
computed size and require exactly one visible archive note. Both cases passed three
consecutive focused runs with those assertions.
The next full run passed both cases and finished at 153 of 154. The Standings latency
test matched the same progress counter in a hidden copy of the route. Its locator now
reads the visible Pools region with the original timing threshold.

Final local verification passed lint (two existing warnings in `work/`), typecheck,
1,100 unit tests, the build, 2,426 pgTAP assertions, all 154 browser tests with zero
retries, all 30 fit cases, all six rehearsal cases and 24 of 24 scale checks.

### Batch Line-ups — who plays each game (branch `lineups`)

A general feature, off unless set up. Kapatid Cup example: G1 an Intermediate pair, G2 a
Beginner pair, G3 and G4 mixed pairs (1 Intermediate + 1 Beginner), G5 the DreamBreaker with all 6
players in a fixed order.

#### Setting it up

- Setup › Scoring › each game › **Line-up**: None (default), A pair, One player, or Whole team in
  order. A pair can have an advisory **Category rule** from the event's player categories: any,
  both from one category, or one from each of two. The **DreamBreaker** preset now also sets
  "Whole team in order". Stored in the existing `per_game` entries (`lineup`, `rule`), so it saves
  with the other scoring settings. As with any scoring change, once finished matches exist and
  the knockout rules are confirmed, changing it needs the reviewed stage-scoring path.
- Line-ups are per **team per game for the whole event** (not per match). Knockout matches use the
  same line-ups by game number.

#### How the desk loads and locks the line-ups

1. Teams send their pairs before the event. Put them in one sheet: **Team, Game, Players**. Names as
   on the roster (case and spacing don't matter; a trailing "(Category)" is ignored). The game can be
   `1`, `G1`, `Game 1` or the game's name. Players are joined with `&` (or `+ / ; | ,`), or each in
   its own column. A header row is allowed.
2. Setup › **Line-ups** › **Paste line-ups** › Check rows. Every wrong row is listed with its row
   number and why (unknown team, game or player, two roster players with the same name, wrong
   count, the same team and game twice). Nothing is saved until every row is right.
   Then Save.
3. Setup › Line-ups shows **To check**: a game with no line-up, a category rule not met, a player
   twice in one game, a team order that leaves players out. These are warnings and never block.
   A player in several games gets a small note only. Fix a team in Setup › Line-ups › the team: tap
   players into each game's places, in playing order.
4. **Lock line-ups** (the week before the event, after the draw and the knockout rules): a sheet
   lists what is still missing and asks to confirm. If nobody locks them, they lock automatically
   when the event's first match starts (only for events that use line-ups).
5. After the lock, a change needs a **reason**. It is written to Setup › Score log (before → after,
   the reason, who) and the game shows **Changed after lock** on the desk and the scorer.

#### Where they show

- **Scorer**: the game being played ("Game 1 · Intermediate Doubles · Juan & Pedro vs Ana &
  Ben"), the next game between games, the DreamBreaker as two numbered orders, and "All games'
  line-ups". A player who isn't checked in (T3 attendance) is marked "not checked in". This
  appears on the scorer and desk only.
- **Desk match page**: every game's line-up for both teams, and **Print line-ups**, an A4 sheet
  for the referee (names only).
- **Public phone board and TV**: only after the lock and only with Player names on (the existing
  consent switch). Only the game on court now, only for called or playing matches: a "G1 ·
  Players" line, then each team's players under its name ("Juan & Pedro"), on the phone and the
  TV alike. One "G1 · Juan & Pedro vs Ana & Ben" line needed 3 lines at 360 px and 200 % text.
  Short names
  put the distinctive part first: the first name, "Ana R." when two share it, and words every
  player shares dropped. A side gets at most 2 lines and words are never cut. If the
  DreamBreaker order doesn't fit (7–8 courts at 1280×720), the side shows the first places and
  "+N". The scorer, desk and phone board always have the whole order. Cards with 13–16 courts
  (compact) show names and score only, as before. Never attendance or "changed" marks.

#### Data (migration `20261221120000_tournament_lineups.sql`)

- `tournament_lineups(team_id, game)` → `players int[]`: roster **positions** (like
  `present_players`). Also `changed_after_lock`.
- `tournament_lineup_actions`: the lock (manual or `auto`) and each change after it, with the
  reason and the before and after names.
- `tournaments.lineups_locked_at`, `lineups_lock_auto`.
- Both tables: RLS on, no policies, no grants, and the archive guard. Writes go only through
  `admin_tournament_lineups(p_id, p_revision, 'save'|'lock', p_args)` (SECURITY DEFINER,
  `search_path=''`, `assert_platform_admin`, revision check, drawn, not archived). On a stale
  revision caused by other desk changes, the client re-reads and retries once, but only when
  the line-ups are unchanged.
- The automatic lock is a trigger on `tournament_fixtures` (status → playing).
- Replaced from their latest bodies (diffed): `t8_valid_scoring` (+ `lineup`, `rule`),
  `tournament_desk_state` (+ a `lineups` block; lock and changes merged into the score log),
  `tournament_desk_poll` (+ a `lineups` part with its own fingerprint, not part of `meta`),
  `t5_refresh` (+ the current game's line-up on called or playing matches),
  `tournament_refuse_archived` (+ the new log table).
- Scorers get only the teams of their court's matches, with who is here and no categories.

#### Checks (local only, dummy data, nothing pushed)

- `npm run lint`: 0 errors (the 2 warnings are in the untracked `work/` folder).
- `npm run typecheck`: OK. `npm run test`: 104 files, 1,122 tests passed (line-up paste parsing
  and warnings in `src/lib/tournament/lineups.test.ts`; board line-ups in `board.test.tsx`; the
  Line-up setting in `desk.test.tsx`). `npm run build`: OK.
- `npm run test:db`: PASS, 56 files, 2,488 tests (`56_tournament_lineups.test.sql`: RPC
  permissions, the archive guard, lock and automatic lock at the first match, reason and log after
  the lock, desk state and poll, and the public board after the lock with no attendance).
- `npm run test:e2e`: 155 passed, no retries (`e2e/lineups.spec.ts`: 32 teams pasted with errors, one
  team edited, lock, scorer per game and the G5 order, change after lock, board and TV, print).
- `npm run test:fit`: all @fit cases pass. In the first full run, 8 cases elsewhere timed out on
  pages that never loaded; they passed when rerun on their own. Line-up fits: setup, paste, team,
  match, print, scorer, phone board at 360/390/430 and TV with 8 courts at 1280×720 and 1920×1080.
- `npm run test:tournament:rehearsal`: 6 passed.
  `npm run test:tournament:scale`: passed, 29 of 29 checks (the 24 from before plus 5 for
  line-ups: paste 160 rows, rules met, locked by hand, TV line-ups on 8 courts, scorer's current
  game). Paste, save and lock took about 1.2 s.

### TV themes ([PR #73](https://github.com/Densya12/pickleballsystem/pull/73))

Light uses the white Line court and Dark uses the green Night court, both from the published
board's theme. Court labels and scores have a backing so lines never cross text. Called courts
show an amber ring and “Go to Court N.” After the 10-second banner, the header keeps a compact
marker until the call clears. TV Pools also gained narrower stat columns and clearer advance text.

### TV polish ([PR #74](https://github.com/Densya12/pickleballsystem/pull/74))

The TV dropped the full roster before line-up lock. Controls auto-hide after eight seconds on
load and five seconds after activity. Night court gained a deep green page and panels. Free courts
show a faded drawing with “Next here” or “Available.” This PR introduced a three-match Up next
footer. PR #76 replaced that footer and moved the controls into the header.

### TV header controls and Later ([PR #76](https://github.com/Densya12/pickleballsystem/pull/76))

The glass pill replaces the second header line without changing header height. Back is first for
admins. Courts and the Now calling marker stay clear. Later pages in sets of three every eight
seconds, excludes free courts' Next here assignments, and pauses while controls are visible. The
TV status still refreshes every two seconds and shows a red “Updates delayed” on a delay. Short
team suffixes stay attached to the previous word, including when a court-card name is shortened.

### Scorer court chips ([PR #77](https://github.com/Densya12/pickleballsystem/pull/77))

`ScorerScreen.tsx` keeps Court 1–8 labels whole and scrolls the selected chip into view, instantly
with reduced motion. The change also keeps public Pools chips on one line. Unit, lint, typecheck and
build passed. The release PR left its dedicated phone browser check for the January checklist.

### Open play OP1 ([PR #78](https://github.com/Densya12/pickleballsystem/pull/78))

The [OP1 spec](specs/OP1-organizer-control.md) records Kenji's decisions. Courts › Manage players
uses `openPlayControlAction` to call `open_play_control`. It updates the lineup and queue together,
or cancels an unplayed call with no eligible substitute and returns the other players to the front
in call order. Staff can undo the latest eligible change with `undo_open_play_control`. The affected
player's phone stops its call alert and shows “I'm back.” Staff and that player alone can read the
missed-call reason. Tagatawag reads a replacement call once and stays quiet on Undo.

Migration [`20261222120000_open_play_organizer_control.sql`](../supabase/migrations/20261222120000_open_play_organizer_control.sql)
adds those operations and excludes voided games from history, standings and repeat-opponent calculations.
The release run passed 10 focused browser cases, 2,549 pgTAP assertions, six rehearsals, and 29 of 29
scale checks. Full E2E passed 157 of 159 and full fit passed 32 of 34. All four tournament failures
passed their one-worker reruns. See the PR for the exact failed cases.

## 10. Decision log (do not change without Kenji)

### Public phone board and TV (Kenji, Dec 21, 2026)

- **Matte redesign.** Light uses canvas `#F3F4F6`, cards `#FFFFFF`, text `#111827`, secondary
  `#6B7280`, and solid 1 px borders `#E5E7EB`. Dark uses canvas `#0E1014`, cards `#161920`,
  text `#F3F4F6`, secondary `#9CA3AF`, and white borders at 8% opacity. Use scoped tokens,
  a system font and tabular numbers. Lime is for Playing accents.
  [Canvas section F](https://claude.ai/artifact/Ez6ZwZMgbHs8fFnSmiRnKs)
- **Theme.** The organizer chooses it in the board settings. The TV and phone board have no
  theme toggle.
- **Header.** Use an admin-only Back eyebrow, title, and an Updated · stage · matches metadata line
  with a progress hairline, then a compact glass nav pill
  (Courts, Pools, QR, Fullscreen) and the Now calling marker on the right. The metadata has no
  “Live” word or dot. “Updates delayed” stays red. The pill auto-hides on the TV, which has no
  “Open phone board” control.
- **Coming up.** The bottom row scrolls at 40 layout px/s (60 screen px/s at 1080p).
  Space, hovering the ticker, and opening the QR modal pause it. The header controls can be
  visible while it scrolls. Reduced motion keeps static sets of three and their existing paging.
  The ticker skips any match shown in a free court's **Next here** and stays outside live regions.
- **Courts.** Eight courts fit a 4×2 TV grid. More than eight courts use the pager. Use equal cards, solid court lines and a recessed
  well for free courts. At 1080p, scores are at least 72 px, team names 22 px, court titles 24 px,
  and meta text 18 px. Keep the Games count first and short suffixes attached.
- **Keep.** Now calling banner and marker, the Called ring and “Go to Court N,” line-ups after
  lock and consent, Next here, polling, the pager, and English and Taglish.
- **Pools.** Add a Status column with “Court N.” Show all eight pools on one page if readable,
  or use two pages of four. Keep the advance line. On the phone board, Court N opens and
  highlights the matching court.
- **QR and controls.** Follow on your phone opens a modal with the existing QR, canonical link
  and Copy link feedback. The dialog traps focus and returns it when closed. The nav pill,
  ticker, modal and toasts use glass with a solid fallback. TV shortcuts are 1 for Courts,
  2 for Pools, F for fullscreen, Space for the ticker, and Escape for the dialog. Arrow
  paging stays. The phone keeps Check now, language switching and its board tabs.
- **Parked until after the event.** OP2, timer, Members discoverability, win rate and Top 3,
  and the star-level matchmaking question.

[Matte layout and contrast verification](qa/board-matte.md)

#### Superseded Dec 21

<details>
<summary>Previous TV and public board decisions, kept for history</summary>

- **Theme (UD-9).** The organizer's board theme sets the look of `/t/<code>/tv`. Light is **Line court**,
  a white court with thin lines and an ink net. Dark is **Night court**, with a deep green page,
  panels around `#1a3326`, and a green court. The TV has no theme toggle.
- **Now calling.** Show the amber banner for 10 seconds, then the compact amber header marker as
  long as a match remains called. The called card has an amber ring and “Go to Court N.”
- **Player names.** Before line-ups lock, show team names only. When line-ups are locked and the
  organizer has enabled **Player names**, show the current game's pair. DreamBreaker can show its
  ordered lineup with a count for any names that do not fit.
- **Controls.** Show for eight seconds on load and five after activity. Keep them visible while
  focused or hovered. The pill replaces the header's second line (“Live · updated …”) and keeps
  header height fixed. It clears the court cards, Later and the Now calling marker. Admin **‹ Back**
  is first. Only this pill uses glass, with an opaque fallback. The TV checks for updates every
  two seconds, has no **Check now** button, and retains the red **Updates delayed** status.
- **Later.** Page up to three matches per set every eight seconds, with a count such as “1/3.”
  Omit matches already shown in a free court's **Next here**. Pause while the controls show.
  Use pages without a scrolling marquee.
- **Free courts.** Show a faded court drawing and **Next here: A vs B** or **Available**.
- **Names and game info.** A one- or two-character suffix stays with the previous word
  (`keepSuffix`, display only). Put **Games x–y** first in the one-line meta text, which truncates
  at its edge. Keep court lines clear of text.
- **Parked until after the event, with Kenji's approval required.** Keep the proposed full
  redesign (gray Tailwind palette, TV theme toggle, marquee and 2×2 pools) parked. The parts
  worth revisiting are a **Follow on your phone** QR modal with **Copy link**, icon-only QR
  and fullscreen buttons, and **Court N** status badges in Pools.

</details>

### Admin polish (Kenji, Dec 21, 2026)

UI only: no new data, no migration, no change to authorization.
[Canvas section G](https://claude.ai/artifact/Ez6ZwZMgbHs8fFnSmiRnKs)

- **Collapsible sidebar (from 1024 px; phones unchanged).** Expanded (256 px, as before) or an icon
  rail (76 px); the content padding follows. A panel-icon toggle at the top of the sidebar
  ("Collapse sidebar" / "Expand sidebar", `aria-expanded`, 44 px) and Cmd/Ctrl+\ (ignored while
  typing). The choice is kept in localStorage (default expanded) and applied before the first
  paint. Every item has an icon. Collapsed: icons only, a tooltip with the label on hover and on
  keyboard focus, the active item still marked, the full label as the accessible name.
  Width and padding move with the timings in the motion follow-up below, with no motion under
  reduced motion.
  Motion (Kenji, Dec 21, follow-up): one structure in both states, so the icons, the logo, the
  toggle (under the logo) and the avatar never move; words clip and fade, never wrap. Expand: width
  220 ms, labels fade in over 120 ms from 80 ms. Collapse: labels fade out in 80 ms, width 180 ms.
  The content's padding changes once (end of an expand, start of a collapse). The tokens are at the
  top of `src/app/globals.css`.
- **Top bar on a laptop (bug fix, Kenji, Dec 21; phones unchanged).** The sticky bar was
  see-through, so the large title showed through the small one ("Courts" over "Courts"). From
  1024 px it never is: a row with Back stays above the title and turns opaque (page colour,
  hairline) once scrolled; a row without Back (`PageShell topInHeader`: the desk tabs and
  Overview) sits at the right of the header row and stays at the top; with no row on a laptop
  (`topBelowDesktop`, or no `top`) there is only the compact bar. In the last two cases the bar
  (opaque, hairline, small title as plain text) appears only once the title is off the screen.
  `src/components/ui/TopBar.tsx`, checked by `e2e/desk-topbar.spec.ts`.
- **Categories, then upload (bug fix, Kenji, Dec 22).** Saving categories bumps the revision, and
  the Teams editor remounts on the new one (`RosterEditor key={revision}`). The action used to say
  "Categories saved" ~70 ms before the refreshed page landed, so a file chosen right then was read
  without the new categories and dropped by the remount. Now `TeamsScreen` locks the roster (one
  disabled fieldset, "Saving categories…" in words) from the start of the save until the new
  revision is here, and says "saved" only then. The reloads that worked around it in the T8
  rehearsal and the scale test are gone. Checked by `e2e/t8-categories.spec.ts` (slow connection)
  and `UploadRoster.test.tsx`.
- **Sidebar groups.** "Club" (Home, Members, Settings) and "Platform admin" (Admin, Tournaments
  with a "Beta" badge). The brand text is "Pilaball". The footer shows the account; collapsed, the
  avatar only, with a tooltip.
- **Home.** The Tournaments tile keeps exactly today's audience (platform admins and assigned
  scorers). For admins it adds a "Beta" badge and an "Admins only" chip; the scorers' tile is
  unchanged. One helper, `canUseTournaments(access)`, returns today's rule (platform admin) for the
  Home tile and the sidebar item. Server checks are not changed in this batch.
- **Tournaments page.** Title, a "Beta" badge and a primary "+ New tournament" button. "‹ Home" is
  hidden from 1024 px (the sidebar is there) and kept below. Search and tabs with counts. Each
  row: name, a status pill (Live, Starts date, Draft), one meta line (stage, matches, teams,
  courts: only the parts that exist), a thin progress bar when live, an amber "Date not set · Set
  date" chip that opens the event's details, a primary action ("Open desk" when drawn,
  "Continue setup" for drafts) and the ••• menu. The swipe hint shows only with a touch (coarse)
  pointer; elsewhere "Archive or delete from the ••• menu." Swipe itself is unchanged.
  On phones (under 640 px) the button reads "+ New" ("+ Bago"); its accessible name is always
  "New tournament". With very large text it moves under the title, so the title keeps its width.
- **Risk guard.** The desk, Courts, Arrivals, scorer and open-play session pages must not overlap,
  shift or break with the sidebar collapsed or expanded.

### Desk 2.0 (Kenji, Dec 22, 2026)

Desk 2.0 approved as the third exception (laptop desk UI only, deadline Jan 10;
spec [docs/specs/desk-2.md](specs/desk-2.md)). Full app redesign 'Pilaball 2.0' (canvas section J) and
Members / Settings / Admin polish (section H) are after the event.

### Open play

- **Organizer authority.** Player self-service is a shortcut. The organizer decides what happened
  at the venue and records it.
- **OP1, merged in #78.** **Not here** calls an eligible replacement, including in Wait for call
  mode. The absent or replaced player takes the replacement's former queue position. With no
  replacement, the absent player keeps their original position, the call is voided before the
  first rally, and the other players go to the front in call order. There is no auto-timeout.
  Staff may choose any eligible replacement. Queue rows have one-tap Pause and Remove with Undo
  for Remove, and Resume brings a paused player back. Not here and Replace require signal.
  Voided calls (`voided_at`) are excluded from standings, matchmaking and history.
- **OP2, designed and parked.** After the event, revisit closing an existing court mid-session.
  Finish then close is the proposed default. Close now asks for confirmation. The design covers
  closing and reopening existing courts. Implementation requires Kenji's approval.
- **Post-event backlog needs Kenji's decision for each item.** An optional session timer can
  announce time through Tagatawag. The app says “Time” and records the organizer's result. It
  never decides a tie or serve rule. Revisit how organizers find Members and From members, and
  whether to add session win rate and Top 3. A club asked about star-level matchmaking. Keep
  that as a question because it can conflict with first come, first served.

### Release order

Review the PR and SQL, then wait for green CI. Kenji backs up the database, runs
`npx supabase migration list --remote` and, for a migration PR, checks the dry run and applies it
with `npx supabase db push --remote`. Kenji merges only after the database step, then runs
`git checkout main && git pull` and does the smoke test. See [section 3](#3-how-to-release-kenji-only)
for the exact commands and stop conditions.

## 11. January plan

| When | Work |
|---|---|
| Until Jan 16 | Outside the approved Matte and Desk 2.0 batches, fix only real event bugs Kenji reports. Add a regression test per fix. |
| After the t8 fix until Jan 10 | Desk 2.0, after the t8 categories fix ([PR #86](https://github.com/Densya12/pickleballsystem/pull/86)): one PR per screen, in the [spec's](specs/desk-2.md) order (D2-1 Courts, D2-2 Arrivals, D2-3 Overview, D2-4 Standings, D2-5 Setup), using the prompts in [section 13](#13-codex-desk-20-prompts). |
| Before Jan 10 | Kenji: OP1 smoke test on two phones (Not here, Replace, Pause/Remove + Undo) on a dummy open-play session. |
| Jan 10 | The last Desk 2.0 PR ready for review by Jan 10, 2027 (Matte is done, merged in #80–#82, so the deadline applies to Desk 2.0 only). Whatever misses that deadline waits until after the event. |
| Jan 17–19 | Set up the event with Kenji using the [event setup sheet](KAPATID-CUP-SETUP.md). Use eight courts and the short game names Intermediate, Beginner, Mixed, Best mixed and DreamBreaker in coordination with Konsi's P6 answer. Lock line-ups before event day. Enable Player names only with confirmed consent. |
| Jan 20–21 | Kenji and the team dry-run a separate dummy event on the live app, and test the new desk (Desk 2.0) with the directors. Check the desk, scorers on real phones, the TV in Light and Dark, and the public phone board. Scan a printed QR and archive the test event afterward. |
| Jan 22 | Kenji makes the freeze backup. Freeze code and database releases until the event is archived. |
| Jan 24 | Run the Kapatid Cup. Follow [RUNBOOK section k](RUNBOOK.md#k-event-day-checklist-tournaments). |
| After the event | Archive the event, back up the database, then take approved backlog work one phase at a time: OP2, discoverability, timer, and later items. |

## 12. PR self-review

- Review the diff and status. Keep untracked `work/` out of the commit, along with `.env.local`,
  personal data and secrets. Report any other working-tree changes.
- For SQL, diff each `CREATE OR REPLACE` against its latest definition and name the source
  migration. Verify `SECURITY DEFINER`, empty `search_path`, revoke/grant and pgTAP coverage as
  applicable. New open-play finished-game reads must exclude rows with `voided_at`.
- For UI changes, inspect affected views at 390 px for phones and 1280×720 and 1920×1080 for TV,
  in both themes. Check clipping, overlap, contrast (4.5:1 text, 3:1 large text and scores), labels,
  focus, 44 px tap targets on phones, and English and Taglish strings. Keep review screenshots
  local under `work/<batch>/` and follow [CLAUDE.md](../CLAUDE.md) for generated fit artifacts.
- Report the exact [AGENTS.md](../AGENTS.md) check results and whether any flaky case also fails on
  main. Run tournament rehearsal and scale when shared code changes.

## 13. Codex: Desk 2.0 prompts

### Codex prompts — Desk 2.0 (send one at a time, in order; wait for Kenji's merge between them)

Common header for every prompt (paste it first):

> Read AGENTS.md, CLAUDE.md, docs/HANDOVER-JAN.md and docs/specs/desk-2.md first. This is the third approved
> January exception (Desk 2.0): UI only, no new data, no migration, no authorization change, laptop
> (>= 1024 px) only, phones unchanged. Never merge. Never run `supabase db push`, `db dump`, `config push` or
> any `--remote` command. Never commit `work/`, secrets or real emails. Branch from the latest main. One PR.
> Keep the Mac on power and awake for e2e (`caffeinate -dims` in another tab). End the report with
> "Para kay Kenji" in Taglish: what changed, the flow, files to read, one new concept, one exercise.

#### D2-1 Courts — branch `desk2-courts`
Build section "D2-1 Courts" of docs/specs/desk-2.md (board J14 on the canvas). Files to start from:
`src/app/(organizer)/admin/tournaments/_desk/CourtCard.tsx`, `CourtsPanel.tsx`, `labels.ts`,
`src/lib/i18n/dict/tournament-courts.ts` (English and Taglish). Keep every action and test id. Show the
scorer as initials (from the email's local part) with the full email only in the tooltip and the ⋯ menu.
Tests: update desk e2e for the new card; add a check that no email text is visible on the Courts page at
1440 and 1280 (sidebar open and collapsed); phones unchanged (@fit). Report each check exactly.

#### D2-2 Arrivals — branch `desk2-arrivals`
Build section "D2-2 Arrivals" (board I-Arrivals). Start from `_desk/ArrivalsPanel.tsx`, `HeldArrivals.tsx`,
`attendance-label.ts`. The Undo moves to one bottom bar (reuse FloatingToast with `sidebar-push`); prove
with an e2e that no row moves when it appears (bounding boxes before/after). Keep the 30 s window and the
disabled rules. Phones unchanged.

#### D2-3 Overview — branch `desk2-overview`
Build section "D2-3 Overview" (board J13). Start from `src/app/(organizer)/admin/tournaments/[id]/page.tsx`.
"Needs you" uses only existing data (assignments, attendance, called_at, needs_review). Unit-test the list
builder (each kind, ordering, empty state). Phones unchanged.

#### D2-4 Standings — branch `desk2-standings`
Build section "D2-4 Standings" (board J15). Start from `(desk)/standings/page.tsx`. The advancing marker
needs a word for screen readers, not colour alone. Phones unchanged.

#### D2-5 Setup — branch `desk2-setup`
Build section "D2-5 Setup" (board J16). Start from `(desk)/setup/page.tsx` and `_desk/SetupLists.tsx`.
Phones unchanged.

If any phase can't be ready for review by Jan 10, 2027, stop it, say so, and leave it for after the event.
