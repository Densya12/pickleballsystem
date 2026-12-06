# T8 proposal: tournament rules flexibility

Status: **proposal for Kenji's review, nothing built** (Dec 5, 2026, branch `phase-t8`).
Newest migration on production: `20261211120000_tournament_public_board_qualifiers`. Every
migration below is later and is a **draft in `docs/design/t8-rules/sql/`**, not in
`supabase/migrations/`.

## In short

Kapatid Cup 2026 is the test case, not the standard. Every item below is a general, optional
setting. With the defaults, every existing event behaves exactly as it does today. No code, name
or default mentions Kapatid. In tests the event is called "Dummy Cup".

| Kapatid Cup needs | General T8 setting | Batch |
| --- | --- | --- |
| Best of 5, games 1–4 side-out to 11 win by 2; game 5 rally to 21 | **Per-game rules**: any game number can have its own points, margin and format | 1 |
| Game 5 ends when the referee says so ("win by service") | **"Game over?"**: the scorer confirms the end of a game (per game or for every game). No serve tracking | 1 |
| "Game 1 · Intermediate Doubles" | **Game names** (per game, optional) on the scorer screen, desk, phone board and TV | 1 |
| Ranking: wins, head-to-head (2 tied), game difference, point difference, committee | **Game difference** and **Head-to-head (2 teams only)** tiebreakers, in any order; the committee is the existing director order | 2 |
| Round of 16 from a bowl: winners vs runners-up, never the same pool | **First-round options**: "never two teams from the same pool" and "never two teams with the same pool finish", both explicit | 3 |
| New number draw for QF and SF | **Knockout pairing: draw each round**. After each round the desk enters the next round's pairs (physical draw) or lets the app draw. Third place is kept | 3 |
| 6 players, Intermediate / Beginner, 3 + 3 | **Player categories** and a **team composition rule** that warns but never blocks: data model now, screens later | 1 (columns) / 5 (screens) |

**The SQL is drafted and checked.** All four drafts were applied to the local database inside one
transaction that was then rolled back:

- `sql/smoke.sql` drives a small Dummy Cup through the real RPCs: 33 checks, all pass.
- The existing tournament pgTAP files 38–44 pass unchanged on top of the drafts: 678 assertions, 0 failures.

Nothing was kept, and nothing ran against the cloud project.

## What the current model does (checked, not assumed)

- **Rules today.** The event's scoring lives in the tournament columns (`points_to_win`,
  `winning_margin`, `games_to_win`, `scoring_format`). A stage can override them with a whole
  rule set in `advancement_rules.stages[stage]`. **Start** copies the rules into the match's own
  `scoring_rules` snapshot (`tournament_score_t3`, `20261208120000:522–524`), so later changes
  never touch a match already started. One rule set applies to every game of a match.
- **A game ends at its first winning point.** `private.tournament_result` rejects any game
  whose score was already winning one point earlier (`20261207120000:96–98`), and +1 after a
  winning score raises `game_complete`. A game that continues past 21–19 because the receiving
  team won the rally is impossible today. That is why "Game over?" has to change this check, but
  only for games that use it.
- **Head-to-head** counts wins inside the *original* equal-wins group and never restarts on a
  smaller group (`20261208120000:118`). On the local database:

  | Case | Result today |
  | --- | --- |
  | 2 teams tied on wins (pool of 4), A beat B | head-to-head decides: A, B |
  | 3 teams tied in a cycle (pool of 4: A>B, B>C, C>A) | head-to-head 1–1–1 separates no one; point difference decides |
  | 3 teams tied, not a cycle (pool of 5: A beat B and C, B beat C) | head-to-head decides all three: **A, B, C** |

  In a pool of 4, a 3-way tie on wins is always a cycle, so head-to-head can't separate it
  anyway. In bigger pools the two readings differ. With Kapatid's wording ("head-to-head when two
  teams are tied"), the third case goes to game difference instead, which gives **B, C, A** in
  the smoke test. See RD-5.
- **Same pool in the first knockout round.** The check (`same_pool_pairing`) runs only when
  pairing is `cross_pool` (`20261208120000:431`). **With `manual` pairing, two teams from the
  same pool can meet in the Round of 16 today.** The cross-pool *suggestion* already pairs
  winners against runners-up (seed 1 v 16, 2 v 15 …), but nothing enforces it after the desk
  swaps slots.
- **Knockout path.** Confirming the bracket builds every later round's sources once (winner of
  node X v winner of node Y), so the path is fixed from the start. Third place takes the two
  semifinal losers.

## Data model

All four migrations follow the T4/T5 pattern: the tables are private (RLS on, no table grants),
every read and write goes through the existing RPCs, and every changed function is a
`create or replace` of the **latest** body plus a few marked lines. The table below lists those
lines. Grants and revokes are restated at the end of each file.

### Rules JSON (event, stage override and each match's snapshot)

```json
{"points":11,"margin":2,"games":3,"format":"side_out",
 "confirm_end":false,
 "per_game":[{"game":1,"name":"Intermediate Doubles"},
             {"game":5,"name":"Deciding game","points":21,"format":"rally","confirm_end":true}]}
```

- The first four keys are T3's and are unchanged. `games` is still "games needed to win", so
  best of 5 is `3`.
- `confirm_end` (optional, default false): every game of the match asks "Game over?".
- `per_game` (optional): an entry changes only the keys it has; the rest come from the top level.
  Game numbers run 1 to 2 × games − 1, each at most once. A name is 1–40 characters. Unknown
  keys are refused.
- A match that uses neither option keeps the **exact** T3 snapshot: the keys are only added when
  used.
- A game whose end is confirmed is saved as `{"a":23,"b":20,"end":true}`. The public snapshot
  never shows `end`, because `t5_games` already keeps only `a` and `b`.

### Advancement rules (new optional keys; absent means T4 behaviour)

| Key | Values | Absent |
| --- | --- | --- |
| `tiebreakers` | also `game_difference`, `head_to_head_pair`; up to 7 | — |
| `avoid_same_pool` | boolean, first knockout round | as T4: true for `cross_pool`, false for `manual` |
| `different_positions` | boolean, first knockout round (2 per pool → winners v runners-up) | false |
| `knockout_draw` | `fixed` / `each_round` | `fixed` |

### Migrations

| File (draft) | What it adds | Functions replaced (latest body + marked lines) |
| --- | --- | --- |
| `20261212120000_tournament_game_rules.sql` | `tournaments.confirm_game_end boolean not null default false`, `tournaments.game_rules jsonb not null default '[]'`; new `t8_valid_scoring`, `t8_game_rules`, `t8_game_winner`, `t8_event_rules`; new score actions `end_game`, `reopen_game` | `tournament_result` (per-game check), `tournament_score_t3` (per-game +1, `next`, new actions, corrections), `t4_awarded` (a retired game 5 is awarded to 21), `t4_validate_rules` (stage overrides may carry the new keys), `admin_tournament_desk` (settings take `confirm_end`, `per_game`), `tournament_desk_state` (returns them), `t5_refresh` (public game names and targets); rebuilds published boards |
| `20261212120100_tournament_player_categories.sql` | `tournaments.player_categories jsonb not null default '[]'`, `tournaments.team_composition jsonb`, `tournament_teams.player_categories text[]` (one per player, same length), with check functions | none; inert until batch 5 |
| `20261213120000_tournament_game_difference.sql` | tiebreakers `game_difference`, `head_to_head_pair`; standings rows `games_won`, `games_lost`, `game_difference` | `t4_validate_rules`, `t4_pool`, `t5_derived` (public games columns and the tiebreak order); rebuilds published boards and their cached standings |
| `20261214120000_tournament_knockout_draw.sql` | `avoid_same_pool`, `different_positions`, `knockout_draw`; advancement action `round_draw` | `t4_validate_rules`, `t4_apply` (checks, draw sources, `round_draw`, shape lock), `t4_propagate` (an undrawn side waits), `t5_source` (public `{"draw":true}`) |

The three new functions at the heart of batch 1 (exact, from the draft):

```sql
create function private.t8_game_rules(r jsonb,p_game integer) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('points',(r->>'points')::integer,'margin',(r->>'margin')::integer,'format',r->>'format','confirm_end',coalesce((r->>'confirm_end')::boolean,false))
  || coalesce((select jsonb_strip_nulls(jsonb_build_object('points',(g->>'points')::integer,'margin',(g->>'margin')::integer,'format',g->>'format','confirm_end',(g->>'confirm_end')::boolean,'name',g->>'name'))
   from jsonb_array_elements(coalesce(r->'per_game','[]'))g where (g->>'game')::integer=p_game limit 1),'{}');
$$;

create function private.t8_game_winner(g jsonb,gr jsonb) returns integer language sql immutable set search_path='' as $$
 select case when (gr->>'confirm_end')::boolean and not coalesce((g->>'end')::boolean,false) then 0
  else private.tournament_game_winner((g->>'a')::integer,(g->>'b')::integer,(gr->>'points')::integer,(gr->>'margin')::integer) end;
$$;

create function private.t8_event_rules(t public.tournaments) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format)
  || case when t.confirm_game_end then '{"confirm_end":true}'::jsonb else '{}'::jsonb end
  || case when jsonb_array_length(t.game_rules)>0 then jsonb_build_object('per_game',t.game_rules) else '{}'::jsonb end;
$$;
```

The changed rule inside `tournament_result`. An auto-end game behaves exactly as today; a
confirm-end game may go past its first winning score and counts once it is confirmed:

```sql
  w:=private.tournament_game_winner(a,b,(gr->>'points')::integer,(gr->>'margin')::integer);
  if (gr->>'confirm_end')::boolean then
   if coalesce((g->>'end')::boolean,false) then
    if w=0 then raise exception 'invalid_score';end if;  -- only a won score can be confirmed
   else w:=0;end if;
  elsif w<>0 then
   -- A game must stop at the first point satisfying its winning rule.
   if private.tournament_game_winner(a-case when w=1 then 1 else 0 end,b-case when w=2 then 1 else 0 end,(gr->>'points')::integer,(gr->>'margin')::integer)<>0 then raise exception 'invalid_score';end if;
  end if;
```

The new score actions (both for an assigned scorer and for the desk, through the unchanged
`tournament_score` wrapper):

| Action | Allowed when | Effect |
| --- | --- | --- |
| `end_game` | match playing; current game uses `confirm_end`; not yet confirmed; the score is a winning score | `"end":true` on the current game; then "Start game N" or "Send final result" |
| `reopen_game` | match playing; current game confirmed | removes `end`, so scoring continues ("Not over yet") |
| `point` | as today | +1 or −1 on a confirmed game raises `game_complete` (reopen first); +1 past a reached-but-unconfirmed score is allowed |
| `correct` (desk) | as today | games of a confirm-end rule count as confirmed; a won score past the first winning point is accepted (24–21); an unwon one is refused |

The `round_draw` action (batch 3), exact, inside `t4_apply`. It runs through T4's
preview → acknowledgement → confirm, with a required reason and an audit record:

```sql
 elsif p_kind='round_draw' then
  -- T8: args {round, pairs:[[node,node],…], method:"physical"|"app", reason}. Pair k plays as match k of the round.
  if t.bracket_slots is null or t.advancement_rules->>'knockout_draw' is distinct from 'each_round' or coalesce(p_args->>'method','') not in ('physical','app') then raise exception 'invalid_round_draw';end if;
  rn:=(p_args->>'round')::integer;ids:=p_args->'pairs';
  -- (t4_apply has a variable named stage, so every column below is qualified.)
  select count(*) into count_nodes from public.tournament_bracket_nodes n0 where n0.tournament_id=p_id and n0.round_number=rn and n0.stage<>'third_place';
  if rn is null or rn<2 or count_nodes<2 or jsonb_typeof(ids) is distinct from 'array' or jsonb_array_length(ids)<>count_nodes
   or exists(select 1 from jsonb_array_elements(ids)x where jsonb_typeof(x) is distinct from 'array' or jsonb_array_length(x)<>2
    or exists(select 1 from jsonb_array_elements(x)y where jsonb_typeof(y) is distinct from 'string'))
   or (select count(distinct y) from jsonb_array_elements(ids)x,jsonb_array_elements_text(x)y)<>2*count_nodes
   or exists(select 1 from jsonb_array_elements(ids)x,jsonb_array_elements_text(x)y where not exists(
    select 1 from public.tournament_bracket_nodes n where n.id::text=y and n.tournament_id=p_id and n.round_number=rn-1 and n.stage<>'third_place')) then raise exception 'invalid_round_draw';end if;
  -- The round before is decided (byes included), and no match of this round has been called or played.
  if exists(select 1 from public.tournament_bracket_nodes n0 where n0.tournament_id=p_id and n0.round_number=rn-1 and n0.stage<>'third_place' and not n0.settled)
   or exists(select 1 from public.tournament_bracket_nodes n join public.tournament_fixtures x on x.id=n.fixture_id where n.tournament_id=p_id and n.round_number=rn and (x.status<>'scheduled' or x.started_at is not null)) then raise exception 'round_draw_locked';end if;
  pos:=0;
  for row in select value from jsonb_array_elements(ids) loop
   pos:=pos+1;
   update public.tournament_bracket_nodes n0 set source_a=jsonb_build_object('node',row->>0,'outcome','winner'),source_b=jsonb_build_object('node',row->>1,'outcome','winner')
    where n0.tournament_id=p_id and n0.round_number=rn and n0.position=pos and n0.stage<>'third_place';
  end loop;
```

The draw points at the previous round's **matches**, not at team IDs. If a quarterfinal result
is corrected after the semifinal draw, the corrected winner moves into the semifinal through
T4's existing propagation. If the semifinal hasn't started, it is flagged for review; if it has,
it goes to the director. The "draw" is never silently rewritten.

The full drafts are the exact SQL (batch 1's two files and batch 2's now live in `supabase/migrations/`, moved unchanged):
[`20261212120000_tournament_game_rules.sql`](../../../supabase/migrations/20261212120000_tournament_game_rules.sql),
[`20261212120100_tournament_player_categories.sql`](../../../supabase/migrations/20261212120100_tournament_player_categories.sql),
[`20261213120000_tournament_game_difference.sql`](../../../supabase/migrations/20261213120000_tournament_game_difference.sql),
[`sql/20261214120000_tournament_knockout_draw.sql`](sql/20261214120000_tournament_knockout_draw.sql).
Each copied function is generated from its current body, and only the marked lines differ. In
each build batch the file moves to `supabase/migrations/` unchanged, unless your review changes it.

**How to rerun the check yourself** (local only; everything is rolled back). Since batch 2, the
glob only finds the batch 3 draft; batches 1 and 2 must already be applied locally
(`npx supabase migration up --local`, or `npx supabase db reset`):

```bash
{ echo "begin;"; for f in docs/design/t8-rules/sql/2026121*.sql; do grep -vE "^(begin|commit);$" "$f"; done;
  cat docs/design/t8-rules/sql/smoke.sql; echo "rollback;"; } | docker exec -i supabase_db_PickleBallSystem psql -U postgres -q -v ON_ERROR_STOP=1
```

### pgTAP tests per role (written in each batch, next to its migration)

**`45_tournament_game_rules`** (batch 1)

| Role | Checks |
| --- | --- |
| anon | `permission denied` for `admin_tournament_desk`, `tournament_desk_state`, `tournament_score`; no EXECUTE on `t8_valid_scoring`, `t8_game_rules`, `t8_game_winner`, `t8_event_rules` |
| club organizer (signed in, not a platform admin) | settings with `per_game` → `not_admin`; `end_game` → `tournament_forbidden`; desk state → `tournament_forbidden` |
| assigned scorer | `end_game` / `reopen_game` on own court; another court → `tournament_forbidden`; `correct` → `tournament_forbidden`; settings → `not_admin`; desk state carries the event's `per_game` and `confirm_end` (like T3's points today) and only their own court's matches |
| platform admin | Refused (`invalid_settings`): game 6 in best of 5, a repeated game, an unknown key, an entry with only `game`, a name of 41 characters or with outer spaces, points 0, format `"x"`, `confirm_end:"yes"`. Saved: valid rules; a form without `per_game` keeps them; changing them after results with confirmed advancement rules → `scoring_review_required`. Scoring: Start snapshot (keys only when used); auto game: 11–0 then +1 → `game_complete`; confirm game: 20–19 `end_game` → `incomplete_score`, 21–19 `finalize` → `incomplete_score`, 23–20 `end_game` ok, −1 after confirm → `game_complete`, reopen then confirm, finalize. Corrections: 24–21 accepted with `end`, 20–18 → `invalid_score`, auto game 12–0 → `invalid_score`. Retirement in game 5 at 10–12 awarded 21–12 for the opponent. **Legacy rules** (no new keys) behave exactly as T3 |
| public (anon RPC) | match `rules.per_game` has only `game`, `name`, `points`; no `end` and no `confirm_end` anywhere in the snapshot |

**`46_tournament_player_categories`** (batch 1)

| Role | Checks |
| --- | --- |
| anon, authenticated | no table privileges on the new columns; no EXECUTE on the check functions |
| owner (constraint level) | duplicate label in any case refused; more than 8 labels refused; composition with an unknown label or a count of 0 refused; a team's categories with a different length than its players refused; null allowed |

**`47_tournament_game_difference`** (batch 2)

| Role | Checks |
| --- | --- |
| anon, club organizer, scorer | cannot preview or confirm rules with the new keys (`permission denied` / `not_admin`) |
| platform admin | Games won and lost from played games and from administrative scores. `game_difference` orders a tie. `head_to_head_pair` equals `head_to_head` for 2 tied teams and separates no one for 3 or more. The pool-of-5 example gives **A, B, C** with the preset and **B, C, A** with pair → games → points. The preset gives the same ranks as before T8. Validation: unknown key, duplicates, more than 7 refused. Existing director orders keep their basis |
| public | standings rows carry `games_won`, `games_lost`, `game_difference`, and the board gets `tiebreakers` |

**`48_tournament_knockout_draw`** (batch 3)

| Role | Checks |
| --- | --- |
| anon, club organizer, scorer | `round_draw` preview/confirm refused |
| platform admin | `avoid_same_pool:true` with `manual` refuses a same-pool pair (**new**). Legacy `manual` without the key still allows it, and legacy `cross_pool` still refuses it (compatibility). `different_positions` refuses winner v winner. `each_round`: later rounds start with draw sources; the final and third place are fixed. `round_draw` is refused (`round_draw_locked`) before the round is decided and after a match of the round is called. It is refused (`invalid_round_draw`) for: wrong count, a repeated match, a match from the wrong round, a missing method, or a fixed bracket. Redraw allowed before any call; a QF correction after the draw moves the SF participant and flags it; changing the new keys after the bracket → `bracket_shape_locked` |
| public | an undrawn side is `{"draw":true}` with no node or team ID |

## Compatibility: existing events, rules JSON and public snapshots

- **Saved events.** New columns default to today's behaviour (`confirm_game_end=false`,
  `game_rules='[]'`, categories empty). No existing row is rewritten.
- **Rules JSON.** Every new key is optional, and absent means T4 behaviour. Saved advancement
  rules are never re-validated on read, only when saved again, and every rules object the T4
  form can produce is still valid. Director tie orders keep their fingerprint because the rules
  text doesn't change.
- **Matches already started**, including during the deploy, keep their snapshot. A snapshot
  without the new keys follows T3 exactly. This is proven by pgTAP files 40 and 41 passing
  unchanged on the drafts.
- **Public snapshots** only gain keys (`rules.per_game`, `games_*`, `tiebreakers`,
  `{"draw":true}`). Batches 1 and 2 rebuild published boards (the `20261211120000` pattern). The
  board code treats missing keys as "not used".
- **Old app, new database.** The database is pushed before the merge, so for a few minutes the
  T7 app runs on T8 SQL. Its settings form leaves out `per_game` and `confirm_end`, so they are
  kept, and it never sends the new actions. Safe.
- **Offline scoring.** `end_game` and `reopen_game` are `tournament_score` kinds, so they queue in
  the existing outbox and replay safely (each request ID is idempotent).
- `npm run db:types` after each migration.

## Screens

**Setup › Scoring**
- Keeps the T7 presets. It gains **Best of 5 to 11 (win by 2)** as a preset.
- Below the preset there is a list **"Games"**, one row per possible game, e.g. "Game 5 ·
  same as the others". Tapping a row opens a sheet with:
  - Name (optional);
  - "Use different scoring for this game": points, win by, rally or side-out;
  - "Ask the scorer to confirm the end of this game".
- A shortcut **"Deciding game"** labels the last row.
- The rows rewrite themselves if "games needed" changes; a rule that no longer fits blocks Save
  with a message.
- Under More options: **"Ask the scorer 'Game over?' for every game"**.
- The Knockout rules › Scoring by stage form gets the same per-game list and a **"Copy event
  scoring"** button.

**Scorer screen**
- The header reads "Game 5 of 5 · Deciding game · to 21 · Games 2–2".
- When a confirm-end game reaches a winning score, a bottom sheet asks **"Game over?"**, showing
  "21–19 · Dummy 01 wins game 5?". It has one main button, **"Game over"**, and an outline
  button **"Keep playing"**.
- After "Keep playing", the next point that leaves a winning score asks again.
- After "Game over", the T7 screen continues ("Start game N" or "Send final result"), plus a
  quiet **"Not over? Reopen game"** until the next game starts or the result is sent.
- Auto-end games are unchanged.
- Offline: the sheet works and the action queues (marked "Not sent yet").

**Desk**
- Court cards show the game name ("Game 5 · Deciding game").
- The match screen's correction form uses each game's own target and accepts 24–21 in a
  confirm-end game.
- The audit log names "Game over" and "Reopened" in plain words.

**Standings**
- When the event ranks by games, the table gets **G±** (games won − lost) and the row detail
  shows "Games 9–4".
- "Decided by" gets the new labels "Game difference" and "Head-to-head (2 teams)".
- The rules form lists up to 7 tiebreakers, each once.

**Knockout flow (T7's Rules → Seeds → Review)**

- **Rules**, new options:
  - "First knockout round: never two teams from the same pool" (on by default for new rules);
  - "Pool winners play runners-up" (when 2 per pool);
  - **"Later rounds: Fixed bracket / Draw each round"**.
- **Seeds**, a second mode **"Enter a draw"**:
  - Each match is a row, "Match 1: [Team ▾] vs [Team ▾]";
  - Conflicts show live in words, e.g. "Same pool (A)";
  - **"Draw for me"** makes a valid random draw that respects the options; the desk sees it
    before Review.
- **New step after each round (draw each round):**
  - When a round is decided, Standings shows "Quarterfinals done. **Draw the semifinals**".
  - The draw screen lists the winners and has "Enter the draw" (physical: pick pairs in the
    order drawn) or "Draw for me".
  - It then goes through Review: reason, then Confirm.
  - "Redraw" is possible until a match of that round is called.
- The random draw is made on the desk's device, shown, then confirmed. The database stores the
  pairs and `method: "app"`, never a hidden random number.

**Phone board and TV**
- Game names and the deciding game's target: "Game 5 · Deciding game · to 21".
- A bracket side that waits for a draw reads **"Drawn after the quarterfinals"** (TL: "Bubunutin
  pagkatapos ng quarterfinals").
- The G± column shows only when the event ranks by games.
- The TV Pools footer is unchanged ("Top 2 of each pool…").

**Taglish.** Every new string goes in both `en` and `fil`. Draft lines:

| English | Taglish |
| --- | --- |
| Game over? | Tapos na ang game? |
| Keep playing | Tuloy ang laro |
| Not over? Reopen game | Hindi pa tapos? Buksan ulit ang game |
| Deciding game | Deciding game |
| Game difference | Game difference |
| Draw the semifinals | Bunutan para sa semifinals |
| Draw for me | Ang app ang bubunot |

**Categories (batch 5, later).**
- Setup gets a **"Player categories"** list (none by default) and an optional "Each team has…"
  rule (e.g. 3 Intermediate + 3 Beginner).
- Upload and paste mapping gets an optional **Category** column.
- The roster shows a **warning chip** ("2 Intermediate, 4 Beginner: rule says 3 + 3"), never a
  block.
- Categories are not shown publicly unless player names are.

## e2e plan

Batch specs. Each runs in EN and TL, light and dark where it shows UI; screenshots go to
`test-results/`.

- `e2e/tournament-game-rules.spec.ts` (batch 1):
  - **Setup:** best of 5 with game 5 rally to 21, "Game over?" and names; the validation messages.
  - **Scorer phone:** games 1–4 end automatically; at 21–19 in game 5 the sheet appears →
    "Keep playing" → 22–21 … 23–21 → "Game over" → "Not over? Reopen" → "Game over" → "Send
    final result".
  - **Offline:** "Game over" queued, then sent.
  - **Desk correction** to 24–21.
  - **Phone board and TV** show "Game 5 · Deciding game".
- `e2e/tournament-tiebreakers.spec.ts` (batch 2): a pool with a game-difference tie and a 3-way
  tie; Standings G± and "Decided by"; the phone board G±.
- `e2e/tournament-knockout-draw.spec.ts` (batch 3):
  - "Enter a draw": a same-pool pair is refused with words;
  - "Draw for me" is valid;
  - draw each round: QF and SF, one physical and one app;
  - a redraw before calls;
  - the public "Drawn after…".

**Full Kapatid-style event:** `e2e/tournament-rules-rehearsal.spec.ts` (batch 4). It uses
dummy names and example.com emails, built like the T6 rehearsal: most matches through the
RPC helpers, the key ones through the real screens.
1. 32 teams of 6 players ("Dummy Barangay 01" …), 8 pools of 4, top 2 to the knockout.
2. Best of 5: games 1–4 side-out to 11 win by 2, game 5 rally to 21 with "Game over?", game 1
   named.
3. One pool match played to 2–2 on a phone scorer screen: game 5 reaches 21–19, "Keep
   playing", ends 23–21 with "Game over".
4. Tiebreakers head-to-head (2 teams) → game difference → point difference → committee:
   - one pool ends on a **game-difference** tie;
   - one ends still tied, and the director order decides it ("committee").
5. **Round of 16 from a bowl:** "Enter a draw" with winners v runners-up. A same-pool pair is
   tried and refused, then corrected and confirmed.
6. **Quarterfinals:** after the Round of 16, a new draw entered by hand (physical).
   **Semifinals:** a new draw by the app.
7. Third place and final played; champion shown on the phone board and TV.
8. The TV rotation shows game names and the "Drawn after…" placeholders before each draw.

Fit checks (`expectSlideFits`) at 1920×1080 and 1280×720.

## Product decisions for Kenji

| # | Decision | Recommendation |
| --- | --- | --- |
| RD-1 | Per-game rules are stored by **game number** (best of 5 → game 5), with a "Deciding game" shortcut in the form; or a special "deciding" key that follows "games needed" | **Game number.** Plain to read in the audit and snapshot. The form re-maps and blocks Save if "games needed" changes |
| RD-2 | A stage's scoring override **replaces** the event scoring completely (T4 today), now including its per-game rules | **Yes**, with a "Copy event scoring" button so the override starts from the event's rules |
| RD-3 | "Game over?": per game (Kapatid: only game 5) and an "every game" switch. After "Keep playing" the question comes back on the next point that leaves a winning score | **Yes.** It never ends a game silently, and never asks while the score isn't winning |
| RD-4 | Who answers "Game over?" and can reopen: the court's scorer and the desk; reopen allowed until the next game starts or the result is sent. After that, only a desk correction | **Yes** |
| RD-5 | 3 or more tied teams: add **"Head-to-head (2 teams only)"** next to today's mini-league head-to-head. No restart after a partial split (a 3-way tie that game difference splits 1 + 2 doesn't go back to head-to-head for the 2). The committee is the director order | **Yes.** Kapatid picks pair → games → points → committee. Restarting would change T4's audited model for every event; if the organizers want it, it can be its own option later |
| RD-6 | Game difference counts every counted pool match, including administrative results (forfeit or retirement awards their games, as points already do) | **Yes**, same source as point difference |
| RD-7 | Phone board and TV show **G±** only when the event ranks by games | **Yes** |
| RD-8 | "Never two teams from the same pool in the first knockout round" becomes its own switch, **on by default for new rules**, whatever the pairing mode. Saved rules keep T4 behaviour | **Yes.** Closes today's manual-pairing gap |
| RD-9 | "Pool winners play runners-up" as a general option "never two teams with the same pool finish" (with 2 per pool it means exactly that) | **Yes**, off by default |
| RD-10 | Draw each round: the desk enters a physical draw, or the app draws on the desk's device and shows it before Review. Both are audited with the method | **Both, physical first** in the screen |
| RD-11 | Which rounds are drawn: every later round except the final (only two teams) and third place (the two semifinal losers). No extra limits (rematch, same pool) in later rounds | **Yes.** Kapatid asks for "a new number draw", nothing more; limits can come later as options |
| RD-12 | Redraw is allowed until a match of that round is called; a redraw flags the round's matches for review (T4's rule for changed contests) | **Yes** |
| RD-13 | Categories: event list (0–8 labels), one label per player (same order as players), optional composition rule that **warns only**; data model in batch 1, screens in batch 5 | **Yes.** A parallel column keeps every T1–T7 roster, draw and public function unchanged |
| RD-14 | Game names are free text per event (no fixed list), shown publicly | **Yes.** Organizer copy, not personal data |
| RD-15 | Record T8 as **D47** in the Claude Docs spec after this review (`docs/SPEC.md` is a stale export) | **Yes**, row drafted when you approve |

## Build order (each batch releasable on its own)

Every batch follows the release pattern:
1. all CLAUDE.md checks;
2. pgTAP for its migration;
3. you push the database before the merge.

| Batch | Contents | Migration | Release value |
| --- | --- | --- | --- |
| 1 | Per-game rules, names, "Game over?": SQL; TS twin in `desk.ts`/`courts.ts` (`gameRules`, `gameWinner` per game); outbox kinds; Setup › Scoring list; stage override form; scorer sheet; desk names and correction; public names. pgTAP 45 and 46 | `20261212120000` + `20261212120100` (categories columns, inert) | Kapatid scoring works end to end |
| 2 | Game difference and head-to-head (2 teams): rules form (7 slots), Standings G± and labels, public G±. pgTAP 47 | `20261213120000` | Kapatid ranking works |
| 3 | First-round options, "Enter a draw" and "Draw for me" in Seeds, draw each round (Standings prompt, draw screen, Review, redraw), public "Drawn after…". pgTAP 48 | `20261214120000` | Kapatid knockout works |
| 4 | Full Kapatid-style rehearsal e2e, TV/phone checks, `docs/TOURNAMENT.md` T8 section, RUNBOOK notes | none | Event readiness |
| 5 (later, T8 extra) | Categories: Setup list and composition rule, upload/paste Category column, roster warnings, roster RPCs accept categories | one RPC migration (columns already exist) | Squad rosters |

Batches ship in order 1 → 2 → 3. Batch 2 and 3 call batch 1's `t8_valid_scoring`, and each
`t4_validate_rules` carries the earlier batches' changes. Each batch is still releasable on its
own: after batch 1 alone, nothing else changes.

## Out of scope

- Serve tracking, server number, faults and time-outs (the referee decides; the scorer
  confirms).
- Time limits.
- A category "tie" engine (several games played by different player pairs and scored as one
  team match). Game names cover the display; the team match stays one contest of games.
- Seeding by rating.
- Restarting head-to-head after a partial split (RD-5).
