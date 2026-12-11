-- D44/T1: local dummy data only. Every RPC checks admin, including private reads.
begin;
select no_plan();
create function pg_temp.as_user(p_id uuid, p_email text, p_anonymous boolean default false)
returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_id, 'email', p_email, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.admin() returns void language sql as $$
  select pg_temp.as_user('d4400000-0000-0000-0000-000000000001', 't1-admin@example.com');
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'no error'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
insert into auth.users(id, instance_id, aud, role, email, is_anonymous) values
 ('d4400000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t1-admin@example.com',false),
 ('d4400000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t1-org@example.com',false),
 ('d4400000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,true);
insert into private.platform_admins(email) values ('t1-admin@example.com');
-- A real regular club organizer, not just an unrelated signed-in user.
insert into public.clubs(id, name, created_by) values ('d4400000-0000-0000-0000-000000000010', 'Dummy club', 'd4400000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id, user_id, role) values ('d4400000-0000-0000-0000-000000000010', 'd4400000-0000-0000-0000-000000000002','owner');

select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.tournaments'::regclass,'public.tournament_teams'::regclass)), 'RLS enabled on both tables');
select ok(not has_table_privilege('authenticated','public.tournaments','SELECT') and not has_table_privilege('authenticated','public.tournament_teams','SELECT'), 'No direct authenticated reads, even for admins');
select ok(not has_table_privilege('anon','public.tournaments','SELECT') and not has_table_privilege('anon','public.tournament_teams','SELECT'), 'Drafts are not public');
select ok(not has_table_privilege('authenticated','public.tournaments','INSERT') and not has_table_privilege('authenticated','public.tournament_teams','UPDATE') and not has_table_privilege('authenticated','public.tournament_teams','DELETE'), 'Direct writes revoked');
select is((select count(*)::integer from public.club_staff where user_id = 'd4400000-0000-0000-0000-000000000001'), 0, 'Admin has no club');

create temp table rpc_checks(sig text, stmt text);
insert into rpc_checks values
 ('public.admin_create_tournament(text,date,integer)', $$select public.admin_create_tournament('Denied')$$),
 ('public.admin_list_tournaments()', $$select public.admin_list_tournaments()$$),
 ('public.admin_get_tournament(uuid)', $$select public.admin_get_tournament('d4400000-0000-0000-0000-000000000099')$$),
 ('public.admin_update_tournament(uuid,integer,text,date,integer,jsonb,jsonb,jsonb)', $$select public.admin_update_tournament('d4400000-0000-0000-0000-000000000099',0,'Denied')$$),
 ('public.admin_save_tournament_team(uuid,integer,text,text[],uuid,text[])', $$select public.admin_save_tournament_team('d4400000-0000-0000-0000-000000000099',0,'Denied',array['Player'])$$),
 ('public.admin_remove_tournament_team(uuid,integer,uuid)', $$select public.admin_remove_tournament_team('d4400000-0000-0000-0000-000000000099',0,'d4400000-0000-0000-0000-000000000098')$$),
 ('public.admin_import_tournament_teams(uuid,integer,jsonb)', $$select public.admin_import_tournament_teams('d4400000-0000-0000-0000-000000000099',0,'[]')$$);
grant select on rpc_checks to authenticated, anon;
select ok(not has_function_privilege('anon',sig,'EXECUTE'), 'Signed-out cannot execute ' || sig) from rpc_checks;
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = sig::regprocedure), 'Definer with empty search_path: ' || sig) from rpc_checks;
select pg_temp.as_user('d4400000-0000-0000-0000-000000000002','t1-org@example.com');
select is(pg_temp.err(stmt), 'P0001 not_admin', 'Organizer denied: ' || sig) from rpc_checks;
reset role;
select pg_temp.as_user('d4400000-0000-0000-0000-000000000003','t1-admin@example.com',true);
select is(pg_temp.err(stmt), 'P0001 not_admin', 'Anonymous session denied even with admin email: ' || sig) from rpc_checks;
reset role;
set local role anon;
select ok(pg_temp.err(stmt) like '42501%', 'Signed-out direct RPC denied: ' || sig) from rpc_checks;
reset role;

select pg_temp.admin();
create temp table draft as select public.admin_create_tournament('  Dummy Cup  ') id;
grant select on draft to authenticated;
select is((select name from public.admin_get_tournament((select id from draft))), 'Dummy Cup', 'Admin creates and opens draft without a club');
select is((select event_date from public.admin_get_tournament((select id from draft))), null::date, 'Date optional');
select is((select court_count from public.admin_get_tournament((select id from draft))), null::integer, 'Courts optional');
select is((select teams from public.admin_get_tournament((select id from draft))), '[]'::jsonb, 'Empty roster persists');
select ok(exists(select 1 from public.admin_list_tournaments() where id = (select id from draft)), 'Admin lists drafts');
select lives_ok($$select public.admin_update_tournament((select id from draft),0,'Edited','2027-01-15',4)$$, 'Admin edits details');
select is((select name from public.admin_get_tournament((select id from draft))), 'Edited', 'Details reload');
select lives_ok($$select public.admin_update_tournament((select id from draft),1,'Edited',null,null)$$, 'Optional details can be cleared');
select is((select court_count from public.admin_get_tournament((select id from draft))), null::integer, 'Clearing persists');
select ok(pg_temp.err($$select public.admin_create_tournament('  ')$$) like '23514%', 'Blank name refused');
select ok(pg_temp.err($$select public.admin_create_tournament(E'\t\n')$$) like '23514%', 'Whitespace-only name refused');
select ok(pg_temp.err($$select public.admin_create_tournament(null)$$) like '23502%', 'Null name refused');
select ok(pg_temp.err($$select public.admin_create_tournament(repeat('x',121))$$) like '23514%', 'Long name refused');
select ok(pg_temp.err($$select public.admin_create_tournament('Bad',null,0)$$) like '23514%', 'Invalid courts refused');
select ok(pg_temp.err($$select public.admin_create_tournament('Bad',null,65)$$) like '23514%', 'Court safety limit enforced');
select is(pg_temp.err($$select public.admin_update_tournament((select id from draft),0,'Stale')$$), 'P0001 tournament_stale', 'Stale writes refused');

select is(public.admin_import_tournament_teams((select id from draft),2,'[{"name":" North ","players":[" Ana ","Bea","Cai"]},{"name":"Solo","players":["Dan"]}]'),2,'Atomic import accepts squad and one-player draft entry');
select is((select r->>'name' from public.admin_get_tournament((select id from draft)), jsonb_array_elements(teams) r where r->>'name' = 'North'), 'North', 'Imported name trimmed');
select is((select r->'players' from public.admin_get_tournament((select id from draft)), jsonb_array_elements(teams) r where r->>'name' = 'North'), '["Ana","Bea","Cai"]'::jsonb, 'Player list preserved and trimmed');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'[{"name":"Valid first","players":["Eli"]},{"name":"Broken","players":[]}]')$$), 'P0001 invalid_tournament_roster', 'Invalid second row refuses whole import');
select is((select jsonb_array_length(teams) from public.admin_get_tournament((select id from draft))),2,'No partial import; saved roster intact');
select is((select revision from public.admin_get_tournament((select id from draft))),3,'Rejected import does not bump revision');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'{}')$$), 'P0001 invalid_tournament_roster','Reject object payload');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'[{"name":"Bad","players":[3]}]')$$), 'P0001 invalid_tournament_roster','Reject non-string player');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'[{"name":"Bad","players":[null]}]')$$), 'P0001 invalid_tournament_roster','Reject null player');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'[{"name":"Bad","players":[" "]}]')$$), 'P0001 invalid_tournament_roster','Reject blank player');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),3,'[]')$$), 'P0001 invalid_tournament_roster','Reject empty import');
select ok(pg_temp.err($$select public.admin_save_tournament_team((select id from draft),3,'Bad',array[]::text[])$$) like '23502%', 'Empty manual player list refused');
select ok(pg_temp.err($$select public.admin_save_tournament_team((select id from draft),3,'Bad',array[''])$$) like '23514%', 'Blank manual player refused');
select ok(pg_temp.err($$select public.admin_save_tournament_team((select id from draft),3,'Bad',array[E'\t'])$$) like '23514%', 'Whitespace-only player refused');
select lives_ok($$select public.admin_save_tournament_team((select id from draft),3,'South',array['Eli','Faye'])$$, 'Manual add works');
select lives_ok($$select public.admin_save_tournament_team((select id from draft),4,'West',array['Eli','Faye','Gail'],(select (teams->0->>'id')::uuid from public.admin_get_tournament((select id from draft))))$$, 'Manual edit supports squad');
select lives_ok($$select public.admin_remove_tournament_team((select id from draft),5,(select (teams->0->>'id')::uuid from public.admin_get_tournament((select id from draft))))$$, 'Remove works');
select is((select jsonb_array_length(teams) from public.admin_get_tournament((select id from draft))),2,'Remove persists');
select is(pg_temp.err($$select public.admin_save_tournament_team((select id from draft),6,'Bad',array['Player'],'d4400000-0000-0000-0000-000000000098')$$), 'P0001 tournament_team_not_found','Cannot update unrelated entry');
select is(pg_temp.err($$select public.admin_remove_tournament_team((select id from draft),6,'d4400000-0000-0000-0000-000000000098')$$), 'P0001 tournament_team_not_found','Cannot remove unrelated entry');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),5,'[{"name":"Stale","players":["Player"]}]')$$), 'P0001 tournament_stale','Stale import refused');
select is(public.admin_import_tournament_teams((select id from draft),6,(select jsonb_agg(jsonb_build_object('name','Dummy ' || n,'players',array['Player ' || n])) from generate_series(1,62)n)),62,'Draft can reach 64 teams');
select is(pg_temp.err($$select public.admin_save_tournament_team((select id from draft),7,'Over limit',array['Player'])$$), 'P0001 tournament_roster_limit','65th manual entry denied');
select is(pg_temp.err($$select public.admin_import_tournament_teams((select id from draft),7,'[{"name":"Over limit","players":["Player"]}]')$$), 'P0001 tournament_roster_limit','Over-capacity import denied');
select is((select jsonb_array_length(teams) from public.admin_get_tournament((select id from draft))),64,'Cap failure preserves roster');
select ok(pg_temp.err('select * from public.tournaments') like '42501%', 'Admin cannot bypass RPC read');
reset role;
delete from private.platform_admins where email = 't1-admin@example.com';
select pg_temp.admin();
select is(pg_temp.err(stmt),'P0001 not_admin','Revoked admin denied: ' || sig) from rpc_checks;
reset role;
select is((select created_by from public.tournaments where id = (select id from draft)),
  'd4400000-0000-0000-0000-000000000001'::uuid, 'Draft records its creator');
select lives_ok($$delete from auth.users where id = 'd4400000-0000-0000-0000-000000000001'$$,
  'The creator account can be deleted');
select ok(exists(select 1 from public.tournaments where id = (select id from draft) and created_by is null),
  'Draft stays with its creator reference cleared');
select is((select count(*)::integer from public.tournament_teams where tournament_id = (select id from draft)),
  64, 'Deleting the creator keeps the roster');
select * from finish();
rollback;
