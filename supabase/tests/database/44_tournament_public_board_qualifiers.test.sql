-- T7 TV board (20261211120000): the public snapshot's event carries the draw's qualifiers per pool,
-- and nothing else new; t5_refresh stays private.
begin;
select plan(9);
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4460000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7q-admin@example.com',false),
('d4460000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7q-org@example.com',false);
insert into private.platform_admins(email) values('t7q-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4460000-0000-0000-0000-000000000010','T7 dummy qualifiers club','d4460000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4460000-0000-0000-0000-000000000010','d4460000-0000-0000-0000-000000000002','owner');
create function pg_temp.claims(n integer) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',jsonb_build_object('sub','d4460000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't7q-admin@example.com' else 't7q-org@example.com' end,'role','authenticated','is_anonymous',false)::text,true);end$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
select pg_temp.claims(1);

-- 8 teams in 2 pools, 2 go on from each; pool play hasn't started, the rules aren't confirmed.
do $$declare v_id uuid;v_pools jsonb;begin
 v_id:=public.admin_create_tournament('T7 dummy qualifiers',null,2);
 perform public.admin_import_tournament_teams(v_id,0,(select jsonb_agg(jsonb_build_object('name','Team '||lpad(i::text,2,'0'),'players',jsonb_build_array('Player '||i))) from generate_series(1,8)i));
 select jsonb_agg(ids order by bucket) into v_pools from(select bucket,jsonb_agg(x.id order by x.name)ids from(select r.id,r.name,ntile(2) over(order by r.name)bucket from public.tournament_teams r where r.tournament_id=v_id)x group by bucket)y;
 perform public.admin_confirm_tournament_draw(v_id,1,gen_random_uuid(),2,v_pools);
 perform public.admin_set_tournament_publication(v_id,0,true,false);
 perform set_config('t7q.code',public.admin_get_tournament_publication(v_id)->>'code',true);
end$$;
create function pg_temp.event() returns jsonb language sql as $$select public.get_tournament_public_board(current_setting('t7q.code'))->'board'->'event'$$;

select is((pg_temp.event()->>'qualifiers_per_pool')::integer,2,'The published event carries the draw''s qualifiers per pool');
select is(jsonb_array_length(public.get_tournament_public_board(current_setting('t7q.code'))->'board'->'qualifiers'),0,'…during pool play, before the qualifiers list exists');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.event())k),array['courts','date','display','name','players_visible','qualifiers_per_pool'],'The event has its earlier keys plus qualifiers_per_pool and the board display (v22-9), nothing else');
select is(pg_temp.event()-'qualifiers_per_pool',jsonb_build_object('name','T7 dummy qualifiers','date',null,'courts',coalesce((select court_count from public.tournaments where name='T7 dummy qualifiers'),0),'players_visible',false,'display',jsonb_build_object('locale','en','theme','light')),'The earlier event keys keep their values; the display has its defaults');

-- Spectators read it through the public RPC; they still can't run the refresh.
set local role anon;
select is((pg_temp.event()->>'qualifiers_per_pool')::integer,2,'Anonymous spectators see it through the public board');
select ok(pg_temp.err($$select private.t5_refresh(gen_random_uuid())$$) like 'permission denied%','anon cannot call t5_refresh');
reset role;select pg_temp.claims(2);set local role authenticated;
select ok(pg_temp.err($$select private.t5_refresh(gen_random_uuid())$$) like 'permission denied%','authenticated cannot call t5_refresh');
reset role;
select ok(not has_function_privilege('anon','private.t5_refresh(uuid)','EXECUTE'),'anon has no EXECUTE on t5_refresh');
select ok(not has_function_privilege('authenticated','private.t5_refresh(uuid)','EXECUTE'),'authenticated has no EXECUTE on t5_refresh');
select * from finish();rollback;
