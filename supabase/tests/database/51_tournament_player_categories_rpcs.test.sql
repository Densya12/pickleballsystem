-- T8 batch 5 (20261216120000, draft D47, RD-13): the draft RPCs read and write player categories.
-- Per role: anon, a club organizer and an assigned scorer are refused; the platform admin saves
-- labels, a rule and one label per player, and invalid ones are refused. Dummy names only.
begin;
select plan(61);

insert into auth.users(id, instance_id, aud, role, email, is_anonymous) values
  ('d4510500-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't8b5-admin@example.com', false),
  ('d4510500-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't8b5-organizer@example.com', false),
  ('d4510500-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't8b5-scorer@example.com', false);
insert into private.platform_admins(email) values ('t8b5-admin@example.com');
insert into public.clubs(id, name, created_by) values
  ('d4510500-0000-0000-0000-000000000010', 'Categories dummy club', 'd4510500-0000-0000-0000-000000000002');
insert into public.club_staff(club_id, user_id, role) values
  ('d4510500-0000-0000-0000-000000000010', 'd4510500-0000-0000-0000-000000000002', 'owner');

create function pg_temp.as_user(role_name text, n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', 'd4510500-0000-0000-0000-' || lpad(n::text, 12, '0'),
    'email', 't8b5-' || role_name || '@example.com', 'role', 'authenticated', 'is_anonymous', false)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.id(label text) returns uuid language sql as $$ select current_setting('t8b5.' || label)::uuid $$;
create function pg_temp.rev(label text) returns integer language sql security definer as $$
  select revision from public.tournaments where id = pg_temp.id(label) $$;
-- Event settings with the saved name, date and courts, as the Setup form sends them.
create function pg_temp.settings(label text, labels jsonb, rule jsonb default null, renames jsonb default null) returns void language sql as $$
  select public.admin_update_tournament(pg_temp.id(label), pg_temp.rev(label), 'Categories dummy ' || label, null, 2, labels, rule, renames) $$;
create function pg_temp.team(label text, name text) returns public.tournament_teams language sql security definer as $$
  select * from public.tournament_teams where tournament_id = pg_temp.id(label) and name = $2 $$;
create function pg_temp.saved(label text) returns public.tournaments language sql security definer as $$
  select * from public.tournaments where id = pg_temp.id(label) $$;
create function pg_temp.pools(label text) returns jsonb language sql security definer as $$
  select jsonb_agg(ids order by bucket) from (
    select bucket, jsonb_agg(id order by name) ids
    from (select id, name, ntile(2) over(order by name) bucket from public.tournament_teams where tournament_id = pg_temp.id(label)) teams
    group by bucket) pools $$;
create function pg_temp.state_team(label text, name text) returns jsonb language sql as $$
  select t from public.admin_get_tournament_state(pg_temp.id(label)) s, jsonb_array_elements(s.teams) t where t->>'name' = $2 $$;

-- Two drafts (main checks, legacy roster) and one drawn event that is published with names, then archived.
select pg_temp.as_user('admin', 1);
select set_config('t8b5.main', public.admin_create_tournament('Categories dummy main', null, 2)::text, true);
select set_config('t8b5.drawn', public.admin_create_tournament('Categories dummy drawn', null, 2)::text, true);
-- A legacy roster: saved before the event has categories.
select public.admin_import_tournament_teams(pg_temp.id('main'), 0,
  '[{"name":"Dummy legacy","players":["Dummy L1","Dummy L2"]}]');

-- anon: no EXECUTE on the changed RPCs or the new check; calling them is a permission error.
reset role;
select ok(not has_function_privilege('anon', f, 'EXECUTE'), 'anon has no EXECUTE on ' || f) from unnest(array[
  'public.admin_update_tournament(uuid,integer,text,date,integer,jsonb,jsonb,jsonb)',
  'public.admin_save_tournament_team(uuid,integer,text,text[],uuid,text[])',
  'public.admin_import_tournament_teams(uuid,integer,jsonb)',
  'public.admin_get_tournament_state(uuid)']) f;
select ok(not has_function_privilege(r, 'private.t8_team_categories(uuid,text[],text[])', 'EXECUTE'), r || ' has no EXECUTE on private.t8_team_categories')
  from unnest(array['anon', 'authenticated']) r;
select ok((select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where oid in (
  'public.admin_update_tournament(uuid,integer,text,date,integer,jsonb,jsonb,jsonb)'::regprocedure,
  'public.admin_save_tournament_team(uuid,integer,text,text[],uuid,text[])'::regprocedure)), 'The changed RPCs are definers with an empty search_path');
set local role anon;
select throws_ok($$select public.admin_update_tournament(gen_random_uuid(), 0, 'Denied', null, 2, '["Beginner"]')$$,
  '42501', null, 'anon cannot set categories');
select throws_ok($$select public.admin_save_tournament_team(gen_random_uuid(), 0, 'Denied', array['P1'], null, array['Beginner'])$$,
  '42501', null, 'anon cannot save a team with categories');
reset role;

-- Club organizer (signed in, not a platform admin).
select pg_temp.as_user('organizer', 2);
select throws_ok($$select public.admin_update_tournament(pg_temp.id('main'), 1, 'Denied', null, 2, '["Beginner"]')$$,
  'P0001', 'not_admin', 'organizer cannot set categories');
select throws_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), 1, 'Denied', array['P1'], null, array['Beginner'])$$,
  'P0001', 'not_admin', 'organizer cannot save a team with categories');
select throws_ok($$select public.admin_import_tournament_teams(pg_temp.id('main'), 1, '[{"name":"Denied","players":["P1"],"categories":["Beginner"]}]')$$,
  'P0001', 'not_admin', 'organizer cannot import categories');
select throws_ok($$select * from public.admin_get_tournament_state(pg_temp.id('main'))$$,
  'P0001', 'not_admin', 'organizer cannot read the roster with categories');
reset role;

-- The drawn event: four teams with categories, drawn, a scorer on court 1, published with player names.
select pg_temp.as_user('admin', 1);
select pg_temp.settings('drawn', '["Intermediate","Beginner"]', '{"Intermediate":1,"Beginner":1}');
select public.admin_import_tournament_teams(pg_temp.id('drawn'), pg_temp.rev('drawn'), (
  select jsonb_agg(jsonb_build_object('name', 'Dummy drawn ' || i, 'players', jsonb_build_array('Dummy D' || i || 'a', 'Dummy D' || i || 'b'),
    'categories', '["Intermediate","Beginner"]'::jsonb)) from generate_series(1, 4) i));
select public.admin_confirm_tournament_draw(pg_temp.id('drawn'), pg_temp.rev('drawn'), gen_random_uuid(), 1, pg_temp.pools('drawn'));
select public.admin_tournament_desk(pg_temp.id('drawn'), pg_temp.rev('drawn'), 'settings',
  '{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
select public.admin_tournament_desk(pg_temp.id('drawn'), pg_temp.rev('drawn'), 'assign', '{"court":1,"email":"t8b5-scorer@example.com"}');
select public.admin_set_tournament_publication(pg_temp.id('drawn'), 0, true, true, true);
select set_config('t8b5.code', public.admin_get_tournament_publication(pg_temp.id('drawn'))->>'code', true);
reset role;

-- Assigned scorer (court 1 of the drawn event).
select is((select count(*)::integer from public.tournament_scorers where tournament_id = pg_temp.id('drawn')
  and user_id = 'd4510500-0000-0000-0000-000000000003'), 1, 'The scorer is assigned to the drawn event');
select pg_temp.as_user('scorer', 3);
select throws_ok($$select public.admin_update_tournament(pg_temp.id('main'), 1, 'Denied', null, 2, '["Beginner"]')$$,
  'P0001', 'not_admin', 'scorer cannot set categories');
select throws_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), 1, 'Denied', array['P1'], null, array['Beginner'])$$,
  'P0001', 'not_admin', 'scorer cannot save a team with categories');
select throws_ok($$select public.admin_import_tournament_teams(pg_temp.id('main'), 1, '[{"name":"Denied","players":["P1"],"categories":["Beginner"]}]')$$,
  'P0001', 'not_admin', 'scorer cannot import categories');
reset role;

-- Platform admin: labels and a rule.
select pg_temp.as_user('admin', 1);
select lives_ok($$select pg_temp.settings('main', '[" Intermediate ","Beginner"]', '{"Intermediate":3,"Beginner":3}')$$, 'Labels and a rule save');
select is((pg_temp.saved('main')).player_categories, '["Intermediate","Beginner"]'::jsonb, 'Labels are saved trimmed, in order');
select is((pg_temp.saved('main')).team_composition, '{"Intermediate":3,"Beginner":3}'::jsonb, 'The rule is saved');
select is((select player_categories from public.admin_list_tournaments() where id = pg_temp.id('main')), '["Intermediate","Beginner"]'::jsonb,
  'The admin list reads the labels');
select throws_ok($$select pg_temp.settings('main', '["Intermediate","Beginner"]', '{"Advanced":3}')$$,
  'P0001', 'invalid_team_composition', 'A rule with an unknown label is refused');
select throws_ok($$select pg_temp.settings('main', '["Beginner","beginner"]')$$,
  'P0001', 'invalid_player_categories', 'A duplicate label in any case is refused');
select throws_ok($$select pg_temp.settings('main', (select jsonb_agg('Level ' || i) from generate_series(1, 9) i))$$,
  'P0001', 'invalid_player_categories', 'More than 8 labels are refused');
select throws_ok($$select pg_temp.settings('main', '["Intermediate","Beginner"]', '{"Intermediate":3,"Beginner":0}')$$,
  'P0001', 'invalid_team_composition', 'A count of 0 is refused');
select throws_ok($$select pg_temp.settings('main', '["Intermediate","Beginner"]', '{"Intermediate":40,"Beginner":40}')$$,
  'P0001', 'invalid_team_composition', 'A rule that adds up to more than a team can hold (64) is refused');
select throws_ok($$select pg_temp.settings('main', '["Intermediate",""]')$$,
  'P0001', 'invalid_player_categories', 'An empty label is refused');
select throws_ok($$select pg_temp.settings('main', jsonb_build_array(repeat('x', 41)))$$,
  'P0001', 'invalid_player_categories', 'A label of 41 characters is refused');
select throws_ok($$select pg_temp.settings('main', '["Intermediate",3]')$$,
  'P0001', 'invalid_player_categories', 'A label that is not text is refused');
select throws_ok($$select public.admin_update_tournament(pg_temp.id('main'), pg_temp.rev('main'), 'Categories dummy main', null, 2, null, '{"Beginner":2}')$$,
  'P0001', 'invalid_player_categories', 'A rule without its labels is refused');
select is((pg_temp.saved('main')).team_composition, '{"Intermediate":3,"Beginner":3}'::jsonb, 'Refused saves change nothing');
-- The Event details form (no categories) keeps the labels and the rule.
select public.admin_update_tournament(pg_temp.id('main'), pg_temp.rev('main'), 'Categories dummy main', '2026-12-20', 2);
select is((pg_temp.saved('main')).player_categories || jsonb_build_array((pg_temp.saved('main')).team_composition),
  '["Intermediate","Beginner",{"Intermediate":3,"Beginner":3}]'::jsonb, 'Event details keep the labels and the rule');

-- Roster: one label per player, same order as players.
select lives_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy one', array['A1','A2','A3'], null, array['intermediate','Beginner',null])$$,
  'A team with one label (or none) per player saves');
select is((pg_temp.team('main', 'Dummy one')).player_categories, array['Intermediate','Beginner',null]::text[], 'Labels are stored in the event''s spelling');
select throws_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy short', array['B1','B2'], null, array['Beginner'])$$,
  'P0001', 'invalid_player_categories', 'Fewer labels than players are refused');
select throws_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy unknown', array['C1'], null, array['Advanced'])$$,
  'P0001', 'invalid_player_categories', 'A label that is not one of the event''s is refused');
select lives_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy unset', array['D1','D2'], null, array[null,'  ']::text[])$$,
  'A team with every label unset saves');
select is((pg_temp.team('main', 'Dummy unset')).player_categories, null, 'All unset is stored as null');
-- The rule warns only: a team that breaks it still saves.
select lives_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy breaks rule',
  array['E1','E2','E3','E4','E5','E6'], null, array['Intermediate','Intermediate','Beginner','Beginner','Beginner','Beginner'])$$,
  'A team that breaks the rule (2 + 4, rule 3 + 3) saves');
-- Editing a team without categories clears them (its players may have changed).
select lives_ok($$select public.admin_save_tournament_team(pg_temp.id('main'), pg_temp.rev('main'), 'Dummy one', array['A1','A2'], (pg_temp.team('main','Dummy one')).id)$$,
  'Editing a team without labels saves');
select is((pg_temp.team('main', 'Dummy one')).player_categories, null, 'The edit cleared its labels');

-- Import: matching and mismatched lengths; any bad row rolls back the whole call.
select lives_ok($$select public.admin_import_tournament_teams(pg_temp.id('main'), pg_temp.rev('main'),
  '[{"name":"Dummy import","players":["F1","F2"],"categories":["Beginner",null]},{"name":"Dummy import plain","players":["G1"]}]')$$,
  'Import with and without categories saves');
select is((pg_temp.team('main', 'Dummy import')).player_categories, array['Beginner',null]::text[], 'Imported labels are saved');
select is((pg_temp.team('main', 'Dummy import plain')).player_categories, null, 'An imported row without categories stays null');
select throws_ok($$select public.admin_import_tournament_teams(pg_temp.id('main'), pg_temp.rev('main'),
  '[{"name":"Dummy fine","players":["H1"]},{"name":"Dummy long","players":["I1"],"categories":["Beginner","Beginner"]}]')$$,
  'P0001', 'invalid_player_categories', 'Import with more labels than players is refused');
select throws_ok($$select public.admin_import_tournament_teams(pg_temp.id('main'), pg_temp.rev('main'),
  '[{"name":"Dummy number","players":["J1"],"categories":[1]}]')$$,
  'P0001', 'invalid_player_categories', 'Import with a label that is not text is refused');
select is((pg_temp.team('main', 'Dummy fine')).id, null,
  'A refused import saves no row');
select is(pg_temp.state_team('main', 'Dummy import')->'categories', '["Beginner",null]'::jsonb, 'The roster read returns a team''s labels');

-- Renames move into saved teams; a removed label becomes not set.
select lives_ok($$select pg_temp.settings('main', '["Novice"]', '{"Novice":6}', '{"Beginner":"Novice"}')$$,
  'Rename Beginner to Novice and remove Intermediate');
select is((pg_temp.team('main', 'Dummy breaks rule')).player_categories, array[null,null,'Novice','Novice','Novice','Novice']::text[],
  'Renamed labels move, removed ones become not set');
select is((pg_temp.team('main', 'Dummy import')).player_categories, array['Novice',null]::text[], 'Imported teams follow the rename');
select throws_ok($$select pg_temp.settings('main', '["Novice"]', null, '{"Advanced":"Novice"}')$$,
  'P0001', 'invalid_player_categories', 'A rename from a label that was never saved is refused');
select lives_ok($$select pg_temp.settings('main', '["Novice"]')$$, 'Labels without a rule save');
select is((pg_temp.saved('main')).team_composition, null, 'The rule is removed');

-- Legacy roster: saved before categories, unchanged by every settings save.
select is((pg_temp.team('main', 'Dummy legacy')).player_categories, null, 'The legacy team still has no labels');
select is(pg_temp.state_team('main', 'Dummy legacy') - 'id', '{"name":"Dummy legacy","players":["Dummy L1","Dummy L2"]}'::jsonb,
  'The roster read of a legacy team has the T1 shape (no categories key)');

-- Archived event: every write is refused before the draft lock.
select public.admin_archive_tournament(pg_temp.id('drawn'), pg_temp.rev('drawn'), true);
select throws_ok($$select pg_temp.settings('drawn', '["Beginner"]')$$,
  'P0001', 'tournament_archived', 'Archived: categories are refused');
select throws_ok($$select public.admin_save_tournament_team(pg_temp.id('drawn'), pg_temp.rev('drawn'), 'Dummy late', array['K1'], null, array['Beginner'])$$,
  'P0001', 'tournament_archived', 'Archived: a team with categories is refused');
select throws_ok($$select public.admin_import_tournament_teams(pg_temp.id('drawn'), pg_temp.rev('drawn'), '[{"name":"Dummy late","players":["K1"],"categories":["Beginner"]}]')$$,
  'P0001', 'tournament_archived', 'Archived: an import with categories is refused');
reset role;

-- Public: the published board shows player names (opted in) but never a category.
set local role anon;
select set_config('request.jwt.claims', '', true);
select ok((public.get_tournament_public_board(current_setting('t8b5.code'))->'board')::text like '%Dummy D1a%', 'Public: player names are shown');
select ok((public.get_tournament_public_board(current_setting('t8b5.code'))->'board')::text !~ '(Intermediate|Beginner|categor)',
  'Public: no category label or key anywhere');
reset role;

select * from finish();
rollback;
