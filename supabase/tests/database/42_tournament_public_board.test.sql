begin;
select no_plan();
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4450000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t5-admin@example.com',false),
('d4450000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t5-org@example.com',false),
('d4450000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t5-scorer@example.com',false);
insert into private.platform_admins(email) values('t5-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4450000-0000-0000-0000-000000000010','T5 dummy organizer club','d4450000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4450000-0000-0000-0000-000000000010','d4450000-0000-0000-0000-000000000002','owner');
create function pg_temp.claims(n integer,anonymous boolean default false) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',jsonb_build_object('sub','d4450000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't5-admin@example.com' when 2 then 't5-org@example.com' else 't5-scorer@example.com' end,'role','authenticated','is_anonymous',anonymous)::text,true);end$$;
create function pg_temp.id() returns uuid language sql as $$select current_setting('t5.id')::uuid$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.setup(n integer,k integer,q integer,finish boolean default true) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare id uuid;pools jsonb;
begin
 id:=public.admin_create_tournament('T5 dummy',null,2);
 perform public.admin_import_tournament_teams(id,0,(select jsonb_agg(jsonb_build_object('name','Team '||lpad(i::text,2,'0'),'players',jsonb_build_array('Player '||i))) from generate_series(1,n)i));
 select jsonb_agg(ids order by bucket) into pools from(select bucket,jsonb_agg(x.id order by x.name)ids from(select r.id,r.name,ntile(k) over(order by r.name)bucket from public.tournament_teams r where r.tournament_id=id)x group by bucket)y;
 perform public.admin_confirm_tournament_draw(id,1,gen_random_uuid(),q,pools);
 perform public.admin_tournament_desk(id,2,'settings','{"courts":2,"rest":0,"points":3,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 if finish then update public.tournament_fixtures f set status='finished',court_number=1,games=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then '[{"a":3,"b":0}]'::jsonb else '[{"a":0,"b":3}]'::jsonb end,scoring_rules='{"points":3,"margin":1,"games":1,"format":"rally"}',winner=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then team_a else team_b end,started_at=clock_timestamp(),finished_at=clock_timestamp(),score_revision=1 where tournament_id=id;end if;
 perform set_config('t5.id',id::text,true);return id;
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
select pg_temp.setup(6,3,1);
-- A valid correction can retain extra JSON keys; the spectator projection must not.
update public.tournament_fixtures set games=jsonb_set(games,'{0,request_id}','"private-game-request"') where tournament_id=pg_temp.id();
create function pg_temp.pub() returns jsonb language sql as $$select public.get_tournament_public_board(current_setting('t5.code'))->'board'$$;
create function pg_temp.flush() returns void language plpgsql as $$begin set constraints all immediate;set constraints all deferred;end$$;
select ok((select relrowsecurity from pg_class where oid='public.tournament_publications'::regclass),'Publication table has RLS');
select ok(not has_table_privilege(role,'public.tournament_publications',privilege),role||' has no direct '||privilege)
from unnest(array['anon','authenticated'])role cross join unnest(array['SELECT','INSERT','UPDATE','DELETE'])privilege;
select ok(not has_function_privilege(role,f,'EXECUTE'),role||' cannot execute '||f)
from unnest(array['anon','authenticated'])role cross join unnest(array['private.t5_refresh(uuid)','private.t5_derived(uuid)','private.t5_dirty()','private.t5_flush()','private.t5_ref(text)','private.t5_source(jsonb)','private.t5_games(jsonb)'])f;
select is(public.get_tournament_public_board('bad'),null::jsonb,'Invalid code exposes nothing');
select is(public.admin_get_tournament_publication(pg_temp.id())->>'enabled','false','Unpublished by default');
select public.admin_set_tournament_publication(pg_temp.id(),0,true,false);
select set_config('t5.code',(public.admin_get_tournament_publication(pg_temp.id())->>'code'),true);
select is(jsonb_array_length(pg_temp.pub()->'teams'),6,'Published roster is projected');
select ok(not exists(select 1 from jsonb_array_elements(pg_temp.pub()->'teams')x where x ? 'players'),'Player names are absent by default');
select ok(pg_temp.pub()::text not like '%Player %','Private player names do not leak');
select ok(pg_temp.pub()::text not like '%private-game-request%','Nested played-score metadata is never copied');
select is(private.t5_games('[{"a":1,"b":2,"reason":"Private awarded metadata"}]'), '[{"a":1,"b":2}]'::jsonb,'Awarded-score filter also retains only numeric sides');
select ok(pg_temp.pub()::text not like '%'||pg_temp.id()::text||'%','Private tournament UUID is absent');
select ok(not exists(with recursive walk(x) as (select pg_temp.pub() union all select v from walk cross join lateral (select value v from jsonb_each(case when jsonb_typeof(x)='object' then x else '{}' end) union all select value from jsonb_array_elements(case when jsonb_typeof(x)='array' then x else '[]' end))z) select 1 from walk where jsonb_typeof(x)='object' and x ?| array['actor','user','request_id','audit','assignments','reason','token','revision','arrived_at','created_by','tournament_id','id']),'Nested public objects exclude internal fields');
select pg_temp.claims(2);set local role authenticated;
select is(pg_temp.err($$select public.admin_get_tournament_publication(pg_temp.id())$$),'not_admin','Organizer cannot read publishing controls');
select is(pg_temp.err($$select public.admin_set_tournament_publication(pg_temp.id(),1,false,false)$$),'not_admin','Organizer cannot unpublish');
select is(jsonb_array_length(pg_temp.pub()->'teams'),6,'Regular account can read only the published model');
reset role;select pg_temp.claims(1,true);set local role authenticated;
select is(pg_temp.err($$select public.admin_set_tournament_publication(pg_temp.id(),1,true,false)$$),'not_admin','Anonymous auth cannot publish');
reset role;set local role anon;
select is(jsonb_array_length(pg_temp.pub()->'teams'),6,'Signed-out viewer can read published model');
select ok(pg_temp.err($$update public.tournament_publications set enabled=false$$) like 'permission denied%','Public writes denied');
select ok(pg_temp.err($$select public.admin_set_tournament_publication(pg_temp.id(),1,false,false)$$) like 'permission denied%','Public publishing RPC denied');
select ok(pg_temp.err($$select public.tournament_score(gen_random_uuid(),0,gen_random_uuid(),'point','{}')$$) <> 'no error','Public point writes denied');
reset role;select pg_temp.claims(1);
select is(pg_temp.err($$select public.admin_set_tournament_publication(pg_temp.id(),1,true,true)$$),'public_names_confirmation_required','Names need deliberate acknowledgement');
select public.admin_set_tournament_publication(pg_temp.id(),1,true,true,true);
select ok(pg_temp.pub()->'teams'->0 ? 'players','Player visibility explicitly enabled');
select is(pg_temp.err($$select public.admin_set_tournament_publication(pg_temp.id(),1,false,false)$$),'publication_stale','Stale publication settings rejected');
select public.admin_set_tournament_publication(pg_temp.id(),2,true,false);
select ok(not (pg_temp.pub()->'teams'->0 ? 'players'),'Player visibility removed again');
select set_config('t5.version',(pg_temp.pub()->>'version'),true);
select is(public.get_tournament_public_board(current_setting('t5.code'),current_setting('t5.version')::bigint)->>'kind','unchanged','Conditional read is cheap');
select public.admin_set_tournament_publication(pg_temp.id(),3,false,false);
select is(public.get_tournament_public_board(current_setting('t5.code'),current_setting('t5.version')::bigint),null::jsonb,'Unpublish denies even conditional reads');
select public.admin_set_tournament_publication(pg_temp.id(),4,true,false);
select is(public.admin_get_tournament_publication(pg_temp.id())->>'code',current_setting('t5.code'),'Republish keeps stable code');
select is(pg_temp.err($$select public.admin_set_tournament_publication(public.admin_create_tournament('Private draft',null,null),0,true,false)$$),'tournament_not_drawn','Draft cannot be published');
select set_config('t5.before',pg_temp.pub()::text,true);
select public.admin_preview_tournament_advancement(pg_temp.id(),'rules',jsonb_build_object('rules',pg_temp.rules(),'reason','Private preview notes'));
select pg_temp.flush();
select is(pg_temp.pub(),current_setting('t5.before')::jsonb,'Rolled-back impact previews never update public state');
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()||'{"third_place":true}'));
select pg_temp.action('bracket',jsonb_build_object('slots',pg_temp.slots()));select pg_temp.flush();
select is(jsonb_array_length(pg_temp.pub()->'qualifiers'),3,'Authoritative T4 qualifiers projected');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.pub()->'bracket')x where x->>'bye'='true'),1,'Explicit bye projected');
select ok(exists(select 1 from jsonb_array_elements(pg_temp.pub()->'bracket')x where x->>'stage'='third_place'),'Optional third-place node projected');
select is((pg_temp.pub()->>'rules_confirmed')::boolean,true,'Confirmed T4 rule state projected');
select set_config('t5.derived',(select derived_builds::text from public.tournament_publications where tournament_id=pg_temp.id()),true);
select set_config('t5.version',(pg_temp.pub()->>'version'),true);
select set_config('t5.fixture',(select fixture_id::text from public.tournament_bracket_nodes where tournament_id=pg_temp.id() and fixture_id is not null order by round_number limit 1),true);
update public.tournament_teams set arrived_at=clock_timestamp() where tournament_id=pg_temp.id();
select public.admin_tournament_desk(pg_temp.id(),(select revision from public.tournaments where id=pg_temp.id()),'call',jsonb_build_object('match',current_setting('t5.fixture'),'court',1));
select public.tournament_score(current_setting('t5.fixture')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t5.fixture')::uuid),gen_random_uuid(),'start','{}');select pg_temp.flush();
select set_config('t5.derived',(select derived_builds::text from public.tournament_publications where tournament_id=pg_temp.id()),true);
select public.tournament_score(current_setting('t5.fixture')::uuid,(select score_revision from public.tournament_fixtures where id=current_setting('t5.fixture')::uuid),gen_random_uuid(),'point','{"side":"a","delta":1}');select pg_temp.flush();
select is((select derived_builds::text from public.tournament_publications where tournament_id=pg_temp.id()),current_setting('t5.derived'),'Live point reuses cached T4 standings');
select ok((pg_temp.pub()->>'version')::bigint > current_setting('t5.version')::bigint,'Accepted point increments public version');
select is((select x->'games'->0->>'a' from jsonb_array_elements(pg_temp.pub()->'matches')x where x->>'ref'=private.t5_ref(current_setting('t5.fixture'))),'1','Accepted point appears in read model');
select set_config('t5.savedid',pg_temp.id()::text,true);
select pg_temp.setup(4,2,1,false);
select public.admin_set_tournament_publication(pg_temp.id(),0,true,false);
select ok(public.admin_get_tournament_publication(pg_temp.id())->>'code'<>current_setting('t5.code'),'Events get separate stable links');
select is(public.get_tournament_public_board(current_setting('t5.code'))->'board'->'event'->>'name','T5 dummy','Original link still reads its event');
select is(jsonb_array_length(public.get_tournament_public_board(current_setting('t5.code'))->'board'->'teams'),6,'Second event cannot replace original data');
select pg_temp.flush();
-- Public tie/director and entry-level withdrawal projection from T4, without private notes.
select pg_temp.setup(6,2,1);
do $$declare p uuid;ids uuid[];begin
 select id into p from public.tournament_pools where tournament_id=pg_temp.id() order by pool_number limit 1;
 select array_agg(team_id order by slot) into ids from public.tournament_pool_teams where pool_id=p;
 update public.tournament_fixtures f set games=case
 when f.team_a in(ids[1],ids[2]) and f.team_b in(ids[1],ids[2]) then case when f.team_a=ids[1] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end
 when f.team_a in(ids[2],ids[3]) and f.team_b in(ids[2],ids[3]) then case when f.team_a=ids[2] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end
 else case when f.team_a=ids[3] then '[{"a":3,"b":1}]'::jsonb else '[{"a":1,"b":3}]'::jsonb end end,
 winner=case when f.team_a in(ids[1],ids[2]) and f.team_b in(ids[1],ids[2]) then ids[1] when f.team_a in(ids[2],ids[3]) and f.team_b in(ids[2],ids[3]) then ids[2] else ids[3] end where pool_id=p;
end$$;
select public.admin_set_tournament_publication(pg_temp.id(),0,true,false);
select set_config('t5.code',public.admin_get_tournament_publication(pg_temp.id())->>'code',true);
select pg_temp.action('rules',jsonb_build_object('rules',pg_temp.rules()));select pg_temp.flush();
select is(pg_temp.pub()->>'qualification_state','unsettled','Public qualification remains unsettled for a circular tie');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.pub()->'standings'->0->'rows')x where x->>'unresolved'='true'),3,'All three public rows flag the unresolved tie');
select pg_temp.action('order',jsonb_build_object('pool',1,'teams',(select jsonb_agg(x->>'team') from jsonb_array_elements(public.admin_tournament_advancement(pg_temp.id())->'pools'->0->'rows')x)));select pg_temp.flush();
select is(pg_temp.pub()->>'director_reviewed','true','Public model distinguishes recorded director decision');
select is(pg_temp.pub()->>'qualification_state','ready','Director-resolved qualification is ready');
select pg_temp.action('exception',jsonb_build_object('team',(select id from public.tournament_teams where tournament_id=pg_temp.id() order by name desc limit 1),'kind','withdrawal'));select pg_temp.flush();
select is(pg_temp.pub()->'outcomes'->0->>'kind','withdrawal','Entry-level withdrawal shown without a fixture');
select ok(not(pg_temp.pub()->'outcomes'->0 ?| array['reason','actor','created_at','id']),'Entry outcome excludes all private notes and actor identifiers');
select * from finish();rollback;
