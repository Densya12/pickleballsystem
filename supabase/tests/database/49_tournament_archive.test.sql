-- D48 (UD-6, UD-7): platform admin lifecycle, R1 read-only history, R2 pools-only completion.
begin;
select plan(75);

insert into auth.users(id, instance_id, aud, role, email, is_anonymous) values
  ('d4490000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive-admin@example.com', false),
  ('d4490000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive-organizer@example.com', false),
  ('d4490000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'archive-scorer@example.com', false);
insert into private.platform_admins(email) values ('archive-admin@example.com');
insert into public.clubs(id, name, created_by) values
  ('d4490000-0000-0000-0000-000000000010', 'Archive dummy club', 'd4490000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id, user_id, role) values
  ('d4490000-0000-0000-0000-000000000010', 'd4490000-0000-0000-0000-000000000002', 'owner');

create function pg_temp.as_user(role_name text, n integer) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', 'd4490000-0000-0000-0000-' || lpad(n::text, 12, '0'),
    'email', 'archive-' || role_name || '@example.com', 'role', 'authenticated', 'is_anonymous', false)::text, true)
$$;
create function pg_temp.id(label text) returns uuid language sql as $$
  select current_setting('archive.' || label)::uuid
$$;
create function pg_temp.rev(label text) returns integer language sql as $$
  select revision from public.tournaments where id=pg_temp.id(label)
$$;
create function pg_temp.event(label text, pools integer, qualifiers integer) returns uuid language plpgsql as $$
declare event_id uuid; assignments jsonb;
begin
  event_id := public.admin_create_tournament('Archive dummy ' || label, '2026-12-12', 2);
  perform public.admin_import_tournament_teams(event_id, 0, (
    select jsonb_agg(jsonb_build_object('name', 'Dummy team ' || i, 'players', jsonb_build_array('Dummy player ' || i)))
    from generate_series(1, 4) i
  ));
  if pools > 0 then
    select jsonb_agg(ids order by bucket) into assignments
    from (select bucket, jsonb_agg(id order by name) ids
      from (select id, name, ntile(pools) over(order by name) bucket
        from public.tournament_teams where tournament_id=event_id) grouped_teams
      group by bucket) grouped_pools;
    perform public.admin_confirm_tournament_draw(event_id, 1, gen_random_uuid(), qualifiers, assignments);
    perform public.admin_tournament_desk(event_id, 2, 'settings',
      '{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
    update public.tournament_teams set arrived_at=clock_timestamp() where tournament_id=event_id;
  end if;
  perform set_config('archive.' || label, event_id::text, true);
  return event_id;
end $$;
create function pg_temp.score(label text, kind text, args jsonb default '{}') returns jsonb language sql as $$
  select public.tournament_score(id, score_revision, gen_random_uuid(), kind, args)
  from public.tournament_fixtures where id=pg_temp.id(label)
$$;
create function pg_temp.phase(label text) returns text language sql as $$
  select phase from public.admin_tournament_list() where id=pg_temp.id(label)
$$;
create function pg_temp.guarded() returns text[] language sql immutable as $$
  select array['tournaments','tournament_teams','tournament_pools','tournament_pool_teams','tournament_fixtures',
    'tournament_bracket_nodes','tournament_exceptions','tournament_director_orders','tournament_advancement_actions',
    'tournament_scorers','tournament_score_actions','tournament_team_reservations']
$$;
-- Include the row version and contents, so even a no-op write is visible in the fingerprint.
create function pg_temp.fingerprint() returns jsonb language plpgsql as $$
declare table_name text; digest text; result jsonb := '{}';
begin
  foreach table_name in array pg_temp.guarded() loop
    execute format('select md5(coalesce(string_agg(ctid::text || xmin::text || to_jsonb(r)::text, %L order by ctid), %L)) from public.%I r',
      '|', '', table_name) into digest;
    result := result || jsonb_build_object(table_name, digest);
  end loop;
  return result;
end $$;

select ok(not has_function_privilege('anon','public.admin_tournament_list()','execute'), 'anon cannot list tournaments');
select ok(not has_function_privilege('anon','public.admin_delete_tournament(uuid,integer)','execute'), 'anon cannot delete tournaments');
select ok(not has_function_privilege('anon','public.admin_archive_tournament(uuid,integer,boolean)','execute'), 'anon cannot archive tournaments');
select ok(not exists (
  select 1 from unnest(array['anon','authenticated']) roles(role_name)
  cross join unnest(array['tournament_archive_guard','tournament_refuse_archived']) funcs(name)
  where has_function_privilege(role_name, 'private.' || name || '()', 'execute')
), 'anon and authenticated cannot execute either trigger function');
select ok(not exists (
  select 1 from unnest(array['anon','authenticated']) roles(role_name)
  cross join unnest(pg_temp.guarded()) tables(name)
  where has_table_privilege(role_name, 'public.' || name, 'select,insert,update,delete,truncate,references,trigger')
), 'all twelve guarded tables remain RPC-only');

select pg_temp.as_user('admin', 1);
select pg_temp.event('draft', 0, 0);
select pg_temp.event('cup', 2, 1);
select is(pg_temp.phase('draft'), 'draft', 'list identifies drafts');
select is((select team_count from public.admin_tournament_list() where id=pg_temp.id('draft')), 4, 'list counts draft teams');
select is(pg_temp.phase('cup'), 'ready', 'draw with no activity is ready');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('draft'), 1, true)$$,
  'P0001', 'tournament_not_drawn', 'drafts cannot be archived');
select throws_ok($$select public.admin_delete_tournament(pg_temp.id('draft'), 0)$$,
  'P0001', 'tournament_stale', 'draft deletion checks revision');
select lives_ok($$select public.admin_delete_tournament(pg_temp.id('draft'), 1)$$, 'admin deletes draft at current revision');
select ok(not exists(select 1 from public.tournaments where id=pg_temp.id('draft'))
  and not exists(select 1 from public.tournament_teams where tournament_id=pg_temp.id('draft')), 'draft and its teams are removed');
select throws_ok($$select public.admin_delete_tournament(pg_temp.id('cup'), pg_temp.rev('cup'))$$,
  'P0001', 'tournament_not_draft', 'drawn tournament cannot be deleted');

select public.admin_tournament_desk(pg_temp.id('cup'), pg_temp.rev('cup'), 'assign', '{"court":1,"email":"archive-scorer@example.com"}');
select set_config('archive.first', id::text, true) from public.tournament_fixtures where tournament_id=pg_temp.id('cup') order by id limit 1;
select set_config('archive.second', id::text, true) from public.tournament_fixtures where tournament_id=pg_temp.id('cup') and id<>pg_temp.id('first');
select set_config('archive.team', team_a::text, true) from public.tournament_fixtures where id=pg_temp.id('first');
create function pg_temp.call_fixture(label text) returns void language sql as $$
  select public.admin_tournament_desk(pg_temp.id('cup'), pg_temp.rev('cup'), 'call',
    jsonb_build_object('match', pg_temp.id(label), 'court', 1))
$$;
select pg_temp.call_fixture('first');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), pg_temp.rev('cup'), true)$$,
  'P0001', 'tournament_busy', 'cannot archive while called');
select pg_temp.score('first', 'start');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), pg_temp.rev('cup'), true)$$,
  'P0001', 'tournament_busy', 'cannot archive while playing');
select pg_temp.score('first', 'point', '{"side":"a","delta":1}');
select pg_temp.score('first', 'point', '{"side":"a","delta":1}');
select pg_temp.score('first', 'finalize');
select is(pg_temp.phase('cup'), 'live', 'draw with a finished match is live');
select is((select array[team_count,matches_done,matches_total] from public.admin_tournament_list() where id=pg_temp.id('cup')),
  array[4,1,2], 'list counts teams, finished matches and all fixtures');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), 0, true)$$,
  'P0001', 'tournament_stale', 'archiving checks revision');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), pg_temp.rev('cup'), null)$$,
  'P0001', 'invalid_archive', 'archive intent must be explicit');
select lives_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), pg_temp.rev('cup'), true)$$, 'admin archives an idle drawn event');
select ok((select archived_at is not null and archived_by=auth.uid() from public.tournaments where id=pg_temp.id('cup')), 'archive timestamp and actor saved');
select set_config('archive.locked_rev', pg_temp.rev('cup')::text, true);
select lives_ok($$select public.admin_archive_tournament(pg_temp.id('cup'), 0, true)$$, 'repeating an archive request is harmless');
select is(pg_temp.rev('cup'), current_setting('archive.locked_rev')::integer, 'repeating archive did not bump revision');

select throws_ok($$select pg_temp.call_fixture('second')$$, 'P0001', 'tournament_archived', 'archive prevents calls');
select throws_ok($$select public.admin_tournament_desk(pg_temp.id('cup'), pg_temp.rev('cup'), 'settings',
  '{"courts":3,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}')$$,
  'P0001', 'tournament_archived', 'archive prevents settings changes');
select throws_ok($$select public.admin_tournament_desk(pg_temp.id('cup'), pg_temp.rev('cup'), 'arrival',
  jsonb_build_object('team',pg_temp.id('team'),'arrived',false))$$, 'P0001', 'tournament_archived', 'archive prevents arrival changes');
select throws_ok($$select pg_temp.score('first','correct','{"games":[{"a":0,"b":2}],"reason":"Dummy fix"}')$$,
  'P0001', 'tournament_archived', 'archive prevents result correction');
select throws_ok($$select public.admin_tournament_desk(pg_temp.id('cup'), pg_temp.rev('cup'), 'assign',
  '{"court":2,"email":"archive-scorer@example.com"}')$$, 'P0001', 'tournament_archived', 'archive prevents scorer assignment');
select throws_ok($$delete from public.tournaments where id=pg_temp.id('cup')$$, 'P0001', 'tournament_archived', 'archived event cannot be deleted');

create function pg_temp.rules_args() returns jsonb language sql stable as $$
  select jsonb_build_object('reason','Dummy rules review','rules',private.t4_default_rules())
$$;
select throws_ok($$select public.admin_confirm_tournament_advancement(pg_temp.id('cup'),
  md5(private.t4_token(pg_temp.id('cup')) || 'rules' || pg_temp.rules_args()::text),
  gen_random_uuid(),'rules',pg_temp.rules_args(),true)$$, 'P0001', 'tournament_archived', 'archive prevents advancement confirmation');
select set_config('archive.code',
  public.admin_set_tournament_publication(pg_temp.id('cup'),0,true,false)->>'code',true);
select ok((public.admin_get_tournament_publication(pg_temp.id('cup'))->>'enabled')::boolean, 'publishing works during archive');

-- R1: check results under each real role and compare fingerprints as the table owner.
select set_config('archive.fingerprint', pg_temp.fingerprint()::text, true);
set local role authenticated;
select is(public.tournament_desk_state(pg_temp.id('cup'))->>'id',pg_temp.id('cup')::text,'R1 admin desk read');
select is(public.admin_tournament_advancement(pg_temp.id('cup'))->>'id',pg_temp.id('cup')::text,'R1 standings read');
select is((select id from public.admin_get_tournament(pg_temp.id('cup'))),pg_temp.id('cup'),'R1 event read');
select is((select status from public.admin_get_tournament_state(pg_temp.id('cup'))),'drawn','R1 event overview read');
select is(public.admin_get_tournament_publication(pg_temp.id('cup'))->>'code',current_setting('archive.code'),'R1 board settings read');
select ok((select archived_at is not null from public.admin_tournament_list() where id=pg_temp.id('cup')),'R1 new list reads archive timestamp');
select ok((select archived_at is not null from public.admin_list_tournaments() where id=pg_temp.id('cup')),'R1 existing list reads archived event');
reset role;
update public.tournament_publications set dirty=true, derived_dirty=true where tournament_id=pg_temp.id('cup');
select lives_ok($$select private.t5_refresh(pg_temp.id('cup'))$$, 'R1 board refresh runs on archived data');
select ok((select not dirty and snapshot is not null from public.tournament_publications where tournament_id=pg_temp.id('cup')),
  'R1 refresh rewrites the board snapshot');
select is(pg_temp.fingerprint(),current_setting('archive.fingerprint')::jsonb,'R1 admin reads and board refresh wrote none of the 12 guarded tables');
select throws_ok($$select public.admin_preview_tournament_advancement(pg_temp.id('cup'),'rules',pg_temp.rules_args())$$,
  'P0001','tournament_archived','R1 advancement preview is a write intent and is refused');
select is(pg_temp.fingerprint(),current_setting('archive.fingerprint')::jsonb,'R1 refused advancement preview wrote nothing');

select pg_temp.as_user('scorer', 3);
set local role authenticated;
select is(public.tournament_desk_state(pg_temp.id('cup'))->>'id',pg_temp.id('cup')::text,'R1 assigned scorer can read desk');
select ok(public.tournament_scorer_events() @> jsonb_build_array(jsonb_build_object('id',pg_temp.id('cup'))),'R1 assigned scorer can read event list');
select throws_ok($$select public.admin_tournament_list()$$,'P0001','not_admin','scorer cannot list admin tournaments');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'),0,false)$$,'P0001','not_admin','scorer cannot restore');
select throws_ok($$select public.admin_delete_tournament(pg_temp.id('cup'),0)$$,'P0001','not_admin','scorer cannot delete');
select throws_ok($$select public.tournament_score(pg_temp.id('first'),4,gen_random_uuid(),'point','{"side":"a","delta":1}')$$,
  'P0001','tournament_archived','late point from assigned scorer reports archived state');
reset role;
select is(pg_temp.fingerprint(),current_setting('archive.fingerprint')::jsonb,'R1 scorer requests wrote nothing');

select pg_temp.as_user('organizer', 2);
set local role authenticated;
select throws_ok($$select public.admin_tournament_list()$$,'P0001','not_admin','club owner cannot list tournaments');
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'),0,false)$$,'P0001','not_admin','club owner cannot archive or restore');
select throws_ok($$select public.admin_delete_tournament(pg_temp.id('cup'),0)$$,'P0001','not_admin','club owner cannot delete');
reset role;

select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select is(public.get_tournament_public_board(current_setting('archive.code'),-1)->'board'->'event'->>'name',
  'Archive dummy cup','R1 anonymous viewer still reads the published board');
reset role;
select is(pg_temp.fingerprint(),current_setting('archive.fingerprint')::jsonb,'R1 anonymous board read wrote none of the 12 tables');

select pg_temp.as_user('admin', 1);
select throws_ok($$select public.admin_archive_tournament(pg_temp.id('cup'),0,false)$$, 'P0001','tournament_stale','restore checks revision');
select lives_ok($$select public.admin_archive_tournament(pg_temp.id('cup'),pg_temp.rev('cup'),false)$$,'admin restores event');
select ok((select archived_at is null and archived_by is null from public.tournaments where id=pg_temp.id('cup')),'restore clears archive metadata');
select isnt(pg_temp.fingerprint(),current_setting('archive.fingerprint')::jsonb,'control: fingerprint detects the restore write');
select lives_ok($$select public.admin_archive_tournament(pg_temp.id('cup'),0,false)$$,'repeat restore is harmless');
select lives_ok($$select pg_temp.call_fixture('second')$$,'restored event accepts a new call');
select set_config('archive.called_revision', score_revision::text,true) from public.tournament_fixtures where id=pg_temp.id('second');
select pg_temp.as_user('scorer', 3);
set local role authenticated;
select is(public.tournament_score(pg_temp.id('second'),current_setting('archive.called_revision')::integer,
  gen_random_uuid(),'start','{}')->>'status','playing','assigned scorer can start play after restore');
select is(public.tournament_score(pg_temp.id('second'),current_setting('archive.called_revision')::integer+1,
  gen_random_uuid(),'point','{"side":"a","delta":1}')->'games'->0->>'a','1','assigned scorer can score after restore');
reset role;
select pg_temp.score('second','point','{"side":"a","delta":1}');
select pg_temp.score('second','finalize');
select pg_temp.as_user('admin', 1);

-- R2: two qualifiers still require a final; one pool with one qualifier ends at pool completion.
select is(pg_temp.phase('cup'), 'live', 'R2 two pools remain live after all pool fixtures finish');
select pg_temp.event('solo', 1, 1);
create function pg_temp.finish_pools(label text, keep uuid default null, skip uuid default null) returns void language sql as $$
  update public.tournament_fixtures set status='finished', court_number=1,
    scoring_rules='{"points":2,"margin":1,"games":1,"format":"rally"}',
    games='[{"a":2,"b":0}]', winner=team_a, started_at=now(), finished_at=now()
  where tournament_id=pg_temp.id(label) and id is distinct from keep
    and (skip is null or skip not in (team_a,team_b))
$$;
select set_config('archive.last_solo', id::text, true) from public.tournament_fixtures where tournament_id=pg_temp.id('solo') order by id limit 1;
select pg_temp.finish_pools('solo', pg_temp.id('last_solo'));
select is(pg_temp.phase('solo'), 'live', 'R2 pools-only still live with an eligible match unfinished');
select pg_temp.finish_pools('solo');
select is(pg_temp.phase('solo'), 'finished', 'R2 pools-only finishes with no knockout');
select is((select array[matches_done,matches_total] from public.admin_tournament_list() where id=pg_temp.id('solo')),
  array[6,6],'R2 all six games recorded');
select pg_temp.event('withdrawn', 1, 1);
select set_config('archive.withdrawn_team', id::text, true) from public.tournament_teams where tournament_id=pg_temp.id('withdrawn') order by id limit 1;
insert into public.tournament_exceptions(tournament_id,team_id,kind,reason,actor)
values (pg_temp.id('withdrawn'),pg_temp.id('withdrawn_team'),'withdrawal','Dummy withdrawal',auth.uid());
select pg_temp.finish_pools('withdrawn',null,pg_temp.id('withdrawn_team'));
select is(pg_temp.phase('withdrawn'),'finished','R2 unplayed pool fixtures of withdrawn team do not prevent finish');
select is((select array[matches_done,matches_total] from public.admin_tournament_list() where id=pg_temp.id('withdrawn')),
  array[3,6],'R2 match counts still reflect saved fixture statuses');
insert into public.tournament_bracket_nodes(tournament_id,round_number,position,stage,source_a,source_b,settled)
values(pg_temp.id('cup'),1,1,'final','{}','{}',true);
select is(pg_temp.phase('cup'),'finished','settled final marks event finished');

-- Account deletion keeps match history and needs no restore to clear deleted-user references.
select public.admin_archive_tournament(pg_temp.id('cup'),pg_temp.rev('cup'),true);
select lives_ok($$delete from auth.users where email='archive-scorer@example.com'$$,'archived scorer account can be deleted');
select ok(not exists(select 1 from public.tournament_scorers where tournament_id=pg_temp.id('cup')),'only deleted scorer assignment removed');
select ok(exists(select 1 from public.tournament_score_actions where fixture_id=pg_temp.id('second') and actor is null),'score audit retained with actor cleared');
select lives_ok($$delete from auth.users where email='archive-admin@example.com'$$,'archive actor and creator accounts can be deleted');
select ok((select archived_at is not null and archived_by is null and created_by is null from public.tournaments where id=pg_temp.id('cup')),
  'account cleanup preserves archive timestamp and clears references');

select * from finish();
rollback;
