-- T8 batch 2 (draft D47): game difference, and head-to-head for two tied teams only.
-- New tiebreaker keys, usable in any order with T4's five:
--   game_difference    games won minus games lost in the counted pool matches
--   head_to_head_pair  head-to-head, only when exactly two eligible teams share the win total
-- T4's own head_to_head (the whole tied group, never restarted) is unchanged, as is the preset.
-- Standings rows gain games_won, games_lost and game_difference.
begin;

-- Two new tiebreaker keys, up to 7 in all (body of 20261212120000).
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
 if jsonb_array_length(r->'tiebreakers')>7 or exists(select 1 from jsonb_array_elements_text(r->'tiebreakers') x where x not in ('head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored','game_difference','head_to_head_pair'))
 or (select count(distinct x) from jsonb_array_elements_text(r->'tiebreakers')x)<>jsonb_array_length(r->'tiebreakers') then raise exception 'invalid_advancement_rules'; end if;
 for s in select value from jsonb_each(r->'stages') loop
  if not private.t8_valid_scoring(s) then raise exception 'invalid_advancement_rules'; end if;
 end loop;
 if exists(select 1 from jsonb_object_keys(r->'stages')k where k not in ('pool','round_64','round_32','round_16','quarterfinal','semifinal','final','third_place')) then raise exception 'invalid_advancement_rules'; end if;
end $$;

-- Standings: games won/lost and the two criteria (body of 20261208120000 plus T8).
create or replace function private.t4_pool(p_id uuid,p_pool uuid,p_rules jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
#variable_conflict use_variable
declare rows jsonb:='[]';matches jsonb; t record; m jsonb; row jsonb; group_ids jsonb; metrics jsonb; criterion text; metric integer; ref_wins integer;
 played integer;wins integer;pf integer;pa integer;excluded boolean; opponent uuid; tie_wins integer; sorted jsonb; prev_vector jsonb;prev_win integer;
 pos integer:=0;rank integer:=0;unresolved boolean;dir jsonb;basis text;result jsonb:='[]';gw integer;gl integer;
begin
 select coalesce(jsonb_agg(to_jsonb(f) order by f.id),'[]') into matches from public.tournament_fixtures f where f.pool_id=p_pool;
 basis:=md5(matches::text||p_rules::text||coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at,e.id)::text from public.tournament_exceptions e join public.tournament_pool_teams pt on pt.team_id=e.team_id where pt.pool_id=p_pool and e.stage='pool'),'[]'));
 select d.team_order into dir from public.tournament_director_orders d join public.tournament_pools p on p.pool_number=d.pool_number and p.tournament_id=d.tournament_id
 where p.id=p_pool and d.basis=basis;
 for t in select r.id,r.name from public.tournament_teams r join public.tournament_pool_teams pt on pt.team_id=r.id where pt.pool_id=p_pool order by r.id loop
  excluded:=exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id=t.id and
   (e.kind='withdrawal' or p_rules->>'exceptions'='exclude_entry'));
  played:=0;wins:=0;pf:=0;pa:=0;gw:=0;gl:=0;
  for m in select value from jsonb_array_elements(matches) where value->>'status'='finished' and t.id::text in (value->>'team_a',value->>'team_b') loop
   if p_rules->>'exceptions'='exclude_entry' and exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id::text in (m->>'team_a',m->>'team_b')) then continue;end if;
   played:=played+1;if m->>'winner'=t.id::text then wins:=wins+1;end if;
   select coalesce(sum((g->>case when m->>'team_a'=t.id::text then 'a' else 'b' end)::integer),0),coalesce(sum((g->>case when m->>'team_a'=t.id::text then 'b' else 'a' end)::integer),0)
    into metric,tie_wins from jsonb_array_elements(case when m->>'administrative_kind' is not null then coalesce(m->'administrative_scores','[]') else m->'games' end)g;
   pf:=pf+metric;pa:=pa+tie_wins;
   -- T8: games won and lost, from the same played or administrative scores as the points.
   select gw+count(*) filter(where (g->>case when m->>'team_a'=t.id::text then 'a' else 'b' end)::integer>(g->>case when m->>'team_a'=t.id::text then 'b' else 'a' end)::integer),
    gl+count(*) filter(where (g->>case when m->>'team_a'=t.id::text then 'a' else 'b' end)::integer<(g->>case when m->>'team_a'=t.id::text then 'b' else 'a' end)::integer)
    into gw,gl from jsonb_array_elements(case when m->>'administrative_kind' is not null then coalesce(m->'administrative_scores','[]') else m->'games' end)g;
  end loop;
  rows:=rows||jsonb_build_array(jsonb_build_object('team',t.id,'name',t.name,'played',played,'wins',wins,'losses',played-wins,'scored',pf,'conceded',pa,'difference',pf-pa,'games_won',gw,'games_lost',gl,'game_difference',gw-gl,'eligible',not excluded));
 end loop;
 for row in select value from jsonb_array_elements(rows) loop
  tie_wins:=(row->>'wins')::integer;
  select coalesce(jsonb_agg(x->>'team'),'[]') into group_ids from jsonb_array_elements(rows)x where (x->>'wins')::integer=tie_wins and x->>'eligible'='true';
  metrics:='[]';
  -- Keep the original tied group throughout the sequence; do not restart head-to-head on a subset.
  for criterion in select value from jsonb_array_elements_text(p_rules->'tiebreakers') loop
   metric:=0;
   if criterion='point_difference' then metric:=(row->>'difference')::integer;
   elsif criterion='game_difference' then metric:=(row->>'game_difference')::integer;
   -- Two tied teams only: with three or more on the same wins it separates no one (0 for all).
   elsif criterion='head_to_head_pair' and jsonb_array_length(group_ids)<>2 then metric:=0;
   elsif criterion='points_scored' then metric:=(row->>'scored')::integer;
   else
    select min((x->>'wins')::integer) into ref_wins from jsonb_array_elements(rows)x where x->>'eligible'='true' and (x->>'wins')::integer>tie_wins;
    if ref_wins is null then select max((x->>'wins')::integer) into ref_wins from jsonb_array_elements(rows)x where x->>'eligible'='true' and (x->>'wins')::integer<tie_wins;end if;
    for m in select value from jsonb_array_elements(matches) where value->>'status'='finished' and row->>'team' in (value->>'team_a',value->>'team_b') loop
     if p_rules->>'exceptions'='exclude_entry' and exists(select 1 from public.tournament_exceptions e where e.tournament_id=p_id and e.stage='pool' and e.team_id::text in (m->>'team_a',m->>'team_b')) then continue;end if;
     opponent:=case when m->>'team_a'=row->>'team' then (m->>'team_b')::uuid else (m->>'team_a')::uuid end;
     if criterion in ('head_to_head','head_to_head_pair','tied_point_difference') and not group_ids ? opponent::text then continue;end if;
     if criterion='next_highest_difference' and not exists(select 1 from jsonb_array_elements(rows)x where x->>'team'=opponent::text and (x->>'wins')::integer=ref_wins and x->>'eligible'='true') then continue;end if;
     if criterion in ('head_to_head','head_to_head_pair') then if m->>'winner'=row->>'team' then metric:=metric+1;end if;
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

-- Public standings carry the games columns and the tiebreak order (body of 20261209120000 plus T8).
create or replace function private.t5_derived(p_id uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare v_model jsonb;v_pools jsonb;v_nodes jsonb;v_qualifiers jsonb;
begin
 v_model:=private.t4_model(p_id);
 select coalesce(jsonb_agg(jsonb_build_object('number',(p->>'number')::integer,'complete',(p->>'complete')::boolean,'rows',
  (select coalesce(jsonb_agg(jsonb_build_object('team',private.t5_ref(r->>'team'),'rank',(r->>'rank')::integer,
   'played',(r->>'played')::integer,'wins',(r->>'wins')::integer,'losses',(r->>'losses')::integer,'scored',(r->>'scored')::integer,
   'conceded',(r->>'conceded')::integer,'difference',(r->>'difference')::integer,
   'games_won',(r->>'games_won')::integer,'games_lost',(r->>'games_lost')::integer,'game_difference',(r->>'game_difference')::integer,'eligible',(r->>'eligible')::boolean,
   'unresolved',(r->>'unresolved')::boolean) order by ord),'[]') from jsonb_array_elements(p->'rows') with ordinality x(r,ord))) order by (p->>'number')::integer),'[]') into v_pools from jsonb_array_elements(v_model->'pools')p;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(n->>'id'),'round',(n->>'round_number')::integer,'position',(n->>'position')::integer,
  'stage',n->>'stage','a',private.t5_ref(n->>'team_a'),'b',private.t5_ref(n->>'team_b'),'winner',private.t5_ref(n->>'winner'),
  'match',private.t5_ref(n->>'fixture_id'),'bye',(n->>'bye')::boolean,'settled',(n->>'settled')::boolean,
  'source_a',private.t5_source(n->'source_a'),'source_b',private.t5_source(n->'source_b'),
  'director_reviewed',coalesce(n->'director_override'->>'pending'='false',false))
  order by (n->>'round_number')::integer,(n->>'position')::integer),'[]') into v_nodes from jsonb_array_elements(v_model->'nodes')n;
 select coalesce(jsonb_agg(jsonb_build_object('team',private.t5_ref(q->>'team'),'pool',(q->>'pool')::integer,'position',(q->>'position')::integer,'seed',(q->>'seed')::integer) order by (q->>'seed')::integer),'[]') into v_qualifiers from jsonb_array_elements(v_model->'qualifiers')q;
 return jsonb_build_object('standings',v_pools,'qualifiers',v_qualifiers,'bracket',v_nodes,'champion',private.t5_ref(v_model->>'champion'),
  'rules_confirmed',(v_model->>'rules_confirmed')::boolean,
  -- T8: which columns the boards show (game difference only when the event ranks by it).
  'tiebreakers',coalesce(v_model->'rules'->'tiebreakers','[]'),'qualification_pending',(v_model->>'qualification_pending')::boolean,
  'qualification_state',case v_model->>'qualification_issue' when 'advancement_rules_required' then 'rules_pending' when 'pool_unsettled' then 'unsettled'
    when 'replacement_required' then 'director_review' when 'insufficient_qualifiers' then 'insufficient'
    else case when v_model->>'qualification_issue' is null then 'ready' else 'director_review' end end,
  'outcomes',coalesce((select jsonb_agg(jsonb_build_object('team',private.t5_ref(e.team_id::text),'match',private.t5_ref(e.fixture_id::text),'kind',e.kind,'stage',e.stage) order by e.created_at,e.id) from public.tournament_exceptions e where e.tournament_id=p_id),'[]'),
  'director_reviewed',coalesce(v_model->'qualification_resolution'->>'pending'='false',false) or exists(select 1 from public.tournament_director_orders o where o.tournament_id=p_id));
end $$;

revoke all on function private.t4_validate_rules(jsonb),private.t4_pool(uuid,uuid,jsonb),private.t5_derived(uuid) from public,anon,authenticated;

-- Standings are computed on read and the derived snapshot is cached: rebuild both for published drawn events.
update public.tournament_publications p set dirty=true,derived_dirty=true from public.tournaments t where t.id=p.tournament_id and p.enabled and t.status='drawn';
do $$declare v_id uuid;begin
 for v_id in select p.tournament_id from public.tournament_publications p join public.tournaments t on t.id=p.tournament_id where p.enabled and t.status='drawn' loop
  perform private.t5_refresh(v_id);
 end loop;
end $$;
commit;
