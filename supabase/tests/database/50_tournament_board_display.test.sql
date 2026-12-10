-- D48 (UD-9): each public board keeps its own language and theme (Public board › Display).
begin;
select plan(38);

insert into auth.users(id, instance_id, aud, role, email, is_anonymous) values
  ('d4500000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'display-admin@example.com', false),
  ('d4500000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'display-organizer@example.com', false),
  ('d4500000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'display-scorer@example.com', false);
insert into private.platform_admins(email) values ('display-admin@example.com');
insert into public.clubs(id, name, created_by) values
  ('d4500000-0000-0000-0000-000000000010', 'Display dummy club', 'd4500000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id, user_id, role) values
  ('d4500000-0000-0000-0000-000000000010', 'd4500000-0000-0000-0000-000000000002', 'owner');

create function pg_temp.as_user(role_name text, n integer) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', 'd4500000-0000-0000-0000-' || lpad(n::text, 12, '0'),
    'email', 'display-' || role_name || '@example.com', 'role', 'authenticated', 'is_anonymous', false)::text, true)
$$;
create function pg_temp.id() returns uuid language sql as $$ select current_setting('display.id')::uuid $$;
create function pg_temp.rev() returns integer language sql as $$
  select (public.admin_get_tournament_publication(pg_temp.id())->>'revision')::integer
$$;
create function pg_temp.board() returns jsonb language sql as $$
  select public.get_tournament_public_board(current_setting('display.code'))->'board'
$$;
create function pg_temp.row() returns public.tournament_publications language sql as $$
  select * from public.tournament_publications where tournament_id=pg_temp.id()
$$;

-- Schema: defaults and checks on the columns, and the table stays RPC-only.
select col_default_is('public', 'tournament_publications', 'display_locale', 'en', 'language defaults to English');
select col_default_is('public', 'tournament_publications', 'display_theme', 'light', 'theme defaults to Light');
select col_not_null('public', 'tournament_publications', 'display_locale', 'language is required');
select col_not_null('public', 'tournament_publications', 'display_theme', 'theme is required');
select ok(not exists (
  select 1 from unnest(array['anon','authenticated']) roles(role_name)
  cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) privileges(privilege)
  where has_table_privilege(role_name, 'public.tournament_publications', privilege)
), 'no direct table privileges for anon or authenticated');
select ok(not has_function_privilege('anon', 'public.admin_set_tournament_board_display(uuid,integer,text,text)', 'execute'),
  'anon cannot set the board display');
select ok(has_function_privilege('authenticated', 'public.admin_set_tournament_board_display(uuid,integer,text,text)', 'execute'),
  'signed-in users reach the setter, which checks the admin itself');
select ok(not has_function_privilege('anon', 'public.admin_get_tournament_publication(uuid)', 'execute'),
  'anon cannot read board settings');

-- A drawn event with a scorer on court 1; no publication row yet.
select pg_temp.as_user('admin', 1);
select set_config('display.id', public.admin_create_tournament('Display dummy cup', '2026-12-15', 2)::text, true);
select public.admin_import_tournament_teams(pg_temp.id(), 0, (
  select jsonb_agg(jsonb_build_object('name', 'Dummy team ' || i, 'players', jsonb_build_array('Dummy player ' || i)))
  from generate_series(1, 4) i));
select public.admin_confirm_tournament_draw(pg_temp.id(), 1, gen_random_uuid(), 1, (
  select jsonb_agg(ids order by bucket) from (
    select bucket, jsonb_agg(id order by name) ids
    from (select id, name, ntile(2) over(order by name) bucket from public.tournament_teams where tournament_id=pg_temp.id()) teams
    group by bucket) pools));
select public.admin_tournament_desk(pg_temp.id(), 2, 'settings',
  '{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
select public.admin_tournament_desk(pg_temp.id(), 3, 'assign', '{"court":1,"email":"display-scorer@example.com"}');

-- Platform admin: defaults before the row exists, then validation.
select is(public.admin_get_tournament_publication(pg_temp.id())->>'locale', 'en', 'default language before any setting');
select is(public.admin_get_tournament_publication(pg_temp.id())->>'theme', 'light', 'default theme before any setting');
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, 'es', 'light')$$,
  'P0001', 'invalid_publication', 'an unknown language is refused');
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, 'en', 'system')$$,
  'P0001', 'invalid_publication', 'an unknown theme is refused');
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, null, 'dark')$$,
  'P0001', 'invalid_publication', 'a missing language is refused');
select throws_ok($$select public.admin_set_tournament_board_display(gen_random_uuid(), 0, 'en', 'light')$$,
  'P0001', 'tournament_not_found', 'an unknown event is refused');

-- Publish, then read the public board as anon with the default display.
select public.admin_set_tournament_publication(pg_temp.id(), 0, true, false);
select set_config('display.code', public.admin_get_tournament_publication(pg_temp.id())->>'code', true);
select set_config('display.builds', (pg_temp.row()).derived_builds::text, true);
select set_config('display.version', (pg_temp.row()).version::text, true);
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(pg_temp.board()->'event'->'display', '{"locale":"en","theme":"light"}'::jsonb, 'anon: a published board shows the default display');
reset role;

-- Saved values.
select pg_temp.as_user('admin', 1);
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, 'fil', 'dark')$$,
  'P0001', 'publication_stale', 'a stale revision is refused');
select is(public.admin_set_tournament_board_display(pg_temp.id(), pg_temp.rev(), 'fil', 'dark') - 'code',
  jsonb_build_object('enabled', true, 'show_players', false, 'revision', 2, 'locale', 'fil', 'theme', 'dark'),
  'the setter returns the saved settings with the next revision');
select is((pg_temp.row()).display_locale || ' ' || (pg_temp.row()).display_theme, 'fil dark', 'language and theme are stored');
select is((pg_temp.row()).derived_builds::text, current_setting('display.builds'), 'a display change does not rebuild standings');
select ok((pg_temp.row()).version > current_setting('display.version')::bigint, 'the snapshot version bumps');
select ok(not (pg_temp.row()).dirty and not (pg_temp.row()).derived_dirty, 'the board is refreshed at once');

select set_config('request.jwt.claims', '', true);
set local role anon;
select is(pg_temp.board()->'event'->'display', '{"locale":"fil","theme":"dark"}'::jsonb, 'anon: the public snapshot carries the saved display');
select is(public.get_tournament_public_board(current_setting('display.code'))->>'kind', 'snapshot', 'anon: a first read gets the full snapshot');
reset role;

-- Publishing keeps the display: show names, unpublish (no snapshot), publish again.
select pg_temp.as_user('admin', 1);
select public.admin_set_tournament_publication(pg_temp.id(), pg_temp.rev(), true, true, true);
select is(pg_temp.board()->'event'->'display'->>'locale', 'fil', 'showing names keeps the display');
select public.admin_set_tournament_publication(pg_temp.id(), pg_temp.rev(), false, true);
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(public.get_tournament_public_board(current_setting('display.code')), null::jsonb, 'anon: an unpublished board shows nothing, display included');
reset role;
select pg_temp.as_user('admin', 1);
select is(public.admin_get_tournament_publication(pg_temp.id())->>'theme', 'dark', 'unpublishing keeps the display setting');
select public.admin_set_tournament_board_display(pg_temp.id(), pg_temp.rev(), 'en', 'dark');
select is((pg_temp.row()).snapshot, null::jsonb, 'a display change on an unpublished board builds no snapshot');
select public.admin_set_tournament_publication(pg_temp.id(), pg_temp.rev(), true, true);
select is(pg_temp.board()->'event'->'display', '{"locale":"en","theme":"dark"}'::jsonb, 'publishing again shows the display saved while unpublished');
select ok(pg_temp.board()->'event' ?& array['name','date','courts','players_visible','qualifiers_per_pool'],
  'the earlier event keys stay in the snapshot');

-- A score change rebuilds the board and keeps the display.
update public.tournament_publications set dirty=true, derived_dirty=true where tournament_id=pg_temp.id();
select private.t5_refresh(pg_temp.id());
select is(pg_temp.board()->'event'->'display'->>'theme', 'dark', 'a full rebuild keeps the display');

-- Organizer (club owner, not admin) and the assigned scorer.
select pg_temp.as_user('organizer', 2);
set local role authenticated;
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, 'en', 'light')$$,
  'P0001', 'not_admin', 'organizer cannot set the board display');
select throws_ok($$select public.admin_get_tournament_publication(pg_temp.id())$$,
  'P0001', 'not_admin', 'organizer cannot read board settings');
reset role;
select pg_temp.as_user('scorer', 3);
set local role authenticated;
select ok(public.tournament_scorer_events() @> jsonb_build_array(jsonb_build_object('id', pg_temp.id())), 'the scorer is assigned to this event');
select throws_ok($$select public.admin_set_tournament_board_display(pg_temp.id(), 0, 'en', 'light')$$,
  'P0001', 'not_admin', 'scorer cannot set the board display');
select throws_ok($$select public.admin_get_tournament_publication(pg_temp.id())$$,
  'P0001', 'not_admin', 'scorer cannot read board settings');
reset role;
select is((pg_temp.row()).display_locale, 'en', 'refused calls change nothing');

-- A draft event can store a display; there is no public board until it is drawn and published.
select pg_temp.as_user('admin', 1);
select set_config('display.draft', public.admin_create_tournament('Display dummy draft', null, 1)::text, true);
select is(public.admin_set_tournament_board_display(current_setting('display.draft')::uuid, 0, 'fil', 'light')->>'locale', 'fil',
  'a draft can store its board display');
select is((select snapshot from public.tournament_publications where tournament_id=current_setting('display.draft')::uuid), null::jsonb,
  'a draft has no public snapshot');

select * from finish();
rollback;
