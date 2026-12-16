begin;
select no_plan();

insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d5400000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-admin@example.com',false),
('d5400000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-scorer@example.com',false);
insert into private.platform_admins(email) values ('attendance-admin@example.com');
create function pg_temp.attend_as(n int) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','d5400000-0000-0000-0000-'||lpad(n::text,12,'0'),
   'email',case n when 1 then 'attendance-admin@example.com' else 'attendance-scorer@example.com' end,
   'role','authenticated','is_anonymous',false)::text,true);
end
$$;
create function pg_temp.attend_state() returns jsonb language sql as $$
 select public.tournament_desk_state(current_setting('att.event')::uuid)
$$;
create function pg_temp.attend_op(kind text,args jsonb) returns void language sql as $$
 select public.admin_tournament_desk(current_setting('att.event')::uuid,(pg_temp.attend_state()->>'revision')::int,kind,args)
$$;
create function pg_temp.mark(present jsonb,expected jsonb) returns void language sql as $$
 select pg_temp.attend_op('attendance',jsonb_build_object('team',current_setting('att.team'),'present',present,'expected',expected))
$$;
create function pg_temp.team() returns jsonb language sql as $$
 select x from jsonb_array_elements(pg_temp.attend_state()->'teams') x where x->>'id'=current_setting('att.team')
$$;
select ok((select relrowsecurity from pg_class where oid='public.tournament_teams'::regclass),'RLS covers the attendance column');
select ok(not has_column_privilege('authenticated','public.tournament_teams','present_players','UPDATE'),'No direct attendance update grant');
select ok(not has_column_privilege('authenticated','public.tournament_teams','present_players','SELECT'),'No direct attendance read grant');
select ok(not has_function_privilege('anon','public.admin_tournament_desk(uuid,integer,text,jsonb)','EXECUTE'),'Anonymous cannot call the writer');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
  where oid='public.admin_tournament_desk(uuid,integer,text,jsonb)'::regprocedure),'The desk writer is a definer with empty search_path');

set local role authenticated;
select pg_temp.attend_as(1);
select set_config('att.event',public.admin_create_tournament('Dummy attendance')::text,true);
select public.admin_import_tournament_teams(current_setting('att.event')::uuid,0,
 '[{"name":"A","players":["Ana","Bea","Cai"]},{"name":"B","players":["B1"]},{"name":"C","players":["C1"]},{"name":"D","players":["D1"]}]');
select public.admin_confirm_tournament_draw(current_setting('att.event')::uuid,1,gen_random_uuid(),1,
 (select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(current_setting('att.event')::uuid),jsonb_array_elements(teams)x));
select pg_temp.attend_op('settings','{"courts":1,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
select set_config('att.team',(select x->>'id' from jsonb_array_elements(pg_temp.attend_state()->'teams')x where x->>'name'='A'),true);
select set_config('att.old',public.tournament_desk_poll(current_setting('att.event')::uuid)::text,true);
select throws_ok($$select pg_temp.mark('[1,1]','[]')$$,'P0001','invalid_attendance','Duplicate positions rejected');
select throws_ok($$select pg_temp.mark('[4]','[]')$$,'P0001','invalid_attendance','Out-of-roster position rejected');
select pg_temp.mark('[1]','[]');
select is(pg_temp.team()->'present_players','[1]'::jsonb,'Admin sees saved player positions');
select ok(pg_temp.team()->>'arrived' is not null,'First player marks their team here');
select set_config('att.time',pg_temp.team()->>'arrived',true);
select throws_ok($$select pg_temp.mark('[2]','[]')$$,'P0001','tournament_stale','Stale Undo cannot overwrite a concurrent change');
select ok(public.tournament_desk_poll(current_setting('att.event')::uuid)->'hashes'->>'teams'
 <> current_setting('att.old')::jsonb->'hashes'->>'teams','Team fingerprint changes');
select set_config('att.match',(select x->>'id' from jsonb_array_elements(pg_temp.attend_state()->'fixtures')x
  where current_setting('att.team') in (x->>'team_a',x->>'team_b') limit 1),true);
select ok(public.tournament_desk_poll(current_setting('att.event')::uuid)->'hashes'->'fixtures'->>current_setting('att.match')
 <> current_setting('att.old')::jsonb->'hashes'->'fixtures'->>current_setting('att.match'),'Fixture fingerprint changes');
select set_config('att.other',(select case when x->>'team_a'=current_setting('att.team') then x->>'team_b' else x->>'team_a' end
  from jsonb_array_elements(pg_temp.attend_state()->'fixtures')x where x->>'id'=current_setting('att.match')),true);
select pg_temp.attend_op('arrival',jsonb_build_object('team',current_setting('att.other'),'arrived',true));
select lives_ok($$select pg_temp.attend_op('call',jsonb_build_object('match',current_setting('att.match'),'court',1))$$,'A partial team is callable');
select pg_temp.attend_op('assign','{"court":1,"email":"attendance-scorer@example.com"}');
select set_config('att.public',(public.admin_set_tournament_publication(current_setting('att.event')::uuid,0,true,false)->>'code'),true);
set local role anon;
select ok(public.get_tournament_public_board(current_setting('att.public')) is not null
  and public.get_tournament_public_board(current_setting('att.public'))::text !~ '"(present_players|attendance)"[[:space:]]*:|"Bea"|"Cai"',
  'Spectators receive neither attendance fields nor missing player names');
set local role authenticated;
select pg_temp.attend_as(2);
select is(pg_temp.attend_state()->'teams','[]'::jsonb,'Scorer has no roster-wide attendance');
select ok((pg_temp.attend_state()->'fixtures')::text like '%"missing": ["Bea", "Cai"]%','Assigned scorer receives the short-team warning');
select throws_ok($$select pg_temp.mark('[1,2]','[1]')$$,'P0001','not_admin','Assigned scorer cannot write attendance');
select pg_temp.attend_as(1);
select throws_ok($$select pg_temp.mark('[]','[1]')$$,'P0001','team_busy','A reserved team cannot have its last arrival cleared');
select set_config('att.called',public.tournament_desk_poll(current_setting('att.event')::uuid)::text,true);
select pg_temp.mark('[1,2]','[1]');
select is(pg_temp.team()->>'arrived',current_setting('att.time'),'Late player preserves the original team arrival time');
select ok(public.tournament_desk_poll(current_setting('att.event')::uuid)->'hashes'->>'teams'
 <> current_setting('att.called')::jsonb->'hashes'->>'teams','Teams hash changes while the arrival time stays the same');
select ok(public.tournament_desk_poll(current_setting('att.event')::uuid)->'hashes'->'fixtures'->>current_setting('att.match')
 <> current_setting('att.called')::jsonb->'hashes'->'fixtures'->>current_setting('att.match'),'Called fixture hash changes for a late player');
select pg_temp.attend_op('cancel',jsonb_build_object('match',current_setting('att.match')));
select public.admin_archive_tournament(current_setting('att.event')::uuid,(pg_temp.attend_state()->>'revision')::int,true);
select throws_ok($$select pg_temp.mark('[1,2,3]','[1,2]')$$,'P0001','tournament_archived','Archived attendance is read-only through RPC');
reset role;
select throws_ok($$update public.tournament_teams set present_players=array[1] where id=current_setting('att.team')::uuid$$,
 'P0001','tournament_archived','The table archive trigger protects the new column');
select * from finish();
rollback;
