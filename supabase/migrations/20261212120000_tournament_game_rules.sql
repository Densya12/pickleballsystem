-- T8 batch 1 (draft D47): per-game rules, game names and scorer-confirmed game ends.
-- General settings any event can use; the defaults leave every existing event exactly as it was.
-- Rules shape (event settings, a stage override, and each match's own snapshot):
--   {"points":11,"margin":2,"games":3,"format":"side_out",            -- T3, unchanged
--    "confirm_end":false,                                              -- optional: the scorer confirms each game end
--    "per_game":[{"game":5,"name":"Deciding game","points":21,"margin":2,"format":"rally","confirm_end":true}]}
-- A per_game entry changes only the keys it has; the rest come from the top level.
begin;

alter table public.tournaments
 add column confirm_game_end boolean not null default false,
 add column game_rules jsonb not null default '[]' check (jsonb_typeof(game_rules)='array');

-- One rule set: the T3 fields, plus optional confirm_end and per_game. Unknown keys are refused.
create function private.t8_valid_scoring(r jsonb) returns boolean language plpgsql immutable set search_path='' as $$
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
  if exists(select 1 from jsonb_object_keys(g)k where k not in ('game','name','points','margin','format','confirm_end'))
   or (select count(*) from jsonb_object_keys(g))<2
   or (g ? 'name' and (jsonb_typeof(g->'name') is distinct from 'string' or g->>'name'<>btrim(g->>'name') or char_length(g->>'name') not between 1 and 40))
   or (g ? 'points' and (coalesce(g->>'points','') !~ '^\d{1,2}$' or (g->>'points')::integer not between 1 and 99))
   or (g ? 'margin' and (coalesce(g->>'margin','') !~ '^\d{1,2}$' or (g->>'margin')::integer not between 1 and 10))
   or (g ? 'format' and coalesce(g->>'format','') not in ('side_out','rally'))
   or (g ? 'confirm_end' and jsonb_typeof(g->'confirm_end') is distinct from 'boolean') then return false;end if;
 end loop;
 return true;
end $$;

-- The rules of game p_game: the top level, then that game's own entry. Always has points, margin, format and confirm_end; name only when set.
create function private.t8_game_rules(r jsonb,p_game integer) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('points',(r->>'points')::integer,'margin',(r->>'margin')::integer,'format',r->>'format','confirm_end',coalesce((r->>'confirm_end')::boolean,false))
  || coalesce((select jsonb_strip_nulls(jsonb_build_object('points',(g->>'points')::integer,'margin',(g->>'margin')::integer,'format',g->>'format','confirm_end',(g->>'confirm_end')::boolean,'name',g->>'name'))
   from jsonb_array_elements(coalesce(r->'per_game','[]'))g where (g->>'game')::integer=p_game limit 1),'{}');
$$;

-- 1 or 2 for a finished game, 0 while it is being played. A confirm-end game is finished only once the scorer confirmed it ("end": true).
create function private.t8_game_winner(g jsonb,gr jsonb) returns integer language sql immutable set search_path='' as $$
 select case when (gr->>'confirm_end')::boolean and not coalesce((g->>'end')::boolean,false) then 0
  else private.tournament_game_winner((g->>'a')::integer,(g->>'b')::integer,(gr->>'points')::integer,(gr->>'margin')::integer) end;
$$;

-- The rules a match starts with: the stage's own (T4), else the event's, with T8's options only when they are used
-- (so a match that doesn't use them keeps the exact T3 snapshot).
create function private.t8_event_rules(t public.tournaments) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format)
  || case when t.confirm_game_end then '{"confirm_end":true}'::jsonb else '{}'::jsonb end
  || case when jsonb_array_length(t.game_rules)>0 then jsonb_build_object('per_game',t.game_rules) else '{}'::jsonb end;
$$;

-- T3's result check, game by game with each game's own rules. An auto-end game still stops at its first
-- winning point; a confirm-end game may go past it (e.g. win by service) and counts once confirmed.
create or replace function private.tournament_result(p_games jsonb,p_rules jsonb,p_complete boolean)
returns integer language plpgsql immutable set search_path='' as $$
declare g jsonb;gr jsonb;a integer;b integer;w integer;wa integer:=0;wb integer:=0;n integer:=0;needed integer:=(p_rules->>'games')::integer;
begin
 if p_rules->>'points' is null or p_rules->>'margin' is null or needed is null or jsonb_typeof(p_games) is distinct from 'array'
 or jsonb_array_length(p_games) not between 1 and 2*needed-1 then raise exception 'invalid_score';end if;
 for g in select value from jsonb_array_elements(p_games) loop
  n:=n+1;gr:=private.t8_game_rules(p_rules,n);
  if wa=needed or wb=needed or jsonb_typeof(g->'a') is distinct from 'number' or jsonb_typeof(g->'b') is distinct from 'number'
   or (g->>'a') !~ '^\d+$' or (g->>'b') !~ '^\d+$' or (g ? 'end' and jsonb_typeof(g->'end') is distinct from 'boolean') then raise exception 'invalid_score';end if;
  a:=(g->>'a')::integer;b:=(g->>'b')::integer;
  if a not between 0 and 10000 or b not between 0 and 10000 then raise exception 'invalid_score';end if;
  w:=private.tournament_game_winner(a,b,(gr->>'points')::integer,(gr->>'margin')::integer);
  if (gr->>'confirm_end')::boolean then
   if coalesce((g->>'end')::boolean,false) then
    if w=0 then raise exception 'invalid_score';end if;  -- only a won score can be confirmed
   else w:=0;end if;
  elsif w<>0 then
   -- A game must stop at the first point satisfying its winning rule.
   if private.tournament_game_winner(a-case when w=1 then 1 else 0 end,b-case when w=2 then 1 else 0 end,(gr->>'points')::integer,(gr->>'margin')::integer)<>0 then raise exception 'invalid_score';end if;
  end if;
  if w=1 then wa:=wa+1;elsif w=2 then wb:=wb+1;
  elsif n<jsonb_array_length(p_games) or p_complete then raise exception 'incomplete_score';end if;
 end loop;
 if wa=needed then return 1;elsif wb=needed then return 2;end if;
 if p_complete then raise exception 'incomplete_score';end if;
 return 0;
end $$;

-- T3/T4 scoring with each game's own rules and the end_game / reopen_game actions (body of 20261208120000 plus T8).
create or replace function private.tournament_score_t3(p_match uuid,p_revision integer,p_request uuid,p_kind text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare f public.tournament_fixtures; t public.tournaments; prior public.tournament_score_actions; admin boolean;
 games jsonb; rules jsonb; gr jsonb; idx integer; a integer; b integer; w integer; result jsonb;
 payload jsonb:=jsonb_build_object('match',p_match,'revision',p_revision,'kind',p_kind,'args',p_args);
begin
 -- Consistent lock order: tournament, then match. Serializes reservations and finish/rest snapshots.
 select t0.* into t from public.tournaments t0 join public.tournament_fixtures f0 on f0.tournament_id=t0.id where f0.id=p_match for update of t0;
 select * into f from public.tournament_fixtures where id=p_match for update;
 if not found then raise exception 'tournament_not_found'; end if;
 admin:=private.assert_tournament_scorer(f.tournament_id,f.court_number);
 if not admin and (f.court_number is null or p_kind='correct') then raise exception 'tournament_forbidden'; end if;
 if p_request is null then raise exception 'invalid_action'; end if;
 select * into prior from public.tournament_score_actions where request_id=p_request;
 if found then
  if prior.actor=auth.uid() and prior.payload=payload then return prior.after_value; end if;
  raise exception 'score_request_conflict';
 end if;
 if p_revision is distinct from f.score_revision then raise exception 'score_stale'; end if;
 games:=f.games; rules:=f.scoring_rules;
 if p_kind='start' then
  if f.status<>'called' then raise exception 'match_state'; end if;
  rules:=coalesce(t.advancement_rules->'stages'->f.stage,private.t8_event_rules(t));
  if rules->>'points' is null or rules->>'margin' is null or rules->>'games' is null or rules->>'format' is null or (t.advancement_rules->'stages'->f.stage is null and not t.rules_confirmed) then raise exception 'rules_required';end if;
  update public.tournament_fixtures set status='playing',scoring_rules=rules,games='[{"a":0,"b":0}]',started_at=clock_timestamp() where id=f.id;
 elsif p_kind='point' then
  if f.status<>'playing' then raise exception 'match_state'; end if;
  if p_args->>'side' not in ('a','b') or p_args->>'side' is null or p_args->>'delta' not in ('1','-1') or p_args->>'delta' is null then raise exception 'invalid_score'; end if;
  idx:=jsonb_array_length(games)-1; gr:=private.t8_game_rules(rules,idx+1);
  -- T8: a confirmed game end is reopened explicitly (reopen_game), never by a point change.
  if coalesce((games->idx->>'end')::boolean,false) then raise exception 'game_complete'; end if;
  if (p_args->>'delta')::integer=1 and private.t8_game_winner(games->idx,gr)<>0 then raise exception 'game_complete'; end if;
  games:=jsonb_set(games,array[idx::text,p_args->>'side'],to_jsonb((games->idx->>(p_args->>'side'))::integer+(p_args->>'delta')::integer));
  perform private.tournament_result(games,rules,false);
  update public.tournament_fixtures set games=games where id=f.id;
 elsif p_kind='next' then
  if f.status<>'playing' then raise exception 'match_state'; end if;
  if private.tournament_result(games,rules,false)<>0 then raise exception 'match_complete'; end if;
  idx:=jsonb_array_length(games)-1;
  if private.t8_game_winner(games->idx,private.t8_game_rules(rules,idx+1))=0 then raise exception 'incomplete_score'; end if;
  games:=games||'[{"a":0,"b":0}]'::jsonb;
  update public.tournament_fixtures set games=games where id=f.id;
 elsif p_kind in ('end_game','reopen_game') then
  -- T8 "Game over?": only for a confirm-end game, only the game being played, only while the match is open.
  if f.status<>'playing' then raise exception 'match_state'; end if;
  idx:=jsonb_array_length(games)-1; gr:=private.t8_game_rules(rules,idx+1);
  if not (gr->>'confirm_end')::boolean then raise exception 'invalid_action'; end if;
  if p_kind='end_game' then
   if coalesce((games->idx->>'end')::boolean,false) then raise exception 'game_complete'; end if;
   if private.tournament_game_winner((games->idx->>'a')::integer,(games->idx->>'b')::integer,(gr->>'points')::integer,(gr->>'margin')::integer)=0 then raise exception 'incomplete_score'; end if;
   games:=jsonb_set(games,array[idx::text,'end'],'true');
  else
   if not coalesce((games->idx->>'end')::boolean,false) then raise exception 'match_state'; end if;
   games:=jsonb_set(games,array[idx::text],(games->idx)-'end');
  end if;
  perform private.tournament_result(games,rules,false);
  update public.tournament_fixtures set games=games where id=f.id;
 elsif p_kind in ('finalize','correct') then
  if p_kind='correct' then
   if not admin then raise exception 'tournament_forbidden'; end if;
   if f.status<>'finished' then raise exception 'match_state'; end if;
   if char_length(btrim(coalesce(p_args->>'reason',''))) not between 1 and 500 then raise exception 'reason_required'; end if;
   if jsonb_typeof(p_args->'games') is distinct from 'array' then raise exception 'invalid_score'; end if;
   -- A correction is a complete record: its confirm-end games count as confirmed.
   select coalesce(jsonb_agg(case when (private.t8_game_rules(rules,ord::integer)->>'confirm_end')::boolean then g||'{"end":true}'::jsonb else g end order by ord),'[]')
    into games from jsonb_array_elements(p_args->'games') with ordinality x(g,ord);
  elsif f.status<>'playing' then raise exception 'match_state'; end if;
  w:=private.tournament_result(games,rules,true);
  update public.tournament_fixtures set games=games,status='finished',winner=case when w=1 then f.team_a else f.team_b end,
   finished_at=case when p_kind='correct' then f.finished_at else clock_timestamp() end where id=f.id;
  delete from public.tournament_team_reservations where fixture_id=f.id;
 else raise exception 'invalid_action'; end if;
 update public.tournament_fixtures set score_revision=score_revision+1 where id=f.id returning to_jsonb(tournament_fixtures.*) into result;
 insert into public.tournament_score_actions values(p_request,f.id,auth.uid(),payload,to_jsonb(f),result,clock_timestamp());
 return result;
end $$;

-- T4's administrative report, game by game with each game's own target (a retired deciding game is awarded to 21, not 11).
create or replace function private.t4_awarded(f public.tournament_fixtures,p_loser uuid,p_kind text) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;gr jsonb;g jsonb;outcomes jsonb:='[]';w integer;won integer:=0;needed integer;a integer;b integer;n integer:=0;t public.tournaments;
begin
 r:=f.scoring_rules;
 if r is null then select * into t from public.tournaments where id=f.tournament_id;r:=coalesce(t.advancement_rules->'stages'->f.stage,private.t8_event_rules(t));end if;
 needed:=(r->>'games')::integer;
 if r->>'points' is null or r->>'margin' is null or needed is null then raise exception 'rules_required';end if;
 if p_kind='retirement' then
  for g in select value from jsonb_array_elements(f.games) loop
   n:=n+1;gr:=private.t8_game_rules(r,n);
   a:=(g->>'a')::integer;b:=(g->>'b')::integer;w:=private.t8_game_winner(g,gr);
   if w=0 then if f.team_a=p_loser then b:=greatest((gr->>'points')::integer,a+(gr->>'margin')::integer);else a:=greatest((gr->>'points')::integer,b+(gr->>'margin')::integer);end if;end if;
   outcomes:=outcomes||jsonb_build_array(jsonb_build_object('a',a,'b',b));
   if (f.team_a=p_loser and b>a) or (f.team_b=p_loser and a>b) then won:=won+1;end if;
  end loop;
 end if;
 while won<needed loop
  n:=n+1;gr:=private.t8_game_rules(r,n);
  outcomes:=outcomes||jsonb_build_array(jsonb_build_object('a',case when p_kind='withdrawal' or f.team_a=p_loser then 0 else (gr->>'points')::integer end,'b',case when p_kind='withdrawal' or f.team_b=p_loser then 0 else (gr->>'points')::integer end));
  won:=won+1;
 end loop;
 return outcomes;
end $$;

-- Stage overrides accept the T8 keys (body of 20261208120000; only the stage check changes).
create or replace function private.t4_validate_rules(r jsonb) returns void language plpgsql set search_path='' as $$
declare s jsonb;
begin
 if jsonb_typeof(r) is distinct from 'object' or r->>'preset' is distinct from private.t4_default_rules()->>'preset'
 or r->>'version' is distinct from '2026-15B4-v1' or r->>'source' is distinct from private.t4_default_rules()->>'source'
 or r->>'exceptions' is null or r->>'exceptions' not in ('exclude_entry','retain_results')
 or r->>'replacement' is null or r->>'replacement' not in ('next_eligible','director')
 or r->>'pairing' is null or r->>'pairing' not in ('cross_pool','manual') or r->>'unequal' is distinct from 'pool_positions'
 or jsonb_typeof(r->'third_place') is distinct from 'boolean' or jsonb_typeof(r->'tiebreakers') is distinct from 'array'
 or jsonb_typeof(r->'stages') is distinct from 'object' then raise exception 'invalid_advancement_rules'; end if;
 if jsonb_array_length(r->'tiebreakers')>5 or exists(select 1 from jsonb_array_elements_text(r->'tiebreakers') x where x not in ('head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored'))
 or (select count(distinct x) from jsonb_array_elements_text(r->'tiebreakers')x)<>jsonb_array_length(r->'tiebreakers') then raise exception 'invalid_advancement_rules'; end if;
 for s in select value from jsonb_each(r->'stages') loop
  -- T8: a stage's scoring may carry confirm_end and per_game like the event's.
  if not private.t8_valid_scoring(s) then raise exception 'invalid_advancement_rules'; end if;
 end loop;
 if exists(select 1 from jsonb_object_keys(r->'stages')k where k not in ('pool','round_64','round_32','round_16','quarterfinal','semifinal','final','third_place')) then raise exception 'invalid_advancement_rules'; end if;
end $$;

-- Desk settings take confirm_end and per_game. A screen that leaves them out keeps the saved values,
-- so an older open tab can't wipe them. Changing them after results exist goes through the T4 review, like the rest.
create or replace function public.admin_tournament_desk(p_id uuid,p_revision integer,p_kind text,p_args jsonb) returns void language plpgsql security definer set search_path='' as $$
declare t public.tournaments;v_confirm boolean;v_games jsonb;
begin
 perform private.assert_platform_admin();select * into t from public.tournaments where id=p_id for update;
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

-- The desk read model adds the event's T8 settings (body of 20261210120000 plus one line).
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

  return s || jsonb_build_object(
    'fixtures', (s->'fixtures') || ko,
    'assignments', assignments,
    'advancement_confirmed', (select bracket_slots is not null from public.tournaments where id = p_id))
    -- T8: the event's per-game rules and "Game over?" setting, for Setup.
    || (select jsonb_build_object('confirm_end', x.confirm_game_end, 'per_game', x.game_rules) from public.tournaments x where x.id = p_id);
end
$$;

-- Public matches show each game's name and target (body of 20261211120000 plus the per_game projection).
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
   'event',jsonb_build_object('name',v_t.name,'date',v_t.event_date,'courts',coalesce(v_t.court_count,0),'players_visible',v_p.show_players,'qualifiers_per_pool',v_t.qualifiers_per_pool),
   'teams',v_teams,'matches',v_matches,'up_next',v_up_next) where tournament_id=p_id;
end $$;

revoke all on function private.t8_valid_scoring(jsonb),private.t8_game_rules(jsonb,integer),private.t8_game_winner(jsonb,jsonb),private.t8_event_rules(public.tournaments),
 private.tournament_result(jsonb,jsonb,boolean),private.tournament_score_t3(uuid,integer,uuid,text,jsonb),private.t4_awarded(public.tournament_fixtures,uuid,text),
 private.t4_validate_rules(jsonb),private.t5_refresh(uuid) from public,anon,authenticated;
revoke all on function public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_desk_state(uuid) from public,anon,authenticated;
grant execute on function public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_desk_state(uuid) to authenticated;

-- Rebuild published boards of drawn tournaments (same pattern as 20261211120000).
update public.tournament_publications p set dirty=true from public.tournaments t where t.id=p.tournament_id and p.enabled and t.status='drawn';
do $$declare v_id uuid;begin
 for v_id in select p.tournament_id from public.tournament_publications p join public.tournaments t on t.id=p.tournament_id where p.enabled and t.status='drawn' loop
  perform private.t5_refresh(v_id);
 end loop;
end $$;
commit;
