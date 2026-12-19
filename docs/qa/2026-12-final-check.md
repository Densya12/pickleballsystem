# Final check before the hand-over (Dec 18, 2026)

The last full test run before Kenji and Codex take over for January (Kapatid Cup, Jan 24). Code at
`main` `4a1069d` (PR #71, line-ups) plus the `handover-jan` branch, which changes only docs and one
test budget (below). Nothing in `src/` or `supabase/` changed during this run. Afterwards (Dec 19)
the same branch renamed one Setup label (finding 1, i18n only) and reran lint, typecheck, unit, build
and the two desk specs that open that row; see "After the label rename" below.

**Machine:** MacBook on AC power, lid open, `caffeinate -i` during long runs, nothing else running,
local Supabase (CLI 3.3.0) in OrbStack. `test:db` ran alone on a quiet database.

## Results

| # | Check | Command | Result | Time |
|---|---|---|---|---|
| 1 | Lint | `npm run lint` | **0 errors**, 2 warnings (both in `work/`, untracked, not ours) | 9 s |
| 2 | Types | `npm run typecheck` | **OK** | 2 s |
| 3 | Unit | `npm run test` | **1,122 passed** in 104 files | 12 s |
| 4 | Build | `npm run build` | **OK** (Turbopack) | 4 s after cache |
| 5 | Database | `npm run test:db` (alone) | **PASS**: 56 files, 2,488 tests | 75 s |
| 6 | E2E, first run | `npm run test:e2e` (0 retries) | 154 passed, **1 failed** (timeout, see below) | 18.8 min |
| 6b | The failed test alone | `npx playwright test e2e/tournament-tiebreakers.spec.ts` | passed | 1.1 min |
| 6c | E2E after the harness fix | `npm run test:e2e` (0 retries) | **155 passed**, 0 failed | 12.6 min |
| 7 | Fit matrix, all screens | `npm run test:fit` | **33 passed**, none "never loaded" | 12.6 min |
| 8 | Event rehearsal | `npm run test:tournament:rehearsal` | **6 passed** | 2.3 min |
| 9 | Event at scale | `npm run test:tournament:scale` | **1 passed, 29 of 29 checks OK** | 5.4 min |

**Scale run in numbers** (32 teams, 8 pools of 4, 8 courts, line-ups locked, as at the Kapatid
Cup): 63 fixtures, 60 matches scored, 4,614 points, 19 game 5s played and confirmed, 0 outbox actions
stuck, 0 score conflicts, 319 s wall clock. Teams upload took 416 ms; pasting and locking the line-ups
(32 teams × 5 games, 160 rows) took 1.2 s. The 29 checks are the 24 from earlier batches plus 5 for
line-ups: paste with no errors, every rule met, saved and locked by hand, shown on the TV (whole
names only) and shown on the scorer for the game being played.

### After the label rename (Dec 19)

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 2 warnings (both in `work/`) |
| `npm run typecheck` | OK |
| `npm run test` | 1,122 passed in 104 files |
| `npm run build` | OK |
| `npx playwright test e2e/t7-tournament-desk.spec.ts e2e/tournament-desk.spec.ts` (0 retries) | 5 passed, 33 s (both open Setup › Number of courts) |

## Flaky or failed, and why

| When | What | Cause | What was done |
|---|---|---|---|
| Dec 17 (evening) | 8 fit pages "never loaded" (15–17 min and 5–8 min per test) | **The Mac went to sleep.** `pmset -g log`: `2026-12-17 19:18:56 Entering Sleep state due to 'Clamshell Sleep' … Using Batt (Charge:80%)`, then only DarkWakes until `20:05:29 Wake … lid`. Tests whose timers ran across the sleep failed. Not the app, not the harness. | Today's full fit run on AC, lid open: 33/33, nothing "never loaded". The rule is now in [HANDOVER-JAN.md](../HANDOVER-JAN.md) § 7: lid open, plugged in, restart OrbStack after a sleep. |
| Dec 18, e2e run 1 | `tournament-tiebreakers.spec.ts:74` hit its own 150 s budget while the page sat on the Tournaments list | **The test's time budget**, not a wrong result: 66 s alone, over 150 s next to the other worker. The run started minutes after the Mac switched from battery to AC (charging from 37 %), when everything was slower. Every assertion before the timeout had passed. | **Harness fix:** `test.setTimeout(150_000)` → `240_000`, the same budget as the other long tournament flows. No assertion changed. Rerun: 155/155 in 12.6 min, this test 1.1 min. |
| Dec 18, e2e run 1 | The whole run was slower (18.8 vs 12.6 min) | Same as above: first run after the switch to AC. The local database is also large after months of tests (1,983 tournaments, 31,720 fixtures, 315,810 score actions, 822 MB), but each query stayed fast (`admin_tournament_list` 83 ms, Tournaments page about 0.4 s). | Nothing to fix. Optional, local only: `npx supabase db reset` wipes the local test data (asks nothing, deletes everything local; never on the cloud). Not run. |

No other test was flaky. No retry was used anywhere (`retries: 0`).

## What else was checked

- **QR poster printing** (the QR sheet has no Print button yet, audit TUX-10). A temporary test opened
  Public board › TV view › **Follow on your phone** and printed it to A4 landscape: the event title,
  the QR code, the full link and "No sign-in" all fit on one page. The TV's buttons (Courts · Pools ·
  Enter fullscreen…) print at the bottom too, which is harmless. The temporary test was deleted; the
  PDF is in `test-results/final-check/` (not in the repo). The workaround is written in
  [RUNBOOK.md](../RUNBOOK.md) § k and [KAPATID-CUP-SETUP.md](../KAPATID-CUP-SETUP.md) § 12.

## Findings to know

1. **Fixed in the hand-over PR: the Setup row for the court count was labelled as if courts could be
   renamed.** Courts are always "Court 1 … Court 8"; the screen only sets how many there are. The row
   (and its page and the Courts tab button) now says **Number of courts** / **Bilang ng court**
   (i18n only, no logic). For the Kapatid Cup: set it to 8 and use the same numbers on the court signs.
2. **The QR sheet has no Print button** (TUX-10, known since the audit). The workaround above works.
3. **Home's live-tournament search loads each event's desk state one by one.** It's fast on the cloud
   project (few events); on the local database, after 1,983 test events, it's slower. Not an event risk.
4. **The cloud must have every migration up to `20261221120000`** (line-ups). PRs #66–#71 are merged,
   but this check can't see the cloud project. Kenji checks it with the read-only query below.

## Production smoke check for Kenji (read-only, your own test tournament)

Do this after every release and once more on Jan 20 (dry run). **Use your own test tournament,
never the real Kapatid Cup event.** Everything here only opens screens or reads data: don't score,
draw, lock or save anything.

1. **Vercel:** the latest Production deployment is "Ready" and built from the `main` commit you
   expect. Its logs show no red errors.
2. **Migrations (Supabase dashboard › SQL Editor, read-only):**
   ```sql
   select version, name
   from supabase_migrations.schema_migrations
   order by version desc
   limit 5;
   ```
   The top row must be `20261221120000`. If it isn't, stop and follow
   [HANDOVER-JAN.md](../HANDOVER-JAN.md) § 3.
3. **Sign in** on your phone. Home opens; Settings and Members open from Home.
4. **Home › Tournaments:** the list loads. Open your test tournament.
5. **Event tabs:** Overview, Courts, Arrivals, Standings, Setup each load, and no tab stays on
   grey skeleton blocks for more than a few seconds.
6. **Setup › Scorers:** the picker shows **Recently signed in** (needs migration `20261220…`).
   Close it without saving.
7. **Setup › Line-ups** (if your test event has line-ups): the list opens. Don't lock or edit it.
8. **Public board** (if your test event is published): open its link in a private window on a
   second phone. It loads without sign-in. Open TV view on a laptop; Courts, Pools and Follow on your
   phone switch, and the QR scans.
9. **Dark mode and Taglish:** switch Settings › Language to Taglish and back, and check one screen
   in dark mode. Nothing is cut off.
10. **Supabase dashboard › Reports:** egress is well under the free plan's 5 GB, and the project
    isn't paused.

If any step fails: don't change data to "fix" it. Write down the step, the screen and the time, take
a screenshot, and check [RUNBOOK.md](../RUNBOOK.md) (common incidents) before doing anything else.

## Logs

The raw logs of this run stay on the Mac that ran them (session scratchpad), not in the repo.
Screenshots and the PDF above are in `test-results/`, which every e2e run empties.
