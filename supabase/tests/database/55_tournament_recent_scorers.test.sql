begin;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, last_sign_in_at, is_anonymous)
values
('d5500000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-admin@example.com','{}',null,false),
('d5500000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-scorer@example.com','{"full_name":"Dummy DB T4 Peña"}',now() - interval '1 day',false),
('d5500000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-organizer@example.com','{"name":"Dummy Organizer"}',now() - interval '2 days',false),
('d5500000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-old@example.com','{"full_name":"Dummy Old"}',now() - interval '15 days',false),
('d5500000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-never@example.com','{}',null,false),
('d5500000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t4-pgtap-recents-anonymous@example.com','{}',now(),true);

insert into private.platform_admins(email) values ('t4-pgtap-recents-admin@example.com');
insert into public.clubs(id,name,created_by)
values ('d5500000-0000-0000-0000-000000000010','Dummy organizer club','d5500000-0000-0000-0000-000000000003');

create function pg_temp.picker_claim(n integer, email text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object(
   'sub','d5500000-0000-0000-0000-'||lpad(n::text,12,'0'),
   'email',email,'role','authenticated','is_anonymous',false)::text,true)
$$;

select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
  where oid='public.admin_recent_tournament_scorers(text)'::regprocedure),'picker runs as a definer with empty search_path');

set local role authenticated;
select pg_temp.picker_claim(1,'t4-pgtap-recents-admin@example.com');
select set_config('t4.picker_event',public.admin_create_tournament('Dummy admin scorer directory',null,1)::text,true);
select results_eq($$select * from public.admin_recent_tournament_scorers('t4-pgtap-recents-')$$,
  $$values ('Dummy DB T4 Peña'::text,'t4-pgtap-recents-scorer@example.com'::text),
           ('Dummy Organizer'::text,'t4-pgtap-recents-organizer@example.com'::text)$$,
  'Admin sees recent names and emails in recency order');
select is((select email from public.admin_recent_tournament_scorers('  DB T4 PEÑA  ')),
 't4-pgtap-recents-scorer@example.com','Search matches a name case-insensitively');
select is((select count(*)::int from public.admin_recent_tournament_scorers('t4-pgtap-recents-%')),0,'Search treats percent literally');
select is((select count(*)::int from public.admin_recent_tournament_scorers('t4-pgtap-recents-old')),0,'Accounts older than 14 days stay out');
reset role;

insert into public.tournament_scorers(tournament_id,court_number,user_id)
values (current_setting('t4.picker_event')::uuid,1,'d5500000-0000-0000-0000-000000000002');

set local role authenticated;
select pg_temp.picker_claim(2,'t4-pgtap-recents-scorer@example.com');
select throws_ok($$select * from public.admin_recent_tournament_scorers('')$$, 'P0001','not_admin','Assigned scorer cannot read the picker');
select pg_temp.picker_claim(3,'t4-pgtap-recents-organizer@example.com');
select throws_ok($$select * from public.admin_recent_tournament_scorers('')$$, 'P0001','not_admin','Club organizer cannot read the picker');
set local role anon;
select ok(not has_function_privilege('anon','public.admin_recent_tournament_scorers(text)','EXECUTE'),'Anonymous role has no execute grant');
select throws_ok($$select * from public.admin_recent_tournament_scorers('')$$,
 '42501','permission denied for function admin_recent_tournament_scorers','Anonymous caller is denied before execution');

select * from finish();
rollback;
