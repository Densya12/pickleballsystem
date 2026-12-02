-- D44/T4: private standings, reviewed qualification and single-elimination progression.
begin;
alter table public.tournaments add column advancement_rules jsonb,
 add column bracket_slots jsonb,
 add column qualification_pending boolean not null default false;
alter table public.tournament_fixtures add column stage text not null default 'pool'
 check(stage in ('pool','round_64','round_32','round_16','quarterfinal','semifinal','final','third_place')),
 add column needs_review boolean not null default false,
 add column administrative_kind text check(administrative_kind in ('withdrawal','retirement','forfeit')),
 add column administrative_scores jsonb;
-- Pool fixtures retain the same composite ownership constraints. Knockout opponents need not share a pool.
alter table public.tournament_fixtures alter column pool_id drop not null;
alter table public.tournament_fixtures add constraint fixture_stage_pool check((stage='pool')=(pool_id is not null)),
 add foreign key(team_a,tournament_id) references public.tournament_teams(id,tournament_id),
 add foreign key(team_b,tournament_id) references public.tournament_teams(id,tournament_id);
create table public.tournament_exceptions(
 id uuid primary key default gen_random_uuid(),tournament_id uuid not null references public.tournaments(id) on delete cascade,
 team_id uuid not null,fixture_id uuid references public.tournament_fixtures(id),
 kind text not null check(kind in ('withdrawal','retirement','forfeit')),reason text not null check(char_length(btrim(reason)) between 1 and 500),
 actor uuid references auth.users(id) on delete set null,created_at timestamptz not null default clock_timestamp(),
 foreign key(team_id,tournament_id) references public.tournament_teams(id,tournament_id)
);
create table public.tournament_director_orders(
 tournament_id uuid not null references public.tournaments(id) on delete cascade,pool_number integer not null,
 team_order jsonb not null,basis text not null,primary key(tournament_id,pool_number)
);
create table public.tournament_bracket_nodes(
 id uuid primary key default gen_random_uuid(),tournament_id uuid not null references public.tournaments(id) on delete cascade,
 round_number integer not null,position integer not null,stage text not null,
 source_a jsonb not null,source_b jsonb not null,
 team_a uuid references public.tournament_teams(id),team_b uuid references public.tournament_teams(id),
 fixture_id uuid unique references public.tournament_fixtures(id),winner uuid references public.tournament_teams(id),loser uuid references public.tournament_teams(id),
 settled boolean not null default false,bye boolean not null default false,director_override jsonb,
 unique(tournament_id,round_number,position)
);
create table public.tournament_advancement_actions(
 request_id uuid primary key,tournament_id uuid not null references public.tournaments(id) on delete cascade,
 actor uuid references auth.users(id) on delete set null,payload jsonb not null,before_value jsonb not null,after_value jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table public.tournament_exceptions enable row level security;
alter table public.tournament_director_orders enable row level security;
alter table public.tournament_bracket_nodes enable row level security;
alter table public.tournament_advancement_actions enable row level security;
revoke all on public.tournament_exceptions,public.tournament_director_orders,public.tournament_bracket_nodes,public.tournament_advancement_actions from public,anon,authenticated;

alter table public.tournaments add column qualification_overrides jsonb not null default '{}';
-- D44/T4: scope exceptional outcomes to their stage and preserve unplayed court identities.

alter table public.tournaments add column bracket_qualifiers jsonb,add column qualification_resolution jsonb;
alter table public.tournament_exceptions add column stage text not null default 'pool' check(stage in ('pool','knockout'));
alter table public.tournament_fixtures drop constraint tournament_fixture_court;
alter table public.tournament_fixtures add constraint tournament_fixture_court check(status in ('scheduled','finished') or court_number is not null);


alter function public.tournament_score(uuid,integer,uuid,text,jsonb) set schema private;
alter function private.tournament_score(uuid,integer,uuid,text,jsonb) rename to tournament_score_t3;
revoke all on function private.tournament_score_t3(uuid,integer,uuid,text,jsonb) from public,anon,authenticated;
alter function public.admin_tournament_desk(uuid,integer,text,jsonb) set schema private;
alter function private.admin_tournament_desk(uuid,integer,text,jsonb) rename to admin_tournament_desk_t3;
revoke all on function private.admin_tournament_desk_t3(uuid,integer,text,jsonb) from public,anon,authenticated;
alter function public.tournament_desk_state(uuid) set schema private;
alter function private.tournament_desk_state(uuid) rename to tournament_desk_state_t3;
revoke all on function private.tournament_desk_state_t3(uuid) from public,anon,authenticated;


create or replace function private.t4_default_rules() returns jsonb language sql immutable set search_path='' as $$
 select '{"preset":"USA Pickleball 2026 — round-robin operations subset","version":"2026-15B4-v1","source":"https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf","implemented_rules":["15.B.4.a–f","15.B.5","22.K","23.A.4","23.B.4"],"verified_on":"2026-12-02","tiebreakers":["head_to_head","point_difference","tied_point_difference","next_highest_difference","points_scored"],"exceptions":"exclude_entry","replacement":"next_eligible","pairing":"cross_pool","unequal":"pool_positions","third_place":false,"stages":{}}'::jsonb;
$$;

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
  if (s->>'points')::integer not between 1 and 99 or (s->>'margin')::integer not between 1 and 10 or (s->>'games')::integer not between 1 and 5
   or s->>'points' is null or s->>'margin' is null or s->>'games' is null or s->>'format' is null or s->>'format' not in ('side_out','rally') then raise exception 'invalid_advancement_rules'; end if;
 end loop;
 if exists(select 1 from jsonb_object_keys(r->'stages')k where k not in ('pool','round_64','round_32','round_16','quarterfinal','semifinal','final','third_place')) then raise exception 'invalid_advancement_rules'; end if;
end $$;

create or replace function private.t4_pool(p_id uuid,p_pool uuid,p_rules jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
#variable_conflict use_variable
declare rows jsonb:='[]';matches jsonb; t record; m jsonb; row jsonb; group_ids jsonb; metrics jsonb; criterion text; metric integer; ref_wins integer;
 played integer;wins integer;pf integer;pa integer;excluded boolean; opponent uuid; tie_wins integer; sorted jsonb; prev_vector jsonb;prev_win integer;
 pos integer:=0;rank integer:=0;unresolved boolean;dir jsonb;basis text;result jsonb:='[]';
begin
 select coalesce(jsonb_agg(to_jsonb(f) order by f.id),'[]') into matches from public.tournament_fixtures f where f.pool_id=p_pool;
 basis:=md5(matches::text||p_rules::text||coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at,e.id)::text from public.tournament_exceptions e join public.tournament_pool_teams pt on pt.team_id=e.team_id where pt.pool_id=p_pool and e.stage='pool'),'[]'));
 select d.team_order into dir from public.tournament_director_orders d join public.tournament_pools p on p.pool_number=d.pool_number and p.tournament_id=d.tournament_id
 where p.id=p_pool and d.basis=basis;
 for t in select r.id,r.name from public.tournament_teams r join public.tournament_pool_teams pt on pt.team_id=r.id where pt.pool_id=p_pool order by r.id loop
  excluded:=exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id=t.id and
   (e.kind='withdrawal' or p_rules->>'exceptions'='exclude_entry'));
  played:=0;wins:=0;pf:=0;pa:=0;
  for m in select value from jsonb_array_elements(matches) where value->>'status'='finished' and t.id::text in (value->>'team_a',value->>'team_b') loop
   if p_rules->>'exceptions'='exclude_entry' and exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id::text in (m->>'team_a',m->>'team_b')) then continue;end if;
   played:=played+1;if m->>'winner'=t.id::text then wins:=wins+1;end if;
   select coalesce(sum((g->>case when m->>'team_a'=t.id::text then 'a' else 'b' end)::integer),0),coalesce(sum((g->>case when m->>'team_a'=t.id::text then 'b' else 'a' end)::integer),0)
    into metric,tie_wins from jsonb_array_elements(case when m->>'administrative_kind' is not null then coalesce(m->'administrative_scores','[]') else m->'games' end)g;
   pf:=pf+metric;pa:=pa+tie_wins;
  end loop;
  rows:=rows||jsonb_build_array(jsonb_build_object('team',t.id,'name',t.name,'played',played,'wins',wins,'losses',played-wins,'scored',pf,'conceded',pa,'difference',pf-pa,'eligible',not excluded));
 end loop;
 for row in select value from jsonb_array_elements(rows) loop
  tie_wins:=(row->>'wins')::integer;
  select coalesce(jsonb_agg(x->>'team'),'[]') into group_ids from jsonb_array_elements(rows)x where (x->>'wins')::integer=tie_wins and x->>'eligible'='true';
  metrics:='[]';
  -- Keep the original tied group throughout the sequence; do not restart head-to-head on a subset.
  for criterion in select value from jsonb_array_elements_text(p_rules->'tiebreakers') loop
   metric:=0;
   if criterion='point_difference' then metric:=(row->>'difference')::integer;
   elsif criterion='points_scored' then metric:=(row->>'scored')::integer;
   else
    select min((x->>'wins')::integer) into ref_wins from jsonb_array_elements(rows)x where x->>'eligible'='true' and (x->>'wins')::integer>tie_wins;
    if ref_wins is null then select max((x->>'wins')::integer) into ref_wins from jsonb_array_elements(rows)x where x->>'eligible'='true' and (x->>'wins')::integer<tie_wins;end if;
    for m in select value from jsonb_array_elements(matches) where value->>'status'='finished' and row->>'team' in (value->>'team_a',value->>'team_b') loop
     if p_rules->>'exceptions'='exclude_entry' and exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id::text in (m->>'team_a',m->>'team_b')) then continue;end if;
     opponent:=case when m->>'team_a'=row->>'team' then (m->>'team_b')::uuid else (m->>'team_a')::uuid end;
     if criterion in ('head_to_head','tied_point_difference') and not group_ids ? opponent::text then continue;end if;
     if criterion='next_highest_difference' and not exists(select 1 from jsonb_array_elements(rows)x where x->>'team'=opponent::text and (x->>'wins')::integer=ref_wins and x->>'eligible'='true') then continue;end if;
     if criterion='head_to_head' then if m->>'winner'=row->>'team' then metric:=metric+1;end if;
     else select metric+coalesce(sum((g->>case when m->>'team_a'=row->>'team' then 'a' else 'b' end)::integer-(g->>case when m->>'team_a'=row->>'team' then 'b' else 'a' end)::integer),0) into metric
      from jsonb_array_elements(case when m->>'administrative_kind' is not null then coalesce(m->'administrative_scores','[]') else m->'games' end)g;end if;
    end loop;
   end if;
   metrics:=metrics||jsonb_build_array(metric);
  end loop;
  result:=result||jsonb_build_array(row||jsonb_build_object('metrics',metrics,'director_position',(select ord from jsonb_array_elements_text(coalesce(dir,'[]')) with ordinality x(value,ord) where value=row->>'team')));
 end loop;
 select coalesce(jsonb_agg(x order by (x->>'eligible')::boolean desc,(x->>'wins')::integer desc,
  (select array_agg(v::integer) from jsonb_array_elements_text(x->'metrics')v) desc,(x->>'director_position')::integer nulls last,x->>'team'),'[]') into sorted from jsonb_array_elements(result)x;
 result:='[]';
 for row in select value from jsonb_array_elements(sorted) loop
  pos:=pos+1;
  if (select count(*) from jsonb_array_elements(sorted)x where x->>'eligible'='true' and x->>'wins'=row->>'wins' and x->'metrics'=row->'metrics')=1 then row:=jsonb_set(row,'{director_position}','null');end if;
  if row->>'eligible'='false' then row:=row||'{"rank":null,"unresolved":false}';
  else
   if prev_win is distinct from (row->>'wins')::integer or prev_vector is distinct from row->'metrics' or row->>'director_position' is not null then rank:=pos;end if;
   unresolved:=row->>'director_position' is null and (select count(*)>1 from jsonb_array_elements(sorted)x where x->>'eligible'='true' and x->>'wins'=row->>'wins' and x->'metrics'=row->'metrics');
   row:=row||jsonb_build_object('rank',rank,'unresolved',unresolved,'decided_by',case when row->>'director_position' is not null then 'director' when unresolved then 'unresolved' when (select count(*) from jsonb_array_elements(sorted)x where x->>'eligible'='true' and x->>'wins'=row->>'wins')<2 then 'wins' else (select p_rules->'tiebreakers'->>(i-1) from generate_series(1,jsonb_array_length(row->'metrics'))i where not exists(select 1 from jsonb_array_elements(sorted)x where x->>'team'<>row->>'team' and x->>'eligible'='true' and x->>'wins'=row->>'wins' and not exists(select 1 from generate_series(0,i-1)j where x->'metrics'->j is distinct from row->'metrics'->j)) order by i limit 1) end);
   prev_win:=(row->>'wins')::integer;prev_vector:=row->'metrics';
  end if;
  result:=result||jsonb_build_array(row);
 end loop;
 return jsonb_build_object('rows',result,'basis',basis,'complete',not exists(select 1 from public.tournament_fixtures f where f.pool_id=p_pool and f.status<>'finished'
  and not exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id in (f.team_a,f.team_b) and (e.kind='withdrawal' or p_rules->>'exceptions'='exclude_entry'))));
end $$;

create or replace function private.t4_qualifiers(p_id uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare t public.tournaments;p record;s jsonb;row jsonb;chosen jsonb;result jsonb:='[]';n integer;over jsonb;
begin
 select * into t from public.tournaments where id=p_id;
 if t.advancement_rules is null then raise exception 'advancement_rules_required';end if;
 for p in select * from public.tournament_pools where tournament_id=p_id order by pool_number loop
  s:=private.t4_pool(p_id,p.id,t.advancement_rules);
  if not (s->>'complete')::boolean or exists(select 1 from jsonb_array_elements(s->'rows')x where x->>'unresolved'='true') then raise exception 'pool_unsettled';end if;
  chosen:='[]';over:=t.qualification_overrides->p.pool_number::text;
  if t.advancement_rules->>'replacement'='director' and (over is not null or exists(select 1 from public.tournament_exceptions e join public.tournament_pool_teams pt on pt.team_id=e.team_id where pt.pool_id=p.id and e.stage='pool')) then
   if over->>'basis' is distinct from s->>'basis' then raise exception 'replacement_required';end if;
   chosen:=over->'teams';
  else
   select coalesce(jsonb_agg(x->>'team' order by (x->>'rank')::integer),'[]') into chosen from jsonb_array_elements(s->'rows')x where x->>'eligible'='true' and (x->>'rank')::integer<=t.qualifiers_per_pool;
  end if;
  if jsonb_array_length(chosen)<>t.qualifiers_per_pool then raise exception 'insufficient_qualifiers';end if;
  if (select count(distinct x) from jsonb_array_elements_text(chosen)x)<>t.qualifiers_per_pool or exists(select 1 from jsonb_array_elements_text(chosen)x where not exists(select 1 from jsonb_array_elements(s->'rows')y where y->>'team'=x and y->>'eligible'='true')) then raise exception 'replacement_required';end if;
  n:=0;for row in select value from jsonb_array_elements(chosen) loop
   n:=n+1;result:=result||jsonb_build_array(jsonb_build_object('team',row#>>'{}','pool',p.pool_number,'position',n,'name',(select r.name from public.tournament_teams r where r.id=(row#>>'{}')::uuid)));
  end loop;
 end loop;
 select coalesce(jsonb_agg(x||jsonb_build_object('seed',ord) order by ord),'[]') into result from (select value x,row_number() over(order by (value->>'position')::integer,(value->>'pool')::integer)ord from jsonb_array_elements(result))a;
 return result;
end $$;

create or replace function private.t4_token(p_id uuid) returns text language sql stable set search_path='' as $$
 select md5(to_jsonb(t)::text||coalesce((select jsonb_agg(jsonb_build_array(f.id,f.score_revision,f.status,f.needs_review) order by f.id)::text from public.tournament_fixtures f where f.tournament_id=p_id),'[]')) from public.tournaments t where t.id=p_id;
$$;

create or replace function private.t4_model(p_id uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare t public.tournaments;p record;pools jsonb:='[]';qualifiers jsonb:='[]';issue text;nodes jsonb;
begin
 select * into t from public.tournaments where id=p_id;
 for p in select * from public.tournament_pools where tournament_id=p_id order by pool_number loop pools:=pools||jsonb_build_array(jsonb_build_object('number',p.pool_number,'id',p.id)||private.t4_pool(p_id,p.id,coalesce(t.advancement_rules,private.t4_default_rules())));end loop;
 begin qualifiers:=private.t4_qualifiers(p_id);exception when others then issue:=sqlerrm;end;
 select coalesce(jsonb_agg(to_jsonb(n)||jsonb_build_object('match',to_jsonb(f)) order by n.round_number,n.position),'[]') into nodes from public.tournament_bracket_nodes n left join public.tournament_fixtures f on f.id=n.fixture_id where n.tournament_id=p_id;
 return jsonb_build_object('id',t.id,'name',t.name,'revision',t.revision,'token',private.t4_token(p_id),'rules',coalesce(t.advancement_rules,private.t4_default_rules()),'rules_confirmed',t.advancement_rules is not null,'event_scoring',jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format,'confirmed',t.rules_confirmed),
  'pools',pools,'qualifiers',qualifiers,'qualification_issue',issue,'qualification_pending',t.qualification_pending,'qualification_resolution',t.qualification_resolution,'nodes',nodes,'bracket_confirmed',t.bracket_slots is not null,
  'champion',(select n.winner from public.tournament_bracket_nodes n where n.tournament_id=p_id and n.stage='final' and n.settled),
  'exceptions',coalesce((select jsonb_agg(to_jsonb(e) order by created_at,id) from public.tournament_exceptions e where e.tournament_id=p_id),'[]'),
  'matches',coalesce((select jsonb_agg(to_jsonb(f) order by f.stage,f.round_number,f.id) from public.tournament_fixtures f where f.tournament_id=p_id),'[]'),
  'audit',coalesce((select jsonb_agg(x) from(select a.request_id,a.actor,a.payload,a.created_at from public.tournament_advancement_actions a where a.tournament_id=p_id order by a.created_at desc limit 50)x),'[]'));
end $$;

create or replace function public.admin_tournament_advancement(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform private.assert_platform_admin();if not exists(select 1 from public.tournaments where id=p_id and status='drawn') then raise exception 'tournament_not_drawn';end if;return private.t4_model(p_id);end $$;

create or replace function private.t4_propagate(p_id uuid,p_preview boolean default false,p_director text default null) returns void
language plpgsql set search_path='' as $$
declare t public.tournaments;n public.tournament_bracket_nodes;f public.tournament_fixtures;src jsonb;up public.tournament_bracket_nodes;
 q jsonb;a uuid;b uuid;v uuid;ra boolean;rb boolean;resolved boolean;k integer;desired jsonb;scope_changed boolean; routed_winner uuid;routed_loser uuid;dependent_started boolean;eligible_a boolean;eligible_b boolean;
begin
 select * into t from public.tournaments where id=p_id;
 if t.bracket_slots is null then return;end if;
 begin q:=private.t4_qualifiers(p_id);exception when others then
  update public.tournaments set qualification_pending=true where id=p_id;
  update public.tournament_fixtures set needs_review=true where tournament_id=p_id and stage<>'pool' and status in ('scheduled','called');
  if exists(select 1 from public.tournament_fixtures where tournament_id=p_id and stage<>'pool' and started_at is not null) and p_director is null and not p_preview then raise exception 'director_resolution_required';end if;
  return;
 end;
 update public.tournaments set qualification_pending=false where id=p_id;
 if not exists(select 1 from public.tournament_fixtures where tournament_id=p_id and stage<>'pool' and started_at is not null) then
  update public.tournaments set bracket_qualifiers=q,qualification_resolution=null where id=p_id;
 elsif t.bracket_qualifiers is not null and q is distinct from t.bracket_qualifiers then
  if t.qualification_resolution->'expected' is distinct from q then
   if p_director is null and not p_preview then raise exception 'director_resolution_required';end if;
   update public.tournaments set qualification_resolution=jsonb_build_object('expected',q,'retained',t.bracket_qualifiers,'reason',p_director,'actor',auth.uid(),'pending',p_director is null) where id=p_id;
  end if;
  q:=t.bracket_qualifiers;
 end if;
 for n in select * from public.tournament_bracket_nodes where tournament_id=p_id order by round_number,position loop
  a:=null;b:=null;ra:=false;rb:=false;
  for k in 1..2 loop
   src:=case when k=1 then n.source_a else n.source_b end;v:=null;resolved:=false;
   if src ? 'bye' then resolved:=true;
   elsif src ? 'seed' then v:=(q->((src->>'seed')::integer-1)->>'team')::uuid;resolved:=v is not null;
    if n.fixture_id is null and not private.t4_entry_eligible(p_id,v,'knockout') then v:=null;end if;
   else select * into up from public.tournament_bracket_nodes where id=(src->>'node')::uuid;resolved:=up.settled;v:=case when src->>'outcome'='loser' then up.loser else up.winner end;end if;
   if src->>'outcome'='loser' and not private.t4_entry_eligible(p_id,v,'knockout') then v:=null;end if;
   if k=1 then a:=v;ra:=resolved;else b:=v;rb:=resolved;end if;
  end loop;
  desired:=jsonb_build_array(a,b);
  if n.fixture_id is not null then
   select * into f from public.tournament_fixtures where id=n.fixture_id for update;
   scope_changed:=f.team_a is distinct from a or f.team_b is distinct from b;
   if scope_changed and f.started_at is not null then
    if n.director_override->'expected' is distinct from desired then
     if p_director is null and not p_preview then raise exception 'director_resolution_required';end if;
     update public.tournament_bracket_nodes set director_override=jsonb_build_object('expected',desired,'actual',jsonb_build_array(f.team_a,f.team_b),'reason',p_director,'actor',auth.uid(),'pending',p_director is null) where id=n.id;
    end if;
    -- Director chooses to retain the played contest. Never rewrite participants or played results.
    a:=f.team_a;b:=f.team_b;ra:=true;rb:=true;
   elsif scope_changed then
    delete from public.tournament_team_reservations where fixture_id=f.id;
    if a is not null and b is not null then
     update public.tournament_fixtures set team_a=a,team_b=b,status='scheduled',court_number=null,called_at=null,needs_review=true,winner=null,finished_at=null,administrative_kind=null,administrative_scores=null,score_revision=score_revision+1 where id=f.id returning * into f;
    else
     -- Keep its historical call identity for audit; it is blocked until sources settle.
     update public.tournament_fixtures set status='scheduled',court_number=null,called_at=null,needs_review=true,winner=null,finished_at=null,administrative_kind=null,administrative_scores=null,score_revision=score_revision+1 where id=f.id returning * into f;
    end if;
   end if;
  end if;
  if ra and rb then
   if a is null or b is null then
    update public.tournament_bracket_nodes set team_a=a,team_b=b,winner=coalesce(a,b),loser=null,settled=true,bye=true where id=n.id;
   else
    if n.fixture_id is null then
     insert into public.tournament_fixtures(tournament_id,pool_id,round_number,team_a,team_b,stage) values(p_id,null,n.round_number,a,b,n.stage) returning * into f;
     update public.tournament_bracket_nodes set fixture_id=f.id where id=n.id;
    else select * into f from public.tournament_fixtures where id=n.fixture_id;end if;
    eligible_a:=private.t4_entry_eligible(p_id,f.team_a,f.stage);eligible_b:=private.t4_entry_eligible(p_id,f.team_b,f.stage);
    if f.status in ('scheduled','called') and eligible_a is distinct from eligible_b then
     delete from public.tournament_team_reservations where fixture_id=f.id;
     update public.tournament_fixtures set status='finished',winner=case when eligible_a then f.team_a else f.team_b end,finished_at=clock_timestamp(),administrative_kind='withdrawal',administrative_scores=private.t4_awarded(f,case when eligible_a then f.team_b else f.team_a end,'withdrawal'),needs_review=false,score_revision=score_revision+1 where id=f.id returning * into f;
    elsif f.status in ('scheduled','called') and not eligible_a and not eligible_b then
     update public.tournament_fixtures set needs_review=true where id=f.id;
    end if;
    routed_winner:=f.winner;routed_loser:=case when f.winner=f.team_a then f.team_b when f.winner=f.team_b then f.team_a else null end;
    if f.status='finished' and n.winner is not null and n.winner is distinct from f.winner then
     with recursive downstream as (
      select d.id,d.fixture_id from public.tournament_bracket_nodes d where d.tournament_id=p_id and (d.source_a->>'node'=n.id::text or d.source_b->>'node'=n.id::text)
      union select d.id,d.fixture_id from public.tournament_bracket_nodes d join downstream u on d.source_a->>'node'=u.id::text or d.source_b->>'node'=u.id::text where d.tournament_id=p_id)
     select exists(select 1 from downstream d join public.tournament_fixtures x on x.id=d.fixture_id where x.started_at is not null) into dependent_started;
     if dependent_started then
      if n.director_override->'expected' is distinct from jsonb_build_array(f.winner,routed_loser) or n.director_override->>'routing' is distinct from 'true' then
       if p_director is null and not p_preview then raise exception 'director_resolution_required';end if;
       update public.tournament_bracket_nodes set director_override=jsonb_build_object('routing',true,'expected',jsonb_build_array(f.winner,routed_loser),'actual',jsonb_build_array(n.winner,n.loser),'reason',p_director,'actor',auth.uid(),'pending',p_director is null) where id=n.id;
      end if;
      routed_winner:=n.winner;routed_loser:=n.loser;
     end if;
    end if;
    update public.tournament_bracket_nodes set team_a=a,team_b=b,bye=false,settled=f.status='finished',winner=routed_winner,loser=routed_loser where id=n.id;
   end if;
  else update public.tournament_bracket_nodes set team_a=a,team_b=b,winner=null,loser=null,settled=false,bye=false where id=n.id;end if;
 end loop;
end $$;

create or replace function private.tournament_ineligible(p_fixture uuid) returns text language plpgsql stable set search_path='' as $$
declare f public.tournament_fixtures;t public.tournaments;last_finish timestamptz;
begin
 select * into f from public.tournament_fixtures where id=p_fixture;if not found then return 'not_found';end if;
 if f.status<>'scheduled' then return 'state';end if;
 select * into t from public.tournaments where id=f.tournament_id;
 if not private.t4_entry_eligible(f.tournament_id,f.team_a,f.stage) or not private.t4_entry_eligible(f.tournament_id,f.team_b,f.stage) then return 'withdrawn';end if;
 if f.needs_review or (f.stage<>'pool' and (t.qualification_pending or not exists(select 1 from public.tournament_bracket_nodes n where n.fixture_id=f.id and n.team_a=f.team_a and n.team_b=f.team_b and not n.bye))) then return 'review';end if;
 if exists(select 1 from public.tournament_exceptions e where e.tournament_id=f.tournament_id and e.team_id in (f.team_a,f.team_b) and e.kind='withdrawal' and e.stage=case when f.stage='pool' then 'pool' else 'knockout' end) then return 'withdrawn';end if;
 if exists(select 1 from public.tournament_teams where id in (f.team_a,f.team_b) and arrived_at is null) then return 'arrival';end if;
 if exists(select 1 from public.tournament_team_reservations where team_id in (f.team_a,f.team_b)) then return 'busy';end if;
 select max(finished_at) into last_finish from public.tournament_fixtures where tournament_id=f.tournament_id and status='finished' and (administrative_kind is null or started_at is not null) and (team_a in (f.team_a,f.team_b) or team_b in (f.team_a,f.team_b));
 if last_finish+make_interval(secs=>t.minimum_rest_seconds)>statement_timestamp() then return 'rest';end if;return null;
end $$;

create or replace function public.admin_tournament_desk(p_id uuid,p_revision integer,p_kind text,p_args jsonb) returns void language plpgsql security definer set search_path='' as $$
declare t public.tournaments;
begin
 perform private.assert_platform_admin();select * into t from public.tournaments where id=p_id for update;
 if p_kind='settings' and t.advancement_rules is not null and exists(select 1 from public.tournament_fixtures where tournament_id=p_id and status='finished') and (
  (p_args->>'points')::integer is distinct from t.points_to_win or (p_args->>'margin')::integer is distinct from t.winning_margin or (p_args->>'needed')::integer is distinct from t.games_to_win
  or p_args->>'format' is distinct from t.scoring_format or (p_args->>'confirmed')::boolean is distinct from t.rules_confirmed) then raise exception 'scoring_review_required';end if;
 perform private.admin_tournament_desk_t3(p_id,p_revision,p_kind,p_args);
end $$;

create or replace function public.tournament_desk_state(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb;ko jsonb;admin boolean;
begin
 s:=private.tournament_desk_state_t3(p_id);admin:=(s->>'admin')::boolean;
 select coalesce(jsonb_agg(to_jsonb(f)||jsonb_build_object('name_a',a.name,'name_b',b.name,'pool_number',null,'ineligible',case when admin then private.tournament_ineligible(f.id) else null end) order by f.round_number,f.id),'[]') into ko
 from public.tournament_fixtures f join public.tournament_teams a on a.id=f.team_a join public.tournament_teams b on b.id=f.team_b where f.tournament_id=p_id and f.stage<>'pool' and (admin or exists(select 1 from public.tournament_scorers x where x.tournament_id=p_id and x.court_number=f.court_number and x.user_id=auth.uid()));
 return s||jsonb_build_object('fixtures',(s->'fixtures')||ko,'advancement_confirmed',(select bracket_slots is not null from public.tournaments where id=p_id));
end $$;

create or replace function public.tournament_score(p_match uuid,p_revision integer,p_request uuid,p_kind text,p_args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.tournament_fixtures;r jsonb;result jsonb;repeated boolean;
begin
 select t.id into f.tournament_id from public.tournaments t join public.tournament_fixtures x on x.tournament_id=t.id where x.id=p_match for update of t;
 select * into f from public.tournament_fixtures where id=p_match;
 if not found then raise exception 'tournament_not_found';end if;
 perform private.assert_tournament_scorer(f.tournament_id,f.court_number);
 repeated:=exists(select 1 from public.tournament_score_actions where request_id=p_request);
 if p_kind='correct' and not repeated and exists(select 1 from public.tournaments where id=f.tournament_id and bracket_slots is not null) then raise exception 'qualification_preview_required';end if;
 if p_kind='start' and (f.needs_review or f.administrative_kind is not null) then raise exception 'match_needs_review';end if;
 repeated:=exists(select 1 from public.tournament_score_actions where request_id=p_request);
 result:=private.tournament_score_t3(p_match,p_revision,p_request,p_kind,p_args);
 if p_kind='start' and not repeated then
  select advancement_rules->'stages'->f.stage into r from public.tournaments where id=f.tournament_id;
  if r is not null then
   update public.tournament_fixtures set scoring_rules=r where id=f.id returning to_jsonb(tournament_fixtures.*) into result;
   update public.tournament_score_actions set after_value=result where request_id=p_request;
  end if;
 end if;
 if not repeated and p_kind in ('finalize','correct') and not exists(select 1 from public.tournaments where id=f.tournament_id and qualification_pending) then perform private.t4_propagate(f.tournament_id);end if;
 return result;
end $$;

create or replace function private.t4_awarded(f public.tournament_fixtures,p_loser uuid,p_kind text) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;g jsonb;outcomes jsonb:='[]';w integer;won integer:=0;points integer;margin integer;needed integer;a integer;b integer;
begin
 r:=f.scoring_rules;if r is null then select coalesce(advancement_rules->'stages'->f.stage,jsonb_build_object('points',points_to_win,'margin',winning_margin,'games',games_to_win)) into r from public.tournaments where id=f.tournament_id;end if;
 points:=(r->>'points')::integer;margin:=(r->>'margin')::integer;needed:=(r->>'games')::integer;
 if points is null or margin is null or needed is null then raise exception 'rules_required';end if;
 if p_kind='retirement' then
  for g in select value from jsonb_array_elements(f.games) loop
   a:=(g->>'a')::integer;b:=(g->>'b')::integer;w:=private.tournament_game_winner(a,b,points,margin);
   if w=0 then if f.team_a=p_loser then b:=greatest(points,a+margin);else a:=greatest(points,b+margin);end if;end if;
   outcomes:=outcomes||jsonb_build_array(jsonb_build_object('a',a,'b',b));
   if (f.team_a=p_loser and b>a) or (f.team_b=p_loser and a>b) then won:=won+1;end if;
  end loop;
 end if;
 while won<needed loop outcomes:=outcomes||jsonb_build_array(jsonb_build_object('a',case when p_kind='withdrawal' or f.team_a=p_loser then 0 else points end,'b',case when p_kind='withdrawal' or f.team_b=p_loser then 0 else points end));won:=won+1;end loop;
 return outcomes;
end $$;

create or replace function private.t4_apply(p_id uuid,p_kind text,p_args jsonb,p_preview boolean) returns void language plpgsql set search_path='' as $$
declare t public.tournaments;p public.tournament_pools;f public.tournament_fixtures;r jsonb;q jsonb;s jsonb;row jsonb;team uuid;target uuid;ids jsonb;slots jsonb;
 size integer;rounds integer:=0;rn integer;pos integer;count_nodes integer;node uuid;left_node uuid;right_node uuid;src_a jsonb;src_b jsonb;stage text;director text;exception_stage text;
begin
 select * into t from public.tournaments where id=p_id;
 if char_length(btrim(coalesce(p_args->>'reason',''))) not between 1 and 500 then raise exception 'reason_required';end if;
 director:=nullif(btrim(p_args->>'director'),'');
 if p_kind='rules' then
  r:=p_args->'rules';perform private.t4_validate_rules(r);
  if t.bracket_slots is not null and (r->'third_place' is distinct from t.advancement_rules->'third_place' or r->'pairing' is distinct from t.advancement_rules->'pairing') then raise exception 'bracket_shape_locked';end if;update public.tournaments set advancement_rules=r where id=p_id;
 elsif p_kind in ('order','replace') then
  select * into p from public.tournament_pools where tournament_id=p_id and pool_number=(p_args->>'pool')::integer;
  if not found then raise exception 'invalid_pool';end if;
  s:=private.t4_pool(p_id,p.id,coalesce(t.advancement_rules,private.t4_default_rules()));ids:=p_args->'teams';
  if not (s->>'complete')::boolean or jsonb_typeof(ids) is distinct from 'array' or (select count(distinct x) from jsonb_array_elements_text(ids)x)<>jsonb_array_length(ids)
   or exists(select 1 from jsonb_array_elements_text(ids)x where not exists(select 1 from jsonb_array_elements(s->'rows')y where y->>'team'=x and y->>'eligible'='true')) then raise exception 'invalid_director_order';end if;
  if p_kind='order' then
   if jsonb_array_length(ids)<>(select count(*) from jsonb_array_elements(s->'rows')x where x->>'eligible'='true') then raise exception 'invalid_director_order';end if;
   insert into public.tournament_director_orders values(p_id,p.pool_number,ids,s->>'basis') on conflict(tournament_id,pool_number) do update set team_order=excluded.team_order,basis=excluded.basis;
  else
   if t.advancement_rules->>'replacement' is distinct from 'director' or jsonb_array_length(ids)<>t.qualifiers_per_pool then raise exception 'invalid_replacement';end if;
   update public.tournaments set qualification_overrides=jsonb_set(qualification_overrides,array[p.pool_number::text],jsonb_build_object('teams',ids,'basis',s->>'basis')) where id=p_id;
  end if;
 elsif p_kind='exception' then
  if t.advancement_rules is null then raise exception 'advancement_rules_required';end if;
  team:=(p_args->>'team')::uuid;target:=nullif(p_args->>'match','')::uuid;
  if not exists(select 1 from public.tournament_teams where id=team and tournament_id=p_id) or p_args->>'kind' is null or p_args->>'kind' not in ('withdrawal','retirement','forfeit') then raise exception 'invalid_exception';end if;
  exception_stage:=coalesce(p_args->>'stage','pool');
  if exception_stage='knockout' and t.bracket_slots is null then raise exception 'invalid_exception';end if;
  if exception_stage not in ('pool','knockout') then raise exception 'invalid_exception';end if;
  if p_args->>'kind'='withdrawal' then
   target:=null;
   if exists(select 1 from public.tournament_fixtures where tournament_id=p_id and team in(team_a,team_b) and status='playing' and (case when tournament_fixtures.stage='pool' then 'pool' else 'knockout' end)=exception_stage) then raise exception 'retirement_required';end if;
  else
   select * into f from public.tournament_fixtures where id=target and tournament_id=p_id and team in(team_a,team_b);
   if found then
    exception_stage:=case when f.stage='pool' then 'pool' else 'knockout' end;
    if p_args->>'kind'='retirement' and jsonb_array_length(f.games)>0 and f.scoring_rules is not null and private.tournament_result(f.games,f.scoring_rules,false)<>0 then raise exception 'invalid_exception';end if;
   end if;
   if not found or (p_args->>'kind'='retirement' and f.status='finished') then raise exception 'invalid_exception';end if;
  end if;
  insert into public.tournament_exceptions(tournament_id,team_id,fixture_id,kind,reason,actor,stage) values(p_id,team,target,p_args->>'kind',p_args->>'reason',auth.uid(),exception_stage);
  for f in select * from public.tournament_fixtures where tournament_id=p_id and team in(team_a,team_b) and (case when tournament_fixtures.stage='pool' then 'pool' else 'knockout' end)=exception_stage and
   (id=target or (status<>'finished' and (p_args->>'kind'='withdrawal' or (tournament_fixtures.stage='pool' and t.advancement_rules->>'exceptions'='exclude_entry')))) for update loop
   delete from public.tournament_team_reservations where fixture_id=f.id;
   update public.tournament_fixtures set administrative_kind=case when f.id=target then p_args->>'kind' else 'withdrawal' end,
    administrative_scores=private.t4_awarded(f,team,case when f.id=target then p_args->>'kind' else 'withdrawal' end),
    scoring_rules=coalesce(scoring_rules,t.advancement_rules->'stages'->f.stage,jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format)),
    status='finished',court_number=court_number,winner=case when f.team_a=team then f.team_b else f.team_a end,finished_at=coalesce(f.finished_at,clock_timestamp()),score_revision=score_revision+1 where id=f.id;
  end loop;
 elsif p_kind='bracket' then
  if t.bracket_slots is not null then raise exception 'bracket_already_confirmed';end if;
  q:=private.t4_qualifiers(p_id);count_nodes:=jsonb_array_length(q);size:=2;while size<count_nodes loop size:=size*2;end loop;
  slots:=p_args->'slots';
  if count_nodes not between 2 and 64 or jsonb_typeof(slots) is distinct from 'array' or jsonb_array_length(slots)<>size
   or (select count(*) from jsonb_array_elements(slots)x where x<>'null')<>count_nodes
   or (select count(distinct x) from jsonb_array_elements_text(slots)x where x is not null)<>count_nodes
   or exists(select 1 from jsonb_array_elements_text(slots)x where x is not null and not exists(select 1 from jsonb_array_elements(q)y where y->>'team'=x)) then raise exception 'invalid_bracket';end if;
  for pos in 0..size/2-1 loop
   if slots->(2*pos)='null' and slots->(2*pos+1)='null' then raise exception 'invalid_bracket';end if;
   if t.advancement_rules->>'pairing'='cross_pool' and (select count(distinct x->>'pool') from jsonb_array_elements(q)x)>1
    and (select x->>'pool' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos))=(select x->>'pool' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos+1)) then raise exception 'same_pool_pairing';end if;
  end loop;
  update public.tournaments set bracket_slots=slots,bracket_qualifiers=q where id=p_id;
  count_nodes:=size/2;rn:=1;
  while count_nodes>=1 loop
   stage:=case count_nodes when 1 then 'final' when 2 then 'semifinal' when 4 then 'quarterfinal' when 8 then 'round_16' when 16 then 'round_32' else 'round_64' end;
   for pos in 1..count_nodes loop
    if rn=1 then
     select case when slots->>(2*pos-2) is null then '{"bye":true}'::jsonb else jsonb_build_object('seed',x->'seed') end into src_a from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos-2);
     src_a:=coalesce(src_a,'{"bye":true}');
     select case when slots->>(2*pos-1) is null then '{"bye":true}'::jsonb else jsonb_build_object('seed',x->'seed') end into src_b from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos-1);
     src_b:=coalesce(src_b,'{"bye":true}');
    else
     select id into left_node from public.tournament_bracket_nodes where tournament_id=p_id and round_number=rn-1 and position=pos*2-1;
     select id into right_node from public.tournament_bracket_nodes where tournament_id=p_id and round_number=rn-1 and position=pos*2;
     src_a:=jsonb_build_object('node',left_node,'outcome','winner');src_b:=jsonb_build_object('node',right_node,'outcome','winner');
    end if;
    insert into public.tournament_bracket_nodes(tournament_id,round_number,position,stage,source_a,source_b) values(p_id,rn,pos,stage,src_a,src_b);
   end loop;
   if count_nodes=1 and rn>1 and (t.advancement_rules->>'third_place')::boolean then
    select id into left_node from public.tournament_bracket_nodes where tournament_id=p_id and round_number=rn-1 and position=1;
    select id into right_node from public.tournament_bracket_nodes where tournament_id=p_id and round_number=rn-1 and position=2;
    insert into public.tournament_bracket_nodes(tournament_id,round_number,position,stage,source_a,source_b) values(p_id,rn,2,'third_place',jsonb_build_object('node',left_node,'outcome','loser'),jsonb_build_object('node',right_node,'outcome','loser'));
   end if;
   rn:=rn+1;count_nodes:=count_nodes/2;
  end loop;
 elsif p_kind='correct' then
  select * into f from public.tournament_fixtures where id=(p_args->>'match')::uuid and tournament_id=p_id;
  if not found or f.administrative_kind is not null then raise exception 'invalid_correction';end if;
  perform private.tournament_score_t3(f.id,(p_args->>'score_revision')::integer,(p_args->>'score_request')::uuid,'correct',jsonb_build_object('games',p_args->'games','reason',p_args->>'reason'));
 elsif p_kind='review_matches' then
  if t.qualification_pending then raise exception 'pool_unsettled';end if;
  update public.tournament_fixtures set needs_review=false where tournament_id=p_id and started_at is null and (tournament_fixtures.stage='pool' or exists(select 1 from public.tournament_bracket_nodes n where n.fixture_id=tournament_fixtures.id and n.team_a=tournament_fixtures.team_a and n.team_b=tournament_fixtures.team_b and not n.bye));
 else raise exception 'invalid_advancement_action';end if;
 perform private.t4_propagate(p_id,p_preview,director);
 update public.tournaments set revision=revision+1,updated_at=clock_timestamp() where id=p_id;
end $$;

create or replace function public.admin_preview_tournament_advancement(p_id uuid,p_kind text,p_args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare before_value jsonb;after_value jsonb;token text;
begin
 perform private.assert_platform_admin();perform 1 from public.tournaments where id=p_id and status='drawn' for update;if not found then raise exception 'tournament_not_drawn';end if;
 before_value:=private.t4_model(p_id);token:=md5(private.t4_token(p_id)||p_kind||p_args::text);
 begin
  perform private.t4_apply(p_id,p_kind,p_args,true);after_value:=private.t4_model(p_id);
  raise exception using errcode='P4001',message='preview_rollback';
 exception when sqlstate 'P4001' then null;end;
 return jsonb_build_object('before',before_value,'after',after_value,'token',token);
end $$;

create or replace function public.admin_confirm_tournament_advancement(p_id uuid,p_expected text,p_request uuid,p_kind text,p_args jsonb,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.tournament_advancement_actions;payload jsonb:=jsonb_build_object('expected',p_expected,'kind',p_kind,'args',p_args);before_value jsonb;after_value jsonb;
begin
 perform private.assert_platform_admin();perform 1 from public.tournaments where id=p_id and status='drawn' for update;if not found then raise exception 'tournament_not_drawn';end if;
 if p_request is null or p_confirm is distinct from true then raise exception 'explicit_confirmation_required';end if;
 select * into prior from public.tournament_advancement_actions where request_id=p_request;
 if found then if prior.tournament_id=p_id and prior.actor=auth.uid() and prior.payload=payload then return prior.after_value;else raise exception 'advancement_request_conflict';end if;end if;
 if p_expected is distinct from md5(private.t4_token(p_id)||p_kind||p_args::text) then raise exception 'advancement_stale';end if;
 before_value:=private.t4_model(p_id);perform private.t4_apply(p_id,p_kind,p_args,false);after_value:=private.t4_model(p_id);
 insert into public.tournament_advancement_actions values(p_request,p_id,auth.uid(),payload,before_value,after_value,clock_timestamp());return after_value;
end $$;

create or replace function private.t4_entry_eligible(p_id uuid,p_team uuid,p_stage text) returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from public.tournament_exceptions e join public.tournaments t on t.id=e.tournament_id where e.tournament_id=p_id and e.team_id=p_team and (
  (e.kind='withdrawal' and e.stage=case when p_stage='pool' then 'pool' else 'knockout' end)
  or (e.stage='pool' and p_stage<>'pool' and (e.kind='withdrawal' or t.advancement_rules->>'exceptions'='exclude_entry'))));
$$;

create or replace function private.tournament_score_t3(p_match uuid,p_revision integer,p_request uuid,p_kind text,p_args jsonb)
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
  rules:=coalesce(t.advancement_rules->'stages'->f.stage,jsonb_build_object('points',t.points_to_win,'margin',t.winning_margin,'games',t.games_to_win,'format',t.scoring_format));
  if rules->>'points' is null or rules->>'margin' is null or rules->>'games' is null or rules->>'format' is null or (t.advancement_rules->'stages'->f.stage is null and not t.rules_confirmed) then raise exception 'rules_required';end if;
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

create or replace function public.admin_confirm_tournament_draw(p_id uuid, p_revision integer, p_request_id uuid,
  p_qualifiers integer, p_pools jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v public.tournaments; v_count integer; v_pool_count integer; v_pool jsonb;
  v_ids uuid[]; v_all uuid[] := '{}'; v_pool_id uuid; v_number integer := 0;
  v_payload jsonb := jsonb_build_object('pools',p_pools,'qualifiers',p_qualifiers);
  v_fixture_count integer;
begin
  perform private.assert_platform_admin();
  select * into v from public.tournaments where id = p_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if v.status <> 'draft' then
    if v.draw_request_id = p_request_id then
      if v.draw_source_revision = p_revision and v.draw_payload = v_payload then
        return (select count(*)::integer from public.tournament_fixtures where tournament_id = p_id and stage='pool');
      end if;
      raise exception 'tournament_draw_conflict';
    end if;
    raise exception 'tournament_not_draft';
  end if;
  if p_revision is null or v.revision <> p_revision then raise exception 'tournament_stale'; end if;
  if p_request_id is null or p_qualifiers is null or p_qualifiers < 1
    or p_pools is null or jsonb_typeof(p_pools) <> 'array' then raise exception 'invalid_tournament_draw'; end if;
  select count(*)::integer into v_count from public.tournament_teams where tournament_id = p_id;
  v_pool_count := jsonb_array_length(p_pools);
  if v_count not between 4 and 64 or v_pool_count not between 1 and v_count/2 then
    raise exception 'invalid_tournament_draw';
  end if;
  -- Validate the entire preview before inserting anything. Ownership and coverage are checked again below.
  for v_pool in select value from jsonb_array_elements(p_pools) loop
    if jsonb_typeof(v_pool) <> 'array' then raise exception 'invalid_tournament_draw'; end if;
    if jsonb_array_length(v_pool) < v_count/v_pool_count
      or jsonb_array_length(v_pool) > (v_count+v_pool_count-1)/v_pool_count
      or jsonb_array_length(v_pool) < p_qualifiers then raise exception 'invalid_tournament_draw'; end if;
    if exists(select 1 from jsonb_array_elements(v_pool) x where jsonb_typeof(x) <> 'string') then
      raise exception 'invalid_tournament_draw'; end if;
    begin
      select array_agg(value::uuid order by ord) into v_ids
        from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    exception when invalid_text_representation then raise exception 'invalid_tournament_draw'; end;
    v_all := v_all || v_ids;
  end loop;
  if cardinality(v_all) <> v_count or (select count(distinct x) from unnest(v_all) x) <> v_count
    or exists(select 1 from unnest(v_all) x where not exists(
      select 1 from public.tournament_teams t where t.id = x and t.tournament_id = p_id)) then
    raise exception 'invalid_tournament_draw';
  end if;
  for v_pool in select value from jsonb_array_elements(p_pools) loop
    v_number := v_number + 1;
    insert into public.tournament_pools(tournament_id,pool_number) values(p_id,v_number) returning id into v_pool_id;
    insert into public.tournament_pool_teams(tournament_id,pool_id,team_id,slot)
      select p_id,v_pool_id,value::uuid,ord::integer from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    select array_agg(value::uuid order by ord) into v_ids from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    insert into public.tournament_fixtures(tournament_id,pool_id,round_number,team_a,team_b)
      select p_id,v_pool_id,r.round_number,r.team_a,r.team_b from private.tournament_round_robin(v_ids) r;
  end loop;
  update public.tournaments set status = 'drawn', pool_count = v_pool_count, qualifiers_per_pool = p_qualifiers,
    draw_request_id = p_request_id, draw_source_revision = p_revision, draw_payload = v_payload,
    revision = revision + 1, updated_at = now() where id = p_id;
  select count(*)::integer into v_fixture_count from public.tournament_fixtures where tournament_id = p_id and stage='pool';
  return v_fixture_count;
end;
$$;

revoke all on function private.t4_default_rules(),private.t4_validate_rules(jsonb),private.t4_pool(uuid,uuid,jsonb),private.t4_qualifiers(uuid),private.t4_token(uuid),private.t4_model(uuid),private.t4_propagate(uuid,boolean,text),private.t4_awarded(public.tournament_fixtures,uuid,text),private.t4_apply(uuid,text,jsonb,boolean),private.t4_entry_eligible(uuid,uuid,text),private.tournament_ineligible(uuid),private.tournament_score_t3(uuid,integer,uuid,text,jsonb),private.admin_tournament_desk_t3(uuid,integer,text,jsonb),private.tournament_desk_state_t3(uuid) from public,anon,authenticated;
revoke all on function public.admin_tournament_advancement(uuid),public.admin_preview_tournament_advancement(uuid,text,jsonb),public.admin_confirm_tournament_advancement(uuid,text,uuid,text,jsonb,boolean),public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_desk_state(uuid),public.tournament_score(uuid,integer,uuid,text,jsonb),public.admin_confirm_tournament_draw(uuid,integer,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.admin_tournament_advancement(uuid),public.admin_preview_tournament_advancement(uuid,text,jsonb),public.admin_confirm_tournament_advancement(uuid,text,uuid,text,jsonb,boolean),public.admin_tournament_desk(uuid,integer,text,jsonb),public.tournament_desk_state(uuid),public.tournament_score(uuid,integer,uuid,text,jsonb),public.admin_confirm_tournament_draw(uuid,integer,uuid,integer,jsonb) to authenticated;
commit;
