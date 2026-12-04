# PD-9 draft: scorer emails on the desk (for Kenji's approval)

Dec 4, 2026 · **Draft only.** Nothing here is in `supabase/migrations/` yet. After you approve, it
goes into Batch B (step 8) as a new migration, with its pgTAP test, then `npm run db:types` and
`npm run test:db`. You push it; I never run `db push` or any `--remote` command.

## What it changes

Today `public.tournament_desk_state` returns `assignments` as `{court, user}`: the desk shows the
scorer's user ID (QA-02). After this migration:

| Caller | `assignments` | Change |
| --- | --- | --- |
| Platform admin (`private.is_platform_admin()`) | Every court: `{court, user, email}`, ordered by court | **email added** |
| Court scorer | Only their own court: `{court, user}`, **no email** | none |
| Club organizer, anyone else signed in | `tournament_forbidden`, as today | none |
| Anonymous or no session | `tournament_forbidden` (anonymous JWT) / `permission denied` (anon role), as today | none |

Everything else in the result (fixtures, knockout fixtures, `advancement_confirmed`, teams) is the
T4 body, unchanged. Signature and return type stay `tournament_desk_state(uuid) returns jsonb`, so
`create or replace` keeps the grants; the migration still restates them so the file shows the
intended access.

## Migration: `supabase/migrations/20261210120000_tournament_scorer_emails.sql`

```sql
-- T7 (D46, PD-9, QA-02): platform admins see each court scorer's email on the desk.
-- A court scorer still sees only their own assignment, without an email.
-- Redefines the T4 version (20261208120000) with the same signature and return
-- type; the access checks stay in private.tournament_desk_state_t3.

create or replace function public.tournament_desk_state(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s jsonb;
  ko jsonb;
  admin boolean;
  assignments jsonb;
begin
  -- Raises tournament_forbidden for anyone who isn't a platform admin or a scorer of this event.
  s := private.tournament_desk_state_t3(p_id);
  admin := (s->>'admin')::boolean;

  -- Knockout fixtures: unchanged from T4.
  select coalesce(jsonb_agg(
           to_jsonb(f) || jsonb_build_object(
             'name_a', a.name,
             'name_b', b.name,
             'pool_number', null,
             'ineligible', case when admin then private.tournament_ineligible(f.id) else null end)
           order by f.round_number, f.id), '[]')
    into ko
    from public.tournament_fixtures f
    join public.tournament_teams a on a.id = f.team_a
    join public.tournament_teams b on b.id = f.team_b
   where f.tournament_id = p_id
     and f.stage <> 'pool'
     and (admin or exists (
       select 1 from public.tournament_scorers x
        where x.tournament_id = p_id
          and x.court_number = f.court_number
          and x.user_id = auth.uid()));

  -- New: emails only for platform admins (checked again here, not only through the T3 flag).
  if admin and private.is_platform_admin() then
    select coalesce(jsonb_agg(
             jsonb_build_object('court', sc.court_number, 'user', sc.user_id, 'email', u.email)
             order by sc.court_number), '[]')
      into assignments
      from public.tournament_scorers sc
      left join auth.users u on u.id = sc.user_id
     where sc.tournament_id = p_id;
  else
    assignments := s->'assignments';
  end if;

  return s || jsonb_build_object(
    'fixtures', (s->'fixtures') || ko,
    'assignments', assignments,
    'advancement_confirmed', (select bracket_slots is not null from public.tournaments where id = p_id));
end
$$;

-- Grants unchanged (same as 20261208120000): signed-in users only; the function checks the role.
revoke all on function public.tournament_desk_state(uuid) from public, anon, authenticated;
grant execute on function public.tournament_desk_state(uuid) to authenticated;
```

## pgTAP: `supabase/tests/database/43_tournament_scorer_emails.test.sql`

```sql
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
```

## App side (Batch B, after approval)

- `npm run db:types` (the return type is `Json`, so types don't change shape).
- The desk's scorer list and each court card show the email for admins: `Court 1 · ana@example.com`.
  A scorer's own screen stays as it is.
- e2e: the desk shows the assigned scorer's email, never a UUID.
