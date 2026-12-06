-- T8 batch 1 (20261212120100, draft D47): player categories and team composition, data model only.
-- No screen or RPC uses them yet (batch 5), so these are table and constraint checks. Dummy names only.
begin;
select plan(23);
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4520000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8c-admin@example.com',false);
insert into private.platform_admins(email) values('t8c-admin@example.com');
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
select set_config('request.jwt.claims','{"sub":"d4520000-0000-0000-0000-000000000001","email":"t8c-admin@example.com","role":"authenticated","is_anonymous":false}',true);
select set_config('t8c.id',public.admin_create_tournament('T8 dummy categories',null,2)::text,true);
create function pg_temp.eid() returns uuid language sql as $$select current_setting('t8c.id')::uuid$$;

-- anon and authenticated: no direct access to the new columns, no EXECUTE on the checks.
select ok(not has_column_privilege(r,c,col,p),r||' has no '||p||' on '||c||'.'||col)
from unnest(array['anon','authenticated'])r
cross join (values ('public.tournaments','player_categories'),('public.tournaments','team_composition'),('public.tournament_teams','player_categories')) v(c,col)
cross join unnest(array['SELECT','UPDATE'])p
where p='SELECT' or c='public.tournaments';
select ok(not has_function_privilege(r,f,'EXECUTE'),r||' has no EXECUTE on '||f)
from unnest(array['anon','authenticated'])r cross join unnest(array['private.t8_valid_categories(jsonb)','private.t8_valid_composition(jsonb,jsonb)'])f;

-- Owner (constraint level).
select is((select player_categories from public.tournaments where id=pg_temp.eid()),'[]'::jsonb,'A new event has no categories');
select ok(pg_temp.err($$update public.tournaments set player_categories='["Intermediate","intermediate"]' where id=pg_temp.eid()$$) like '%check constraint%','A duplicate label in any case is refused');
select ok(pg_temp.err($$update public.tournaments set player_categories=(select jsonb_agg('Level '||i) from generate_series(1,9)i) where id=pg_temp.eid()$$) like '%check constraint%','More than 8 labels are refused');
select lives_ok($$update public.tournaments set player_categories='["Intermediate","Beginner"]',team_composition='{"Intermediate":3,"Beginner":3}' where id=pg_temp.eid()$$,'Categories and a composition save');
select ok(pg_temp.err($$update public.tournaments set team_composition='{"Advanced":2}' where id=pg_temp.eid()$$) like '%check constraint%','A composition with an unknown label is refused');
select ok(pg_temp.err($$update public.tournaments set team_composition='{"Beginner":0}' where id=pg_temp.eid()$$) like '%check constraint%','A composition count of 0 is refused');
select ok(pg_temp.err($$insert into public.tournament_teams(tournament_id,name,players,player_categories) values(pg_temp.eid(),'Dummy two',array['P1','P2'],array['Beginner'])$$) like '%check constraint%','A team''s categories must match its players in length');
select lives_ok($$insert into public.tournament_teams(tournament_id,name,players,player_categories) values(pg_temp.eid(),'Dummy squad',array['P1','P2'],array['Intermediate',null])$$,'One label (or null) per player saves');
select lives_ok($$insert into public.tournament_teams(tournament_id,name,players) values(pg_temp.eid(),'Dummy unset',array['P3'])$$,'A team without categories (null) saves');
select * from finish();rollback;
