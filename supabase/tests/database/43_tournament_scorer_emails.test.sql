begin;
select plan(12);

insert into auth.users(id, instance_id, aud, role, email, is_anonymous) values
('d4470000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7-admin@example.com',false),
('d4470000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7-scorer@example.com',false),
('d4470000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7-scorer-two@example.com',false),
('d4470000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t7-organizer@example.com',false);
insert into private.platform_admins(email) values ('t7-admin@example.com');

create function pg_temp.as_user(n integer, anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', 'd4470000-0000-0000-0000-' || lpad(n::text, 12, '0'),
    'email', (select email from auth.users where id = ('d4470000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid),
    'role', 'authenticated', 'is_anonymous', anon)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'no error'; exception when others then return sqlerrm; end $$;
create function pg_temp.eid() returns uuid language sql as $$ select current_setting('t7.id')::uuid $$;
create function pg_temp.state() returns jsonb language sql as $$ select public.tournament_desk_state(pg_temp.eid()) $$;

-- The function keeps its shape: definer, empty search_path, signed-in users only.
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
            where oid = 'public.tournament_desk_state(uuid)'::regprocedure), 'definer with an empty search_path');
select ok(not has_function_privilege('anon', 'public.tournament_desk_state(uuid)', 'EXECUTE'), 'anon role cannot execute');
select ok(has_function_privilege('authenticated', 'public.tournament_desk_state(uuid)', 'EXECUTE'), 'signed-in users can execute');

-- A drawn event with two courts and a scorer on each.
select pg_temp.as_user(1);
select set_config('t7.id', public.admin_create_tournament('Scorer email dummy')::text, true);
select public.admin_import_tournament_teams(pg_temp.eid(), 0,
  '[{"name":"A","players":["a"]},{"name":"B","players":["b"]},{"name":"C","players":["c"]},{"name":"D","players":["d"]}]');
select public.admin_confirm_tournament_draw(pg_temp.eid(), 1, gen_random_uuid(), 1,
  (select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(pg_temp.eid()), jsonb_array_elements(teams) x));
select public.admin_tournament_desk(pg_temp.eid(), (pg_temp.state()->>'revision')::integer, 'settings',
  '{"courts":2,"rest":0,"points":11,"margin":2,"needed":1,"format":"rally","confirmed":true}');
select public.admin_tournament_desk(pg_temp.eid(), (pg_temp.state()->>'revision')::integer, 'assign', '{"court":1,"email":"t7-scorer@example.com"}');
select public.admin_tournament_desk(pg_temp.eid(), (pg_temp.state()->>'revision')::integer, 'assign', '{"court":2,"email":"t7-scorer-two@example.com"}');

-- Platform admin: every court, with emails.
select is(pg_temp.state()->'assignments',
  '[{"court":1,"user":"d4470000-0000-0000-0000-000000000002","email":"t7-scorer@example.com"},
    {"court":2,"user":"d4470000-0000-0000-0000-000000000003","email":"t7-scorer-two@example.com"}]'::jsonb,
  'admin sees each court''s scorer email');
select is(jsonb_typeof(pg_temp.state()->'fixtures'), 'array', 'admin still gets the fixtures');

-- Scorer: only their own assignment, without any email.
reset role;
select pg_temp.as_user(2);
select is(jsonb_array_length(pg_temp.state()->'assignments'), 1, 'scorer sees one assignment');
select is(pg_temp.state()->'assignments'->0->>'user', 'd4470000-0000-0000-0000-000000000002', 'scorer sees their own');
select ok(not (pg_temp.state()->'assignments'->0 ? 'email'), 'scorer gets no email');
select ok(position('@' in pg_temp.state()::text) = 0, 'no email anywhere in the scorer''s result');

-- Club organizer, anonymous JWT, and the anon role: denied.
reset role;
select pg_temp.as_user(4);
select is(pg_temp.err($$select public.tournament_desk_state(pg_temp.eid())$$), 'tournament_forbidden', 'club organizer denied');
reset role;
select pg_temp.as_user(2, true);
select is(pg_temp.err($$select public.tournament_desk_state(pg_temp.eid())$$), 'tournament_forbidden', 'anonymous session denied');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select matches(pg_temp.err($$select public.tournament_desk_state(pg_temp.eid())$$), 'permission denied', 'anon role denied');

select * from finish();
rollback;
