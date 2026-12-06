-- T8 batch 3 (draft D47): knockout pairing options.
-- New optional advancement_rules keys (absent = T4 behaviour):
--   avoid_same_pool      boolean  first knockout round: never two teams from the same pool.
--                                 Absent: true for pairing "cross_pool", false for "manual" (as T4 checks today).
--   different_positions  boolean  first knockout round: never two teams with the same pool finish
--                                 (with 2 per pool: every pool winner meets a runner-up).
--   knockout_draw        "fixed" (T4: the bracket path) | "each_round" (the desk enters each later round's
--                                 pairings after the round before it is decided: a physical draw or one the app makes)
-- With each_round, nodes of a later round (except the final) start with {"draw":true} sources; the round_draw
-- action points them at the previous round's matches. The final (its two semifinal winners) and third place
-- (the two semifinal losers) are fixed, as in T4.
begin;

-- The knockout options (body of 20261213120000, which keeps batch 1's t8_valid_scoring and batch 2's 7 tiebreakers, plus the batch 3 keys).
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
 -- T8 knockout options.
 if (r ? 'avoid_same_pool' and jsonb_typeof(r->'avoid_same_pool') is distinct from 'boolean')
  or (r ? 'different_positions' and jsonb_typeof(r->'different_positions') is distinct from 'boolean')
  or (r ? 'knockout_draw' and coalesce(r->>'knockout_draw','') not in ('fixed','each_round')) then raise exception 'invalid_advancement_rules'; end if;
 if exists(select 1 from jsonb_object_keys(r->'stages')k where k not in ('pool','round_64','round_32','round_16','quarterfinal','semifinal','final','third_place')) then raise exception 'invalid_advancement_rules'; end if;
end $$;

-- Bracket options and the round_draw action (body of 20261208120000, its only definition, plus T8).
create or replace function private.t4_apply(p_id uuid,p_kind text,p_args jsonb,p_preview boolean) returns void language plpgsql set search_path='' as $$
declare t public.tournaments;p public.tournament_pools;f public.tournament_fixtures;r jsonb;q jsonb;s jsonb;row jsonb;team uuid;target uuid;ids jsonb;slots jsonb;
 size integer;rounds integer:=0;rn integer;pos integer;count_nodes integer;node uuid;left_node uuid;right_node uuid;src_a jsonb;src_b jsonb;stage text;director text;exception_stage text;
begin
 select * into t from public.tournaments where id=p_id;
 if char_length(btrim(coalesce(p_args->>'reason',''))) not between 1 and 500 then raise exception 'reason_required';end if;
 director:=nullif(btrim(p_args->>'director'),'');
 if p_kind='rules' then
  r:=p_args->'rules';perform private.t4_validate_rules(r);
  if t.bracket_slots is not null and (r->'third_place' is distinct from t.advancement_rules->'third_place' or r->'pairing' is distinct from t.advancement_rules->'pairing'
   or r->'knockout_draw' is distinct from t.advancement_rules->'knockout_draw' or r->'avoid_same_pool' is distinct from t.advancement_rules->'avoid_same_pool'
   or r->'different_positions' is distinct from t.advancement_rules->'different_positions') then raise exception 'bracket_shape_locked';end if;update public.tournaments set advancement_rules=r where id=p_id;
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
   -- T8: an explicit option; without it, T4's rule (cross_pool checks, manual doesn't).
   if coalesce((t.advancement_rules->>'avoid_same_pool')::boolean,t.advancement_rules->>'pairing'='cross_pool') and (select count(distinct x->>'pool') from jsonb_array_elements(q)x)>1
    and (select x->>'pool' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos))=(select x->>'pool' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos+1)) then raise exception 'same_pool_pairing';end if;
   if coalesce((t.advancement_rules->>'different_positions')::boolean,false) and slots->(2*pos)<>'null' and slots->(2*pos+1)<>'null'
    and (select x->>'position' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos))=(select x->>'position' from jsonb_array_elements(q)x where x->>'team'=slots->>(2*pos+1)) then raise exception 'same_position_pairing';end if;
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
    elsif t.advancement_rules->>'knockout_draw'='each_round' and count_nodes>1 then
     -- T8: no fixed path; round_draw fills these after the round before is decided.
     src_a:='{"draw":true}';src_b:='{"draw":true}';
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
  -- A redraw moves teams in this round's unplayed matches, which T4's propagation marks needs_review (blocking Start).
  -- The draw is itself reviewed and audited, so its own pairings don't need a second review: clear the flag on this
  -- round's scheduled matches whose two teams are the drawn ones and both still eligible (T4 review_matches, one round).
  perform private.t4_propagate(p_id,p_preview,director);
  update public.tournament_fixtures x set needs_review=false from public.tournament_bracket_nodes n0
   where n0.tournament_id=p_id and n0.round_number=rn and n0.fixture_id=x.id and n0.stage<>'third_place' and not n0.bye
    and x.started_at is null and x.status='scheduled' and n0.team_a=x.team_a and n0.team_b=x.team_b
    and private.t4_entry_eligible(p_id,x.team_a,x.stage) and private.t4_entry_eligible(p_id,x.team_b,x.stage);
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

-- An undrawn side waits like an unfinished one (body of 20261208120000, its only definition, plus one branch).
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
   elsif src ? 'draw' then resolved:=false;v:=null;  -- T8: waiting for this round's draw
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

-- Public bracket: an undrawn side shows as "drawn after the round before" (body of 20261209120000, its only definition, plus one case).
create or replace function private.t5_source(p_source jsonb) returns jsonb language sql immutable set search_path='' as $$
 select case when p_source ? 'seed' then jsonb_build_object('seed',(p_source->>'seed')::integer)
 when p_source ? 'bye' then '{"bye":true}'::jsonb
 when p_source ? 'draw' then '{"draw":true}'::jsonb
 when p_source ? 'node' then jsonb_build_object('from',private.t5_ref(p_source->>'node'),'outcome',case when p_source->>'outcome'='loser' then 'loser' else 'winner' end)
 else '{}'::jsonb end;
$$;

revoke all on function private.t4_validate_rules(jsonb),private.t4_apply(uuid,text,jsonb,boolean),private.t4_propagate(uuid,boolean,text),private.t5_source(jsonb) from public,anon,authenticated;
-- No published board changes shape until an event uses each_round, so no rebuild is needed here.
commit;
