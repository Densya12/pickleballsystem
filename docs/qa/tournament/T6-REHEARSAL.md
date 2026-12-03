# D44 / T6 tournament rehearsal

Run window: 2026-12-02–03, Asia/Manila.

T6 verifies the shipped T1/T1b–T5 workflow. It does not approve Kapatid Cup event rules or replace
T7 navigation/usability review. Hardware and venue checks below remain awaiting manual verification.

## Safety, environment and repeatable commands

Use local Supabase with the repository's dummy-account/Mailpit helpers. The T6 commands refuse
non-loopback app or Supabase URLs before starting the test server. They build and serve the production
application on `http://localhost:3106`, bind it to loopback, and refuse to reuse an existing server.
Do not run the two T6 commands simultaneously: each owns that port and its production build.
No external load generator, paid service, service-plan change or deployment is needed.

```bash
npx supabase start
# Only if local migrations are missing:
npx supabase migration up --local
npm run test:tournament:rehearsal
T6_VIEWERS=10,50,100 T6_SECONDS=30 npm run test:tournament:load
T6_VIEWERS=100 T6_SECONDS=60 npm run test:tournament:load
```

`T6_VIEWERS` accepts a comma-separated list of 2–500; `T6_SECONDS` accepts 20–600 seconds per case.
Those bounds are test-runner inputs, not supported production capacity. Keep all targets local.
The default load run uses 10, 50 and 100 viewers for 30 seconds each, sequentially. Each load-case
timeout includes its configured active duration plus 180 seconds for setup and draining. Run longer
samples on the same isolated environment before setting an event-day spectator target.

For regression and recovery verification:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:db
npm run test:e2e
```

Structured evidence is written under `test-results/tournament/`: `rehearsal.json`, one `load.json`
per load case, and a TV screenshot. The same JSON is attached to Playwright results and summarized
in stdout as `T6 REHEARSAL` / `T6 LOAD`. The output directory is ignored by Git; keep a copy of
evidence you need before rerunning. This report retains the measured summaries.

## Full workflow and independent oracle

The main rehearsal creates a private draft, pastes 32 dummy teams / 64 player names, previews and
confirms eight pools of four with two qualifiers, configures explicit **test-only** scoring and
arrival, assigns two signed-in court scorers, confirms T4 rules, and publishes the board using the
normal screens, including the first calls in each stage. Remaining calls use the same checked admin RPC as the desk; every one of the
63 matches is started, pointed and explicitly finalized on the assigned scorer browser screens.
Two non-overlapping matches run together. Phone, TV and desk use the authoritative saved state.

The deterministic scenario makes the lower-numbered barangay win every match 3–0. A separate
ledger records intended opponents, scores and winners. Checks construct all unordered pool pairs
without the production fixture generator; check no team appears twice in a round; independently
sum played/won/lost, points for/against, and pool finish order; verify each pool's top two; inspect
all knockout winner-source edges; compare every saved/public winner with the ledger; and require
`T6 Barangay 01` as champion. The expected counts are 48 pool fixtures, 16 qualifiers and 15
knockout fixtures. No game winner or standings expectation is obtained by calling the production
ranking helper.

**Compressed automation is not event duration.** One game to three, margin one, rally point entry
and zero rest keep this test short and produce valid terminal games. They are clearly labeled
provisional test rules, not the organizers' confirmed scoring format. Real serving, time-outs,
match duration, rest and interruptions are not simulated.

Supplemental rehearsal cases verify a real third-place contest from the semifinal losers (four
qualifiers; four knockout fixtures including bronze), exact circular ties requiring explicit
reviewed director orders, and durable queued actions across reload/reconnect and scorer revocation.
The three-qualifier bye/third-place route is separately covered by the T5 browser and T4 database
regressions; it is not confused with the separately played bronze contest.

## Concurrency and recovery coverage

- `qa/tournament/rehearsal.spec.ts`: two scorer browsers for the full event; independent results;
  real bronze contest; tie decision screens; delivery outage/reload/replay; revocation and explicit
  discard after reassignment (no unauthorized point resurrects).
- `e2e/tournament-desk.spec.ts`: simultaneous court calls, exact duplicate point requests,
  conflicting revisions, stopped replay surviving reload, accidental-point correction, finalized
  correction, concurrent scorers and revoked access.
- `e2e/tournament-advancement.spec.ts`: competing bracket confirmation, simultaneous semifinal
  finalization, audited reviewed changes and stage-scoped administrative outcomes.
- `e2e/tournament-public-board.spec.ts`: accepted points/corrections/game transitions/finalization,
  public phone/TV sync, disconnect/reconnect, stale response protection, unpublishing, privacy,
  byes, third place, champion and awarded versus actual scores.
- Database files `40_tournament_desk.test.sql`, `41_tournament_advancement.test.sql` and
  `42_tournament_public_board.test.sql`: authorization/audit, team and court reservations, rest,
  revocation/retries, T4 ties/withdrawal/forfeit/byes, corrections before and after downstream
  play, explicit director retention of played contests, and public projection integrity.

A fully offline hard reload cannot fetch this app's HTML: there is no offline app-shell cache.
Keep an already-open scorer page open during a signal loss. Queued actions live in localStorage;
the reload test restores document navigation while keeping score delivery unavailable, then verifies
replay after delivery returns. It does not claim the HTML loads while fully disconnected. Reconnect
and reload if a real device is left on the browser's offline error page. Pending actions can be
lost if device storage is cleared; do not clear storage before resolving them.

## Load method and interpretation

Each configured audience includes **one real signed-out phone browser and one real 1920×1080 TV
browser**, plus `N−2` independent HTTP polling loops. A desk browser and two signed-in scorer
browsers run alongside them. The HTTP audience calls the actual `/t/[code]/data?known=…` endpoint,
uses no-store requests and the current version, waits two seconds after each response, and has
one in-flight request per viewer with a ten-second timeout. Synthetic starts are spread across
the first two seconds. This models polling traffic, not N independent browser render workloads,
N devices on venue Wi-Fi, TLS/CDN latency, or production hardware.

Both scorer phones alternate accepted +1 points and −1 corrections. This changes the feed without
ending the load fixtures and permits longer runs. Every viewer must observe both an unchanged
version and a changed score; the final saved score is checked independently for lost actions.
The desk, phone and TV must display each measured accepted change. Initial navigation/warmup is
excluded from the active measurement window. Requests started within the window are drained before
reporting; request rate uses the configured active duration, with drain duration separately recorded.

Response p50/p95 cover endpoint request start through body receipt/parse. Score-to-render is measured
from the accepted RPC response through Playwright's observed DOM assertion, so it includes assertion
polling overhead and is not an exact server-commit-to-paint timestamp. Percentiles use nearest rank.
Small render sample sizes are listed; their p95 may equal the maximum and is not an event-day SLA.
Structured reports contain request/error counts, unchanged/snapshot counts, successful viewer count,
response and render samples, score-action timings, environment and failure details.

App HTTP errors and network/invalid-response failures are retained separately in the evidence.
If a load fails, first inspect those details, local app output and local database availability before
assigning the cause to the application. These local results cannot establish production capacity.

## Results and defects

Measured on the local production build and local Supabase: macOS / Apple M5 (10 reported host
cores, 16 GB host RAM), Node 22.23.2, Next 16.4.6, React 19.3.0 and Playwright Chromium 1.65.1.
Host totals are not a measurement of resources allocated to the Docker database. No other test
suite was intentionally run during the load windows. The JSON summaries are retained in
[`T6-LOAD-RESULTS.json`](T6-LOAD-RESULTS.json).

- **10 / 10 successful viewers, 30 seconds:** 147 requests, 4.90 requests/s, 0 errors (0%).
  Endpoint p50/p95 **21/960ms** (max 1,744ms); 40 snapshots / 107 unchanged responses.
  Accepted-score-to-render p50/p95: phone **1,812/2,828ms**, TV **1,324/1,908ms**,
  desk **1,818/1,908ms**. Eight observations per screen; scorer action p50/p95 76/124ms.
- **50 / 50 successful viewers, 30 seconds:** 732 requests, 24.40 requests/s, 0 errors (0%).
  Endpoint p50/p95 **13/339ms** (max 1,098ms); 202 snapshots / 530 unchanged responses.
  Render p50/p95: phone **1,800/2,489ms**, TV **1,800/2,489ms**, desk **1,807/2,048ms**.
  Eight observations per screen; scorer action p50/p95 73/156ms.
- **100 / 100 successful viewers, 30 seconds:** 1,493 requests, 49.77 requests/s, 0 errors (0%).
  Endpoint p50/p95 **11/22ms** (max 144ms); 400 snapshots / 1,093 unchanged responses.
  Render p50/p95: phone **1,796/1,798ms**, TV **1,796/1,798ms**, desk **1,797/2,292ms**.
  Eight observations per screen; scorer action p50/p95 61/76ms.
- **100 / 100 successful viewers, 60-second repeat:** 2,782 requests, 46.37 requests/s,
  0 errors (0%). Endpoint p50/p95 **84/667ms** (max 1,051ms); 916 snapshots / 1,866 unchanged.
  Render p50/p95: phone **1,793/3,019ms**, TV **1,793/3,019ms**, desk **1,794/2,302ms**.
  Eighteen observations per screen; scorer action p50/p95 76/245ms.

The 30-second cases ran sequentially in one production-server lifetime; the 60-second repeat used
a fresh server. Results are not monotonic with audience count, so cache/JIT/order and local-machine
variation cannot be separated from load by these short runs. No HTTP, network, missed-render or
lost-score failure was observed in the valid load windows; there is no app/database load failure
to attribute. The slower repeat is retained rather than selecting only the fastest 100-viewer run.

A real performance defect was reproduced in the existing bracket suggestion test: the 2–64
conflict-free-field checks exceeded the unchanged five-second unit-test limit, including a unit-suite run without browser tests
(5.75 seconds for that existing test sequence). `suggestSlots` now stops when the initial conflict cost is zero: costs cannot be
negative, so no candidate swap can improve it. This preserves the exact seeds, byes and pairing
rules and avoids unnecessary work. Existing coverage remains intact, with an explicit five-seed/bye
regression added. Authorization, audits, SQL, event rules and T7 navigation are unchanged.

Harness issues corrected during development: module interoperability in the local target guard,
a QR locator that matched both container and SVG, an expectation that UUID display order meant a
director's chosen tie order, and an expectation that a guarded post-start correction must fail at
preview rather than confirmation. The final tie exercise explicitly chooses the director's order;
the correction exercise checks rejection at confirmation, then supplies a reasoned director
resolution. Failed guard initialization attempts sent no load traffic. The guard now uses Next's
existing production environment loader, including `.env.production.local` precedence, before
starting traffic. No existing application-test timeout or assertion was relaxed.

Final T6 verification:

- `npm run test:tournament:rehearsal`: **5 passed** (2.8 minutes). The complete 32-team normal-screen
  workflow took **107.757 seconds of compressed automation**, with independently verified 48 pool
  fixtures, 16 qualifiers, 15 knockout fixtures and the expected champion. This is not event duration.
- Default `npm run test:tournament:load`: **3 passed**; additional
  `T6_VIEWERS=100 T6_SECONDS=60 npm run test:tournament:load`: **1 passed**.
- `npm test`: **754 passed in 81 files** after the performance fix, retaining the original timeout.
- `npm run lint`: **0 errors**, four existing unused-variable warnings in `qa/scratch/`.
- `npm run typecheck`: **passed**.
- `npm run build`: **passed**, with additional production builds for the browser suites.
- `npm run test:db`: **1,951 passed in 42 files** after the fix.
- `npm run test:e2e` with default three workers: **108 passed, 3 failed** (7.4 minutes). Two
  existing organizer-invite cases timed out in full-page screenshot capture after fonts loaded
  (10-second action limit), and the existing open-play Wait for me case timed out navigating
  Queue → Courts (5-second URL assertion). No tournament case failed in that run.
- `npm run test:e2e -- --workers=1`: **111 passed** (16.0 minutes), including all three previously
  failing cases. No assertions, existing timeouts, retry policy or default worker count were changed.
  Parallel-only screenshot/navigation timing remains a regression-suite reproducibility risk;
  the exact cause is not fully isolated. Use one worker on this host for a repeatable full run;
  this does not serialize the multiple device actions inside the tournament concurrency tests.
- `git diff --check`: **passed**. Original T7 roadmap preserved byte-for-byte; unrelated `work/`
  preserved. Test-generated tracked screenshots were restored instead of included in this change.

All physical/venue items below remain awaiting manual verification.

## Changed files and SQL

- `src/lib/tournament/advancement/rules.ts` and its existing unit test: bounded, behavior-preserving
  zero-conflict fast path plus explicit seed/bye regression. No rule, permission or audit change.
- `qa/tournament/`: normal-screen rehearsal, guarded local data helpers, spectator polling runner,
  nearest-rank metrics and Next-compatible target preflight. No new dependency is installed.
- `playwright.tournament.config.ts` and `package.json`: isolated production-build test server and
  the two repeatable commands. Existing repository regression commands remain unchanged.
- `src/lib/tournament/rehearsal-tools.test.ts`: local-only target rejection and percentile tests.
- `docs/TOURNAMENT.md` and this directory: T6 walkthrough, retained JSON measurements and manual
  checklist. The T7 roadmap is preserved byte-for-byte.

**Migration / SQL summary: none.** T6 uses the existing T1–T5 schema and checked RPCs. No generated
database type change is needed. Test seed data uses only the local stack; no remote migration,
commit, push, PR, deployment or service-plan change is performed by this work.

## Physical event checklist — awaiting manual verification

All items below are **awaiting manual verification**. An automated browser pass checks none of the
physical camera, cable, viewing-distance or venue conditions.

- [ ] Print the actual published QR. Scan it with at least two real phone cameras, including from
  the posted distance and lighting. Confirm it opens the correct event without sign-in.
- [ ] Open the link in a signed-out/private browser on each phone. Check team names, name-visibility
  policy, live changes, results, standings and bracket. Verify unpublish/republish with the desk.
- [ ] Connect the event laptop to the actual TV by HDMI, choose the correct input, enter fullscreen,
  and check all courts/pool pages. Check for overscan or clipped content on that TV.
- [ ] Stand at the furthest intended audience position. Read team names, points, game number,
  connection indicator and standings. Adjust the physical setup if unreadable; record the distance.
- [ ] Test venue Wi-Fi and mobile data during expected congestion. Lose/recover signal on a scorer
  and public board. Verify pending versus saved scores and that recovery catches up correctly.
- [ ] Charge devices, connect chargers/power banks, confirm laptop/TV power and spare HDMI/power
  cables, and disable auto-sleep/lock for the event as appropriate. Keep scorer tabs open offline.
- [ ] With the team, test read-aloud permission, volume, pronunciation and unwanted duplicate calls.
  Confirm the venue's audible-call arrangement; public spectator pages do not control court calls.
- [ ] Record who tested each item, device/browser/network, date/time, observed result and owner for
  unresolved problems. Keep one desk operator responsible for reconciliations and scorer revocation.

## Event decisions still required

Confirm pair-versus-category squad format; actual scoring by stage and rest; approved standings and
exception policies; no-show/time-limit handling; pairing/replacements/third place; public-name policy;
court count, venue, connectivity and scorer/desk assignments. Registration and ₱300 payment remain
outside the app, including the organizer decision about per-player/per-team fee and late entries.
No rehearsal result approves those decisions. Broader navigation redesign stays in T7.
