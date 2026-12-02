-- D44/T3 only. No public board, standings, penalties, categories or advancement.
begin;
alter table public.tournaments
 add column minimum_rest_seconds integer not null default 0 check(minimum_rest_seconds between 0 and 86400),
 add column points_to_win integer check(points_to_win between 1 and 99),
 add column winning_margin integer check(winning_margin between 1 and 10),
 add column games_to_win integer check(games_to_win between 1 and 5),
 add column scoring_format text check(scoring_format in ('rally','side_out')),
 add column rules_confirmed boolean not null default false;
alter table public.tournament_teams add column arrived_at timestamptz;
alter table public.tournament_fixtures
 add column status text not null default 'scheduled' check(status in ('scheduled','called','playing','finished')),
 add column court_number integer check(court_number between 1 and 64),
 add column score_revision integer not null default 0 check(score_revision >= 0),
 add column games jsonb not null default '[]' check(jsonb_typeof(games)='array'),
 add column scoring_rules jsonb,
 add column called_at timestamptz,
 add column started_at timestamptz,
 add column finished_at timestamptz,
 add column winner uuid references public.tournament_teams(id),
 add constraint tournament_fixture_result check((status='finished') = (finished_at is not null and winner is not null)),
 add constraint tournament_fixture_winner check(winner is null or winner in (team_a,team_b)),
 add constraint tournament_fixture_court check(status='scheduled' or court_number is not null);
create unique index tournament_active_court on public.tournament_fixtures(tournament_id,court_number) where status in ('called','playing');
create table public.tournament_team_reservations(
 team_id uuid primary key references public.tournament_teams(id) on delete cascade,
 fixture_id uuid not null references public.tournament_fixtures(id) on delete cascade
);
create table public.tournament_scorers(
 tournament_id uuid not null references public.tournaments(id) on delete cascade,
 court_number integer not null check(court_number between 1 and 64),
 user_id uuid not null references auth.users(id) on delete cascade,
 primary key(tournament_id,court_number)
);
create table public.tournament_score_actions(
 request_id uuid primary key,
 fixture_id uuid not null references public.tournament_fixtures(id) on delete cascade,
 actor uuid references auth.users(id) on delete set null,
 payload jsonb not null,
 before_value jsonb not null,
 after_value jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table public.tournament_team_reservations enable row level security;
alter table public.tournament_scorers enable row level security;
alter table public.tournament_score_actions enable row level security;
revoke all on public.tournament_team_reservations,public.tournament_scorers,public.tournament_score_actions from public,anon,authenticated;

create function private.assert_tournament_scorer(p_id uuid,p_court integer default null)
returns boolean language plpgsql stable set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then raise exception 'tournament_forbidden'; end if;
 if public.is_platform_admin() then return true; end if;
 if not exists(select 1 from public.tournament_scorers s where s.tournament_id=p_id and s.user_id=auth.uid()
   and (p_court is null or s.court_number=p_court)) then raise exception 'tournament_forbidden'; end if;
 return false;
end $$;

-- The scheduler and Call use this same definition; never trust browser eligibility.
create function private.tournament_ineligible(p_fixture uuid)
returns text language plpgsql stable set search_path='' as $$
declare f public.tournament_fixtures; t public.tournaments; last_finish timestamptz;
begin
 select * into f from public.tournament_fixtures where id=p_fixture;
 if not found then return 'not_found'; end if;
 if f.status<>'scheduled' then return 'state'; end if;
 select * into t from public.tournaments where id=f.tournament_id;
 if exists(select 1 from public.tournament_teams where id in (f.team_a,f.team_b) and arrived_at is null) then return 'arrival'; end if;
 if exists(select 1 from public.tournament_team_reservations where team_id in (f.team_a,f.team_b)) then return 'busy'; end if;
 select max(finished_at) into last_finish from public.tournament_fixtures
 where tournament_id=f.tournament_id and status='finished' and (team_a in (f.team_a,f.team_b) or team_b in (f.team_a,f.team_b));
 if last_finish + make_interval(secs=>t.minimum_rest_seconds) > statement_timestamp() then return 'rest'; end if;
 return null;
end $$;

-- Returns winner side only for a valid terminal game. Zero means still in progress.
create function private.tournament_game_winner(p_a integer,p_b integer,p_points integer,p_margin integer)
returns integer language sql immutable set search_path='' as $$
 select case when greatest(p_a,p_b)>=p_points and abs(p_a-p_b)>=p_margin then
 case when p_a>p_b then 1 else 2 end else 0 end;
$$;
create function private.tournament_result(p_games jsonb,p_rules jsonb,p_complete boolean)
returns integer language plpgsql immutable set search_path='' as $$
declare g jsonb; a integer; b integer; w integer; wa integer:=0; wb integer:=0; n integer:=0;
 points integer:=(p_rules->>'points')::integer; margin integer:=(p_rules->>'margin')::integer; needed integer:=(p_rules->>'games')::integer;
begin
 if points is null or margin is null or needed is null or jsonb_typeof(p_games) is distinct from 'array'
 or jsonb_array_length(p_games) not between 1 and 2*needed-1 then raise exception 'invalid_score'; end if;
 for g in select value from jsonb_array_elements(p_games) loop
  n:=n+1;
  if wa=needed or wb=needed or jsonb_typeof(g->'a') is distinct from 'number' or jsonb_typeof(g->'b') is distinct from 'number'
   or (g->>'a') !~ '^\d+$' or (g->>'b') !~ '^\d+$' then raise exception 'invalid_score'; end if;
  a:=(g->>'a')::integer; b:=(g->>'b')::integer;
  if a not between 0 and 10000 or b not between 0 and 10000 then raise exception 'invalid_score'; end if;
  w:=private.tournament_game_winner(a,b,points,margin);
  if w<>0 then
   -- A game must stop at the first point satisfying its winning rule.
   if private.tournament_game_winner(a-case when w=1 then 1 else 0 end,b-case when w=2 then 1 else 0 end,points,margin)<>0 then raise exception 'invalid_score'; end if;
   if w=1 then wa:=wa+1; else wb:=wb+1; end if;
  elsif n<jsonb_array_length(p_games) or p_complete then raise exception 'incomplete_score'; end if;
 end loop;
 if wa=needed then return 1; elsif wb=needed then return 2; end if;
 if p_complete then raise exception 'incomplete_score'; end if;
 return 0;
end $$;

create function public.tournament_desk_state(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare admin boolean; t public.tournaments;
begin
 admin:=private.assert_tournament_scorer(p_id);
 select * into t from public.tournaments where id=p_id and status='drawn';
 if not found then raise exception 'tournament_not_drawn'; end if;
 return jsonb_build_object('id',t.id,'name',t.name,'revision',t.revision,'admin',admin,
 'court_count',t.court_count,'rest',t.minimum_rest_seconds,'points',t.points_to_win,'margin',t.winning_margin,
 'needed',t.games_to_win,'format',t.scoring_format,'confirmed',t.rules_confirmed,
 'teams',case when admin then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'arrived',r.arrived_at) order by r.name,r.id)
 from public.tournament_teams r where r.tournament_id=p_id),'[]') else '[]'::jsonb end,
 'assignments',coalesce((select jsonb_agg(jsonb_build_object('court',s.court_number,'user',s.user_id)) from public.tournament_scorers s
 where s.tournament_id=p_id and (admin or s.user_id=auth.uid())),'[]'),
 'fixtures',coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('name_a',a.name,'name_b',b.name,'pool_number',p.pool_number,
 'ineligible',case when admin then private.tournament_ineligible(f.id) else null end) order by f.round_number,p.pool_number,f.id)
 from public.tournament_fixtures f join public.tournament_teams a on a.id=f.team_a join public.tournament_teams b on b.id=f.team_b
 join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=p_id and (admin or exists(
 select 1 from public.tournament_scorers s where s.tournament_id=p_id and s.court_number=f.court_number and s.user_id=auth.uid()))),'[]'),
 'audit',case when admin then coalesce((select jsonb_agg(x) from (select a.* from public.tournament_score_actions a join public.tournament_fixtures f on f.id=a.fixture_id
 where f.tournament_id=p_id order by a.created_at desc,a.request_id limit 100) x),'[]') else '[]'::jsonb end);
end $$;

create function public.tournament_scorer_events()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then raise exception 'tournament_forbidden'; end if;
 return coalesce((select jsonb_agg(x) from(select distinct t.id,t.name from public.tournaments t join public.tournament_scorers s on s.tournament_id=t.id where s.user_id=auth.uid())x),'[]');
end $$;

create function public.admin_tournament_desk(p_id uuid,p_revision integer,p_kind text,p_args jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare t public.tournaments; f public.tournament_fixtures; uid uuid; court integer;
begin
 perform private.assert_platform_admin();
 select * into t from public.tournaments where id=p_id for update;
 if not found or t.status<>'drawn' then raise exception 'tournament_not_drawn'; end if;
 if p_revision is distinct from t.revision then raise exception 'tournament_stale'; end if;
 if p_kind='settings' then
  court:=(p_args->>'courts')::integer;
  if court is null or (p_args->>'rest') is null or (p_args->>'points') is null or (p_args->>'margin') is null
   or (p_args->>'needed') is null or (p_args->>'format') is null or (p_args->>'confirmed') is null then raise exception 'invalid_settings'; end if;
  if exists(select 1 from public.tournament_fixtures where tournament_id=p_id and status in ('called','playing') and court_number>court)
   or exists(select 1 from public.tournament_scorers where tournament_id=p_id and court_number>court) then raise exception 'court_in_use'; end if;
  update public.tournaments set court_count=court,minimum_rest_seconds=(p_args->>'rest')::integer,points_to_win=(p_args->>'points')::integer,
   winning_margin=(p_args->>'margin')::integer,games_to_win=(p_args->>'needed')::integer,scoring_format=p_args->>'format',rules_confirmed=(p_args->>'confirmed')::boolean where id=p_id;
 elsif p_kind='arrival' then
  if exists(select 1 from public.tournament_team_reservations where team_id=(p_args->>'team')::uuid) then raise exception 'team_busy'; end if;
  update public.tournament_teams set arrived_at=case when (p_args->>'arrived')::boolean then clock_timestamp() else null end where id=(p_args->>'team')::uuid and tournament_id=p_id;
  if not found then raise exception 'tournament_not_found'; end if;
 elsif p_kind='assign' then
  court:=(p_args->>'court')::integer;
  if court is null or court not between 1 and t.court_count or t.court_count is null then raise exception 'invalid_court'; end if;
  if coalesce(p_args->>'email','')<>'' then
   select id into uid from auth.users where lower(email)=lower(btrim(p_args->>'email')) and not is_anonymous;
   if uid is null then raise exception 'scorer_not_found'; end if;
   insert into public.tournament_scorers values(p_id,court,uid) on conflict(tournament_id,court_number) do update set user_id=excluded.user_id;
  else delete from public.tournament_scorers where tournament_id=p_id and court_number=court; end if;
 elsif p_kind in ('call','cancel') then
  select * into f from public.tournament_fixtures where id=(p_args->>'match')::uuid and tournament_id=p_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if p_kind='call' then
   court:=(p_args->>'court')::integer;
   if court is null or t.court_count is null or court not between 1 and t.court_count then raise exception 'invalid_court'; end if;
   if private.tournament_ineligible(f.id) is not null then raise exception 'match_ineligible'; end if;
   if exists(select 1 from public.tournament_fixtures where tournament_id=p_id and court_number=court and status in ('called','playing')) then raise exception 'court_in_use'; end if;
   insert into public.tournament_team_reservations values(f.team_a,f.id),(f.team_b,f.id);
   update public.tournament_fixtures set status='called',court_number=court,called_at=clock_timestamp(),score_revision=score_revision+1 where id=f.id;
  else
   if f.status<>'called' then raise exception 'match_state'; end if;
   delete from public.tournament_team_reservations where fixture_id=f.id;
   update public.tournament_fixtures set status='scheduled',court_number=null,called_at=null,score_revision=score_revision+1 where id=f.id;
  end if;
 else raise exception 'invalid_action'; end if;
 update public.tournaments set revision=revision+1,updated_at=clock_timestamp() where id=p_id;
end $$;

create function public.tournament_score(p_match uuid,p_revision integer,p_request uuid,p_kind text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare f public.tournament_fixtures; t public.tournaments; prior public.tournament_score_actions; admin boolean;
 games jsonb; rules jsonb; idx integer; a integer; b integer; w integer; result jsonb;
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
  if t.points_to_win is null or t.winning_margin is null or t.games_to_win is null or t.scoring_format is null or not t.rules_confirmed then raise exception 'rules_required'; end if;
  rules:=jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format);
  update public.tournament_fixtures set status='playing',scoring_rules=rules,games='[{"a":0,"b":0}]',started_at=clock_timestamp() where id=f.id;
 elsif p_kind='point' then
  if f.status<>'playing' then raise exception 'match_state'; end if;
  if p_args->>'side' not in ('a','b') or p_args->>'side' is null or p_args->>'delta' not in ('1','-1') or p_args->>'delta' is null then raise exception 'invalid_score'; end if;
  idx:=jsonb_array_length(games)-1; a:=(games->idx->>'a')::integer; b:=(games->idx->>'b')::integer;
  if (p_args->>'delta')::integer=1 and private.tournament_game_winner(a,b,(rules->>'points')::integer,(rules->>'margin')::integer)<>0 then raise exception 'game_complete'; end if;
  games:=jsonb_set(games,array[idx::text,p_args->>'side'],to_jsonb((games->idx->>(p_args->>'side'))::integer+(p_args->>'delta')::integer));
  perform private.tournament_result(games,rules,false);
  update public.tournament_fixtures set games=games where id=f.id;
 elsif p_kind='next' then
  if f.status<>'playing' then raise exception 'match_state'; end if;
  if private.tournament_result(games,rules,false)<>0 then raise exception 'match_complete'; end if;
  idx:=jsonb_array_length(games)-1;
  if private.tournament_game_winner((games->idx->>'a')::integer,(games->idx->>'b')::integer,(rules->>'points')::integer,(rules->>'margin')::integer)=0 then raise exception 'incomplete_score'; end if;
  games:=games||'[{"a":0,"b":0}]'::jsonb;
  update public.tournament_fixtures set games=games where id=f.id;
 elsif p_kind in ('finalize','correct') then
  if p_kind='correct' then
   if not admin then raise exception 'tournament_forbidden'; end if;
   if f.status<>'finished' then raise exception 'match_state'; end if;
   if char_length(btrim(coalesce(p_args->>'reason',''))) not between 1 and 500 then raise exception 'reason_required'; end if;
   games:=p_args->'games';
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
revoke all on function private.assert_tournament_scorer(uuid,integer),private.tournament_ineligible(uuid),
 private.tournament_game_winner(integer,integer,integer,integer),private.tournament_result(jsonb,jsonb,boolean) from public,anon,authenticated;
revoke all on function public.tournament_desk_state(uuid),public.tournament_scorer_events(),
 public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_score(uuid,integer,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.tournament_desk_state(uuid),public.tournament_scorer_events(),
 public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_score(uuid,integer,uuid,text,jsonb) to authenticated;
commit;
