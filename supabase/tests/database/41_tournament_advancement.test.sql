begin;
select no_plan();
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4440000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-admin@example.com',false),
('d4440000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-org@example.com',false),
('d4440000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-scorer@example.com',false);
insert into private.platform_admins(email) values('t4-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4440000-0000-0000-0000-000000000010','T4 dummy organizer club','d4440000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4440000-0000-0000-0000-000000000010','d4440000-0000-0000-0000-000000000002','owner');
create function pg_temp.claims(n integer,anonymous boolean default false) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',jsonb_build_object('sub','d4440000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't4-admin@example.com' when 2 then 't4-org@example.com' else 't4-scorer@example.com' end,'role','authenticated','is_anonymous',anonymous)::text,true);end$$;
create function pg_temp.id() returns uuid language sql as $$select current_setting('t4.id')::uuid$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.setup(n integer,k integer,q integer,finish boolean default true) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare id uuid;pools jsonb;
begin
 id:=public.admin_create_tournament('T4 dummy',null,2);
 perform public.admin_import_tournament_teams(id,0,(select jsonb_agg(jsonb_build_object('name','Team '||lpad(i::text,2,'0'),'players',jsonb_build_array('Player '||i))) from generate_series(1,n)i));
 select jsonb_agg(ids order by bucket) into pools from(select bucket,jsonb_agg(x.id order by x.name)ids from(select r.id,r.name,ntile(k) over(order by r.name)bucket from public.tournament_teams r where r.tournament_id=id)x group by bucket)y;
 perform public.admin_confirm_tournament_draw(id,1,gen_random_uuid(),q,pools);
 perform public.admin_tournament_desk(id,2,'settings','{"courts":2,"rest":0,"points":3,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 if finish then update public.tournament_fixtures f set status='finished',court_number=1,games=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then '[{"a":3,"b":0}]'::jsonb else '[{"a":0,"b":3}]'::jsonb end,scoring_rules='{"points":3,"margin":1,"games":1,"format":"rally"}',winner=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then team_a else team_b end,started_at=clock_timestamp(),finished_at=clock_timestamp(),score_revision=1 where tournament_id=id;end if;
 perform set_config('t4.id',id::text,true);return id;
end $$;
create function pg_temp.rules() returns jsonb language sql as $$select private.t4_default_rules()$$;
create function pg_temp.action(k text,a jsonb default '{}') returns jsonb language plpgsql as $$declare p jsonb;args jsonb:=a||jsonb_build_object('reason','Dummy director review');begin p:=public.admin_preview_tournament_advancement(pg_temp.id(),k,args);return public.admin_confirm_tournament_advancement(pg_temp.id(),p->>'token',gen_random_uuid(),k,args,true);end$$;
create function pg_temp.slots() returns jsonb language plpgsql as $$declare q jsonb:=private.t4_qualifiers(pg_temp.id());n integer:=jsonb_array_length(q);size integer:=2;i integer:=0;result jsonb:='[]';begin while size<n loop size:=size*2;end loop;while i<size-n loop result:=result||jsonb_build_array(q->i->>'team',null);i:=i+1;end loop;while i<n loop result:=result||jsonb_build_array(q->i->>'team');i:=i+1;end loop;return result;end$$;
create function pg_temp.ko_finish(mid uuid,side text default 'a') returns jsonb language plpgsql as $$declare f public.tournament_fixtures;t public.tournaments;r jsonb;req uuid:=gen_random_uuid();begin
 select * into f from public.tournament_fixtures where id=mid;select * into t from public.tournaments where id=f.tournament_id;
 update public.tournament_teams set arrived_at=clock_timestamp() where id in(f.team_a,f.team_b);
 perform public.admin_tournament_desk(t.id,t.revision,'call',jsonb_build_object('match',mid,'court',1));select * into f from public.tournament_fixtures where id=mid;
 r:=public.tournament_score(mid,f.score_revision,gen_random_uuid(),'start','{}');
 for i in 1..(r->'scoring_rules'->>'points')::integer loop r:=public.tournament_score(mid,(r->>'score_revision')::integer,gen_random_uuid(),'point',jsonb_build_object('side',side,'delta',1));end loop;
 return public.tournament_score(mid,(r->>'score_revision')::integer,req,'finalize','{}');end $$;
select pg_temp.claims(1);
select ok((select bool_and(relrowsecurity) from pg_class where oid in('public.tournament_exceptions'::regclass,'public.tournament_director_orders'::regclass,'public.tournament_bracket_nodes'::regclass,'public.tournament_advancement_actions'::regclass)),'All T4 tables have RLS');
select ok(not has_table_privilege(role,t,'SELECT') and not has_table_privilege(role,t,'INSERT') and not has_table_privilege(role,t,'UPDATE') and not has_table_privilege(role,t,'DELETE'),role||' cannot bypass RPC on '||t)
from unnest(array['anon','authenticated'])role cross join unnest(array['public.tournament_exceptions','public.tournament_director_orders','public.tournament_bracket_nodes','public.tournament_advancement_actions'])t;
select ok(not has_function_privilege('authenticated',f,'EXECUTE'),'Private helper not callable: '||f) from unnest(array['private.tournament_score_t3(uuid,integer,uuid,text,jsonb)','private.admin_tournament_desk_t3(uuid,integer,text,jsonb)','private.tournament_desk_state_t3(uuid)','private.t4_qualifiers(uuid)','private.t4_apply(uuid,text,jsonb,boolean)'])f;
select pg_temp.setup(4,2,1);
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'assign','{"court":1,"email":"t4-scorer@example.com"}');
select pg_temp.claims(3);set local role authenticated;
select is(pg_temp.err($$select public.admin_tournament_advancement(pg_temp.id())$$),'not_admin','Assigned court scorer cannot read director standings or qualification');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id(),'rules','{}')$$),'not_admin','Court assignment does not grant advancement controls');
reset role;
select pg_temp.claims(2);set local role authenticated;
select is(pg_temp.err($$select public.admin_tournament_advancement(pg_temp.id())$$),'not_admin','Regular organizer cannot read standings');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id(),'rules','{}')$$),'not_admin','Organizer cannot preview');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id(),'x',gen_random_uuid(),'rules','{}',true)$$),'not_admin','Organizer cannot confirm');
reset role;select pg_temp.claims(1,true);set local role authenticated;
select is(pg_temp.err($$select public.admin_tournament_advancement(pg_temp.id())$$),'not_admin','Anonymous auth session denied');
reset role;set local role anon;
select ok(pg_temp.err($$select public.admin_tournament_advancement(pg_temp.id())$$) like 'permission denied%','Signed-out caller denied');
reset role;select pg_temp.claims(1);
select set_config('t4.token',private.t4_token(pg_temp.id()),true);
select public.admin_preview_tournament_advancement(pg_temp.id(),'rules',jsonb_build_object('rules',pg_temp.rules(),'reason','Preview only'));
select is(private.t4_token(pg_temp.id()),current_setting('t4.token'),'Preview rolls back every write');
select is((select advancement_rules is null from public.tournaments where id=pg_temp.id()),true,'Preview did not confirm rules');
select lives_ok($$select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()))$$,'Admin confirms rules after review');
select is(jsonb_array_length(private.t4_qualifiers(pg_temp.id())),2,'Saved T2 qualifier count supplies two finalists');
select lives_ok($$select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()))$$,'Two-team knockout confirms directly');
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id()),1,'Two-team field has only one final');
select is((select stage from public.tournament_bracket_nodes where tournament_id=pg_temp.id()),'final','Two-team node is a final');
select lives_ok($$select pg_temp.ko_finish((select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id()))$$,'Existing T3 calls and scoring finalize a knockout match');
select ok(public.admin_tournament_advancement(pg_temp.id())->>'champion' is not null,'Champion displayed after finalization');

-- Multi-team circular tie, then a current-basis audited director decision.
select pg_temp.setup(6,2,1);
do $$declare p uuid;ids uuid[];begin select id into p from public.tournament_pools where tournament_id=pg_temp.id() order by pool_number limit 1;select array_agg(team_id order by slot) into ids from public.tournament_pool_teams where pool_id=p;
 update public.tournament_fixtures f set games=case when f.team_a in(ids[1],ids[2]) and f.team_b in(ids[1],ids[2]) then case when f.team_a=ids[1] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end when f.team_a in(ids[2],ids[3]) and f.team_b in(ids[2],ids[3]) then case when f.team_a=ids[2] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end else case when f.team_a=ids[3] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end end,
 winner=case when f.team_a in(ids[1],ids[2]) and f.team_b in(ids[1],ids[2]) then ids[1] when f.team_a in(ids[2],ids[3]) and f.team_b in(ids[2],ids[3]) then ids[2] else ids[3] end where pool_id=p;end$$;
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select is(public.admin_tournament_advancement(pg_temp.id())->>'qualification_issue','pool_unsettled','Circular equal-score tie remains visibly unresolved');
select is((select count(*)::integer from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'unresolved'='true'),3,'All three tied entries require a ruling');
select lives_ok($$select pg_temp.action('order',jsonb_build_object('pool',1,'teams',(select jsonb_agg(x->>'team') from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x)))$$,'Audited director order resolves otherwise exact tie');
select is(public.admin_tournament_advancement(pg_temp.id())->>'qualification_issue',null,'Resolved tie permits qualification');
select ok(exists(select 1 from public.tournament_advancement_actions where tournament_id=pg_temp.id() and payload->>'kind'='order'),'Tie ruling is audited');

-- Sixteen qualifiers, plus exact duplicate confirmation and payload/revision protection.
select pg_temp.setup(32,8,2);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select set_config('t4.args',jsonb_build_object('slots',pg_temp.slots(),'reason','Reviewed 16-team bracket')::text,true);
select set_config('t4.preview',(public.admin_preview_tournament_advancement(pg_temp.id(),'bracket',current_setting('t4.args')::jsonb)->>'token'),true);
select set_config('t4.req',gen_random_uuid()::text,true);
select public.admin_confirm_tournament_advancement(pg_temp.id(),current_setting('t4.preview'),current_setting('t4.req')::uuid,'bracket',current_setting('t4.args')::jsonb,true);
select lives_ok($$select public.admin_confirm_tournament_advancement(pg_temp.id(),current_setting('t4.preview'),current_setting('t4.req')::uuid,'bracket',current_setting('t4.args')::jsonb,true)$$,'Exact confirmation retry is idempotent');
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id()),15,'16-team bracket has 15 nodes');
select is((select count(*)::integer from public.tournament_fixtures where tournament_id=pg_temp.id() and stage<>'pool'),8,'Only ready first-round contests become T3 fixtures');
select is((select public.admin_confirm_tournament_draw(t.id,t.draw_source_revision,t.draw_request_id,t.qualifiers_per_pool,t.draw_payload->'pools') from public.tournaments t where id=pg_temp.id()),48,'T2 exact draw retries still report only pool fixtures after knockout creation');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id(),current_setting('t4.preview'),gen_random_uuid(),'bracket',current_setting('t4.args')::jsonb,true)$$),'advancement_stale','Competing confirmation rejected without duplicate nodes');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id(),current_setting('t4.preview'),current_setting('t4.req')::uuid,'bracket',current_setting('t4.args')::jsonb||'{"reason":"Changed"}',true)$$),'advancement_request_conflict','Request reuse with changed payload rejected');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id(),'x',gen_random_uuid(),'bracket','{}',false)$$),'explicit_confirmation_required','Explicit confirmation required at database boundary');

-- Non-power-of-two field, optional third place, and stage scoring snapshot.
select pg_temp.setup(6,3,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"third_place":true,"stages":{"final":{"points":2,"margin":1,"games":1,"format":"rally"}}}'));
select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and bye),1,'Three-team field has one explicitly assigned bye');
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and bye and fixture_id is not null),0,'Bye has no played fixture or score');
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='third_place'),1,'Optional third-place node exists');
select pg_temp.ko_finish((select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal' and not bye));
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='final' and fixture_id is not null),1,'Semifinal winner advances to final');
update public.tournaments set rules_confirmed=false where id=pg_temp.id();
select pg_temp.ko_finish((select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='final'));
select is((select scoring_rules->>'points' from public.tournament_fixtures where tournament_id=pg_temp.id() and stage='final'),'2','Stage-specific scoring copied on start');
select ok(public.admin_tournament_advancement(pg_temp.id())->>'champion' is not null,'Bye field yields champion');


-- Pool withdrawal removes prior results under the preset, but retains actual scores.
select pg_temp.setup(8,2,2);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select set_config('t4.withdraw',public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->0->>'team',true);
select set_config('t4.played',(select jsonb_agg(jsonb_build_array(f.id,f.games) order by f.id)::text from public.tournament_fixtures f where f.tournament_id=pg_temp.id()),true);
select lives_ok($$select pg_temp.action('exception',jsonb_build_object('team',current_setting('t4.withdraw'),'kind','withdrawal','stage','pool'))$$,'Withdrawal preview and confirmation apply preset exclusion');
select ok(not exists(select 1 from jsonb_array_elements(private.t4_qualifiers(pg_temp.id()))x where x->>'team'=current_setting('t4.withdraw')),'Excluded entry cannot qualify; next eligible replaces it');
select is((select jsonb_agg(jsonb_build_array(f.id,f.games) order by f.id)::text from public.tournament_fixtures f where f.tournament_id=pg_temp.id()),current_setting('t4.played'),'Withdrawal preserves every played score');
select is((select (x->>'played')::integer from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'team'=current_setting('t4.withdraw')),0,'Preset excludes all affected entry results from standings');
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"exceptions":"retain_results","replacement":"director"}'));
select is(public.admin_tournament_advancement(pg_temp.id())->>'qualification_issue','replacement_required','Custom policy requires director replacement review');
select lives_ok($$select pg_temp.action('replace',jsonb_build_object('pool',1,'teams',(select jsonb_agg(x->>'team') from(select x from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'eligible'='true' order by (x->>'rank')::integer limit 2)a)))$$,'Director chooses eligible same-pool replacements');
select is(jsonb_array_length(private.t4_qualifiers(pg_temp.id())),4,'Director replacements preserve saved per-pool qualifier count');
select is(pg_temp.err($$select pg_temp.action('replace',jsonb_build_object('pool',1,'teams',jsonb_build_array(current_setting('t4.withdraw'),current_setting('t4.withdraw'))))$$),'invalid_director_order','Duplicate/ineligible replacement denied atomically');

-- Retiring from a game preserves the actual in-progress score and releases reservations.
select pg_temp.setup(4,1,2,false);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select set_config('t4.match',(select id::text from public.tournament_fixtures where tournament_id=pg_temp.id() order by id limit 1),true);
update public.tournament_fixtures set status='playing',court_number=1,started_at=clock_timestamp(),scoring_rules='{"points":3,"margin":1,"games":1,"format":"rally"}',games='[{"a":1,"b":1}]' where id=current_setting('t4.match')::uuid;
insert into public.tournament_team_reservations select team_a,id from public.tournament_fixtures where id=current_setting('t4.match')::uuid union all select team_b,id from public.tournament_fixtures where id=current_setting('t4.match')::uuid;
select set_config('t4.retire',(select team_a::text from public.tournament_fixtures where id=current_setting('t4.match')::uuid),true);
select is(pg_temp.err($$select pg_temp.action('exception',jsonb_build_object('team',current_setting('t4.retire'),'kind','withdrawal','stage','pool'))$$),'retirement_required','Cannot disguise active-match retirement as withdrawal');
select lives_ok($$select pg_temp.action('exception',jsonb_build_object('team',current_setting('t4.retire'),'match',current_setting('t4.match'),'kind','retirement'))$$,'Desk records retirement from current match');
select is((select games::text from public.tournament_fixtures where id=current_setting('t4.match')::uuid),'[{"a": 1, "b": 1}]','Actual played retirement points preserved');
select is((select administrative_scores::text from public.tournament_fixtures where id=current_setting('t4.match')::uuid),'[{"a": 1, "b": 3}]','Administrative retirement score stored separately');
select is((select count(*)::integer from public.tournament_team_reservations where fixture_id=current_setting('t4.match')::uuid),0,'Retirement releases both teams');
select ok(not exists(select 1 from public.tournament_fixtures where tournament_id=pg_temp.id() and current_setting('t4.retire')::uuid in(team_a,team_b) and status<>'finished'),'Preset settles affected remaining fixtures');
select ok(not exists(select 1 from public.tournament_fixtures where tournament_id=pg_temp.id() and administrative_kind is not null and started_at is null and court_number is not null),'Unplayed administrative results invent no court');

-- Corrections cancel/review unstarted calls; started contests require a director resolution.
select pg_temp.setup(4,2,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));
select set_config('t4.final',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='final'),true);
update public.tournament_teams set arrived_at=clock_timestamp() where tournament_id=pg_temp.id();
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t4.final'),'court',1));
select set_config('t4.poolmatch',(select id::text from public.tournament_fixtures where tournament_id=pg_temp.id() and stage='pool' order by id limit 1),true);
select set_config('t4.correct',jsonb_build_object('match',current_setting('t4.poolmatch'),'score_revision',(select score_revision from public.tournament_fixtures where id=current_setting('t4.poolmatch')::uuid),'score_request',gen_random_uuid(),'games',(select case when winner=team_a then '[{"a":0,"b":3}]'::jsonb else '[{"a":3,"b":0}]'::jsonb end from public.tournament_fixtures where id=current_setting('t4.poolmatch')::uuid))::text,true);
select lives_ok($$select pg_temp.action('correct',current_setting('t4.correct')::jsonb)$$,'Pool correction safely updates unstarted downstream participants');
select is((select status from public.tournament_fixtures where id=current_setting('t4.final')::uuid),'scheduled','Old call cancelled for review');
select is((select needs_review from public.tournament_fixtures where id=current_setting('t4.final')::uuid),true,'Changed downstream contest flagged for review');
select is((select count(*)::integer from public.tournament_team_reservations where fixture_id=current_setting('t4.final')::uuid),0,'Old call reservations released');
select is(pg_temp.err($$select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t4.final'),'court',1))$$),'match_ineligible','Cannot call changed participants until reviewed');
select pg_temp.action('review_matches');
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t4.final'),'court',1));
select public.tournament_score(current_setting('t4.final')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t4.final')::uuid),gen_random_uuid(),'start','{}');
select set_config('t4.participants',(select jsonb_build_array(team_a,team_b,games,scoring_rules)::text from public.tournament_fixtures where id=current_setting('t4.final')::uuid),true);
select set_config('t4.correct',jsonb_build_object('match',current_setting('t4.poolmatch'),'score_revision',(select score_revision from public.tournament_fixtures where id=current_setting('t4.poolmatch')::uuid),'score_request',gen_random_uuid(),'games',(select case when winner=team_a then '[{"a":0,"b":3}]'::jsonb else '[{"a":3,"b":0}]'::jsonb end from public.tournament_fixtures where id=current_setting('t4.poolmatch')::uuid))::text,true);
select is(pg_temp.err($$select pg_temp.action('correct',current_setting('t4.correct')::jsonb)$$),'director_resolution_required','After downstream start, correction requires explicit director resolution');
select is((select jsonb_build_array(team_a,team_b,games,scoring_rules)::text from public.tournament_fixtures where id=current_setting('t4.final')::uuid),current_setting('t4.participants'),'Blocked correction preserves played contest');
select lives_ok($$select pg_temp.action('correct',current_setting('t4.correct')::jsonb||'{"director":"Director retains the already-started final"}')$$,'Explicit director resolution retains played contest while correcting source result');
select is((select jsonb_build_array(team_a,team_b,games,scoring_rules)::text from public.tournament_fixtures where id=current_setting('t4.final')::uuid),current_setting('t4.participants'),'Director resolution never overwrites played participants or scoring snapshots');
select ok(exists(select 1 from public.tournament_advancement_actions where tournament_id=pg_temp.id() and payload->'args'->>'director' is not null),'Director resolution audited');
select is(public.admin_tournament_advancement(pg_temp.id())->'qualification_resolution'->>'pending','false','Qualification changes after play store an accepted director resolution');
select ok((public.admin_tournament_advancement(pg_temp.id())->'qualification_resolution'->'expected') is distinct from (public.admin_tournament_advancement(pg_temp.id())->'qualification_resolution'->'retained'),'Recomputed qualifiers remain distinct from the director-retained bracket snapshot');
select is(pg_temp.err($$select public.tournament_score(current_setting('t4.poolmatch')::uuid,1,gen_random_uuid(),'correct','{"games":[{"a":3,"b":0}],"reason":"Bypass"}')$$),'qualification_preview_required','Old T3 correction path cannot bypass qualification review');


-- Each configurable criterion is calculated independently on a circular group.
select pg_temp.setup(8,2,1);
do $$declare ids uuid[];p uuid;f record;a integer;b integer;losing integer;winner_index integer;begin
 select id into p from public.tournament_pools where tournament_id=pg_temp.id() order by pool_number limit 1;
 select array_agg(team_id order by slot) into ids from public.tournament_pool_teams where pool_id=p;
 for f in select * from public.tournament_fixtures where pool_id=p loop
  a:=array_position(ids,f.team_a);b:=array_position(ids,f.team_b);
  if 4 in(a,b) then winner_index:=least(a,b);losing:=case winner_index when 1 then 0 when 2 then 2 else 1 end;
  elsif 1 in(a,b) and 2 in(a,b) then winner_index:=1;losing:=0;
  elsif 2 in(a,b) and 3 in(a,b) then winner_index:=2;losing:=1;
  else winner_index:=3;losing:=2;end if;
  update public.tournament_fixtures set winner=ids[winner_index],games=jsonb_build_array(jsonb_build_object('a',case when a=winner_index then 3 else losing end,'b',case when b=winner_index then 3 else losing end)) where id=f.id;
 end loop;
end$$;
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select is((select x->'metrics'->>0 from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'1','Head-to-head counts wins in original circular tied group');
select is((select x->'metrics'->>1 from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'5','Overall point difference includes every counted game');
select is((select x->'metrics'->>2 from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'2','Tied-group difference excludes outside opponent');
select is((select x->'metrics'->>3 from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'3','Next-win-tier difference uses reference opponent');
select is((select x->'metrics'->>4 from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'8','Fifth criterion totals points scored');
select is((select x->>'decided_by' from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x where x->>'name'='Team 01'),'point_difference','Explanation identifies the separating criterion');
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"tiebreakers":["points_scored","head_to_head"]}'));
select is(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->1->>'name','Team 03','Custom order applies highest points scored before head-to-head');

-- Unequal pools use per-pool positions, never invalid raw cross-pool comparisons.
select pg_temp.setup(7,2,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select is(jsonb_array_length(private.t4_qualifiers(pg_temp.id())),2,'Unequal pools still each provide their saved qualifier count');
select is(public.admin_tournament_advancement(pg_temp.id())->'rules'->>'unequal','pool_positions','Unequal-pool policy explicitly avoids cross-pool raw comparisons');

-- A custom retained-result forfeit differs from the preset and records no fabricated actual score.
select pg_temp.setup(4,2,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"exceptions":"retain_results"}'));
select set_config('t4.forfeit',(select id::text from public.tournament_fixtures where tournament_id=pg_temp.id() order by id limit 1),true);
select set_config('t4.actual',(select games::text from public.tournament_fixtures where id=current_setting('t4.forfeit')::uuid),true);
select pg_temp.action('exception',jsonb_build_object('match',current_setting('t4.forfeit'),'team',(select winner from public.tournament_fixtures where id=current_setting('t4.forfeit')::uuid),'kind','forfeit'));
select is((select games::text from public.tournament_fixtures where id=current_setting('t4.forfeit')::uuid),current_setting('t4.actual'),'Forfeit preserves actual played scores');
select ok((select administrative_kind='forfeit' and administrative_scores<>games from public.tournament_fixtures where id=current_setting('t4.forfeit')::uuid),'Forfeit has distinct administrative reported scores');
select is((select sum((r->>'played')::integer)::integer from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools')p,jsonb_array_elements(p->'rows')r),4,'Custom policy retains results instead of erasing opponent statistics');

-- Third-place actual contest receives both semifinal losers; a KO forfeit never rewrites pool ranks.
select pg_temp.setup(8,4,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"third_place":true}'));
select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));
do $$declare f record;begin for f in select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal' order by position loop perform pg_temp.ko_finish(f.fixture_id);end loop;end$$;
select is((select count(*)::integer from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='third_place' and fixture_id is not null),1,'Both semifinal losers populate a real third-place match');
select ok((select array_agg(team order by team) from (select team_a team from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='third_place' union all select team_b from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='third_place')x)
 =(select array_agg(loser order by loser) from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal'),'Third-place opponents are exactly semifinal losers');
select set_config('t4.poolranks',(public.admin_tournament_advancement(pg_temp.id())->'pools')::text,true);
select set_config('t4.ko',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='final'),true);
select pg_temp.action('exception',jsonb_build_object('match',current_setting('t4.ko'),'team',(select team_a from public.tournament_fixtures where id=current_setting('t4.ko')::uuid),'kind','forfeit'));
select is((public.admin_tournament_advancement(pg_temp.id())->'pools')::text,current_setting('t4.poolranks'),'Knockout forfeit does not retrospectively exclude pool results');
select ok(public.admin_tournament_advancement(pg_temp.id())->>'champion' is not null,'Explicit administrative final can settle champion');
select lives_ok($$select pg_temp.ko_finish((select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='third_place'))$$,'Third-place contest uses ordinary T3 scoring');
select is(pg_temp.err($$select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()))$$),'bracket_shape_locked','Cannot silently remove third-place node after bracket confirmation');


-- Two-team equal win records are separated by their actual head-to-head match.
select pg_temp.setup(8,2,1);
do $$declare p uuid;ids uuid[];f record;a integer;b integer;w integer;begin
 select id into p from public.tournament_pools where tournament_id=pg_temp.id() order by pool_number limit 1;select array_agg(team_id order by slot) into ids from public.tournament_pool_teams where pool_id=p;
 for f in select * from public.tournament_fixtures where pool_id=p loop
  a:=array_position(ids,f.team_a);b:=array_position(ids,f.team_b);
  if 3 in(a,b) then w:=case when 1 in(a,b) then 3 when 2 in(a,b) then 2 else 4 end;else w:=least(a,b);end if;
  update public.tournament_fixtures set winner=ids[w],games=jsonb_build_array(jsonb_build_object('a',case when a=w then 3 else 0 end,'b',case when b=w then 3 else 0 end)) where id=f.id;
 end loop;
end$$;
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));
select is(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->0->>'name','Team 01','Two-way tied leader wins direct head-to-head');
select is(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->1->>'name','Team 02','Other two-way tied team ranks second');
select is(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->0->>'decided_by','head_to_head','Two-team explanation identifies head-to-head');
select is(pg_temp.err($$select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"tiebreakers":["head_to_head","head_to_head"]}'))$$),'invalid_advancement_rules','Duplicate tiebreak rules rejected');
select is(pg_temp.err($$select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"stages":{"final":{"points":0,"margin":1,"games":1,"format":"rally"}}}'))$$),'invalid_advancement_rules','Invalid stage scoring rejected');
select is(pg_temp.err($$select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"unequal":"raw_cross_pool_points"}'))$$),'invalid_advancement_rules','Unsupported unequal-pool ranking cannot masquerade as preset');
select is(pg_temp.err($$select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'settings','{"courts":2,"rest":0,"points":4,"margin":1,"needed":1,"format":"rally","confirmed":true}')$$),'scoring_review_required','Post-result scoring changes cannot bypass the reviewed T4 rules flow');
select lives_ok($$select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'settings','{"courts":2,"rest":5,"points":3,"margin":1,"needed":1,"format":"rally","confirmed":true}')$$,'Ordinary court/rest operations remain compatible');


-- Retaining a started medal contest also retains the complementary winner/loser route.
select pg_temp.setup(8,4,1);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"third_place":true}'));select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));
do $$declare f record;begin for f in select fixture_id from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal' order by position loop perform pg_temp.ko_finish(f.fixture_id);end loop;end$$;
select set_config('t4.medals',(select jsonb_agg(jsonb_build_array(stage,team_a,team_b) order by stage)::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage in('final','third_place')),true);
select set_config('t4.medalfinal',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='final'),true);
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t4.medalfinal'),'court',1));
select public.tournament_score(current_setting('t4.medalfinal')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t4.medalfinal')::uuid),gen_random_uuid(),'start','{}');
select set_config('t4.semi',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal' order by position limit 1),true);
select set_config('t4.oldwinner',(select winner::text from public.tournament_fixtures where id=current_setting('t4.semi')::uuid),true);
select set_config('t4.semicorrection',jsonb_build_object('match',current_setting('t4.semi'),'score_revision',(select score_revision from public.tournament_fixtures where id=current_setting('t4.semi')::uuid),'score_request',gen_random_uuid(),'games',(select case when winner=team_a then '[{"a":0,"b":3}]'::jsonb else '[{"a":3,"b":0}]'::jsonb end from public.tournament_fixtures where id=current_setting('t4.semi')::uuid))::text,true);
select is(pg_temp.err($$select pg_temp.action('correct',current_setting('t4.semicorrection')::jsonb)$$),'director_resolution_required','Semifinal correction cannot silently replace a started medal path');
select lives_ok($$select pg_temp.action('correct',current_setting('t4.semicorrection')::jsonb||'{"director":"Retain the played medal path and complementary bronze path"}')$$,'Director explicitly retains original medal advancement routes');
select is((select jsonb_agg(jsonb_build_array(stage,team_a,team_b) order by stage)::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage in('final','third_place')),current_setting('t4.medals'),'No entrant is silently moved into both medal contests');
select is((select winner::text from public.tournament_bracket_nodes where fixture_id=current_setting('t4.semi')::uuid),current_setting('t4.oldwinner'),'Retained advancement route is separate from corrected played result');
select isnt((select winner::text from public.tournament_fixtures where id=current_setting('t4.semi')::uuid),current_setting('t4.oldwinner'),'Actual saved semifinal result still receives the correction');
select ok((select director_override->>'routing'='true' from public.tournament_bracket_nodes where fixture_id=current_setting('t4.semi')::uuid),'Retained route is explicitly recorded as a director override');


-- A later withdrawal invalidates an already-confirmed director selection even when every game was played.
select pg_temp.setup(8,2,2);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"exceptions":"retain_results","replacement":"director"}'));
select pg_temp.action('replace',jsonb_build_object('pool',1,'teams',(select jsonb_agg(x->>'team') from(select x from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x order by (x->>'rank')::integer limit 2)a)));
select set_config('t4.priorbasis',public.admin_tournament_advancement(pg_temp.id())->'pools'->0->>'basis',true);
select pg_temp.action('exception',jsonb_build_object('team',public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows'->0->>'team','kind','withdrawal','stage','pool'));
select isnt(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->>'basis',current_setting('t4.priorbasis'),'Exception records participate in director-decision fingerprints');
select is(public.admin_tournament_advancement(pg_temp.id())->>'qualification_issue','replacement_required','An old director selection cannot retain a newly withdrawn qualifier');


-- A director-held qualification review must not prevent an already-playing scorer finishing.
select pg_temp.setup(8,2,2);select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));
select set_config('t4.ongoing',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and stage='semifinal' order by position limit 1),true);
update public.tournament_teams set arrived_at=clock_timestamp() where tournament_id=pg_temp.id();
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t4.ongoing'),'court',1));
select public.tournament_score(current_setting('t4.ongoing')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t4.ongoing')::uuid),gen_random_uuid(),'start','{}');
do $$declare i integer;begin for i in 1..3 loop perform public.tournament_score(current_setting('t4.ongoing')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t4.ongoing')::uuid),gen_random_uuid(),'point','{"side":"a","delta":1}');end loop;end$$;
select set_config('t4.cyclematch',(select f.id::text from public.tournament_fixtures f join public.tournament_teams a on a.id=f.team_a join public.tournament_teams b on b.id=f.team_b where f.tournament_id=pg_temp.id() and f.stage='pool' and least(a.name,b.name)='Team 01' and greatest(a.name,b.name)='Team 03'),true);
select pg_temp.action('correct',jsonb_build_object('match',current_setting('t4.cyclematch'),'score_revision',(select score_revision from public.tournament_fixtures where id=current_setting('t4.cyclematch')::uuid),'score_request',gen_random_uuid(),'games',(select case when winner=team_a then '[{"a":0,"b":3}]'::jsonb else '[{"a":3,"b":0}]'::jsonb end from public.tournament_fixtures where id=current_setting('t4.cyclematch')::uuid),'director','Keep ongoing contests; hold advancement until the circular tie is reviewed'));
select is((select qualification_pending from public.tournaments where id=pg_temp.id()),true,'Unresolved requalification is held for review');
select lives_ok($$select public.tournament_score(current_setting('t4.ongoing')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t4.ongoing')::uuid),gen_random_uuid(),'finalize','{}')$$,'Pending qualification does not reject legitimate final score submission');
select is((select status from public.tournament_fixtures where id=current_setting('t4.ongoing')::uuid),'finished','Playing result persists while advancement waits');
select is((select count(*)::integer from public.tournament_team_reservations where fixture_id=current_setting('t4.ongoing')::uuid),0,'Finished scorer still releases its court/team reservations');
select * from finish();rollback;
