# Pilaball Tournament Mode · Draft v0.1

December 1, 2026 · Planned (D44 / T1–T6). This draft extends [the design notes](TOURNAMENT.md) from `70f0489` and records proposals for review.

## Scope and decisions

| Status | Detail |
| --- | --- |
| Confirmed by organizer | ₱300 is payable before participation is confirmed. Organizers collect and verify payment outside Pilaball and supply the confirmed team list. Desk check-in records arrival separately. |
| Approved design, planned delivery | Platform admins run the desk. Regular club organizers have no tournament controls. The public board is read-only and opens by link or QR without sign-in. Support 4–64 teams and configurable pool size and qualifiers. |
| Added to planned build | Matches can run concurrently. Assigned court scorers use their own devices to record points during play and submit final results. The desk handles final-result corrections. Each saved point updates the same event on the public phone board and the shared TV. See [court scorers and one shared TV](TOURNAMENT.md#court-scorers-and-one-shared-tv-t3t6). |
| Kapatid Cup format proposed | 32 teams, 8 pools of 4, single round robin in each pool, top 2 per pool advance to a 16-team knockout. This yields 48 pool matches and 15 knockout matches, plus one optional third-place match. A match can contain multiple games. |
| Organizer decisions pending | Whether the event follows a federation rulebook or local rules. One pair per barangay or a squad with category lineups. Scoring per stage, tiebreak order, withdrawal and no-show effects, qualification replacements, bracket pairing, third place, date, courts, rest and time limits, and public player names. Confirm whether ₱300 is per player or team and whether event-day registration is accepted. |

The tournament desk imports confirmed entries, with no payment workflow. If event-day registration is allowed, confirm how the desk will handle additions before and after the draw. The current design locks the entry list at the draw. Any exception requires a tournament rule.

## Rules and product references

- [USA Pickleball 2026, §§15 and 23](https://usapickleball.org/rules/) gives a baseline for pools followed by playoffs. Standard options include best-of-three to 11 or one game to 15 or 21, generally win by two. The one-game-to-11 standard round-robin option applies to round-robin events with at least six teams. Confirm how the governing rules apply to the proposed pools before offering an 11-point single-game preset. Rally scoring has separate eligibility rules.
- USA Pickleball ranks round robins by matches won. Its tiebreaks are head-to-head record within the tied group, overall game point difference, head-to-head game point difference, point difference against the next-highest team by wins, then total points scored. Some cross-pool comparisons are excluded for unequal pool sizes. Its round-robin standings treatment for a withdrawn, retired or forfeited entrant differs from the local draft's remaining-match forfeits. If organizers use local rules, specify whether prior results count, how forfeits affect opponents' wins and point difference, and who fills a vacant qualification slot.
- [PPF's Match Level Play rules](https://www.pickleball.ph/uploads/1/2/5/9/125919777/ppf_-_mlp_tournament_rules_v2.30.pdf) illustrate why a squad format changes the design. A barangay fixture may require several category lineups and an overall winner. [PPF](https://www.pickleball.ph/rules.html) says sanctioned events will use Pickleball Global. Confirm sanctioning and system requirements before positioning Pilaball as the event desk.
- [Pickleheads' game-day workflow](https://www.pickleheads.com/guides/game-day-guide-pool-play) covers pool balancing, attendance, score corrections and an explicit handoff to the championship bracket. Pilaball should preview the pool draw and show the qualifiers before the desk confirms the bracket.
- [Challonge's Pangantucan Open public page](https://challonge.com/d8aaixjf/groups) provides separate Group Stage, Final Stage and Standings views. The Pilaball board should put current court and next call first, with standings and knockout readily accessible.
- [Pickleball Global's Dinagyang Cup event page](https://pickleball.global/tour/dinagyang-pickleball-cup-2026-2231/about) shows a local example with multiple divisions and ten courts. Decide if Kapatid Cup categories are independent divisions or parts of a single barangay fixture before choosing which entities Pilaball schedules.

## Phase review and acceptance criteria

| Phase | Recommendation | Acceptance criteria |
| --- | --- | --- |
| T1 · Setup | Start with event setup, admin access and draft roster import. Resolve the pair-versus-squad question before locking fixture, lineup and score storage. Distinguish the fixture result from the individual game scores even for best-of-three doubles. | An authorized platform admin can create an event and preview, correct and save a roster. Invalid rows and duplicates are reported before save. Regular club organizers cannot write tournament data. |
| T2 · Draw | Preview, then confirm a random or manual draw. Persist pool allocations and fixtures together. Agree how requested pool size maps to pool count and validate that every pool can supply its configured qualifiers. | Each team appears once and faces each pool opponent once. With 32 teams in eight pools, 48 fixtures are produced. With 30 teams across eight pools, there are six groups of four, two of three and 42 fixtures, with idle rounds where required. Submitting the same draw twice produces one schedule. |
| T3 · Desk | Check-in, court suggestions, desk-confirmed calls, court-scoped live scoring, finalization, desk corrections and audit history. Decide scoring, rest and late/no-show handling. | Simultaneous calls cannot reserve a player or court twice. Two scorers can record points on different courts. Cross-court and revoked scorer writes are denied. A point retry applies once, a conflict surfaces the saved score, and finalization applies the agreed scoring rules. Record withdrawals, no-shows and retirements under the agreed rules. |
| T4 · Advancement | Separate provisional standings from confirmed qualifiers. The desk reviews the seed map and explicitly opens the knockout. Agree a fallback for unresolved ties, byes and the third-place match. | Tests cover two- and three-way ties, withdrawals, uneven pools and byes. A bye advances the seed without a played score. A correction before a dependent match starts updates the affected slots and flags any prior call for review. Once dependent play begins, preserve the played record and require a director ruling before changing qualification. |
| T5 · Public board | Build the read-only phone board and fullscreen TV view from the same event feed. Show current matches and live scores, completed results, up next and standings. Confirm public names and exact TV layout. | A signed-out viewer can open the board by link or QR. Each saved point updates both views without a manual refresh. Standings and advancement use finalized results and corrections. Both displays catch up after reconnect. Public responses omit private roster fields, draft data and desk-only details. |
| T6 · Rehearsal | Run a full 32-team simulation on a separate test app and database, with two scorer phones, a desk device and one TV. Agree a target for concurrent spectators and update latency based on venue conditions. | Add points concurrently on two courts. Verify the TV and phone board show both live scores as play proceeds and standings update on finalization. Check a duplicate tap retry, a same-match conflict, desk correction, no-show and venue reconnect. |

## T1 scope while event rules are pending

| Build first | Scope and acceptance |
| --- | --- |
| Admin entry point | Follow the existing `/admin` pattern and reuse Pilaball's platform-admin check. The database enforces admin access for every tournament read and write in T1. Admins can access draft tournaments without joining a club. |
| Draft tournament setup | An admin can create, list, and edit private drafts. Require an event name. Let the desk fill in the date and court count when known. Save and reload the draft without requiring scoring, a bracket, or a complete roster. |
| Confirmed roster | Enter or paste organizer-supplied entries as a team or barangay name and a list of player names. Preview, fix, add, and remove entries while in draft. Reject malformed input without a partial import. Flag possible duplicates for the desk to review. Avoid assuming there are exactly two players per entry or that every entry plays multiple categories. |

Keep the first preview on a separate test database with dummy data. The proposed 32-team format is useful sample data. For a scoring prototype, use a clearly labeled preset, such as best of three to 11, win by two, from USA Pickleball's standard scoring options. The event's live scoring setup will use the organizer-approved rules for each stage.

Finalize the fixture, lineup, and score model after the organizers confirm whether each entry is a pair or squad, what constitutes a win, and which rules apply. Confirm pool rankings, forfeits, and knockout pairing before using them to advance teams. Check-in and registration remain separate. The desk can prepare a draft roster while the organizers decide whether to accept event-day registrations.

## Next organizer decision

Ask first whether one barangay entry is a doubles pair or a squad, which rulebook applies, and what scoring is used in pools and knockout. Ask for their sample roster and scoresheet. Confirm attendance, ranking and bracket rules before implementing advancement. The teammate can later run the desk and spectator flows in the isolated preview, with Cowork helping operate the browser and record observed results.

## T3 implementation boundary (D44)

The desk/scorer phase supports ordinary matches between registered entries, with one or multiple
games under saved points/margin/games-to-win settings. The provisional sample requires explicit
organizer confirmation before scoring. Category-based squad ties still need a separate decision.
No-show, withdrawal, retirement and time-limit outcomes remain undecided: no automatic penalties
or forfeits are applied. See the T3 section in [design notes](TOURNAMENT.md) for operational,
authorization, audit, offline replay and local verification details. Standings/advancement remain T4;
public phone and TV displays remain T5.

## T4 implementation boundary (D44)

T4 implements reviewed rule settings, computed pool standings, stage-scoped administrative outcomes,
qualification, explicitly confirmed single elimination with byes and optional third place, and
revision-safe progression/corrections. The verified 2026 preset is an operations subset; reviewed
local pairing/replacement conventions and custom rules do not imply full federation compliance.
See [T4 design and local exercise](TOURNAMENT.md#t4-standings-qualification-and-knockout-d44) for
source sections, tiebreak interpretation, supported settings, director resolution and migration paths.
Category squads remain separate. No public phone/TV board is added before T5.
