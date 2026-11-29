-- Phase 13 / D35: archive and restore ended sessions (public.archive_session,
-- public.unarchive_session). Archiving only hides a session from Home; its data
-- is unchanged and its players can still read it. All addresses are example.com.
-- Run: npm run test:db   (needs the local stack: npx supabase start)
begin;
select plan(42);

create function pg_temp.as_user(p_sub uuid, p_extra jsonb default '{}') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', p_sub, 'role', 'authenticated') || p_extra)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_owner() returns void language sql as $$ select pg_temp.as_user('a1300000-0000-0000-0000-000000000001') $$;
create function pg_temp.as_co() returns void language sql as $$ select pg_temp.as_user('a1300000-0000-0000-0000-000000000002') $$;
create function pg_temp.as_other() returns void language sql as $$ select pg_temp.as_user('a1300000-0000-0000-0000-000000000003') $$;
create function pg_temp.as_player() returns void language sql as $$ select pg_temp.as_user('a1300000-0000-0000-0000-000000000004', '{"is_anonymous": true}') $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text; v_state text;
begin
  execute p_sql;
  return 'no error';
exception when others then
  get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
  return case when v_state = 'P0001' then v_msg else v_state || ' ' || v_msg end;
end;
$$;
create function pg_temp.sid(p_key text) returns uuid language sql as $$ select current_setting('test.' || p_key)::uuid $$;
create function pg_temp.p(p_name text) returns uuid language sql as $$
  select id from public.session_players where session_id = pg_temp.sid('s') and display_name = 'P ' || p_name;
$$;
create function pg_temp.court(p_n integer) returns uuid language sql as $$ select id from public.courts where session_id = pg_temp.sid('s') and number = p_n $$;
create function pg_temp.game(p_number integer) returns uuid language sql as $$ select id from public.games where session_id = pg_temp.sid('s') and number = p_number $$;
-- Read as the test's owner, whatever the current role.
create function pg_temp.row(p_id uuid) returns public.sessions language sql security definer as $$ select * from public.sessions where id = p_id $$;
-- Everything archiving must not touch: the session (except the two archive
-- columns), its players, courts, games, payments and events.
create function pg_temp.state() returns text language sql security definer as $$
  select md5(
    (select (to_jsonb(s) - 'archived_at' - 'archived_by')::text from public.sessions s where s.id = current_setting('test.s')::uuid)
    || coalesce((select string_agg(to_jsonb(p)::text, ';' order by p.id) from public.session_players p where p.session_id = current_setting('test.s')::uuid), '')
    || coalesce((select string_agg(to_jsonb(c)::text, ';' order by c.id) from public.courts c where c.session_id = current_setting('test.s')::uuid), '')
    || coalesce((select string_agg(to_jsonb(g)::text, ';' order by g.id) from public.games g where g.session_id = current_setting('test.s')::uuid), '')
    || coalesce((select string_agg(to_jsonb(m)::text, ';' order by m.id) from public.payments m where m.session_id = current_setting('test.s')::uuid), '')
    || coalesce((select string_agg(to_jsonb(e)::text, ';' order by e.id) from public.events e where e.session_id = current_setting('test.s')::uuid), '')
  );
$$;

-- O: owner, C: co-organizer (same club), X: another club's owner, P: an anonymous player of the session.
insert into auth.users (id, instance_id, aud, role, email, is_anonymous) values
  ('a1300000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive.owner@example.com', false),
  ('a1300000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive.co@example.com', false),
  ('a1300000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive.other@example.com', false),
  ('a1300000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true);
insert into public.clubs (id, name, created_by) values
  ('ca130000-0000-0000-0000-000000000000', 'Archive Club', 'a1300000-0000-0000-0000-000000000001'),
  ('cb130000-0000-0000-0000-000000000000', 'Other Club', 'a1300000-0000-0000-0000-000000000003');
insert into public.club_staff (club_id, user_id, role) values
  ('ca130000-0000-0000-0000-000000000000', 'a1300000-0000-0000-0000-000000000001', 'owner'),
  ('ca130000-0000-0000-0000-000000000000', 'a1300000-0000-0000-0000-000000000002', 'organizer'),
  ('cb130000-0000-0000-0000-000000000000', 'a1300000-0000-0000-0000-000000000003', 'owner');

-- ---------------------------------------------------------------------------
-- Schema and privileges
-- ---------------------------------------------------------------------------
select has_column('public', 'sessions', 'archived_at', 'sessions.archived_at exists');
select has_column('public', 'sessions', 'archived_by', 'sessions.archived_by exists');
select col_is_null('public', 'sessions', 'archived_at', 'archived_at is nullable');
select col_hasnt_default('public', 'sessions', 'archived_at', 'archived_at has no default: new sessions start unarchived');
select ok(has_column_privilege('authenticated', 'public.sessions', 'archived_at', 'SELECT')
          and has_column_privilege('authenticated', 'public.sessions', 'archived_by', 'SELECT'),
  'Signed-in users may read the two columns (RLS still decides which rows)');
select ok(not has_column_privilege('authenticated', 'public.sessions', 'archived_at', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.sessions', 'archived_by', 'UPDATE')
          and not has_column_privilege('anon', 'public.sessions', 'archived_at', 'SELECT'),
  'Nobody writes them directly; anon can''t read them');
select ok(has_function_privilege('authenticated', 'public.archive_session(uuid)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.unarchive_session(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.archive_session(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.unarchive_session(uuid)', 'EXECUTE'),
  'The RPCs are for signed-in users only');

-- ---------------------------------------------------------------------------
-- Setup: S, an ended session with a game, a payment and a player's phone;
-- L, a live session; D, a draft. All in the owner's club.
-- ---------------------------------------------------------------------------
select pg_temp.as_owner();
select set_config('test.s', public.create_session('ca130000-0000-0000-0000-000000000000', 'Archive Night', now() - interval '3h', now() - interval '1h',
  1, 11, 'all_off', false, 100, true)::text, true);
select public.set_session_call_mode(pg_temp.sid('s'), 'wait');
select public.add_walk_in(pg_temp.sid('s'), 'P ' || n, 'unsure', 'later') from unnest(array['A', 'B', 'C', 'D']) n;
reset role;
update public.session_players set user_id = 'a1300000-0000-0000-0000-000000000004' where id = pg_temp.p('A');
select pg_temp.as_owner();
select public.call_next(pg_temp.court(1));
select public.finish_game(pg_temp.court(1), pg_temp.game(1), array[pg_temp.p('A'), pg_temp.p('B')]);
select public.confirm_payment(pg_temp.p('A'));
select public.end_session(pg_temp.sid('s'));
select set_config('test.l', public.create_session('ca130000-0000-0000-0000-000000000000', 'Live Night', now(), now() + interval '3h',
  1, 11, 'all_off', false, 0, true)::text, true);
select set_config('test.d', public.create_session('ca130000-0000-0000-0000-000000000000', 'Draft Night', now() + interval '1 day', now() + interval '1 day 3h',
  1, 11, 'all_off', false, 0, false)::text, true);
select is((pg_temp.row(pg_temp.sid('s'))).status || '/' || (pg_temp.row(pg_temp.sid('l'))).status || '/' || (pg_temp.row(pg_temp.sid('d'))).status,
  'ended/live/draft', 'Setup: one ended, one live, one draft session');
select ok((select count(*) from public.games where session_id = pg_temp.sid('s')) = 1
          and (select count(*) from public.payments where session_id = pg_temp.sid('s') and status = 'confirmed') = 1,
  'Setup: the ended session has a game and a confirmed payment');
select set_config('test.before', pg_temp.state(), true);
select ok((pg_temp.row(pg_temp.sid('s'))).archived_at is null, 'A new session starts unarchived');

-- ---------------------------------------------------------------------------
-- Refused: draft, live, other clubs, players, unknown ids
-- ---------------------------------------------------------------------------
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('d'))), 'session_not_ended', 'A draft can''t be archived');
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('l'))), 'session_not_ended', 'A live session can''t be archived');
select ok((pg_temp.row(pg_temp.sid('d'))).archived_at is null and (pg_temp.row(pg_temp.sid('l'))).archived_at is null,
  'The refused draft and live sessions stay unarchived');
select is(pg_temp.err(format('select public.archive_session(%L)', gen_random_uuid())), 'session_not_found', 'An unknown id: session_not_found');

select pg_temp.as_other();
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), 'session_not_found', 'Another club''s organizer can''t archive');
select pg_temp.as_player();
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), '42501 not_organizer_account', 'A player (anonymous) can''t archive');
select is(pg_temp.err(format('select public.unarchive_session(%L)', pg_temp.sid('s'))), '42501 not_organizer_account', 'A player can''t restore');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), '42501 not_authenticated', 'Without a sign-in: refused');
select ok((pg_temp.row(pg_temp.sid('s'))).archived_at is null, 'Nothing was archived by the refused calls');

-- The table itself refuses an archived draft or live session.
select is(pg_temp.err(format('update public.sessions set archived_at = now() where id = %L', pg_temp.sid('d'))),
  '23514 new row for relation "sessions" violates check constraint "sessions_archived_only_ended"', 'The table refuses an archived draft');
select is(pg_temp.err(format('update public.sessions set archived_by = %L where id = %L', 'a1300000-0000-0000-0000-000000000001', pg_temp.sid('s'))),
  '23514 new row for relation "sessions" violates check constraint "sessions_archived_only_ended"', 'archived_by is only set with archived_at');

-- ---------------------------------------------------------------------------
-- Archive: staff, idempotent, data untouched
-- ---------------------------------------------------------------------------
select pg_temp.as_owner();
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), 'no error', 'The owner archives the ended session');
select ok((pg_temp.row(pg_temp.sid('s'))).archived_at is not null, 'archived_at is set');
select is((pg_temp.row(pg_temp.sid('s'))).archived_by, 'a1300000-0000-0000-0000-000000000001'::uuid, 'archived_by is the owner');
select is((select archived_at is not null from public.sessions where id = pg_temp.sid('s')), true, 'Staff read archived_at through the API');

select pg_temp.as_co();
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), 'no error', 'Archiving again is fine (co-organizer)');
select is((pg_temp.row(pg_temp.sid('s'))).archived_by, 'a1300000-0000-0000-0000-000000000001'::uuid, 'Archiving again keeps who archived it first');
select is(pg_temp.state(), current_setting('test.before'), 'Archiving changes nothing else: session, players, courts, games, payments, events');
select is((pg_temp.row(pg_temp.sid('s'))).status, 'ended', 'The archived session is still ended');

-- Archived sessions still open normally.
select is((select count(*)::int from public.session_players where session_id = pg_temp.sid('s')), 4, 'Staff still read its players');
select is((select count(*)::int from public.session_standings(pg_temp.sid('s'))), 4, 'Staff still read its standings');
select pg_temp.as_player();
select is((select name from public.sessions where id = pg_temp.sid('s')), 'Archive Night', 'The player still reads the session (their link works)');
select is((select count(*)::int from public.session_standings(pg_temp.sid('s'))), 4, 'The player still reads the standings');
select pg_temp.as_other();
select is((select count(*)::int from public.sessions where id = pg_temp.sid('s')), 0, 'Another club still can''t see it');
select is(pg_temp.err(format('select public.unarchive_session(%L)', pg_temp.sid('s'))), 'session_not_found', 'Another club''s organizer can''t restore');
select ok((pg_temp.row(pg_temp.sid('s'))).archived_at is not null, 'The refused restore changed nothing');

-- ---------------------------------------------------------------------------
-- Restore: staff, idempotent, data untouched
-- ---------------------------------------------------------------------------
select pg_temp.as_co();
select is(pg_temp.err(format('select public.unarchive_session(%L)', pg_temp.sid('s'))), 'no error', 'A co-organizer restores it');
select ok((pg_temp.row(pg_temp.sid('s'))).archived_at is null and (pg_temp.row(pg_temp.sid('s'))).archived_by is null, 'Both columns are cleared');
select is(pg_temp.err(format('select public.unarchive_session(%L)', pg_temp.sid('s'))), 'no error', 'Restoring again is fine');
select is(pg_temp.err(format('select public.unarchive_session(%L)', pg_temp.sid('d'))), 'no error', 'Restoring a draft that was never archived does nothing');
select is(pg_temp.state(), current_setting('test.before'), 'After archive and restore, the session''s data is exactly as before');
select is(pg_temp.err(format('select public.archive_session(%L)', pg_temp.sid('s'))), 'no error', 'It can be archived again');

select * from finish();
rollback;
