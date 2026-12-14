# Batch C: fixes from the scale rehearsal (branch `scale-fixes`)

Source: [2026-12-scale-32.md](2026-12-scale-32.md) (P2-1, P2-2, P2-3, P3-2, P3-3). Local Supabase only,
dummy data, nothing pushed to the cloud project.

## 1. Proposal: polling that only downloads what changed (P2-3, now P1)

### What we measured
On the scale event (63 fixtures, after the final):

| Payload | Size | Made of |
|---|---|---|
| Desk `tournament_desk_state` (admin) | **320 KB** every 2 s | the last 100 score actions **239 KB**; fixtures 75 KB (63 × 1.2 KB); teams 4 KB; the rest 1.6 KB |
| Scorer `tournament_desk_state` | 11.6 KB every 2 s | its own court's fixtures |
| Board `/t/[code]/data` | **64 KB** per change | matches 45 KB, standings 8 KB, bracket 6 KB |

**Two kinds of waste:**
- **The desk downloads everything every 2 s, even when nothing changed.** It also downloads the 239 KB
  score log on every page, but only two pages show it: Setup › Score log, and one match's history.
- **During play, something changes on almost every poll.** The board's version goes up on every point
  (version 5028 after 4,614 points). With 8 courts scoring, a version check alone saves little: the TV
  and every phone still download the whole 64 KB about every 2 s. In production `/t/[code]/data` also
  asks Supabase for those 64 KB once per phone, so Supabase egress grows with the number of phones.

### Why not a revision number bumped by triggers
- **Some desk state depends on the clock, with no row changing.** A team is "resting" until
  `finished_at + rest` (`private.tournament_ineligible`). A trigger-bumped marker would miss the moment
  rest ends, and Call would stay blocked until some other row changed.
- **New triggers would sit on the hottest path, every point.** They would add one more row lock per
  scoring transaction.

So the marker is a **fingerprint of the answer itself** (an md5 of the JSON, like an HTTP ETag): if
the answer would be the same, it is the same fingerprint. This also keeps the realtime behaviour
identical by construction.

### Desk and scorer: `tournament_desk_poll` (new RPC; `tournament_desk_state` stays as it is)
1. **Same answer as `tournament_desk_state`.** The new function builds it by calling the existing one,
   so the permission checks and what each role sees stay the same.
2. **A fingerprint per part:**
   - `meta` (settings, revision, assignments…);
   - `teams`;
   - each fixture separately;
   - the fixture order;
   - the score log, only when a page asks for it.
3. **The client sends the fingerprints it already has.** The answer is one of three:
   - `{"kind":"unchanged"}` (about 100 bytes), when nothing changed;
   - only the parts that changed, plus only the **fixtures** that changed;
   - the whole state, on the first poll.
4. **The score log is left out unless a page needs it.** Score log and the match screen ask for it
   while they are open (`useDeskAudit()`).
5. **Polling stays every 2 s, and calls never overlap.** A scorer's point still reaches the desk within
   one poll, about 2 s. Refreshes no longer overlap (one runs at a time and the next follows it), so an
   older answer can't overwrite a newer one.

### Board: one copy per server (TV and phones)
`/t/[code]/data` keeps the latest snapshot in the server's memory (per board code, at most 50 codes).
- **Every request still asks the database,** but with the version it already holds. The database
  answers "unchanged" (about 100 bytes) unless the board really changed, and then sends it once for
  everyone.
- **To phones and the TV, nothing changes:** the same `unchanged` or snapshot answer, the same
  version rules. Unpublishing still takes effect on the next poll, because the database is asked every
  time.
- **Supabase egress for the board:** it was the full snapshot × every phone × every change; it becomes
  about one snapshot per change per server.
- **A response header says where the answer came from:** `x-board-source: cache | db`. The scale
  spec uses it to measure the database side.

The phones still download about 64 KB per change; Vercel compresses that to roughly 8 KB. Sending only
the changed matches to phones is possible later, but it would change the public board format, so it
isn't in this batch.

### What we measure (scale spec, before and after)
The KB per hour for each browser:
- the desk tab;
- the desk's second tab on Standings;
- the TV;
- each phone board;
- each scorer phone.

Each is measured in two windows:
- **busy** (pool play, 8 courts scoring);
- **idle** (60 s after the final, every page open).

Polls run in real time, so these are real per-hour rates; busy is the upper bound (more changes per
poll than at a real event).

## 2. TV "Now calling" (P2-1)
- **Drop stale calls.** A call shows only while its match is still "called" on that court; once it
  starts, finishes or is cancelled, it leaves the banner, including calls still waiting in the queue.
- **One banner for calls close together.** Calls arriving within 5 s of the banner appearing join it,
  and so do all calls that were waiting. The banner then says **"Now calling · Courts 1–8"**, and
  screen readers hear each court and match.
- **One call** keeps today's banner: the teams, "Go to Court N" and the court number.
- **It never covers the board.** The banner now sits over the header (the event name and live
  status), never over the court cards, pool titles or bracket rows. The view still doesn't move.

## 3. Tab labels (P2-2)
`SegmentedTabs`:
- **Never break inside a word:** `overflow-wrap: normal`, and each tab at least as wide as its longest
  word.
- **Size to the words:** no more `flex-1` with a zero basis inside a `w-fit` capsule, which made Chrome
  size the capsule too narrow.
- **Wrap whole tabs when even that doesn't fit** (360 px at 200 % text), instead of cutting.

Found while checking (already there before Batch C): at 200 % text on phones, the phone board's event
name broke one letter per line beside the theme and EN | TL controls, and "Court 1" broke as
"Cou / rt 1" beside its chip. Both rows now wrap: the name keeps at least 9rem, and the controls (or the
chip) move below it only when they don't fit. At 100 % text nothing moves.

Checked by `e2e/tabs-words.spec.ts` (`@fit`): the phone board and desk Standings at 360, 390, 430, 1024
and 1440 px, in English and Taglish, at 100 % and 200 % text. No tab label and no heading breaks
inside a word. The tab rule is also in `overflowIssues`, so every fit test checks it.

## 4. "Qualification: Qualification ready" (P3-2)
The `ready` state reads **"Ready"** ("Ready na"), so the line is "Qualification: Ready".

## 5. Forfeits in the desk's Latest results (P3-3)
Administrative results say how they were won:
- **"Won by forfeit"** ("Panalo by forfeit");
- likewise for withdrawal and retirement.

The stray " · " before them, when there were no games, is gone.

## 6. Results (2026-12-14, local Supabase, dummy data)

Scale spec, `npm run test:tournament:scale`. BEFORE is main (c29f865), run 2026-12-13T16-02-01:
24/24, 359 s. AFTER is this branch, run 2026-12-14T06-32-41: **24/24**, 227 s. Polls run on a timer,
so KB per hour is the fair measure. The busy window was 136 s before and 72 s after, because the event
played faster.

| KB per hour (wire) | Busy before | Busy after | Idle before | Idle after |
|---|---:|---:|---:|---:|
| Desk tab | 1,310,918 | **43,613** (−97 %) | 1,127,827 | **1,831** (−99.8 %) |
| Desk tab on Standings | 1,088,664 | **100,003** (−91 %) | 1,262,694 | **136,676** (−89 %) |
| Scorer phone (each) | 62,556 | 74,662 (see below) | 36,141 | **1,830** (−95 %) |
| TV | 8,223 | 8,249 (same) | 795 | 834 (same) |
| Phone board (each) | 8,104 | 8,249 (same) | 795 | 844 (same) |

- **Desk.** Each poll was 275–313 KB (`tournament_desk_state`). It is now 7 KB while busy (only the
  fixtures that changed) and 0.5 KB when nothing changed (`tournament_desk_poll`).
- **Standings tab.** What's left is `admin_tournament_advancement`: 58–112 KB every 3 s. This is the
  next candidate for the same fingerprint approach (not built in this batch).
- **Scorer phone.** Pool play is a fixed amount of work (the same 444 points per scorer), so compare
  per point:
  - before: 2,363 KB in total, **5.3 KB a point**;
  - after: 1,493 KB in total, **3.4 KB a point** (−37 %).

  The per-hour figure went up only because those points came twice as fast. Its poll fell from
  5.4 KB to 1.7 KB.
- **TV and phone board.** They were not wasteful: gzip brings each poll to 4.7 KB while busy, and
  0.5 KB when nothing changed.
  - The board's version changes on every point, so a version check can't save more during play.
  - The shared copy per server answered 6 of 35 polls per phone while busy, and every poll when
    idle. It saves database reads, not wire bytes, and it saves more the more phones watch.
  - In `scale.json`, `boardDatabaseKbPerHour` counts each answer from the copy as an *estimated*
    150-byte check. That is why its idle figure (255) reads above the JSON (131).

**Score to desk** (`e2e/desk-poll-latency.spec.ts`): 12 points saved from outside the desk's browser,
spread over the poll cycle.

| | p50 | max |
|---|---:|---:|
| Main | 1,094 ms | 1,962 ms |
| Batch C | 1,106 ms | 1,917 ms |

The desk is as live as before.

**Server timings, p95** (before → after):
- a scorer's point: 419 → 41 ms;
- desk Call → court card: 972 → 217 ms;
- `/t/[code]/data`: 214 → 36 ms;
- desk poll: 196 ms (`desk_state`) → 37 ms (`desk_poll`).

The match time p50 went from 18.8 to 9.2 s. One caution: the two runs were on a laptop under different
background load. The database still builds the full state on every poll, to compute the fingerprint.
What fell is the transfer and the JSON work in the browser.

**Screenshots** are in `test-results/` (not committed):
- `batch-c/tv-8-courts-called-{courts,pools}-{before,after}.png`, plus
  `batch-c/tv-8-courts-one-started-after.png`;
- the tabs: `v22/batch-c-tabs/{phone-board,desk-standings}-{360,390,430,1024,1440}-{en,fil}[-200].png`.

## 7. Standings tab: fetch the advancement model on change (follow-up, no migration)

`admin_tournament_advancement` (58–112 KB) was fetched every 3 s, even when nothing had changed.
`useAdvancement` now works like this inside the desk:

- **It fetches** when the Standings page opens, when the tab comes back into view or focus, and when
  the desk's 2-second poll brings a change the standings depend on (`standingsKey`):
  - the event's revision, which every desk and advancement action bumps, from any tab;
  - a match's status, winner, review flag or administrative result;
  - a match's games once it is finished.

  A point in a live game is not a change for the standings. The bracket's live scores come from the
  desk's copy instead (`withLiveScores`: the newer `score_revision` wins).
- **At most one fetch per 3 s,** so it never fetches more often than before.
- **Nothing while the tab is hidden** (`document.visibilityState`). A change seen then is fetched when
  the tab shows again.
- **Without a desk** (forms rendered on their own, unit tests) it keeps the old 3 s timer, but still
  never fetches while hidden.

Scale spec, desk tab on Standings, KB per hour. Both runs are this branch: 06-32-41 before this change,
07-16-24 after.

| | Before | After |
|---|---:|---:|
| Idle | 136,676 | **1,832** (−98.7 %) |
| Busy | 100,003 | 93,439 (−7 %) |

The idle tab now makes no advancement fetches at all, only the 0.5 KB desk poll. While busy, the
rehearsal finishes a match about every second, so the 3 s limit sets the pace. At a real event, results
come minutes apart and busy traffic falls much further.

**Result to Standings** (`e2e/desk-poll-latency.spec.ts`, 6 matches): p50 1,291 ms, max 2,300 ms, which
is within the ~3 s target.

### Final checks (2026-12-14)

Every Playwright run started its own server with `E2E_ALLOW_DELAY=1`.

| Check | Result |
|---|---|
| lint | 0 errors, 2 warnings (both in the untracked `work/`) |
| typecheck | passes |
| unit | 99 files, 1,069 tests pass |
| build | passes |
| e2e | **147/147** passed, zero retries |
| test:fit | **27/27**, including `tabs-words.spec.ts` |
| test:db | **52/52** files, 2,372 tests |
| test:tournament:scale | **24/24** (run 2026-12-14T07-16-24) |

The first `test:db` run failed `35_invite_only`: the leftover address was also in
`private.organizer_allowlist`, added by the untracked `work/ui-capture` script. That local row was
deleted too, and the re-run passed.

### Decisions (confirmed by Kenji, 2026-12-14)

- **The TV court number in the one-call banner** is exactly `text-display-court`.
  `e2e/tournament-public-board.spec.ts` asks for ≥ 64 px × scale.
- **The board's shared copy stays** (`src/lib/tournament/public-board/shared.ts`).

### Not caused by this batch

- **`35_invite_only.test.sql` failed locally** because of a leftover local user,
  `new.organizer@example.com` (created 2026-12-13 09:58 UTC). That user was deleted from the local
  database on 2026-12-14.
- **`tournament-rules-rehearsal.spec.ts:372` failed once.** The Pool C select showed Pool A. It
  passed on re-run, so it is probably a hydration race in that test.
