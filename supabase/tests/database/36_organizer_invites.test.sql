-- Phase 8.1 / D32: organizer invite links and the admin RPCs. Admins are emails in
-- private.platform_admins; an invite link adds whoever accepts it to the
-- organizer allowlist (single use, 7 days, revocable). All addresses are example.com.
-- Run: npm run test:db   (needs the local stack: npx supabase start)
begin;
select plan(59);

create function pg_temp.as_user(p_sub uuid, p_email text, p_extra jsonb default '{}') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', p_sub, 'role', 'authenticated') || coalesce(jsonb_build_object('email', p_email), '{}') || p_extra)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_admin() returns void language sql as $$ select pg_temp.as_user('b1000000-0000-0000-0000-000000000001', 'Admin@Example.com') $$;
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
-- Read as the test's owner (the tables are private).
create function pg_temp.invite(p_token text) returns private.organizer_invites language sql security definer as $$
  select * from private.organizer_invites where token = p_token
$$;
create function pg_temp.listed(p_email text) returns boolean language sql security definer as $$
  select exists (select 1 from private.organizer_allowlist where email = p_email)
$$;

-- A: admin. O: organizer (not an admin). N, M: new people. L: already on the list.
-- P: anonymous player. X: a sign-in without an email.
insert into auth.users (id, instance_id, aud, role, email, is_anonymous) values
  ('b1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@example.com', false),
  ('b1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'organizer@example.com', false),
  ('b1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'new.person@example.com', false),
  ('b1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'listed@example.com', false),
  ('b1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true),
  ('b1000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, false),
  ('b1000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'another@example.com', false);
insert into private.platform_admins (email) values ('  ADMIN@example.com ');
insert into private.organizer_allowlist (email, note) values ('listed@example.com', 'Listed Club'), ('organizer@example.com', 'Org Club');

-- ---------------------------------------------------------------------------
-- Tables: private, normalized
-- ---------------------------------------------------------------------------
select ok(exists (select 1 from private.platform_admins where email = 'admin@example.com'), 'Admin emails are stored trimmed and lower-case');
select ok((select relrowsecurity from pg_class where oid = 'private.platform_admins'::regclass)
          and (select relrowsecurity from pg_class where oid = 'private.organizer_invites'::regclass), 'RLS is on for both tables');
select ok(not has_table_privilege('authenticated', 'private.platform_admins', 'SELECT')
          and not has_table_privilege('authenticated', 'private.platform_admins', 'INSERT')
          and not has_table_privilege('authenticated', 'private.organizer_invites', 'SELECT')
          and not has_table_privilege('authenticated', 'private.organizer_invites', 'UPDATE')
          and not has_table_privilege('anon', 'private.platform_admins', 'SELECT')
          and not has_table_privilege('anon', 'private.organizer_invites', 'SELECT'),
  'Neither anon nor authenticated can touch the private tables');
select ok(not has_function_privilege('anon', 'public.admin_create_organizer_invite(text)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.accept_organizer_invite(text)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.organizer_invite_preview(text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.accept_organizer_invite(text)', 'EXECUTE'),
  'The RPCs are for signed-in users only');

-- ---------------------------------------------------------------------------
-- Admin vs non-admin on every admin_* RPC
-- ---------------------------------------------------------------------------
select pg_temp.as_user('b1000000-0000-0000-0000-000000000002', 'organizer@example.com');
select is(public.is_platform_admin(), false, 'is_platform_admin: an organizer is not an admin');
select is(pg_temp.err($$ select * from public.admin_create_organizer_invite('x') $$), 'P0001 not_admin', 'Non-admin: create refused');
select is(pg_temp.err($$ select * from public.admin_list_organizer_invites() $$), 'P0001 not_admin', 'Non-admin: list invites refused');
select is(pg_temp.err(format('select public.admin_revoke_organizer_invite(%L)', gen_random_uuid())), 'P0001 not_admin', 'Non-admin: revoke refused');
select is(pg_temp.err($$ select * from public.admin_list_allowlist() $$), 'P0001 not_admin', 'Non-admin: list allowlist refused');
select is(pg_temp.err($$ select public.admin_add_to_allowlist('x@example.com', null) $$), 'P0001 not_admin', 'Non-admin: add refused');
select is(pg_temp.err($$ select public.admin_remove_from_allowlist('listed@example.com') $$), 'P0001 not_admin', 'Non-admin: remove refused');
reset role;
select ok(pg_temp.listed('listed@example.com'), 'The refused remove changed nothing');
select pg_temp.as_user('b1000000-0000-0000-0000-000000000005', null, '{"is_anonymous": true}');
select is(public.is_platform_admin(), false, 'is_platform_admin: an anonymous player is not an admin');
select is(pg_temp.err($$ select * from public.admin_list_allowlist() $$), 'P0001 not_admin', 'Anonymous: refused');
reset role;

-- ---------------------------------------------------------------------------
-- Admin: create links (token shape, expiry, note)
-- ---------------------------------------------------------------------------
select pg_temp.as_admin();
select is(public.is_platform_admin(), true, 'is_platform_admin: the admin (token email in another case)');
create temporary table l1 as select * from public.admin_create_organizer_invite('  Makati Picklers  ');
create temporary table l2 as select * from public.admin_create_organizer_invite(null);
create temporary table l3 as select * from public.admin_create_organizer_invite('Revoke me');
create temporary table l4 as select * from public.admin_create_organizer_invite('Expire me');
create temporary table l5 as select * from public.admin_create_organizer_invite('Used by listed');
grant select on l1, l2, l3, l4, l5 to authenticated;
select ok((select token ~ '^[A-Za-z0-9_-]{43}$' from l1), 'The token is 43 base64url characters');
select ok((select token <> (select token from l2) from l1), 'Each link has its own token');
select ok((select expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' + interval '1 minute' from l1), 'Links expire in 7 days');
select is(pg_temp.err(format('select * from public.admin_create_organizer_invite(%L)', repeat('x', 61))), 'P0001 invalid_note', 'Notes are at most 60 characters');
select is((select note from public.admin_list_organizer_invites() where token = (select token from l1)), 'Makati Picklers', 'The note is trimmed');
select is((select note from public.admin_list_organizer_invites() where token = (select token from l2)), null, 'No note is fine');
-- Other links may exist in the database (e.g. from e2e runs): look at this test's five.
create temporary table mine as select token from l1 union all select token from l2 union all select token from l3 union all select token from l4 union all select token from l5;
grant select on mine to authenticated;
select is((select count(*)::int from public.admin_list_organizer_invites() where token in (select token from mine)), 5, 'The admin lists every link');
select is((select status from public.admin_list_organizer_invites() where token = (select token from l1)), 'unused', 'A new link is unused');
reset role;
select is((pg_temp.invite((select token from l1))).created_by, 'b1000000-0000-0000-0000-000000000001'::uuid, 'Who made the link is kept');

-- ---------------------------------------------------------------------------
-- Opening a link
-- ---------------------------------------------------------------------------
select pg_temp.as_user('b1000000-0000-0000-0000-000000000003', 'new.person@example.com');
select is(public.can_create_club(), false, 'Setup: N can''t create a club yet');
select is(public.organizer_invite_preview((select token from l1)), 'valid', 'Preview: valid');
select is(public.organizer_invite_preview('no-such-token'), 'invalid', 'Preview: invalid');
select is(pg_temp.err($$ select public.accept_organizer_invite('no-such-token') $$), 'P0001 invite_invalid', 'Accept: invalid token');
select is(public.accept_organizer_invite((select token from l1)), 'added', 'N accepts the link');
select is(public.can_create_club(), true, 'N can now create a club');
select isnt(public.create_club('N Club', null), null, 'and does');
reset role;
select ok(pg_temp.listed('new.person@example.com'), 'N''s email is on the allowlist');
select is((select note from private.organizer_allowlist where email = 'new.person@example.com'), 'Makati Picklers', 'With the invite''s note');
select ok((select used_by = 'b1000000-0000-0000-0000-000000000003' and used_email = 'new.person@example.com' and used_at is not null
           from pg_temp.invite((select token from l1))), 'The link is marked used (by whom, which email, when)');

-- Second use: refused, and nobody learns who used it.
select pg_temp.as_user('b1000000-0000-0000-0000-000000000007', 'another@example.com');
select is(public.organizer_invite_preview((select token from l1)), 'used', 'Preview: used (status only)');
select is(pg_temp.err(format('select public.accept_organizer_invite(%L)', (select token from l1))), 'P0001 invite_used', 'A used link can''t be used again');
reset role;
select ok(not pg_temp.listed('another@example.com'), 'The second person was not added');

-- Already allowlisted: the link is not used up.
select pg_temp.as_user('b1000000-0000-0000-0000-000000000004', 'listed@example.com');
select is(public.organizer_invite_preview((select token from l5)), 'already_allowed', 'Preview: already_allowed');
select is(public.accept_organizer_invite((select token from l5)), 'already_allowed', 'Accept returns already_allowed');
reset role;
select is((pg_temp.invite((select token from l5))).used_at, null, 'The link stays unused');

-- Revoked and expired.
select pg_temp.as_admin();
select lives_ok(format('select public.admin_revoke_organizer_invite(%L)', (select id from public.admin_list_organizer_invites() where token = (select token from l3))),
  'The admin revokes a link');
select lives_ok(format('select public.admin_revoke_organizer_invite(%L)', (select id from public.admin_list_organizer_invites() where token = (select token from l3))),
  'Revoking twice is fine');
select is(pg_temp.err(format('select public.admin_revoke_organizer_invite(%L)', (select id from public.admin_list_organizer_invites() where token = (select token from l1)))),
  'P0001 invite_used', 'A used link can''t be revoked');
reset role;
update private.organizer_invites set expires_at = now() - interval '1 minute' where token = (select token from l4);
select pg_temp.as_admin();
select is((select string_agg(coalesce(note, '-') || '=' || status, ',' order by note nulls last) from public.admin_list_organizer_invites() where token in (select token from mine)),
  'Expire me=expired,Makati Picklers=used,Revoke me=revoked,Used by listed=unused,-=unused',
  'Statuses in the list: Unused, Used, Expired, Revoked');
reset role;
select pg_temp.as_user('b1000000-0000-0000-0000-000000000007', 'another@example.com');
select is(public.organizer_invite_preview((select token from l3)), 'revoked', 'Preview: revoked');
select is(pg_temp.err(format('select public.accept_organizer_invite(%L)', (select token from l3))), 'P0001 invite_revoked', 'A revoked link is refused');
select is(public.organizer_invite_preview((select token from l4)), 'expired', 'Preview: expired');
select is(pg_temp.err(format('select public.accept_organizer_invite(%L)', (select token from l4))), 'P0001 invite_expired', 'An expired link is refused');
reset role;

-- Anonymous players and sign-ins without an email can't accept.
select pg_temp.as_user('b1000000-0000-0000-0000-000000000005', null, '{"is_anonymous": true}');
select is(pg_temp.err(format('select public.accept_organizer_invite(%L)', (select token from l2))), '42501 not_organizer_account', 'An anonymous player can''t accept');
reset role;
select pg_temp.as_user('b1000000-0000-0000-0000-000000000006', null);
select is(pg_temp.err(format('select public.accept_organizer_invite(%L)', (select token from l2))), '42501 not_organizer_account', 'A sign-in without an email can''t accept');
reset role;
select is((pg_temp.invite((select token from l2))).used_at, null, 'The link is still unused');

-- ---------------------------------------------------------------------------
-- Admin: the allowlist
-- ---------------------------------------------------------------------------
select pg_temp.as_admin();
select is(public.admin_add_to_allowlist('  Someone@Example.COM ', 'Pasig Club'), true, 'Add: trimmed, lower-case');
select is(public.admin_add_to_allowlist('someone@example.com', null), false, 'Adding again changes nothing');
select is(pg_temp.err($$ select public.admin_add_to_allowlist('not-an-email', null) $$), 'P0001 invalid_email', 'Add: the email format is checked');
select is(pg_temp.err(format('select public.admin_add_to_allowlist(%L, %L)', 'ok@example.com', repeat('x', 61))), 'P0001 invalid_note', 'Add: the note is at most 60 characters');
select is((select note from public.admin_list_allowlist() where email = 'someone@example.com'), 'Pasig Club', 'The list shows email and note');
-- Removing keeps clubs: N created "N Club".
select is(public.admin_remove_from_allowlist(' NEW.person@example.com'), true, 'Remove');
reset role;
select ok(not pg_temp.listed('new.person@example.com'), 'N is off the list');
select is((select count(*)::int from public.club_staff s join public.clubs c on c.id = s.club_id
           where s.user_id = 'b1000000-0000-0000-0000-000000000003' and c.name = 'N Club' and s.role = 'owner'), 1,
  'Removing someone keeps the club they created (and they stay its owner)');

select * from finish();
rollback;
