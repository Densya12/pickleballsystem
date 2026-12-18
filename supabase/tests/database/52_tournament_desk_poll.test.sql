-- Batch C (P1): tournament_desk_poll returns tournament_desk_state in parts, and only what changed.
begin;
select no_plan();
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d5c00000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','poll-admin@example.com',false),
('d5c00000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','poll-scorer@example.com',false),
('d5c00000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','poll-other@example.com',false);
insert into private.platform_admins(email) values('poll-admin@example.com');
create function pg_temp.as_user(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','d5c00000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 'poll-admin@example.com' when 2 then 'poll-scorer@example.com' else 'poll-other@example.com' end,'role','authenticated','is_anonymous',false)::text,true);
 perform set_config('role','authenticated',true);
end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.eid() returns uuid language sql as $$select current_setting('poll.id')::uuid$$;
create function pg_temp.op(k text,a jsonb) returns void language sql as $$select public.admin_tournament_desk(pg_temp.eid(),(public.tournament_desk_state(pg_temp.eid())->>'revision')::integer,k,a)$$;
create function pg_temp.score(m uuid,k text,a jsonb default '{}') returns jsonb language sql as $$
 select public.tournament_score(m,(select (x->>'score_revision')::integer from jsonb_array_elements(public.tournament_desk_state(pg_temp.eid())->'fixtures')x where x->>'id'=m::text),gen_random_uuid(),k,a)$$;
-- The client's merge (src/lib/tournament/deskPoll.ts): remember every fingerprint the answer carries.
create function pg_temp.known(k jsonb,r jsonb) returns jsonb language sql as $$
 select case when r->>'kind'='unchanged' then k else jsonb_build_object('all',r->>'all','meta',r->'hashes'->>'meta','teams',r->'hashes'->>'teams',
  'audit',coalesce(r->'hashes'->>'audit',k->>'audit'),'order',r->'hashes'->>'order','fixtures',coalesce(k->'fixtures','{}')||(r->'hashes'->'fixtures')) end$$;
create function pg_temp.poll(audit boolean default false) returns jsonb language plpgsql as $$
declare r jsonb;begin
 r:=public.tournament_desk_poll(pg_temp.eid(),coalesce(nullif(current_setting('poll.known',true),''),'{}')::jsonb,audit);
 perform set_config('poll.known',pg_temp.known(coalesce(nullif(current_setting('poll.known',true),''),'{}')::jsonb,r)::text,true);
 return r;
end$$;
create function pg_temp.forget() returns void language sql as $$select set_config('poll.known','{}',true)$$;

-- Who may call it.
select ok((select not prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid='public.tournament_desk_poll(uuid,jsonb,boolean)'::regprocedure),'Invoker with an empty search path');
select ok(not has_function_privilege('anon','public.tournament_desk_poll(uuid,jsonb,boolean)','EXECUTE'),'anon cannot call it');
select ok(has_function_privilege('authenticated','public.tournament_desk_poll(uuid,jsonb,boolean)','EXECUTE'),'signed-in users can call it');
select pg_temp.as_user(3);
select is(pg_temp.err($$select public.tournament_desk_poll(gen_random_uuid())$$),'tournament_forbidden','A club organizer is refused, as by tournament_desk_state');

-- A drawn event: 4 teams, 6 matches, 2 courts.
reset role;
select pg_temp.as_user(1);
select set_config('poll.id',public.admin_create_tournament('Poll dummy')::text,true);
select public.admin_import_tournament_teams(pg_temp.eid(),0,'[{"name":"A","players":["a"]},{"name":"B","players":["b"]},{"name":"C","players":["c"]},{"name":"D","players":["d"]}]');
select public.admin_confirm_tournament_draw(pg_temp.eid(),1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(pg_temp.eid()),jsonb_array_elements(teams)x));
select pg_temp.op('settings','{"courts":2,"rest":1,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');

-- First poll: everything but the score log, in the same order as tournament_desk_state.
select pg_temp.forget();
select set_config('poll.r',pg_temp.poll()::text,true);
select is(current_setting('poll.r')::jsonb->>'kind','changes','First poll brings the state');
select is(current_setting('poll.r')::jsonb->'fixtures',public.tournament_desk_state(pg_temp.eid())->'fixtures','Same fixtures, same order');
select is(current_setting('poll.r')::jsonb->'ids',(select jsonb_agg(x->'id') from jsonb_array_elements(public.tournament_desk_state(pg_temp.eid())->'fixtures')x),'The fixture order');
select is(current_setting('poll.r')::jsonb->'teams',public.tournament_desk_state(pg_temp.eid())->'teams','Teams');
select is(current_setting('poll.r')::jsonb->'meta',public.tournament_desk_state(pg_temp.eid())-'audit'-'teams'-'fixtures'-'lineups','Settings, revision and assignments (line-ups are their own part)');
select ok(not (current_setting('poll.r')::jsonb ? 'audit'),'No score log unless asked');

-- Nothing changed: about 100 bytes.
select is(pg_temp.poll()->>'kind','unchanged','Nothing changed: unchanged');
select ok(octet_length(public.tournament_desk_poll(pg_temp.eid(),current_setting('poll.known')::jsonb)::text)<100,'The unchanged answer is tiny');

-- An arrival: teams and the meta (revision) change; fixtures whose reason changes come along, the rest don't.
do $$declare x jsonb;begin for x in select value from jsonb_array_elements(public.tournament_desk_state(pg_temp.eid())->'teams') loop perform pg_temp.op('arrival',jsonb_build_object('team',x->>'id','arrived',true));end loop;end$$;
select set_config('poll.r',pg_temp.poll()::text,true);
select ok(current_setting('poll.r')::jsonb ? 'teams' and current_setting('poll.r')::jsonb ? 'meta','Arrivals bring teams and the new revision');
select ok(not (current_setting('poll.r')::jsonb ? 'ids'),'Order unchanged: no id list');
select is(jsonb_array_length(current_setting('poll.r')::jsonb->'fixtures'),6,'Every fixture''s "waiting for arrival" reason cleared, so all 6 came');

-- A call and one point: only that match comes back (plus the others its teams now block).
select set_config('poll.m',public.tournament_desk_state(pg_temp.eid())->'fixtures'->0->>'id',true);
select pg_temp.op('call',jsonb_build_object('match',current_setting('poll.m'),'court',1));
select pg_temp.poll();
select pg_temp.score(current_setting('poll.m')::uuid,'start');
select pg_temp.poll();
select pg_temp.score(current_setting('poll.m')::uuid,'point','{"side":"a","delta":1}');
select set_config('poll.r',pg_temp.poll()::text,true);
select is((select jsonb_agg(x->>'id') from jsonb_array_elements(current_setting('poll.r')::jsonb->'fixtures')x),jsonb_build_array(current_setting('poll.m')),'A point brings back only the scored match');
select ok(not (current_setting('poll.r')::jsonb ? 'teams'),'Teams unchanged: not sent');
select is(current_setting('poll.r')::jsonb->'fixtures'->0->'games',jsonb_build_array(jsonb_build_object('a',1,'b',0)),'With its new score');

-- The score log only when a page asks, and only when it changed.
select ok(pg_temp.poll(true) ? 'audit','Score log sent when asked');
select is(pg_temp.poll(true)->>'kind','unchanged','Asked again, unchanged: nothing');
select is(pg_temp.poll()->>'kind','changes','Not asking any more changes the overall fingerprint');
select ok(not (public.tournament_desk_poll(pg_temp.eid(),current_setting('poll.known')::jsonb,true) ? 'audit'),'The score log isn''t sent again when it hasn''t changed');

-- Rest ends with no row changing: the fixture's fingerprint changes anyway (a trigger counter would miss this).
select pg_temp.score(current_setting('poll.m')::uuid,'point','{"side":"a","delta":1}');
select pg_temp.score(current_setting('poll.m')::uuid,'finalize');
select set_config('poll.r',pg_temp.poll()::text,true);
select ok(exists(select 1 from jsonb_array_elements(public.tournament_desk_state(pg_temp.eid())->'fixtures')x where x->>'ineligible'='rest'),'Right after the match its teams rest');
select pg_sleep(1.2);
select set_config('poll.r',pg_temp.poll()::text,true);
select is(current_setting('poll.r')::jsonb->>'kind','changes','After the rest time, the poll sees the change');
select ok(not exists(select 1 from jsonb_array_elements(current_setting('poll.r')::jsonb->'fixtures')x where x->>'ineligible'='rest'),'and the fixtures that were resting come back callable');

-- A scorer sees only their court and never the score log, as with tournament_desk_state.
select pg_temp.op('assign','{"court":2,"email":"poll-scorer@example.com"}');
select set_config('poll.m2',(select x->>'id' from jsonb_array_elements(public.tournament_desk_state(pg_temp.eid())->'fixtures')x where x->>'status'='scheduled' and x->>'ineligible' is null limit 1),true);
select pg_temp.op('call',jsonb_build_object('match',current_setting('poll.m2'),'court',2));
select pg_temp.as_user(2);
select pg_temp.forget();
select set_config('poll.r',pg_temp.poll(true)::text,true);
select is(current_setting('poll.r')::jsonb->'fixtures',public.tournament_desk_state(pg_temp.eid())->'fixtures','Scorer: same fixtures as tournament_desk_state (their court only)');
select is(jsonb_array_length(current_setting('poll.r')::jsonb->'fixtures'),1,'Scorer: one match');
select is(current_setting('poll.r')::jsonb->'audit','[]'::jsonb,'Scorer: never the score log');
select is(pg_temp.poll(true)->>'kind','unchanged','Scorer: unchanged when nothing changed');

select * from finish();
rollback;
