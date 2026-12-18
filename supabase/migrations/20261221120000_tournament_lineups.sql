-- Line-ups: who plays each game of a team match. A general feature, off unless set up.
--
-- Setup › Scoring › each game says who plays it (per_game[].lineup: 'pair' | 'single' | 'team', the last
-- meaning the whole team in a fixed order) and, for pairs, an advisory category rule (per_game[].rule:
-- {"kind":"both","category":C} or {"kind":"mixed","categories":[A,B]}). Rules only warn: nothing here
-- refuses a line-up because of a category, a player listed twice, or a game left empty.
--
-- One line-up per team per game, as one-based roster POSITIONS (like tournament_teams.present_players):
-- the draw locks the roster order, and duplicate names stay apart. Writes only through
-- admin_tournament_lineups (platform admin, current revision, drawn, not archived). Both new tables are
-- RPC-only (RLS on, no policies, no grants) and refuse writes on an archived event (the archive guard).
--
-- The lock: "Lock line-ups" (the RPC), or automatically when the event's first match starts, if the
-- event uses line-ups and nobody locked them yet (trigger on tournament_fixtures). After the lock a change
-- needs a reason; it is logged in tournament_lineup_actions (shown in Setup › Score log, with the lock)
-- and the game is marked "changed after lock" for the desk and the scorer.
--
-- Read models, each replaced from its latest body (marked lines are new; the rest is unchanged):
--   private.t8_valid_scoring           20261212120000_tournament_game_rules.sql       + lineup, rule keys
--   public.tournament_desk_state       20261219120000_tournament_player_attendance.sql + lineups block, log merge
--   public.tournament_desk_poll        20261217120000_tournament_desk_poll.sql        + a "lineups" part
--   private.t5_refresh                 20261215120100_tournament_board_display.sql    + current game's line-up
--   private.tournament_refuse_archived 20261215120000_tournament_archive.sql          + the new log table
-- The public board gets names only (never attendance), only for matches called or on court, only after
-- the lock and only when the organizer made player names public (show_players, off by default).
begin;

alter table public.tournaments
  add column lineups_locked_at timestamptz,
  add column lineups_lock_auto boolean not null default false;

create table public.tournament_lineups (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.tournament_teams(id) on delete cascade,
  game integer not null check (game between 1 and 9),
  players integer[] not null check (array_ndims(players) = 1 and cardinality(players) between 1 and 12
    and array_position(players, null) is null and 0 < all(players)),
  changed_after_lock boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (team_id, game)
);
create index tournament_lineups_tournament on public.tournament_lineups (tournament_id);

create table public.tournament_lineup_actions (
  request_id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('lock', 'change')),
  team_id uuid references public.tournament_teams(id) on delete cascade,
  game integer check (game between 1 and 9),
  reason text check (char_length(reason) <= 500),
  before_players text[],
  after_players text[],
  auto boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  check ((kind = 'lock' and team_id is null) or (kind = 'change' and team_id is not null and game is not null and reason is not null))
);
create index tournament_lineup_actions_tournament on public.tournament_lineup_actions (tournament_id, created_at desc);

alter table public.tournament_lineups enable row level security;
alter table public.tournament_lineup_actions enable row level security;
revoke all on public.tournament_lineups, public.tournament_lineup_actions from public, anon, authenticated;

create trigger tournament_refuse_archived before insert or update or delete on public.tournament_lineups
  for each row execute function private.tournament_refuse_archived();
create trigger tournament_refuse_archived before insert or update or delete on public.tournament_lineup_actions
  for each row execute function private.tournament_refuse_archived();

-- The advisory rule of a pair game: both players of one category, or one of each of two.
create function private.t9_valid_lineup_rule(r jsonb) returns boolean language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(r) is distinct from 'object' then false
    when r->>'kind' = 'both' then (select count(*) from jsonb_object_keys(r)) = 2
      and jsonb_typeof(r->'category') = 'string' and r->>'category' = btrim(r->>'category') and char_length(r->>'category') between 1 and 40
    when r->>'kind' = 'mixed' then (select count(*) from jsonb_object_keys(r)) = 2
      and jsonb_typeof(r->'categories') = 'array' and jsonb_array_length(r->'categories') = 2
      and not exists (select 1 from jsonb_array_elements(r->'categories') c
        where jsonb_typeof(c) <> 'string' or c #>> '{}' <> btrim(c #>> '{}') or char_length(c #>> '{}') not between 1 and 40)
      and lower(r->'categories'->>0) <> lower(r->'categories'->>1)
    else false end
$$;

-- The event uses line-ups when any game says who plays it.
create function private.t9_lineups_on(p_game_rules jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_game_rules) = 'array'
    and exists (select 1 from jsonb_array_elements(p_game_rules) g where g ? 'lineup')
$$;

-- One game's line-up of both teams, as names (the public board: no attendance, no positions). Null when neither has one.
create function private.t9_public_lineup(p_a uuid, p_b uuid, p_game integer) returns jsonb language sql stable set search_path = '' as $$
  select case when la.players is null and lb.players is null then null else jsonb_build_object('game', p_game,
    'a', (select to_jsonb(array(select ta.players[n] from unnest(la.players) with ordinality u(n, o) order by o)) where la.players is not null),
    'b', (select to_jsonb(array(select tb.players[n] from unnest(lb.players) with ordinality u(n, o) order by o)) where lb.players is not null)) end
  from public.tournament_teams ta, public.tournament_teams tb
  left join public.tournament_lineups la on la.team_id = p_a and la.game = p_game
  left join public.tournament_lineups lb on lb.team_id = p_b and lb.game = p_game
  where ta.id = p_a and tb.id = p_b
$$;

-- Line-ups at the desk. p_kind:
--   'save' {rows:[{team, game, players:[positions]}], reason?}: an empty list clears that game. After the
--     lock the reason is required (1–500 characters); each real change is logged and marked "changed after lock".
--   'lock' {}: locks the line-ups for the whole event (once).
-- Returns {revision, changed}. The revision moves only when something changed.
create function public.admin_tournament_lineups(p_id uuid, p_revision integer, p_kind text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments; r jsonb; v_team public.tournament_teams; v_old public.tournament_lineups;
  v_game integer; v_players integer[]; v_reason text; v_max integer; v_changed integer := 0;
begin
  perform private.assert_platform_admin();
  select * into t from public.tournaments where id = p_id for update;
  if not found or t.status <> 'drawn' then raise exception 'tournament_not_drawn'; end if;
  if t.archived_at is not null then raise exception 'tournament_archived'; end if;
  if p_revision is distinct from t.revision then raise exception 'tournament_stale'; end if;

  if p_kind = 'lock' then
    if t.lineups_locked_at is not null then raise exception 'lineups_locked'; end if;
    update public.tournaments set lineups_locked_at = clock_timestamp(), lineups_lock_auto = false,
      revision = revision + 1, updated_at = clock_timestamp() where id = p_id;
    insert into public.tournament_lineup_actions (tournament_id, actor, kind) values (p_id, auth.uid(), 'lock');
    return jsonb_build_object('revision', t.revision + 1, 'changed', 1);
  elsif p_kind is distinct from 'save' then
    raise exception 'invalid_lineup';
  end if;

  if jsonb_typeof(p_args) is distinct from 'object' or jsonb_typeof(p_args->'rows') is distinct from 'array'
     or jsonb_array_length(p_args->'rows') not between 1 and 600
     or (p_args ? 'reason' and jsonb_typeof(p_args->'reason') not in ('string', 'null')) then
    raise exception 'invalid_lineup';
  end if;
  v_reason := nullif(btrim(coalesce(p_args->>'reason', '')), '');
  if char_length(v_reason) > 500 then raise exception 'invalid_lineup'; end if;
  if t.lineups_locked_at is not null and v_reason is null then raise exception 'lineup_reason_required'; end if;
  -- Best of n: games 1 to n (9 while the scoring isn't set).
  v_max := case when t.games_to_win is null then 9 else 2 * t.games_to_win - 1 end;
  -- Each team and game once per call.
  if (select count(distinct (x->>'team', x->>'game')) from jsonb_array_elements(p_args->'rows') x)
     <> jsonb_array_length(p_args->'rows') then raise exception 'invalid_lineup'; end if;

  for r in select value from jsonb_array_elements(p_args->'rows') loop
    if jsonb_typeof(r) is distinct from 'object'
       or coalesce(r->>'team', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       or jsonb_typeof(r->'game') is distinct from 'number' or r->>'game' !~ '^[1-9]$'
       or jsonb_typeof(r->'players') is distinct from 'array' or jsonb_array_length(r->'players') > 12
       or exists (select 1 from jsonb_array_elements(r->'players') x where jsonb_typeof(x) <> 'number' or x::text !~ '^[1-9][0-9]{0,2}$') then
      raise exception 'invalid_lineup';
    end if;
    select * into v_team from public.tournament_teams where id = (r->>'team')::uuid and tournament_id = p_id;
    if not found then raise exception 'tournament_team_not_found'; end if;
    v_game := (r->>'game')::integer;
    if v_game > v_max then raise exception 'invalid_lineup'; end if;
    -- Order kept; a player listed twice is allowed (the desk warns).
    v_players := array(select x::integer from jsonb_array_elements_text(r->'players') with ordinality e(x, o) order by o);
    if exists (select 1 from unnest(v_players) n where n > cardinality(v_team.players)) then raise exception 'invalid_lineup'; end if;

    select * into v_old from public.tournament_lineups where team_id = v_team.id and game = v_game;
    continue when (cardinality(v_players) = 0 and v_old is null) or v_old.players is not distinct from v_players;
    if cardinality(v_players) = 0 then
      delete from public.tournament_lineups where team_id = v_team.id and game = v_game;
    else
      insert into public.tournament_lineups (tournament_id, team_id, game, players, changed_after_lock)
      values (p_id, v_team.id, v_game, v_players, t.lineups_locked_at is not null)
      on conflict (team_id, game) do update set players = excluded.players,
        changed_after_lock = public.tournament_lineups.changed_after_lock or excluded.changed_after_lock,
        updated_at = clock_timestamp();
    end if;
    if t.lineups_locked_at is not null then
      insert into public.tournament_lineup_actions (tournament_id, actor, kind, team_id, game, reason, before_players, after_players)
      values (p_id, auth.uid(), 'change', v_team.id, v_game, v_reason,
        array(select v_team.players[n] from unnest(coalesce(v_old.players, '{}'::integer[])) with ordinality u(n, o) order by o),
        array(select v_team.players[n] from unnest(v_players) with ordinality u(n, o) order by o));
    end if;
    v_changed := v_changed + 1;
  end loop;

  if v_changed > 0 then
    update public.tournaments set revision = revision + 1, updated_at = clock_timestamp() where id = p_id;
  end if;
  return jsonb_build_object('revision', t.revision + case when v_changed > 0 then 1 else 0 end, 'changed', v_changed);
end
$$;

-- The automatic lock: the first match of an event that uses line-ups starts. The revision is unchanged
-- (no desk form goes stale mid-event); the desk poll sees the lock through its line-ups part.
create function private.t9_lineups_auto_lock() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'playing' and old.status is distinct from 'playing' and exists (
    select 1 from public.tournaments x where x.id = new.tournament_id and x.lineups_locked_at is null) then
    update public.tournaments set lineups_locked_at = clock_timestamp(), lineups_lock_auto = true
     where id = new.tournament_id and lineups_locked_at is null and private.t9_lineups_on(game_rules);
    if found then
      insert into public.tournament_lineup_actions (tournament_id, actor, kind, auto) values (new.tournament_id, auth.uid(), 'lock', true);
    end if;
  end if;
  return null;
end
$$;
create trigger t9_lineups_auto_lock after update of status on public.tournament_fixtures
  for each row execute function private.t9_lineups_auto_lock();

-- Setup › Scoring: per_game may say who plays each game.
create or replace function private.t8_valid_scoring(r jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare g jsonb;n integer;seen integer[]:='{}';
begin
 if jsonb_typeof(r) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(r)k where k not in ('points','margin','games','format','confirm_end','per_game'))
  or coalesce(r->>'points','') !~ '^\d{1,2}$' or coalesce(r->>'margin','') !~ '^\d{1,2}$' or coalesce(r->>'games','') !~ '^\d$'
  or coalesce(r->>'format','') not in ('side_out','rally')
  or (r ? 'confirm_end' and jsonb_typeof(r->'confirm_end') is distinct from 'boolean')
  or (r ? 'per_game' and jsonb_typeof(r->'per_game') is distinct from 'array') then return false;end if;
 if (r->>'points')::integer not between 1 and 99 or (r->>'margin')::integer not between 1 and 10 or (r->>'games')::integer not between 1 and 5 then return false;end if;
 for g in select value from jsonb_array_elements(coalesce(r->'per_game','[]')) loop
  if jsonb_typeof(g) is distinct from 'object' or coalesce(g->>'game','') !~ '^\d$' then return false;end if;
  n:=(g->>'game')::integer;
  -- Game numbers run from 1 to the longest match (best of 5 → 1–5), each at most once.
  if n not between 1 and 2*(r->>'games')::integer-1 or n=any(seen) then return false;end if;
  seen:=seen||n;
  if exists(select 1 from jsonb_object_keys(g)k where k not in ('game','name','points','margin','format','confirm_end','lineup','rule')) -- lineups: + lineup, rule
   or (select count(*) from jsonb_object_keys(g))<2
   or (g ? 'name' and (jsonb_typeof(g->'name') is distinct from 'string' or g->>'name'<>btrim(g->>'name') or char_length(g->>'name') not between 1 and 40))
   or (g ? 'points' and (coalesce(g->>'points','') !~ '^\d{1,2}$' or (g->>'points')::integer not between 1 and 99))
   or (g ? 'margin' and (coalesce(g->>'margin','') !~ '^\d{1,2}$' or (g->>'margin')::integer not between 1 and 10))
   or (g ? 'format' and coalesce(g->>'format','') not in ('side_out','rally'))
   or (g ? 'confirm_end' and jsonb_typeof(g->'confirm_end') is distinct from 'boolean')
   -- lineups: who plays the game (pair, one player, the whole team in order) and an advisory category rule (pairs only).
   or (g ? 'lineup' and coalesce(g->>'lineup','') not in ('pair','single','team'))
   or (g ? 'rule' and not (g->>'lineup' is not distinct from 'pair' and private.t9_valid_lineup_rule(g->'rule'))) then return false;end if;
 end loop;
 return true;
end $$;

-- The desk and the scorer: + lineups, + line-up changes in the score log.
create or replace function public.tournament_desk_state(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s jsonb;
  ko jsonb;
  admin boolean;
  assignments jsonb;
  fixtures jsonb;
  warnings jsonb;
  teams jsonb;
  lineups jsonb; -- lineups
  audit jsonb;   -- lineups
begin
  -- Raises tournament_forbidden for anyone who isn't a platform admin or a scorer of this event.
  s := private.tournament_desk_state_t3(p_id);
  admin := (s->>'admin')::boolean;

  -- Knockout fixtures: unchanged from T4.
  select coalesce(jsonb_agg(
           to_jsonb(f) || jsonb_build_object(
             'name_a', a.name,
             'name_b', b.name,
             'pool_number', null,
             'ineligible', case when admin then private.tournament_ineligible(f.id) else null end)
           order by f.round_number, f.id), '[]')
    into ko
    from public.tournament_fixtures f
    join public.tournament_teams a on a.id = f.team_a
    join public.tournament_teams b on b.id = f.team_b
   where f.tournament_id = p_id
     and f.stage <> 'pool'
     and (admin or exists (
       select 1 from public.tournament_scorers x
        where x.tournament_id = p_id
          and x.court_number = f.court_number
          and x.user_id = auth.uid()));

  -- New: emails only for platform admins (checked again here, not only through the T3 flag).
  if admin and private.is_platform_admin() then
    select coalesce(jsonb_agg(
             jsonb_build_object('court', sc.court_number, 'user', sc.user_id, 'email', u.email)
             order by sc.court_number), '[]')
      into assignments
      from public.tournament_scorers sc
      left join auth.users u on u.id = sc.user_id
     where sc.tournament_id = p_id;
  else
    assignments := s->'assignments';
  end if;

  -- The scorer projection below starts with fixtures already filtered by the existing read model.
  -- Only partial teams carry names. The spectator RPC builds a separate projection.
  select coalesce(jsonb_object_agg(r.id, jsonb_build_object(
    'present', cardinality(r.present_players), 'total', cardinality(r.players),
    'missing', array(select r.players[n] from generate_subscripts(r.players,1) n
      where not (n = any(r.present_players)) order by n))), '{}'::jsonb)
  into warnings
  from public.tournament_teams r where r.tournament_id=p_id
    and cardinality(r.present_players) between 1 and cardinality(r.players)-1;

  select coalesce(jsonb_agg(case when warnings ? (f->>'team_a') or warnings ? (f->>'team_b')
    then f || jsonb_build_object('attendance', jsonb_strip_nulls(jsonb_build_object(
      'a', warnings->(f->>'team_a'), 'b', warnings->(f->>'team_b'))))
    else f end order by n), '[]'::jsonb)
  into fixtures
  from jsonb_array_elements((s->'fixtures') || ko) with ordinality e(f,n);

  teams := s->'teams';
  if admin then
    select coalesce(jsonb_agg(
      jsonb_build_object('id',r.id,'name',r.name,'arrived',r.arrived_at,'present_players',r.present_players)
      order by r.name,r.id), '[]'::jsonb)
    into teams from public.tournament_teams r where r.tournament_id=p_id;
  end if;

  -- lineups: who plays each game, as roster positions, with the roster names to show them. Only when the
  -- event uses line-ups. Scorers get the teams of their court's matches, with who is here (positions);
  -- the desk reads attendance from teams. Categories (advisory rule) for the desk only.
  if private.t9_lineups_on((select x.game_rules from public.tournaments x where x.id = p_id))
     or exists (select 1 from public.tournament_lineups l where l.tournament_id = p_id) then
    select jsonb_build_object('locked_at', x.lineups_locked_at, 'auto', x.lineups_lock_auto,
      'teams', coalesce((select jsonb_object_agg(r.id, jsonb_strip_nulls(jsonb_build_object(
          'players', to_jsonb(r.players),
          'categories', case when admin then to_jsonb(r.player_categories) end,
          'present', case when not admin then to_jsonb(coalesce(r.present_players, case when r.arrived_at is null
            then '{}'::integer[] else array(select generate_series(1, cardinality(r.players))) end)) end,
          'games', (select jsonb_object_agg(l.game::text, jsonb_build_object('p', to_jsonb(l.players), 'c', l.changed_after_lock))
                      from public.tournament_lineups l where l.team_id = r.id))))
        from public.tournament_teams r where r.tournament_id = p_id
         and (admin or r.id::text in (select f->>'team_a' from jsonb_array_elements(fixtures) f
                                      union select f->>'team_b' from jsonb_array_elements(fixtures) f))), '{}'::jsonb))
    into lineups from public.tournaments x where x.id = p_id;
  end if;

  -- lineups: changes after the lock (and the lock itself) share the score log, newest first, latest 100.
  audit := s->'audit';
  if admin and exists (select 1 from public.tournament_lineup_actions a where a.tournament_id = p_id) then
    select coalesce(jsonb_agg(y.x order by y.at desc, y.x->>'request_id'), '[]'::jsonb) into audit from (
      select u.x, u.at from (
        select e as x, (e->>'created_at')::timestamptz as at from jsonb_array_elements(s->'audit') e
        union all
        select jsonb_build_object('request_id', a.request_id, 'fixture_id', null, 'actor', a.actor, 'created_at', a.created_at,
          'payload', jsonb_build_object('kind', case when a.kind = 'lock' then 'lineup_lock' else 'lineup' end,
            'args', jsonb_strip_nulls(jsonb_build_object('team', a.team_id, 'team_name', tm.name, 'game', a.game, 'reason', a.reason,
              'before', to_jsonb(a.before_players), 'after', to_jsonb(a.after_players), 'auto', a.auto))),
          'before_value', null, 'after_value', null), a.created_at
          from public.tournament_lineup_actions a left join public.tournament_teams tm on tm.id = a.team_id
         where a.tournament_id = p_id) u
      order by u.at desc limit 100) y;
  end if;

  return s || jsonb_build_object(
    'audit', audit,     -- lineups
    'lineups', lineups, -- lineups
    'fixtures', fixtures,
    'teams', teams,
    'assignments', assignments,
    'advancement_confirmed', (select bracket_slots is not null from public.tournaments where id = p_id))
    -- T8: the event's per-game rules and "Game over?" setting, for Setup.
    || (select jsonb_build_object('confirm_end', x.confirm_game_end, 'per_game', x.game_rules) from public.tournaments x where x.id = p_id);
end
$$;

-- The desk poll: the line-ups are their own part.
create or replace function public.tournament_desk_poll(p_id uuid, p_known jsonb default '{}'::jsonb, p_audit boolean default false)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  s jsonb;
  meta jsonb;
  known jsonb := coalesce(p_known, '{}'::jsonb);
  known_fixtures jsonb := coalesce(p_known->'fixtures', '{}'::jsonb);
  h_meta text;
  h_teams text;
  h_lineups text; -- lineups
  h_audit text;
  h_order text;
  h_all text;
  fixture_hashes jsonb;
  ids jsonb;
  changed jsonb;
  changed_hashes jsonb;
  result jsonb;
begin
  -- Raises tournament_forbidden / tournament_not_drawn exactly as before.
  s := public.tournament_desk_state(p_id);
  meta := s - 'audit' - 'teams' - 'fixtures' - 'lineups'; -- lineups: their own part

  h_meta := left(md5(meta::text), 16);
  h_teams := left(md5((s->'teams')::text), 16);
  h_lineups := left(md5(coalesce(s->'lineups', 'null'::jsonb)::text), 16); -- lineups
  h_audit := case when p_audit then left(md5((s->'audit')::text), 16) end;

  select coalesce(jsonb_object_agg(x->>'id', left(md5(x::text), 16)), '{}'::jsonb),
         coalesce(jsonb_agg(x->>'id' order by n), '[]'::jsonb)
    into fixture_hashes, ids
    from jsonb_array_elements(s->'fixtures') with ordinality e(x, n);
  h_order := left(md5(ids::text), 16);
  h_all := left(md5(concat_ws('|', h_meta, h_teams, coalesce(h_audit, '-'), h_order, fixture_hashes::text, h_lineups)), 16);

  if known->>'all' = h_all then
    return jsonb_build_object('kind', 'unchanged', 'all', h_all);
  end if;

  select coalesce(jsonb_agg(x order by n), '[]'::jsonb),
         coalesce(jsonb_object_agg(x->>'id', fixture_hashes->>(x->>'id')), '{}'::jsonb)
    into changed, changed_hashes
    from jsonb_array_elements(s->'fixtures') with ordinality e(x, n)
   where known_fixtures->>(x->>'id') is distinct from fixture_hashes->>(x->>'id');

  result := jsonb_build_object(
    'kind', 'changes',
    'all', h_all,
    'hashes', jsonb_build_object('meta', h_meta, 'teams', h_teams, 'audit', h_audit, 'order', h_order, 'fixtures', changed_hashes, 'lineups', h_lineups),
    'fixtures', changed);
  if known->>'meta' is distinct from h_meta then result := result || jsonb_build_object('meta', meta); end if;
  if known->>'teams' is distinct from h_teams then result := result || jsonb_build_object('teams', s->'teams'); end if;
  if known->>'lineups' is distinct from h_lineups then result := result || jsonb_build_object('lineups', s->'lineups'); end if; -- lineups
  if p_audit and known->>'audit' is distinct from h_audit then result := result || jsonb_build_object('audit', s->'audit'); end if;
  if known->>'order' is distinct from h_order then result := result || jsonb_build_object('ids', ids); end if;
  return result;
end
$$;

-- The public board: the current game's line-up on each court, names only.
create or replace function private.t5_refresh(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_p public.tournament_publications;v_t public.tournaments;v_derived jsonb;v_matches jsonb;v_teams jsonb;v_up_next jsonb;
begin
 select * into v_p from public.tournament_publications where tournament_id=p_id for update;
 if not found or not v_p.dirty then return;end if;
 if not v_p.enabled then update public.tournament_publications set snapshot=null,derived=null,dirty=false,derived_dirty=false,version=version+1 where tournament_id=p_id;return;end if;
 select * into v_t from public.tournaments where id=p_id;
 if v_t.status<>'drawn' then raise exception 'tournament_not_drawn';end if;
 v_derived:=v_p.derived;
 if v_derived is null or v_p.derived_dirty then v_derived:=private.t5_derived(p_id);end if;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(r.id::text),'name',r.name)||case when v_p.show_players then jsonb_build_object('players',r.players) else '{}'::jsonb end order by r.name,r.id),'[]') into v_teams from public.tournament_teams r where r.tournament_id=p_id;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(f.id::text),'a',private.t5_ref(f.team_a::text),'b',private.t5_ref(f.team_b::text),
  'stage',f.stage,'pool',p.pool_number,'round',f.round_number,'court',f.court_number,'status',f.status,'games',private.t5_games(f.games),
  'rules',case when f.scoring_rules is null then null else jsonb_build_object('points',(f.scoring_rules->>'points')::integer,'margin',(f.scoring_rules->>'margin')::integer,'games',(f.scoring_rules->>'games')::integer)
   -- T8: each game's public name and target (never the scorer's confirm setting or any other key).
   ||case when jsonb_typeof(f.scoring_rules->'per_game')='array' and jsonb_array_length(f.scoring_rules->'per_game')>0 then jsonb_build_object('per_game',
     (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('game',(g->>'game')::integer,'name',g->>'name','points',(g->>'points')::integer)) order by (g->>'game')::integer) from jsonb_array_elements(f.scoring_rules->'per_game')g)) else '{}'::jsonb end end,
  'winner',private.t5_ref(f.winner::text),'finished_at',f.finished_at,'needs_review',f.needs_review,
  'outcome',case when f.administrative_kind is null then null else jsonb_build_object('kind',f.administrative_kind,'reported_games',case when f.administrative_scores is null then null else private.t5_games(f.administrative_scores) end) end)
  -- lineups: only matches called or on court, only once the line-ups are locked and player names are public.
  ||case when v_t.lineups_locked_at is not null and v_p.show_players and f.status in ('called','playing')
     then coalesce((select jsonb_build_object('lineup',x) from private.t9_public_lineup(f.team_a,f.team_b,
       case when f.status='called' then 1 else greatest(1,jsonb_array_length(f.games)) end) x where x is not null),'{}'::jsonb)
     else '{}'::jsonb end
  order by f.stage,f.round_number,p.pool_number,f.id),'[]') into v_matches
 from public.tournament_fixtures f left join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=p_id;
 -- These are ordered suggestions, never promised start times or automatic court assignments.
 select coalesce(jsonb_agg(jsonb_build_object('match',private.t5_ref(x.id::text),'kind',case when x.status='called' then 'called' else 'suggested' end) order by x.priority,x.round_number,x.pool_number,x.id),'[]') into v_up_next
 from(select f.id,f.status,f.round_number,p.pool_number,case when f.status='called' then 0 else 1 end priority
 from public.tournament_fixtures f left join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=p_id and
 (f.status='called' or (f.status='scheduled' and not f.needs_review and (f.stage='pool' or not v_t.qualification_pending)))
 and private.t4_entry_eligible(p_id,f.team_a,f.stage) and private.t4_entry_eligible(p_id,f.team_b,f.stage)
 and not exists(select 1 from public.tournament_bracket_nodes n where n.fixture_id=f.id and (n.bye or n.team_a is distinct from f.team_a or n.team_b is distinct from f.team_b))
 order by priority,f.round_number,p.pool_number,f.id limit 80)x;
 update public.tournament_publications set version=version+1,dirty=false,derived_dirty=false,derived=v_derived,
  derived_builds=derived_builds+case when v_p.derived is null or v_p.derived_dirty then 1 else 0 end,
  snapshot=v_derived||jsonb_build_object('code',v_p.public_code,'version',v_p.version+1,'generated_at',clock_timestamp(),
   'event',jsonb_build_object('name',v_t.name,'date',v_t.event_date,'courts',coalesce(v_t.court_count,0),'players_visible',v_p.show_players,'qualifiers_per_pool',v_t.qualifiers_per_pool
    -- v22: the board's language and theme.
    ,'display',jsonb_build_object('locale',v_p.display_locale,'theme',v_p.display_theme)),
   'teams',v_teams,'matches',v_matches,'up_next',v_up_next) where tournament_id=p_id;
end $$;

-- The archive guard: + tournament_lineup_actions (an account deleted later may clear its actor).
create or replace function private.tournament_refuse_archived() returns trigger language plpgsql set search_path = '' as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_id uuid; v_old jsonb;
begin
  v_id := coalesce((v_row->>'tournament_id')::uuid,
    (select f.tournament_id from public.tournament_fixtures f where f.id = (v_row->>'fixture_id')::uuid));
  if exists (select 1 from public.tournaments t where t.id = v_id and t.archived_at is not null) then
    -- Auth user deletion may remove their scorer assignment or clear their audit references.
    -- Scores, audit payloads and every other field remain locked.
    if pg_trigger_depth() > 1 then
      if tg_op = 'DELETE' and tg_table_name = 'tournament_scorers'
        and not exists (select 1 from auth.users u where u.id = (v_row->>'user_id')::uuid) then
        return old;
      end if;
      if tg_op = 'UPDATE' and tg_table_name in ('tournament_score_actions', 'tournament_advancement_actions', 'tournament_exceptions', 'tournament_lineup_actions') then
        v_old := to_jsonb(old);
        if v_old->>'actor' is not null and v_row->>'actor' is null
          and (v_row - 'actor') = (v_old - 'actor') then
          return new;
        end if;
      end if;
    end if;
    raise exception 'tournament_archived';
  end if;
  return coalesce(new, old);
end;
$$;


revoke all on function private.t9_valid_lineup_rule(jsonb), private.t9_lineups_on(jsonb),
  private.t9_public_lineup(uuid, uuid, integer), private.t9_lineups_auto_lock() from public, anon, authenticated;
revoke all on function public.admin_tournament_lineups(uuid, integer, text, jsonb) from public, anon;
grant execute on function public.admin_tournament_lineups(uuid, integer, text, jsonb) to authenticated;
commit;
