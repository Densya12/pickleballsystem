-- T3 Arrivals (TUX-03/04/25 and PD-B). Player positions are one-based in the locked roster.
-- NULL keeps the historical team-level all-or-none state. The existing team table's
-- RLS, revoked table grants and archive trigger also cover the new column.
begin;

alter table public.tournament_teams
  add column present_players integer[],
  add constraint tournament_attendance_arrival_agree check (
    present_players is null or ((cardinality(present_players)>0) = (arrived_at is not null))
  );

-- Both replacements start from 20261212120000_tournament_game_rules.sql.
create or replace function public.admin_tournament_desk(p_id uuid,p_revision integer,p_kind text,p_args jsonb) returns void language plpgsql security definer set search_path='' as $$
declare t public.tournaments;v_confirm boolean;v_games jsonb; r public.tournament_teams; present integer[];
begin
 perform private.assert_platform_admin();select * into t from public.tournaments where id=p_id for update;
 if p_kind='attendance' then
  if not found or t.status<>'drawn' then raise exception 'tournament_not_drawn';end if;
  if t.archived_at is not null then raise exception 'tournament_archived';end if;
  if p_revision is distinct from t.revision then raise exception 'tournament_stale';end if;
  select * into r from public.tournament_teams where id=(p_args->>'team')::uuid and tournament_id=p_id;
  if not found then raise exception 'tournament_not_found';end if;
  if jsonb_typeof(p_args->'present') is distinct from 'array'
    or jsonb_array_length(p_args->'present') > cardinality(r.players) then raise exception 'invalid_attendance';end if;
  if exists (select 1 from jsonb_array_elements(p_args->'present') x
     where jsonb_typeof(x) <> 'number' or x::text !~ '^[1-9][0-9]{0,2}$') then
    raise exception 'invalid_attendance';
  end if;
  select array(select distinct x::int from jsonb_array_elements_text(p_args->'present') x order by x::int) into present;
  if cardinality(present) <> jsonb_array_length(p_args->'present')
    or exists (select 1 from unnest(present) n where n > cardinality(r.players)) then raise exception 'invalid_attendance';end if;
  if p_args->'expected' is distinct from to_jsonb(coalesce(r.present_players,
    case when r.arrived_at is null then '{}'::integer[] else array(select generate_series(1,cardinality(r.players))) end)) then
    raise exception 'tournament_stale';
  end if;
  -- A late player may join a reserved team. Clearing its last arrival would invalidate the call.
  if cardinality(present)=0 and exists (
    select 1 from public.tournament_team_reservations where team_id=r.id) then raise exception 'team_busy';end if;
  update public.tournament_teams set present_players=present,
    arrived_at=case when cardinality(present)=0 then null else coalesce(r.arrived_at,clock_timestamp()) end where id=r.id;
  update public.tournaments set revision=revision+1,updated_at=clock_timestamp() where id=p_id;
  return;
 end if;
 -- Older clients still send team-level arrival. Restore its all-or-none representation.
 if p_kind='arrival' and t.status='drawn' and p_revision=t.revision then
  update public.tournament_teams set present_players=null
    where id=(p_args->>'team')::uuid and tournament_id=p_id and present_players is not null;
 end if;
 if p_kind='settings' then
  if (p_args ? 'confirm_end' and jsonb_typeof(p_args->'confirm_end') is distinct from 'boolean') or (p_args ? 'per_game' and jsonb_typeof(p_args->'per_game') is distinct from 'array') then raise exception 'invalid_settings';end if;
  v_confirm:=coalesce((p_args->>'confirm_end')::boolean,t.confirm_game_end);v_games:=coalesce(p_args->'per_game',t.game_rules);
  if p_args->>'points' is not null and p_args->>'margin' is not null and p_args->>'needed' is not null and p_args->>'format' is not null
   and not private.t8_valid_scoring(jsonb_build_object('points',p_args->'points','margin',p_args->'margin','games',p_args->'needed','format',p_args->'format','confirm_end',v_confirm,'per_game',v_games)) then raise exception 'invalid_settings';end if;
  if t.advancement_rules is not null and exists(select 1 from public.tournament_fixtures where tournament_id=p_id and status='finished') and (
   (p_args->>'points')::integer is distinct from t.points_to_win or (p_args->>'margin')::integer is distinct from t.winning_margin or (p_args->>'needed')::integer is distinct from t.games_to_win
   or p_args->>'format' is distinct from t.scoring_format or (p_args->>'confirmed')::boolean is distinct from t.rules_confirmed
   or v_confirm is distinct from t.confirm_game_end or v_games is distinct from t.game_rules) then raise exception 'scoring_review_required';end if;
 end if;
 perform private.admin_tournament_desk_t3(p_id,p_revision,p_kind,p_args);
 if p_kind='settings' then update public.tournaments set confirm_game_end=v_confirm,game_rules=v_games where id=p_id;end if;
end $$;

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

  return s || jsonb_build_object(
    'fixtures', fixtures,
    'teams', teams,
    'assignments', assignments,
    'advancement_confirmed', (select bracket_slots is not null from public.tournaments where id = p_id))
    -- T8: the event's per-game rules and "Game over?" setting, for Setup.
    || (select jsonb_build_object('confirm_end', x.confirm_game_end, 'per_game', x.game_rules) from public.tournaments x where x.id = p_id);
end
$$;

-- tournament_desk_poll fingerprints teams and fixture JSON, including the new fields.
commit;
