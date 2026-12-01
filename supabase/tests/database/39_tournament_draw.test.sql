-- D44/T2: admin-only, atomic draw confirmation and circle-method invariants.
begin;
select no_plan();
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
 ('d4420000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t2-admin@example.com',false),
 ('d4420000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t2-org@example.com',false);
insert into private.platform_admins(email) values('t2-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4420000-0000-0000-0000-000000000010','Dummy club','d4420000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4420000-0000-0000-0000-000000000010','d4420000-0000-0000-0000-000000000002','owner');
create function pg_temp.as_user(p_admin boolean,p_anon boolean default false) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',case when p_admin then 'd4420000-0000-0000-0000-000000000001' else 'd4420000-0000-0000-0000-000000000002' end,
    'email',case when p_admin then 't2-admin@example.com' else 't2-org@example.com' end,'role','authenticated','is_anonymous',p_anon)::text,true);
  perform set_config('role','authenticated',true);
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'no error'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.setup(p_n integer,p_k integer)
returns table(id uuid,revision integer,pools jsonb,request_id uuid) language plpgsql as $$
declare v_id uuid; v_pools jsonb;
begin
  v_id := public.admin_create_tournament('Dummy draw');
  perform public.admin_import_tournament_teams(v_id,0,(select jsonb_agg(jsonb_build_object('name','Dummy '||n,'players',array['Player '||n])) from generate_series(1,p_n)n));
  select jsonb_agg(g.ids order by g.bucket) into v_pools from (
    select bucket,jsonb_agg(x.id order by x.id) ids from (
      select value->>'id' id,ntile(p_k) over(order by value->>'id') bucket
      from public.admin_get_tournament(v_id),jsonb_array_elements(teams)
    ) x group by bucket
  ) g;
  return query select v_id,1,v_pools,gen_random_uuid();
end $$;

select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.tournament_pools'::regclass,'public.tournament_pool_teams'::regclass,'public.tournament_fixtures'::regclass)),'RLS enabled on all draw tables');
select ok(not has_table_privilege(r,t,'SELECT') and not has_table_privilege(r,t,'INSERT') and not has_table_privilege(r,t,'UPDATE') and not has_table_privilege(r,t,'DELETE'), r || ' has no direct access to ' || t)
  from unnest(array['anon','authenticated'])r cross join unnest(array['public.tournament_pools','public.tournament_pool_teams','public.tournament_fixtures'])t;
select ok(not has_function_privilege('authenticated','private.tournament_round_robin(uuid[])','EXECUTE'),'Generator helper is not a public API');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid=s::regprocedure),'Checked definer/empty search_path: '||s)
  from unnest(array['public.admin_get_tournament_state(uuid)','public.admin_confirm_tournament_draw(uuid,integer,uuid,integer,jsonb)'])s;

select pg_temp.as_user(false);
select is(pg_temp.err($$select public.admin_get_tournament_state(gen_random_uuid())$$),'P0001 not_admin','Organizer cannot read draw state');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(gen_random_uuid(),0,gen_random_uuid(),1,'[]')$$),'P0001 not_admin','Organizer cannot confirm/configure draw');
reset role;
select pg_temp.as_user(true,true);
select is(pg_temp.err($$select public.admin_get_tournament_state(gen_random_uuid())$$),'P0001 not_admin','Anonymous session denied state even with admin email');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(gen_random_uuid(),0,gen_random_uuid(),1,'[]')$$),'P0001 not_admin','Anonymous session denied confirmation');
reset role;
set local role anon;
select ok(pg_temp.err($$select public.admin_get_tournament_state(gen_random_uuid())$$) like '42501%','Signed-out cannot read state');
select ok(pg_temp.err($$select public.admin_confirm_tournament_draw(gen_random_uuid(),0,gen_random_uuid(),1,'[]')$$) like '42501%','Signed-out cannot confirm');
reset role;

-- Property checks independent of the preview implementation for every supported pool size.
select is(count(*)::integer,n*(n-1)/2,'All unordered pairs for size '||n)
from generate_series(2,64)n cross join lateral private.tournament_round_robin((select array_agg(lpad(i::text,32,'0')::uuid) from generate_series(1,n)i)) f group by n order by n;
select ok(count(*) = count(distinct (least(team_a,team_b),greatest(team_a,team_b))) and bool_and(team_a <> team_b),'No duplicate pair or self-play for size '||n)
from generate_series(2,64)n cross join lateral private.tournament_round_robin((select array_agg(lpad(i::text,32,'0')::uuid) from generate_series(1,n)i)) f group by n order by n;
select ok(not exists(select 1 from (
  select round_number,team from private.tournament_round_robin((select array_agg(lpad(i::text,32,'0')::uuid) from generate_series(1,n)i)) f
    cross join lateral unnest(array[f.team_a,f.team_b]) team group by round_number,team having count(*) > 1
) conflicts),'No round collision for size '||n) from generate_series(2,64)n;
select is(count(distinct round_number)::integer,case when n%2=0 then n-1 else n end,'Expected rounds including odd idle slots for size '||n)
from generate_series(2,64)n cross join lateral private.tournament_round_robin((select array_agg(lpad(i::text,32,'0')::uuid) from generate_series(1,n)i)) f group by n order by n;

select pg_temp.as_user(true);
create temp table c32 as select * from pg_temp.setup(32,8);
create temp table c30 as select * from pg_temp.setup(30,8);
create temp table c4 as select * from pg_temp.setup(4,1);
create temp table atomic_case as select * from pg_temp.setup(4,2);
create temp table stale_case as select * from pg_temp.setup(4,1);
create temp table small_case as select * from pg_temp.setup(3,1);
grant select on c32,c30,c4,atomic_case,stale_case,small_case to authenticated;
select is((select draw from public.admin_get_tournament_state((select id from c32))),null::jsonb,'Draft has no saved preview');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,pools) from small_case$$),'P0001 invalid_tournament_draw','Three-team draw denied; incomplete T1 draft still valid');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,5,pools) from c4$$),'P0001 invalid_tournament_draw','Too many qualifiers denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,4,pools) from c30$$),'P0001 invalid_tournament_draw','Qualifiers must fit the smallest uneven pool');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,null,1,pools) from c4$$),'P0001 invalid_tournament_draw','Confirmation requires request ID');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,'{}') from c4$$),'P0001 invalid_tournament_draw','Non-array payload denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,'[["not-a-uuid"]]') from c4$$),'P0001 invalid_tournament_draw','Malformed assignment denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,jsonb_build_array(jsonb_build_array(pools->0->0,pools->0->1),jsonb_build_array(pools->0->2))) from c4$$),'P0001 invalid_tournament_draw','Missing team denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,jsonb_set(pools,'{0,1}',pools->0->0)) from c4$$),'P0001 invalid_tournament_draw','Duplicate team denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,jsonb_set(pools,'{0,1}',(select pools->0->0 from c30))) from c4$$),'P0001 invalid_tournament_draw','Foreign tournament team denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,jsonb_build_array(jsonb_build_array(pools->0->0,pools->0->1,pools->0->2),jsonb_build_array(pools->0->3))) from c4$$),'P0001 invalid_tournament_draw','Unbalanced 3/1 pools denied');
select lives_ok($$select public.admin_update_tournament(id,revision,'Changed') from stale_case$$,'T1 edit advances revision');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,pools) from stale_case$$),'P0001 tournament_stale','Stale preview denied');
reset role;
select is((select count(*)::integer from public.tournament_pools where tournament_id in (select id from c32 union select id from c30 union select id from c4 union select id from atomic_case union select id from stale_case union select id from small_case)),0,'Invalid/stale attempts created no pools');

-- Deliberately fail during the second pool, after the first pool's fixture insert.
create function pg_temp.fail_second_pool() returns trigger language plpgsql as $$ begin
  if (select pool_number from public.tournament_pools where id=new.pool_id)=2 then raise exception 'simulated_fixture_failure'; end if;
  return new;
end $$;
create trigger simulate_draw_failure after insert on public.tournament_fixtures for each row execute function pg_temp.fail_second_pool();
select pg_temp.as_user(true);
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,pools) from atomic_case$$),'P0001 simulated_fixture_failure','Mid-transaction fixture failure raised');
reset role;
drop trigger simulate_draw_failure on public.tournament_fixtures;
select is((select count(*)::integer from public.tournament_pools where tournament_id=(select id from atomic_case)),0,'Failure rolls back pools');
select is((select count(*)::integer from public.tournament_pool_teams where tournament_id=(select id from atomic_case)),0,'Failure rolls back membership');
select is((select count(*)::integer from public.tournament_fixtures where tournament_id=(select id from atomic_case)),0,'Failure rolls back fixtures');
select is((select status from public.tournaments where id=(select id from atomic_case)),'draft','Failure preserves draft');
select is((select revision from public.tournaments where id=(select id from atomic_case)),1,'Failure preserves revision');
select is((select count(*)::integer from public.tournament_teams where tournament_id=(select id from atomic_case)),4,'Failure preserves roster');

select pg_temp.as_user(true);
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,1,pools) from atomic_case),2,'Failed atomic confirmation can be retried with the same request ID');
create temp table c64 as select * from pg_temp.setup(64,1);
create temp table c64p32 as select * from pg_temp.setup(64,32);
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,64,pools) from c64),2016,'Maximum-size pool supports all 2016 unordered pairs');
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,2,pools) from c64p32),32,'64 teams support 32 pools of two');
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,2,pools) from c32),48,'32 teams / 8 pools gives 48 fixtures');
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,2,pools) from c30),42,'30 teams / 8 pools gives 42 fixtures');
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,2,pools) from c4),6,'4 teams / 1 pool gives 6 fixtures');
select is((select public.admin_confirm_tournament_draw(id,revision,request_id,2,pools) from c32),48,'Exact confirmation retry returns saved schedule');
select is((select revision from public.admin_get_tournament_state((select id from c32))),2,'Retry does not increment revision again');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,request_id,1,pools) from c32$$),'P0001 tournament_draw_conflict','Request ID reused for different settings denied');
select is(pg_temp.err($$select public.admin_confirm_tournament_draw(id,revision,gen_random_uuid(),2,pools) from c32$$),'P0001 tournament_not_draft','Different second draw denied');
select is((select status from public.admin_get_tournament_state((select id from c32))),'drawn','Reload shows drawn status');
select is((select jsonb_array_length(draw->'pools') from public.admin_get_tournament_state((select id from c32))),8,'Reload returns 8 saved pools');
select is((select jsonb_array_length(draw->'fixtures') from public.admin_get_tournament_state((select id from c32))),48,'Reload returns saved fixtures');
select is((select draw->>'qualifiers_per_pool' from public.admin_get_tournament_state((select id from c32))),'2','Qualifiers persisted');
select is(pg_temp.err($$select public.admin_update_tournament(id,2,'Locked') from c32$$),'P0001 tournament_not_draft','T1 details locked');
select is(pg_temp.err($$select public.admin_save_tournament_team(id,2,'Locked',array['Player']) from c32$$),'P0001 tournament_not_draft','T1 add locked');
select is(pg_temp.err($$select public.admin_save_tournament_team(id,2,'Locked',array['Player'],(pools->0->>0)::uuid) from c32$$),'P0001 tournament_not_draft','T1 edit locked');
select is(pg_temp.err($$select public.admin_remove_tournament_team(id,2,(pools->0->>0)::uuid) from c32$$),'P0001 tournament_not_draft','T1 remove locked');
select is(pg_temp.err($$select public.admin_import_tournament_teams(id,2,'[{"name":"Locked","players":["Player"]}]') from c32$$),'P0001 tournament_not_draft','T1 import locked');
reset role;
select is((select count(*)::integer from public.tournament_pools where tournament_id=(select id from c32)),8,'Repeated confirmation cannot duplicate pools');
select is((select count(*)::integer from public.tournament_pool_teams where tournament_id=(select id from c32)),32,'Each registered team assigned once');
select is((select array_agg(n order by n) from (select count(*)::integer n from public.tournament_pool_teams where tournament_id=(select id from c30) group by pool_id)x),array[3,3,4,4,4,4,4,4],'30-team saved pool sizes are balanced');
select is((select count(*)::integer from public.tournament_fixtures where tournament_id=(select id from c32)),48,'Repeated confirmation cannot duplicate fixtures');
select ok(not exists(select 1 from public.tournament_fixtures f where f.team_a=f.team_b),'Saved fixtures have no self-play');
select ok(not exists(select 1 from public.tournament_fixtures f cross join lateral unnest(array[f.team_a,f.team_b]) team group by pool_id,round_number,team having count(*)>1),'Saved fixtures have no round collision');
select is((select count(distinct(least(team_a,team_b),greatest(team_a,team_b)))::integer from public.tournament_fixtures where tournament_id=(select id from c30)),42,'Every saved unordered pair is unique');
-- Constraints still protect the model if a future writer is introduced.
select ok(pg_temp.err($$insert into public.tournament_pool_teams select tournament_id,pool_id,team_id,64 from public.tournament_pool_teams limit 1$$) like '23505%','Team cannot be assigned twice');
select ok(pg_temp.err($$insert into public.tournament_fixtures(tournament_id,pool_id,round_number,team_a,team_b) select tournament_id,pool_id,63,team_b,team_a from public.tournament_fixtures where tournament_id=(select id from c4) limit 1$$) like '23505%','Reversed duplicate pair denied by index');
select * from finish();
rollback;
