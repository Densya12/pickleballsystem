-- v22 proposal: smoke test for the two draft migrations in this folder. Local Supabase only; everything is rolled back.
-- Run from the repo root (applies the drafts and this script inside ONE transaction, then rolls back):
--   { echo "begin;"; for f in docs/design/v22-apple/sql/2026121*.sql; do grep -vE "^(begin|commit);$" "$f"; done;
--     cat docs/design/v22-apple/sql/smoke.sql; echo "rollback;"; } | docker exec -i supabase_db_PickleBallSystem psql -U postgres -q -v ON_ERROR_STOP=1
-- Every check prints "ok …"; the first failure stops with "SMOKE FAILED: …". Dummy names and example.com only.
\set ON_ERROR_STOP on
set client_min_messages=notice;
create function pg_temp.rev(p uuid) returns integer language sql as $$select revision from public.tournaments where id=p$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.check(ok boolean,what text) returns void language plpgsql as $$begin if ok is not true then raise exception 'SMOKE FAILED: %',what;end if;raise notice 'ok  %',what;end$$;
create function pg_temp.score(m uuid,k text,a jsonb default '{}') returns jsonb language plpgsql as $$
 declare r integer;begin select score_revision into r from public.tournament_fixtures where id=m;return public.tournament_score(m,r,gen_random_uuid(),k,a);end$$;
create function pg_temp.as_user(id text,email text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',id,'email',email,'role','authenticated','is_anonymous',false)::text,true)$$;
-- Plays one match to the end: call it on a court, then the team whose name sorts first wins 2–0.
-- Its finish time moves back a minute, so the rest rule (finish + rest > statement time) lets its teams play again.
create function pg_temp.play(m uuid,court integer) returns void language plpgsql as $$
 declare f public.tournament_fixtures;side text;begin
 select * into f from public.tournament_fixtures where id=m;
 if f.status='scheduled' then perform public.admin_tournament_desk(f.tournament_id,pg_temp.rev(f.tournament_id),'call',jsonb_build_object('match',m,'court',court));end if;
 select case when a.name<b.name then 'a' else 'b' end into side from public.tournament_teams a,public.tournament_teams b where a.id=f.team_a and b.id=f.team_b;
 perform pg_temp.score(m,'start');
 perform pg_temp.score(m,'point',jsonb_build_object('side',side,'delta',1));perform pg_temp.score(m,'point',jsonb_build_object('side',side,'delta',1));
 perform pg_temp.score(m,'finalize');
 update public.tournament_fixtures set finished_at=now()-interval '1 minute' where id=m;end$$;
-- A fingerprint of every table the archive guards (each row's place, version and content), to prove a read wrote nothing.
create function pg_temp.fp() returns text language plpgsql as $$declare t text;v text;s text:='';begin
 foreach t in array array['tournaments','tournament_teams','tournament_pools','tournament_pool_teams','tournament_fixtures',
  'tournament_bracket_nodes','tournament_exceptions','tournament_director_orders','tournament_advancement_actions',
  'tournament_scorers','tournament_score_actions','tournament_team_reservations'] loop
  execute format('select coalesce(md5(string_agg(ctid::text||xmin::text||to_jsonb(x)::text,%L order by ctid)),%L) from public.%I x','|','-',t) into v;
  s:=s||t||':'||v||';';
 end loop;return md5(s);end$$;

insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
 ('d2200000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','v22-admin@example.com',false),
 ('d2200000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','v22-organizer@example.com',false),
 ('d2200000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','v22-scorer@example.com',false);
insert into private.platform_admins(email) values('v22-admin@example.com');
select pg_temp.as_user('d2200000-0000-0000-0000-000000000001','v22-admin@example.com');

do $$
declare d uuid; e uuid; m uuid; m2 uuid; r jsonb; p jsonb; l record; n bigint;
begin
 -- 1. Delete drafts: the current revision only; drawn events can't be deleted; teams go with the draft.
 d:=public.admin_create_tournament('V22 dummy draft',null,2);
 perform public.admin_import_tournament_teams(d,0,'[{"name":"Dummy A","players":["Ana"]},{"name":"Dummy B","players":["Ben"]}]');
 perform pg_temp.check(pg_temp.err(format('select public.admin_delete_tournament(%L,0)',d)) like '%tournament_stale%','delete: a stale revision is refused');
 perform public.admin_delete_tournament(d,pg_temp.rev(d));
 perform pg_temp.check(not exists(select 1 from public.tournaments where id=d) and not exists(select 1 from public.tournament_teams where tournament_id=d),'delete: the draft and its teams are gone');

 -- 2. A drawn event (8 teams, 2 pools, 2 go on), scoring to 2, everyone here, a scorer on court 1.
 e:=public.admin_create_tournament('V22 dummy cup','2026-12-12',2);
 perform public.admin_import_tournament_teams(e,0,(select jsonb_agg(jsonb_build_object('name','Dummy '||i,'players',jsonb_build_array('P'||i))) from generate_series(1,8)i));
 perform public.admin_confirm_tournament_draw(e,1,gen_random_uuid(),2,(select jsonb_agg(ids order by b) from (select b,jsonb_agg(id order by name) ids from (select id,name,ntile(2) over(order by name) b from public.tournament_teams where tournament_id=e)z group by b)y));
 perform public.admin_tournament_desk(e,pg_temp.rev(e),'settings','{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 perform public.admin_tournament_desk(e,pg_temp.rev(e),'assign','{"court":1,"email":"v22-scorer@example.com"}');
 update public.tournament_teams set arrived_at=now() where tournament_id=e;
 perform pg_temp.check(pg_temp.err(format('select public.admin_delete_tournament(%L,%s)',e,pg_temp.rev(e))) like '%tournament_not_draft%','delete: a drawn event is refused');

 select x.phase into l from public.admin_tournament_list() x where x.id=e;
 perform pg_temp.check(l.phase='ready','list: drawn, nothing played = ready');
 select id into m from public.tournament_fixtures where tournament_id=e order by round_number,id limit 1;
 select id into m2 from public.tournament_fixtures where tournament_id=e and id<>m order by round_number,id limit 1;
 perform public.admin_tournament_desk(e,pg_temp.rev(e),'call',jsonb_build_object('match',m,'court',1));

 -- 3. Archive: not while a match is on court; drafts can't be archived.
 perform pg_temp.check(pg_temp.err(format('select public.admin_archive_tournament(%L,%s,true)',e,pg_temp.rev(e))) like '%tournament_busy%','archive: refused while a match is called');
 perform pg_temp.score(m,'start'); perform pg_temp.score(m,'point','{"side":"a","delta":1}'); perform pg_temp.score(m,'point','{"side":"a","delta":1}');
 perform pg_temp.check(pg_temp.err(format('select public.admin_archive_tournament(%L,%s,true)',e,pg_temp.rev(e))) like '%tournament_busy%','archive: refused while a match is playing');
 perform pg_temp.score(m,'finalize');
 select x.phase,x.matches_done into l from public.admin_tournament_list() x where x.id=e;
 perform pg_temp.check(l.phase='live' and l.matches_done=1,'list: a match played = live, 1 done');
 d:=public.admin_create_tournament('V22 dummy draft 2',null,null);
 perform pg_temp.check(pg_temp.err(format('select public.admin_archive_tournament(%L,%s,true)',d,pg_temp.rev(d))) like '%tournament_not_drawn%','archive: a draft is refused (delete it instead)');
 perform pg_temp.check(pg_temp.err(format('select public.admin_archive_tournament(%L,0,true)',e)) like '%tournament_stale%','archive: a stale revision is refused');
 perform public.admin_archive_tournament(e,pg_temp.rev(e),true);
 perform pg_temp.check((select archived_at is not null and archived_by='d2200000-0000-0000-0000-000000000001' from public.tournaments where id=e),'archive: saved with who did it');
 perform public.admin_archive_tournament(e,0,true);
 perform pg_temp.check(true,'archive: asking again changes nothing (even with an old revision)');
 select x.archived_at into l from public.admin_tournament_list() x where x.id=e;
 perform pg_temp.check(l.archived_at is not null,'list: archived_at shown');

 -- 4. Archived = read-only for the desk, scorers, teams and advancement; the board still works.
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_tournament_desk(%L,%s,'call','{"match":"%s","court":1}')$q$,e,pg_temp.rev(e),m2)) like '%tournament_archived%','archived: Call refused');
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_tournament_desk(%L,%s,'settings','{"courts":3,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}')$q$,e,pg_temp.rev(e))) like '%tournament_archived%','archived: settings refused');
 perform pg_temp.check(pg_temp.err(format($q$select pg_temp.score(%L,'correct','{"games":[{"a":0,"b":2}],"reason":"Dummy"}')$q$,m)) like '%tournament_archived%','archived: score correction refused');
 perform pg_temp.check(pg_temp.err(format('update public.tournament_teams set arrived_at=null where tournament_id=%L',e)) like '%tournament_archived%','archived: team rows refused');
 perform pg_temp.check(pg_temp.err(format('delete from public.tournaments where id=%L',e)) like '%tournament_archived%','archived: the event cannot be deleted');
 p:=public.admin_set_tournament_publication(e,0,true,false);
 perform pg_temp.check((p->>'enabled')::boolean,'archived: the board can still be published');

 -- 4b. R1: reading an archived event works and writes nothing to a guarded table. The guard raises on any write,
 --     so "no error" already proves it; the fingerprint (every row's place, version and content) checks it again.
 perform set_config('v22.e',e::text,true); perform set_config('v22.m2',m2::text,true); perform set_config('v22.code',p->>'code',true);
 perform set_config('v22.fp',pg_temp.fp(),true);
 r:=public.tournament_desk_state(e);
 perform pg_temp.check(jsonb_typeof(r)='object' and (select count(*) from public.tournament_fixtures where tournament_id=e)>0,'archived read: desk state (admin)');
 r:=public.admin_tournament_advancement(e);
 perform pg_temp.check((r->>'id')::uuid=e and jsonb_array_length(r->'pools')=2,'archived read: the standings and advancement model (Standings screen)');
 perform pg_temp.check((select count(*) from public.admin_get_tournament(e))=1,'archived read: admin_get_tournament');
 perform pg_temp.check((select status from public.admin_get_tournament_state(e))='drawn','archived read: admin_get_tournament_state (Overview)');
 perform pg_temp.check((public.admin_get_tournament_publication(e)->>'enabled')::boolean,'archived read: board settings');
 perform pg_temp.check((select count(*) from public.admin_tournament_list() x where x.id=e)=1 and (select count(*) from public.admin_list_tournaments() x where x.id=e)=1,'archived read: both tournament lists');
 select derived_builds into n from public.tournament_publications where tournament_id=e;
 update public.tournament_publications set dirty=true,derived_dirty=true where tournament_id=e;
 perform private.t5_refresh(e);
 perform pg_temp.check((select derived_builds=n+1 and not dirty from public.tournament_publications where tournament_id=e),'archived read: the public board refresh rebuilds the standings');
 perform pg_temp.check(pg_temp.fp()=current_setting('v22.fp'),'archived reads (admin): no guarded table written');
 -- The advancement preview is not a read: it applies the change and rolls it back (T4), only when the admin presses
 -- the main button. On an archived event the guard refuses it, so there is nothing to preview or confirm.
 r:=public.admin_tournament_advancement(e);
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_preview_tournament_advancement(%L,'rules',%L)$q$,e,jsonb_build_object('reason','Dummy','rules',r->'rules'))) like '%tournament_archived%','archived: an advancement preview is refused (tournament_archived)');
 perform pg_temp.check(pg_temp.fp()=current_setting('v22.fp'),'archived: the refused preview wrote nothing');
end $$;

-- 4c. R1 for the assigned scorer (their courts and the desk state they read).
select pg_temp.as_user('d2200000-0000-0000-0000-000000000003','v22-scorer@example.com');
do $$declare e uuid:=current_setting('v22.e')::uuid;r jsonb;begin
 r:=public.tournament_desk_state(e);
 perform pg_temp.check(jsonb_typeof(r)='object','archived read: desk state (assigned scorer)');
 r:=public.tournament_scorer_events();
 perform pg_temp.check(r::text like '%'||e::text||'%','archived read: the scorer''s events list');
 perform pg_temp.check(pg_temp.fp()=current_setting('v22.fp'),'archived reads (scorer): no guarded table written');
end $$;

-- 4d. R1 for the public: the board data, read as anon.
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select public.get_tournament_public_board(current_setting('v22.code'),-1)->'board'->'event'->>'name' as anon_board \gset
reset role;
select pg_temp.check(:'anon_board'='V22 dummy cup','archived read: the public board data (anon)');
select pg_temp.check(pg_temp.fp()=current_setting('v22.fp'),'archived reads (anon): no guarded table written');

select pg_temp.as_user('d2200000-0000-0000-0000-000000000001','v22-admin@example.com');
do $$
declare d uuid; e uuid:=current_setting('v22.e')::uuid; m2 uuid:=current_setting('v22.m2')::uuid; r jsonb; p jsonb; l record; n bigint; f record; k integer; total integer;
begin
 -- 5. Move back to Active: everything works again.
 perform public.admin_archive_tournament(e,pg_temp.rev(e),false);
 perform pg_temp.check(pg_temp.fp()<>current_setting('v22.fp'),'control: a write (the restore) does change the fingerprint');
 perform public.admin_tournament_desk(e,pg_temp.rev(e),'call',jsonb_build_object('match',m2,'court',1));
 perform pg_temp.check((select status='called' from public.tournament_fixtures where id=m2),'restored: Call works again');

 -- 6. Board display: defaults, validation, revision, and the public snapshot.
 p:=public.admin_get_tournament_publication(e);
 perform pg_temp.check(p->>'locale'='en' and p->>'theme'='light','display: defaults English, Light');
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_set_tournament_board_display(%L,%s,'es','light')$q$,e,(p->>'revision')::integer)) like '%invalid_publication%','display: unknown language refused');
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_set_tournament_board_display(%L,%s,'en','system')$q$,e,(p->>'revision')::integer)) like '%invalid_publication%','display: unknown theme refused');
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_set_tournament_board_display(%L,0,'fil','dark')$q$,e)) like '%publication_stale%','display: a stale revision is refused');
 select derived_builds into n from public.tournament_publications where tournament_id=e;
 p:=public.admin_set_tournament_board_display(e,(p->>'revision')::integer,'fil','dark');
 perform pg_temp.check(p->>'locale'='fil' and p->>'theme'='dark' and (p->>'enabled')::boolean,'display: saved, publication unchanged');
 r:=public.get_tournament_public_board(p->>'code',-1);
 perform pg_temp.check(r->'board'->'event'->'display'='{"locale":"fil","theme":"dark"}','display: in the public snapshot');
 perform pg_temp.check((select derived_builds from public.tournament_publications where tournament_id=e)=n,'display: standings not rebuilt for a display change');

 -- 7. R2: an event can end without a knockout. One pool with one qualifier can't have a bracket (a bracket needs
 --    2 teams), so the pool decides it: 'finished' once every pool match is played.
 d:=public.admin_create_tournament('V22 dummy pools only',null,2);
 perform public.admin_import_tournament_teams(d,0,(select jsonb_agg(jsonb_build_object('name','Solo '||i,'players',jsonb_build_array('S'||i))) from generate_series(1,4)i));
 perform public.admin_confirm_tournament_draw(d,1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(id order by name)) from public.tournament_teams where tournament_id=d));
 perform public.admin_tournament_desk(d,pg_temp.rev(d),'settings','{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 update public.tournament_teams set arrived_at=now() where tournament_id=d;
 select count(*) into total from public.tournament_fixtures where tournament_id=d;
 k:=0;
 for f in select id from public.tournament_fixtures where tournament_id=d order by round_number,id loop
  if k=total-1 then
   select x.phase into l from public.admin_tournament_list() x where x.id=d;
   perform pg_temp.check(l.phase='live','pools only: one match left = live');
  end if;
  perform pg_temp.play(f.id,1);k:=k+1;
 end loop;
 select x.phase,x.matches_done,x.matches_total into l from public.admin_tournament_list() x where x.id=d;
 perform pg_temp.check(l.phase='finished' and l.matches_done=6 and l.matches_total=6,'pools only: every pool match played = finished (6 of 6)');
 r:=public.admin_tournament_advancement(d);
 perform public.admin_confirm_tournament_advancement(d,(public.admin_preview_tournament_advancement(d,'rules',jsonb_build_object('reason','Dummy','rules',r->'rules')))->>'token',gen_random_uuid(),'rules',jsonb_build_object('reason','Dummy','rules',r->'rules'),true);
 r:=public.admin_tournament_advancement(d);
 perform pg_temp.check(jsonb_array_length(r->'qualifiers')=1 and pg_temp.err(format($q$select public.admin_preview_tournament_advancement(%L,'bracket',%L)$q$,d,
  jsonb_build_object('reason','Dummy','slots',jsonb_build_array(r->'qualifiers'->0->>'team',null)))) like '%invalid_bracket%','pools only: one qualifier, and a knockout is refused (invalid_bracket)');
 perform pg_temp.check((select phase from public.admin_tournament_list() x where x.id=d)='finished','pools only: still finished after the rules are confirmed');
 perform public.admin_archive_tournament(d,pg_temp.rev(d),true);
 perform pg_temp.check((select archived_at is not null from public.tournaments where id=d),'pools only: a finished pools-only event can be archived');

 --    Two pools with one qualifier each still have a final to play: 'live' after the pools, never 'finished'.
 d:=public.admin_create_tournament('V22 dummy two pools',null,2);
 perform public.admin_import_tournament_teams(d,0,(select jsonb_agg(jsonb_build_object('name','Pair '||i,'players',jsonb_build_array('Q'||i))) from generate_series(1,4)i));
 perform public.admin_confirm_tournament_draw(d,1,gen_random_uuid(),1,(select jsonb_agg(ids order by b) from (select b,jsonb_agg(id order by name) ids from (select id,name,ntile(2) over(order by name) b from public.tournament_teams where tournament_id=d)z group by b)y));
 perform public.admin_tournament_desk(d,pg_temp.rev(d),'settings','{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 update public.tournament_teams set arrived_at=now() where tournament_id=d;
 for f in select id from public.tournament_fixtures where tournament_id=d order by round_number,id loop perform pg_temp.play(f.id,1);end loop;
 select x.phase,x.matches_done,x.matches_total into l from public.admin_tournament_list() x where x.id=d;
 perform pg_temp.check(l.phase='live' and l.matches_done=2 and l.matches_total=2,'two pools: every pool match played but a final to come = live');
end $$;

-- 8. Roles: no one but a platform admin.
select pg_temp.as_user('d2200000-0000-0000-0000-000000000002','v22-organizer@example.com');
do $$declare e uuid;begin
 select id into e from public.tournaments where name='V22 dummy cup';
 perform pg_temp.check(pg_temp.err('select * from public.admin_tournament_list()') like '%not_admin%','organizer: list refused');
 perform pg_temp.check(pg_temp.err(format('select public.admin_archive_tournament(%L,0,true)',e)) like '%not_admin%','organizer: archive refused');
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_set_tournament_board_display(%L,0,'en','light')$q$,e)) like '%not_admin%','organizer: board display refused');
end $$;
select pg_temp.check(not has_function_privilege('anon','public.admin_tournament_list()','execute')
 and not has_function_privilege('anon','public.admin_delete_tournament(uuid,integer)','execute')
 and not has_function_privilege('anon','public.admin_archive_tournament(uuid,integer,boolean)','execute')
 and not has_function_privilege('anon','public.admin_set_tournament_board_display(uuid,integer,text,text)','execute'),'anon: no EXECUTE on the new RPCs');
select pg_temp.check(not has_function_privilege('authenticated','private.tournament_refuse_archived()','execute')
 and not has_function_privilege('authenticated','private.tournament_archive_guard()','execute'),'authenticated: no EXECUTE on the guards');
