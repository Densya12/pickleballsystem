-- OP1: open-play organizer controls. Tournament tables and functions are separate.
begin;

alter table public.games
  add column voided_at timestamptz,
  add column quiet_call boolean not null default false,
  add constraint games_void_requires_no_result check (voided_at is null or (ended_at is not null and winner_ids is null));

alter table public.session_players add column missed_call boolean not null default false;
-- Intentionally absent from column grants and client-visible Realtime payloads.
create function private.clear_missed_open_play_call()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- A soft-removed entry is hidden by the read RPC. Retain its flag for
  -- the existing Remove Undo, which restores the old paused status.
  if new.status in ('queued', 'playing') then
    new.missed_call := false;
  end if;
  return new;
end;
$$;
create trigger clear_missed_open_play_call before update of status on public.session_players
for each row execute function private.clear_missed_open_play_call();

create function public.open_play_missed_calls(p_session_id uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}') from public.session_players p
  where p.session_id = p_session_id and p.status = 'paused' and p.missed_call
    and (p.user_id = (select auth.uid()) or public.is_session_staff(p_session_id));
$$;

-- Same selector and fallback as swap_not_ready. An explicit pick is rechecked on write.
create function private.open_play_replacement(p_session_id uuid, p_format text, p_lineup uuid[], p_out uuid)
returns uuid language plpgsql stable set search_path = '' as $$
declare
  v_group jsonb;
  v_candidate uuid;
begin
  if cardinality(p_lineup) = private.court_size(p_format) then
    v_group := private.select_group(p_session_id, p_format, array_remove(p_lineup, p_out), false);
    if v_group ->> 'status' = 'ok' then
      v_candidate := (private.uuids_of(v_group -> 'group'))[1];
    end if;
  end if;
  return coalesce(v_candidate, (
    select e.player_id from private.eligible_players(p_session_id) e
    where e.player_id <> p_out order by e.queue_pos, e.player_id limit 1
  ));
end;
$$;

create function public.suggest_open_play_replacement(
  p_session_id uuid, p_player_id uuid, p_court_id uuid default null, p_game_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_court public.courts%rowtype;
  v_lineup uuid[];
begin
  perform private.assert_organizer_account();
  perform private.lock_live_session(p_session_id);
  if p_court_id is not null then
    if not exists (select 1 from public.courts c where c.id = p_court_id and c.session_id = p_session_id) then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    v_court := private.lock_live_court(p_court_id);
    if v_court.session_id is distinct from p_session_id or v_court.current_game_id is distinct from p_game_id then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    if p_game_id is null then
      v_lineup := v_court.staying_ids;
    else
      select g.player_ids into v_lineup from public.games g where g.id = p_game_id and g.ended_at is null;
    end if;
    if not coalesce(p_player_id = any(v_lineup), false) then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
  elsif not exists (
    select 1 from public.session_players p where p.id = p_player_id and p.session_id = p_session_id and p.status in ('queued', 'paused')
  ) then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;

  return private.open_play_replacement(p_session_id, coalesce(v_court.format, 'doubles'), coalesce(v_lineup, '{}'), p_player_id);
end;
$$;

-- The current call is already a game row. Staff attest to "before the first
-- rally" via Not here. Explicit replacements require the result-credit confirmation.
create function public.open_play_control(
  p_session_id uuid, p_operation_id uuid, p_kind text, p_player_id uuid,
  p_court_id uuid default null, p_game_id uuid default null, p_lineup uuid[] default null,
  p_replacement_id uuid default null, p_confirmed boolean default false,
  p_queue_pos bigint default null, p_replacement_pos bigint default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_court public.courts%rowtype;
  v_game public.games%rowtype;
  v_out public.session_players%rowtype;
  v_in public.session_players%rowtype;
  v_lineup uuid[];
  v_remaining uuid[];
  v_in_id uuid := p_replacement_id;
  v_players jsonb;
  v_front bigint;
  v_cancelled boolean := false;
  v_prior jsonb;
  v_result jsonb;
  v_type text;
begin
  perform private.assert_organizer_account();
  perform private.lock_live_session(p_session_id);
  if p_operation_id is null or p_player_id is null or p_kind is null or p_kind not in ('not_here', 'replace') then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;

  select e.payload into v_prior from public.events e
  where e.session_id = p_session_id and e.type in ('open_play_not_here', 'open_play_replaced')
    and e.payload ->> 'operation_id' = p_operation_id::text;
  if found then
    if v_prior -> 'intent' is distinct from jsonb_build_array(p_kind, p_player_id, p_court_id, p_game_id, p_lineup, p_replacement_id, p_confirmed, p_queue_pos, p_replacement_pos) then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    return (v_prior -> 'result') || jsonb_build_object('duplicate', true);
  end if;

  if p_court_id is not null then
    -- Check scope before trying to acquire a lock on another session.
    if not exists (select 1 from public.courts c where c.id = p_court_id and c.session_id = p_session_id) then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    v_court := private.lock_live_court(p_court_id);
    if v_court.current_game_id is distinct from p_game_id then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    if p_game_id is null then
      v_lineup := v_court.staying_ids;
    else
      select * into v_game from public.games g where g.id = p_game_id and g.ended_at is null for update;
      if not found then
        raise exception 'op1_stale' using errcode = 'P0001';
      end if;
      v_lineup := v_game.player_ids;
    end if;
    if p_lineup is distinct from v_lineup or not coalesce(p_player_id = any(v_lineup), false) then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
  elsif p_game_id is not null or p_lineup is not null then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;

  select * into v_out from public.session_players p where p.id = p_player_id and p.session_id = p_session_id for update;
  if not found or (p_court_id is not null and v_out.status <> 'playing')
    or (p_court_id is null and (v_out.status not in ('queued', 'paused') or v_out.queue_pos is distinct from p_queue_pos)) then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;

  if p_kind = 'not_here' then
    if p_game_id is null or p_replacement_id is not null then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
    v_in_id := private.open_play_replacement(p_session_id, v_court.format, v_lineup, p_player_id);
  else
    if p_game_id is not null and p_confirmed is distinct from true then
      raise exception 'op1_confirm_result' using errcode = 'P0001';
    end if;
    if v_in_id is null then
      raise exception 'op1_ineligible' using errcode = 'P0001';
    end if;
  end if;

  if v_in_id is not null then
    if v_in_id = p_player_id or not exists (
      select 1 from private.eligible_players(p_session_id) e where e.player_id = v_in_id
    ) then
      raise exception 'op1_ineligible' using errcode = 'P0001';
    end if;
    select * into strict v_in from public.session_players p where p.id = v_in_id for update;
    if p_kind = 'replace' and v_in.queue_pos is distinct from p_replacement_pos then
      raise exception 'op1_stale' using errcode = 'P0001';
    end if;
  end if;

  v_remaining := array_remove(v_lineup, p_player_id);
  v_cancelled := v_in_id is null;
  select jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status, 'queue_pos', p.queue_pos,
           'not_ready_at', p.not_ready_at, 'skip_count', p.skip_count, 'missed_call', p.missed_call))
    into v_players from public.session_players p
  where p.id = p_player_id or p.id = v_in_id or (v_cancelled and p.id = any(v_remaining));

  if v_cancelled then
    -- Keep the unplayed game as an audit reference. It cannot be scored or counted.
    update public.games set ended_at = now(), voided_at = now() where id = v_game.id;
    update public.courts set current_game_id = null, staying_ids = '{}', winner_streak = 0, waiting_since = now()
    where id = p_court_id;
    select coalesce(min(queue_pos), 0) - cardinality(v_remaining) - 1 into v_front
    from public.session_players where session_id = p_session_id and status <> 'left';
    update public.session_players p set status = 'queued', queue_pos = v_front + x.ord, not_ready_at = null
    from unnest(v_remaining) with ordinality x(id, ord) where p.id = x.id;
  elsif p_game_id is not null then
    update public.games
    set player_ids = array_replace(player_ids, p_player_id, v_in_id), quiet_call = false,
        stayed_ids = case when p_player_id = any(stayed_ids) then '{}'::uuid[] else stayed_ids end
    where id = v_game.id;
    if p_player_id = any(v_game.stayed_ids)
      or (v_game.stayed_ids is null and p_player_id = any(v_lineup[1:private.winners_needed(v_game.format)])) then
      update public.courts set winner_streak = 0 where id = p_court_id;
    end if;
  elsif p_court_id is not null then
    update public.courts set staying_ids = array_replace(staying_ids, p_player_id, v_in_id), winner_streak = 0 where id = p_court_id;
  end if;

  if v_in_id is not null then
    update public.session_players
    set status = case when p_court_id is not null then 'playing' else status end,
        queue_pos = v_out.queue_pos,
        not_ready_at = case when p_court_id is not null then null else not_ready_at end,
        skip_count = case when p_court_id is not null then 0 else skip_count end
    where id = v_in_id;
  end if;

  update public.session_players
  set status = case when p_kind = 'not_here' or v_out.status = 'paused' then 'paused' else 'queued' end,
      queue_pos = coalesce(v_in.queue_pos, v_out.queue_pos), not_ready_at = null,
      missed_call = p_kind = 'not_here' or v_out.missed_call
  where id = p_player_id;

  v_result := jsonb_build_object('operation_id', p_operation_id, 'cancelled', v_cancelled,
                     'outgoing', v_out.display_name, 'incoming', v_in.display_name, 'court', v_court.label);
  v_type := case when p_kind = 'not_here' then 'open_play_not_here' else 'open_play_replaced' end;
  perform private.log_undoable(p_session_id, v_type, jsonb_build_object(
    'operation_id', p_operation_id, 'player_id', p_player_id, 'replacement_id', v_in_id,
    'game_id', p_game_id, 'court_id', p_court_id, 'credit_final_lineup', p_kind = 'replace' and p_game_id is not null,
    'intent', jsonb_build_array(p_kind, p_player_id, p_court_id, p_game_id, p_lineup, p_replacement_id, p_confirmed, p_queue_pos, p_replacement_pos),
    'result', v_result
  ), jsonb_build_object('players', v_players,
    'game', jsonb_build_object('player_ids', v_game.player_ids, 'stayed_ids', v_game.stayed_ids, 'ended_at', v_game.ended_at, 'voided_at', v_game.voided_at),
    'court', jsonb_build_object('current_game_id', v_court.current_game_id, 'staying_ids', v_court.staying_ids,
                               'winner_streak', v_court.winner_streak, 'waiting_since', v_court.waiting_since)));
  return v_result;
end;
$$;

-- Same last-event/30-second/change-counter rule as undo_last. The client
-- supplies the exact operation ID, so a stale toast cannot undo another action.
create function public.undo_open_play_control(p_session_id uuid, p_operation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_event public.events%rowtype;
  v_undo jsonb;
begin
  perform private.assert_organizer_account();
  perform private.lock_live_session(p_session_id);
  select * into v_event from public.events e where e.session_id = p_session_id
  order by e.created_at desc, e.id desc limit 1;
  if not found or p_operation_id is null or v_event.type not in ('open_play_not_here', 'open_play_replaced')
    or v_event.payload ->> 'operation_id' is distinct from p_operation_id::text
    or v_event.created_at < clock_timestamp() - interval '30 seconds'
    or (v_event.payload ->> 'change')::bigint is distinct from private.session_change(p_session_id) then
    raise exception 'undo_not_available' using errcode = 'P0001';
  end if;

  v_undo := v_event.payload -> 'undo';
  update public.games g set player_ids = x.player_ids, stayed_ids = x.stayed_ids,
    ended_at = x.ended_at, voided_at = x.voided_at, quiet_call = true
  from jsonb_to_record(v_undo -> 'game') x(player_ids uuid[], stayed_ids uuid[], ended_at timestamptz, voided_at timestamptz)
  where g.id = (v_event.payload ->> 'game_id')::uuid;
  update public.courts c set current_game_id = x.current_game_id, staying_ids = x.staying_ids,
    winner_streak = x.winner_streak, waiting_since = x.waiting_since
  from jsonb_to_record(v_undo -> 'court') x(current_game_id uuid, staying_ids uuid[], winner_streak int, waiting_since timestamptz)
  where c.id = (v_event.payload ->> 'court_id')::uuid;
  update public.session_players p set status = x.status, queue_pos = x.queue_pos,
    not_ready_at = x.not_ready_at, skip_count = x.skip_count, missed_call = x.missed_call
  from jsonb_to_recordset(v_undo -> 'players')
    x(id uuid, status text, queue_pos bigint, not_ready_at timestamptz, skip_count int, missed_call boolean)
  where p.id = x.id;
  insert into public.events (session_id, actor, type, payload)
  values (p_session_id, auth.uid(), 'undo', jsonb_build_object(
    'undone_event_id', v_event.id, 'undone_type', v_event.type, 'game_id', v_event.payload -> 'game_id'
  ));
end;
$$;

-- Existing clients keep the original finish signature. Current clients send
-- the lineup that was visible when picking the result or adding it to the outbox.
create function public.finish_open_play_lineup(
  p_session_id uuid, p_court_id uuid, p_game_id uuid, p_lineup uuid[], p_winner_ids uuid[] default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_court public.courts%rowtype;
begin
  perform private.assert_organizer_account();
  perform private.lock_live_session(p_session_id);
  if not exists (select 1 from public.courts c where c.id = p_court_id and c.session_id = p_session_id) then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;
  v_court := private.lock_live_court(p_court_id);
  if v_court.current_game_id is distinct from p_game_id or not exists (
    select 1 from public.games g where g.id = p_game_id and g.ended_at is null and g.player_ids = p_lineup
  ) then
    raise exception 'op1_stale' using errcode = 'P0001';
  end if;
  return public.finish_game(p_court_id, p_game_id, p_winner_ids);
end;
$$;

revoke execute on function private.clear_missed_open_play_call(), private.open_play_replacement(uuid,text,uuid[],uuid)
from public, anon, authenticated;
revoke execute on function public.open_play_missed_calls(uuid), public.suggest_open_play_replacement(uuid,uuid,uuid,uuid),
  public.open_play_control(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid,boolean,bigint,bigint),
  public.undo_open_play_control(uuid,uuid), public.finish_open_play_lineup(uuid,uuid,uuid,uuid[],uuid[])
from public, anon, authenticated;
grant execute on function public.open_play_missed_calls(uuid), public.suggest_open_play_replacement(uuid,uuid,uuid,uuid),
  public.open_play_control(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid,boolean,bigint,bigint),
  public.undo_open_play_control(uuid,uuid), public.finish_open_play_lineup(uuid,uuid,uuid,uuid[],uuid[])
to authenticated;

-- Latest source: 20261126120000_phase9_matchmaking.sql. Exclude calls that never became games.
create or replace function private.recent_mates(p_session_id uuid, p_ids uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.id::text, x.mates), '{}'::jsonb)
  from (
    select pid as id,
           coalesce((
             select jsonb_agg(distinct m::text)
             from (
               select g.player_ids
               from public.games g
               where g.session_id = p_session_id and g.ended_at is not null and g.voided_at is null and pid = any (g.player_ids)
               order by g.ended_at desc, g.number desc
               limit 2
             ) last2
             cross join lateral unnest(last2.player_ids) m
             where m <> pid
           ), '[]'::jsonb) as mates
    from unnest(p_ids) pid
  ) x;
$$;

-- Latest source: 20261126120000_phase9_matchmaking.sql. Exclude calls that never became games.
create or replace function private.recent_partners(p_session_id uuid, p_ids uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.id::text, x.partners), '{}'::jsonb)
  from (
    select pid as id,
           coalesce((
             select jsonb_agg(distinct
                      (case array_position(last2.player_ids, pid)
                         when 1 then last2.player_ids[2] when 2 then last2.player_ids[1]
                         when 3 then last2.player_ids[4] else last2.player_ids[3] end)::text)
             from (
               select g.player_ids
               from public.games g
               where g.session_id = p_session_id and g.ended_at is not null and g.voided_at is null and g.format = 'doubles'
                 and cardinality(g.player_ids) = 4 and pid = any (g.player_ids)
               order by g.ended_at desc, g.number desc
               limit 2
             ) last2
           ), '[]'::jsonb) as partners
    from unnest(p_ids) pid
  ) x;
$$;

-- Latest source: 20261130120000_match_log.sql. Exclude calls that never became games.
create or replace function public.session_standings(p_session_id uuid)
returns table (session_player_id uuid, display_name text, wins integer, losses integer, games integer, rank integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_session_id is null or not (public.is_session_staff(p_session_id) or public.is_session_player(p_session_id)) then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;

  return query
  with played as (
    select u.player_id, g.winner_ids
    from public.games g
    cross join lateral unnest(g.player_ids) as u(player_id)
    where g.session_id = p_session_id and g.ended_at is not null and g.voided_at is null
  ),
  totals as (
    select pl.player_id,
           (count(*) filter (where pl.winner_ids is not null and pl.player_id = any (pl.winner_ids)))::integer as w,
           (count(*) filter (where pl.winner_ids is not null and not (pl.player_id = any (pl.winner_ids))))::integer as l,
           count(*)::integer as n
    from played pl
    group by pl.player_id
  )
  select t.player_id, sp.display_name, t.w, t.l, t.n,
         (rank() over (order by t.w desc, t.l asc))::integer
  from totals t
  join public.session_players sp on sp.id = t.player_id
  order by t.w desc, t.l asc, lower(sp.display_name), sp.display_name, t.player_id;
end;
$$;

-- Latest source: 20261130120000_match_log.sql. Exclude calls that never became games.
create or replace function public.correct_game(p_game_id uuid, p_player_ids uuid[], p_winner_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_session public.sessions%rowtype;
  v_game public.games%rowtype;
  v_half integer;
  v_left uuid[];
  v_right uuid[];
  v_winners uuid[];
begin
  perform private.assert_organizer_account();

  select g.session_id into v_session_id from public.games g where g.id = p_game_id;
  if not found or not public.is_session_staff(v_session_id) then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;

  -- Lock order as everywhere: the session, then the game.
  v_session := private.lock_staff_session(v_session_id);
  if v_session.status not in ('live', 'ended') then
    raise exception 'session_not_started' using errcode = 'P0001';
  end if;
  select * into v_game from public.games g where g.id = p_game_id for update;
  if v_game.ended_at is null or v_game.voided_at is not null then
    raise exception 'game_not_finished' using errcode = 'P0001';
  end if;

  -- The same players, in any order (nobody added or removed).
  if p_player_ids is null
     or cardinality(p_player_ids) <> cardinality(v_game.player_ids)
     or not private.uuids_distinct(p_player_ids)
     or not (p_player_ids @> v_game.player_ids and v_game.player_ids @> p_player_ids) then
    raise exception 'invalid_players' using errcode = 'P0001';
  end if;

  -- The winners: nobody (no result) or exactly one full side, stored in position order.
  v_half := private.winners_needed(v_game.format);
  v_left := p_player_ids[1:v_half];
  v_right := p_player_ids[v_half + 1:v_half * 2];
  if p_winner_ids is null then
    v_winners := null;
  elsif cardinality(p_winner_ids) = v_half and private.uuids_distinct(p_winner_ids) and p_winner_ids @> v_left and v_left @> p_winner_ids then
    v_winners := v_left;
  elsif cardinality(p_winner_ids) = v_half and private.uuids_distinct(p_winner_ids) and p_winner_ids @> v_right and v_right @> p_winner_ids then
    v_winners := v_right;
  else
    raise exception 'invalid_winners' using errcode = 'P0001';
  end if;

  -- Nothing to change (e.g. sent twice): no write, no event.
  if v_game.player_ids = p_player_ids and v_game.winner_ids is not distinct from v_winners then
    return;
  end if;

  update public.games set player_ids = p_player_ids, winner_ids = v_winners where id = v_game.id;

  insert into public.events (session_id, actor, type, payload)
  values (v_session_id, auth.uid(), 'game_corrected', jsonb_build_object(
    'game_id', v_game.id,
    'number', v_game.number,
    'before', jsonb_build_object('player_ids', to_jsonb(v_game.player_ids), 'winner_ids', to_jsonb(v_game.winner_ids)),
    'after', jsonb_build_object('player_ids', to_jsonb(p_player_ids), 'winner_ids', to_jsonb(v_winners))
  ));
end;
$$;

commit;
