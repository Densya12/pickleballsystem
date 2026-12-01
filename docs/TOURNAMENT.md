# Tournament mode — design notes

Status: planned (decision D44 in docs/SPEC.md). Written 2026-12-01. Details marked **Open** are waiting
for the organizers' answers; build what does not depend on them first.

## Why

A municipal inter-barangay pickleball tournament (Kapatid Cup 2026) wants to use Pilaball on the day of the
event. Existing tools (Reclub, KeepaScore, Challonge, pickleball.com) cover registration and brackets;
organizers in the Philippines still run the day itself on paper. Pilaball's angle is **day-of operations**:
calling matches to courts, score entry, and a live public board on any phone, with no app and no sign-in for
players and spectators.

## Product rules (approved)

- **Admin only (D44).** Creating and running tournaments is for platform admins only
  (`private.platform_admins`, `private.is_platform_admin()`, `private.assert_platform_admin()` from
  migration 20261203120000). Every tournament RPC checks it in the database; hiding the UI is not enough.
  Clubs and organizers never see tournament mode. Tournament desk staff are made platform admins by hand
  (SQL editor) before an event and removed after (see docs/ops/invite-only.md).
- **Public board.** Players and spectators open a public live board by link or QR: courts now, up next,
  pool standings, bracket. Read only, no sign-in (same pattern as the player courts view).
- **Numbers are settings, not code.** Team count, teams per pool, teams advancing per pool are stored per
  tournament. Kapatid Cup: 32 teams, 8 pools of 4, top 2 to a Round of 16, then QF, SF, Final (63 games).
  - Uneven pools differ by at most one team (30 teams in pools of 4 → some pools of 3).
  - A knockout field that is not a power of two uses byes for the top seeds.
  - Limits at first: 4 to 64 teams.
- **Teams are editable until the draw.** After the draw the list is locked; a team that withdraws forfeits
  its remaining games (loss, no score).
- **Scores are entered at the tournament desk** (admin accounts). Score corrections are allowed and
  everything derived (standings, bracket) follows.
- **The desk calls each match.** The app proposes the next match for a free court; a person taps Call.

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
- **Weak signal:** score entry goes through the existing outbox pattern (saved on the phone, sent later).

## Phases

| Phase | Scope | Depends on open answers |
| --- | --- | --- |
| T1 | Tables, admin gate, create a tournament, add/edit/remove teams (paste a list), admin UI entry point | Little |
| T2 | Draw into pools (random or manual), round-robin schedule generation | No |
| T3 | Day of: check-in, next-match suggestion, call to court, score entry and correction | Scoring format |
| T4 | Standings, tiebreakers, knockout bracket, advancement, byes, third place | Yes |
| T5 | Public live board (courts, up next, standings, bracket) | No |
| T6 | Load test (many spectators on Realtime), dry run, polish | — |

## Open questions (asked to the organizers)

1. What a barangay team is: one doubles pair, or a squad playing several categories (men's, women's,
   mixed) per tie. **This changes the data model** (a "tie" holding several games); design T1 so a team has
   a list of players and a match can later hold several games.
2. Scoring: points per game (11, 15, 21), one game or best of three, rally or side-out.
3. Pool tiebreakers. 4. Round of 16 pairing. 5. Third-place match.
6. Date, start time, venue, court count, one day or more. 7. Time limit and rest between games.
8. Late arrival and forfeit rule. 9. Team list source and format. 10. Who draws the pools.
11. Venue internet. 12. Public display of player names (Data Privacy Act; mention it at registration).

## Risks

- Supabase free plan limits concurrent Realtime connections; a crowd watching the board may hit it. Load
  test in T6 and consider the Pro plan for the event.
- Vercel Hobby is non-commercial; if the event becomes paid work, move to Pro first.
- A new feature failing in front of a municipal crowd: dry run with real devices before the day.
