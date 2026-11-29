-- Phase 8 / D31: invite-only organizers during the pilot. Creating a club needs
-- the caller's email on private.organizer_allowlist; joining a club through an
-- invite link doesn't. Players (anonymous) are unaffected (they can't create
-- clubs anyway). All addresses are example.com.
-- Run: npm run test:db   (needs the local stack: npx supabase start)
begin;
select plan(23);

create function pg_temp.as_user(p_sub uuid, p_email text, p_extra jsonb default '{}') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', p_sub, 'role', 'authenticated') || coalesce(jsonb_build_object('email', p_email), '{}') || p_extra)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text; v_state text;
begin
  execute p_sql;
  return 'no error';
exception when others then
  get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
  return v_state || ' ' || v_msg;
end;
$$;

-- O: already owns a club (staff before the pilot rule). N: new organizer, not on the list.
-- P: anonymous player. J: joins O's club by invite link (never on the list).
insert into auth.users (id, instance_id, aud, role, email, is_anonymous) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'Old.Owner@Example.com', false),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'new.organizer@example.com', false),
  ('a1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true),
  ('a1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'joiner@example.com', false);
insert into public.clubs (id, name, created_by) values ('ce000000-0000-0000-0000-000000000000', 'Old Club', 'a1000000-0000-0000-0000-000000000001');
insert into public.club_staff (club_id, user_id, role) values ('ce000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000001', 'owner');
insert into public.club_invites (club_id, token) values ('ce000000-0000-0000-0000-000000000000', 'tok-invite-only');

-- ---------------------------------------------------------------------------
-- The table and the seed
-- ---------------------------------------------------------------------------
select has_table('private', 'organizer_allowlist', 'private.organizer_allowlist exists');
select ok((select relrowsecurity from pg_class where oid = 'private.organizer_allowlist'::regclass), 'RLS is on');
select ok(not has_table_privilege('authenticated', 'private.organizer_allowlist', 'SELECT')
          and not has_table_privilege('authenticated', 'private.organizer_allowlist', 'INSERT')
          and not has_table_privilege('authenticated', 'private.organizer_allowlist', 'DELETE')
          and not has_table_privilege('anon', 'private.organizer_allowlist', 'SELECT')
          and not has_table_privilege('anon', 'private.organizer_allowlist', 'INSERT'),
  'Neither anon nor authenticated can read or write the allowlist');
select ok(private.seed_organizer_allowlist() >= 1, 'The seed adds existing staff (O)');
select ok(exists (select 1 from private.organizer_allowlist where email = 'old.owner@example.com'), 'Seeded lower-case, from the database');
select is(private.seed_organizer_allowlist(), 0, 'Seeding again changes nothing');
select ok(not exists (select 1 from private.organizer_allowlist where email = 'new.organizer@example.com'), 'People who aren''t staff aren''t seeded');

-- Emails are stored trimmed and lower-case.
insert into private.organizer_allowlist (email, note) values ('  Mixed.Case@Example.COM ', 'test');
select ok(exists (select 1 from private.organizer_allowlist where email = 'mixed.case@example.com'), 'Spaces and case are normalized on insert');
select throws_ok($$ insert into private.organizer_allowlist (email) values ('MIXED.case@example.com ') $$, '23505', null,
  'The same address in another case is a duplicate');

-- ---------------------------------------------------------------------------
-- Creating a club
-- ---------------------------------------------------------------------------
select pg_temp.as_user('a1000000-0000-0000-0000-000000000002', 'new.organizer@example.com');
select is(public.can_create_club(), false, 'can_create_club: not on the list');
select is(pg_temp.err($$ select public.create_club('New Club', null) $$), 'P0001 not_invited', 'create_club refuses with not_invited');
reset role;
select is((select count(*)::int from public.clubs where created_by = 'a1000000-0000-0000-0000-000000000002'), 0, 'No club was created');

-- The owner of Pilaball adds them (mixed case, spaces): now they can.
insert into private.organizer_allowlist (email, note) values (' New.Organizer@EXAMPLE.com', 'New Club');
select pg_temp.as_user('a1000000-0000-0000-0000-000000000002', 'new.organizer@example.com');
select is(public.can_create_club(), true, 'can_create_club: on the list');
select isnt(public.create_club('New Club', null), null, 'create_club works after being added');
reset role;
-- The token's email may differ in case or spaces.
select pg_temp.as_user('a1000000-0000-0000-0000-000000000002', ' NEW.organizer@example.com ');
select is(public.can_create_club(), true, 'The token''s email is compared trimmed and lower-case');
reset role;

-- Existing staff keep full access.
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001', 'Old.Owner@Example.com');
select isnt(public.create_club('Second Club', null), null, 'An existing owner (seeded) can still create a club');
reset role;

-- Anonymous players: refused; no email: refused.
select pg_temp.as_user('a1000000-0000-0000-0000-000000000003', null, '{"is_anonymous": true}');
select is(public.can_create_club(), false, 'can_create_club: anonymous player');
select is(pg_temp.err($$ select public.create_club('Player Club', null) $$), '42501 not_organizer_account', 'Anonymous players still can''t create clubs');
reset role;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000004', null);
select is(public.can_create_club(), false, 'can_create_club: no email in the token');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(pg_temp.err($$ select public.can_create_club() $$), '42501 permission denied for function can_create_club', 'anon can''t call can_create_club');
reset role;

-- ---------------------------------------------------------------------------
-- Joining by invite link: no allowlist needed
-- ---------------------------------------------------------------------------
select pg_temp.as_user('a1000000-0000-0000-0000-000000000004', 'joiner@example.com');
select is(public.can_create_club(), false, 'Setup: J is not on the list');
select is(public.accept_invite('tok-invite-only'), 'ce000000-0000-0000-0000-000000000000'::uuid, 'J joins the club through the invite link');
reset role;
select is((select role from public.club_staff where club_id = 'ce000000-0000-0000-0000-000000000000' and user_id = 'a1000000-0000-0000-0000-000000000004'),
  'organizer', 'J is an organizer of that club (still not able to create a new one)');

select * from finish();
rollback;
