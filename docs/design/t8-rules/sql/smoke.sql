-- T8 proposal: smoke test for the four draft migrations in this folder. Local Supabase only; everything is rolled back.
-- Run from the repo root (applies the drafts and this script inside ONE transaction, then rolls back):
--   { echo "begin;"; for f in docs/design/t8-rules/sql/2026121*.sql; do grep -vE "^(begin|commit);$" "$f"; done;
--     cat docs/design/t8-rules/sql/smoke.sql; echo "rollback;"; } | docker exec -i supabase_db_PickleBallSystem psql -U postgres -q -v ON_ERROR_STOP=1
-- Since T8 batch 2, the batch-1 and batch-2 files are in supabase/migrations/ (apply them locally first); the glob finds the rest.
-- Every check prints "ok …"; the first failure stops with "SMOKE FAILED: …". Dummy names and example.com only.
\set ON_ERROR_STOP on
set client_min_messages=notice;
create function pg_temp.req() returns uuid language sql as $$select gen_random_uuid()$$;
create function pg_temp.rev(p uuid) returns integer language sql as $$select revision from public.tournaments where id=p$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.check(ok boolean,what text) returns void language plpgsql as $$begin if ok is not true then raise exception 'SMOKE FAILED: %',what;end if;raise notice 'ok  %',what;end$$;
create function pg_temp.score(m uuid,k text,a jsonb default '{}') returns jsonb language plpgsql as $$
 declare r integer;begin select score_revision into r from public.tournament_fixtures where id=m;return public.tournament_score(m,r,gen_random_uuid(),k,a);end$$;
create function pg_temp.pts(m uuid,side text,n integer) returns void language plpgsql as $$begin for i in 1..n loop perform pg_temp.score(m,'point',jsonb_build_object('side',side,'delta',1));end loop;end$$;
create function pg_temp.adv(p uuid,k text,a jsonb) returns jsonb language plpgsql as $$declare pv jsonb;args jsonb:=a||'{"reason":"Dummy T8 smoke"}';begin
 pv:=public.admin_preview_tournament_advancement(p,k,args);return public.admin_confirm_tournament_advancement(p,pv->>'token',gen_random_uuid(),k,args,true);end$$;

insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values ('d4810000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8-smoke@example.com',false);
insert into private.platform_admins(email) values('t8-smoke@example.com');
select set_config('request.jwt.claims','{"sub":"d4810000-0000-0000-0000-000000000001","email":"t8-smoke@example.com","role":"authenticated","is_anonymous":false}',true);

do $$
declare tid uuid; m uuid; f public.tournament_fixtures; r jsonb; q jsonb; slots jsonb; bad jsonb; nodes jsonb; sf jsonb; pairs jsonb; x record; s jsonb;
begin
 tid:=public.admin_create_tournament('T8 dummy cup',null,4);
 perform public.admin_import_tournament_teams(tid,0,(select jsonb_agg(jsonb_build_object('name','Dummy '||lpad(i::text,2,'0'),'players',jsonb_build_array('P'||i))) from generate_series(1,16)i));
 perform public.admin_confirm_tournament_draw(tid,1,gen_random_uuid(),2,(select jsonb_agg(ids order by b) from (select b,jsonb_agg(id order by name) ids from (select id,name,ntile(4) over(order by name) b from public.tournament_teams where tournament_id=tid)z group by b)y));
 -- 1. Event scoring: best of 5, games to 11 side-out, game 5 rally to 21 with a confirmed end, named games.
 perform pg_temp.check(pg_temp.err(format($q$select public.admin_tournament_desk(%L,%s,'settings','{"courts":4,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true,"per_game":[{"game":6,"points":21}]}')$q$,tid,pg_temp.rev(tid))) like '%invalid_settings%','game 6 refused in best of 5');
 perform public.admin_tournament_desk(tid,pg_temp.rev(tid),'settings','{"courts":4,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true,"per_game":[{"game":1,"name":"Intermediate Doubles"},{"game":5,"name":"Deciding game","points":21,"format":"rally","confirm_end":true}]}');
 perform pg_temp.check((select jsonb_array_length(game_rules)=2 and not confirm_game_end from public.tournaments where id=tid),'per-game rules saved');
 perform public.admin_tournament_desk(tid,pg_temp.rev(tid),'settings','{"courts":4,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true}');
 perform pg_temp.check((select jsonb_array_length(game_rules)=2 from public.tournaments where id=tid),'an older form without per_game keeps them');
 update public.tournament_teams set arrived_at=now() where tournament_id=tid;
 select id into m from public.tournament_fixtures where tournament_id=tid order by round_number,id limit 1;
 perform public.admin_tournament_desk(tid,pg_temp.rev(tid),'call',jsonb_build_object('match',m,'court',1));
 r:=pg_temp.score(m,'start');
 perform pg_temp.check(r->'scoring_rules'->'per_game'->1->>'name'='Deciding game' and not (r->'scoring_rules' ? 'confirm_end'),'match snapshot has per_game, no confirm_end key at the top');
 -- Games 1-4 auto end at 11 (side-out): 2-2.
 perform pg_temp.pts(m,'a',11); perform pg_temp.check(pg_temp.err(format('select pg_temp.score(%L,''point'',''{"side":"b","delta":1}'')',m)) like '%game_complete%','auto game stops at 11-0');
 perform pg_temp.score(m,'next'); perform pg_temp.pts(m,'b',11); perform pg_temp.score(m,'next');
 perform pg_temp.pts(m,'a',9); perform pg_temp.pts(m,'b',9); perform pg_temp.pts(m,'a',2); perform pg_temp.score(m,'next');
 perform pg_temp.pts(m,'b',11); perform pg_temp.score(m,'next');
 -- Game 5: rally to 21, confirm end.
 perform pg_temp.check(pg_temp.err(format('select pg_temp.score(%L,''end_game'')',m)) like '%incomplete_score%','game 5 at 0-0 cannot end');
 perform pg_temp.pts(m,'a',20); perform pg_temp.pts(m,'b',19);
 perform pg_temp.check(pg_temp.err(format('select pg_temp.score(%L,''end_game'')',m)) like '%incomplete_score%','20-19 cannot end');
 perform pg_temp.pts(m,'a',1);  -- 21-19: reached, not over
 perform pg_temp.check(pg_temp.err(format('select pg_temp.score(%L,''finalize'')',m)) like '%incomplete_score%','21-19 not confirmed: no final result');
 perform pg_temp.pts(m,'b',1); perform pg_temp.pts(m,'a',2);  -- referee: keep playing → 23-20
 r:=pg_temp.score(m,'end_game');
 perform pg_temp.check(r->'games'->4='{"a":23,"b":20,"end":true}','game 5 confirmed at 23-20 (past the first winning score)');
 perform pg_temp.check(pg_temp.err(format('select pg_temp.score(%L,''point'',''{"side":"b","delta":-1}'')',m)) like '%game_complete%','a confirmed game needs reopen first');
 perform pg_temp.score(m,'reopen_game'); perform pg_temp.score(m,'end_game');
 r:=pg_temp.score(m,'finalize');
 perform pg_temp.check(r->>'status'='finished' and r->>'winner'=r->>'team_a','match finished 3-2');
 -- Desk correction: a confirm-end game may be past its first winning score, and counts as confirmed; an unwon one is refused.
 perform pg_temp.check(pg_temp.err(format($q$select pg_temp.score(%L,'correct','{"games":[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":20,"b":18}],"reason":"Dummy fix"}')$q$,m)) like '%invalid_score%','correction: 20-18 in a game to 21 is refused');
 r:=pg_temp.score(m,'correct','{"games":[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":24,"b":21}],"reason":"Dummy fix"}');
 perform pg_temp.check(r->'games'->4='{"a":24,"b":21,"end":true}' and r->>'winner'=r->>'team_a','correction: 24-21 accepted and marked confirmed');
 perform pg_temp.check(pg_temp.err(format($q$select pg_temp.score(%L,'correct','{"games":[{"a":12,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":24,"b":21}],"reason":"Dummy fix"}')$q$,m)) like '%invalid_score%','correction: an auto game still stops at its first winning point (12-0 refused)');
 -- 2. Finish the other pool matches 3-0 / 3-1 by name so standings tie on wins with different game differences.
 for x in select f0.id,a.name na,b.name nb from public.tournament_fixtures f0 join public.tournament_teams a on a.id=f0.team_a join public.tournament_teams b on b.id=f0.team_b where f0.tournament_id=tid and f0.status<>'finished' loop
  update public.tournament_fixtures set status='finished',court_number=1,started_at=now(),finished_at=now(),scoring_rules='{"points":11,"margin":2,"games":3,"format":"side_out"}',
   games=case when x.na<x.nb then '[{"a":11,"b":5},{"a":11,"b":5},{"a":11,"b":5}]'::jsonb else '[{"a":5,"b":11},{"a":11,"b":5},{"a":5,"b":11},{"a":5,"b":11}]'::jsonb end,
   winner=case when x.na<x.nb then team_a else team_b end where id=x.id;
 end loop;
 delete from public.tournament_team_reservations where team_id in (select id from public.tournament_teams where tournament_id=tid);
 r:=pg_temp.adv(tid,'rules',jsonb_build_object('rules',private.t4_default_rules()||'{"tiebreakers":["head_to_head_pair","game_difference","point_difference"],"pairing":"manual","avoid_same_pool":true,"different_positions":true,"knockout_draw":"each_round","third_place":true}'));
 perform pg_temp.check((select bool_and(r0 ? 'game_difference') from jsonb_array_elements(r->'pools'->0->'rows') r0),'standings rows have game_difference');
 raise notice 'pool A: %',(select string_agg(format('%s w%s g%s/%s rank %s by %s',r0->>'name',r0->>'wins',r0->>'games_won',r0->>'games_lost',r0->>'rank',r0->>'decided_by'),' | ') from jsonb_array_elements(r->'pools'->0->'rows')r0);
 q:=r->'qualifiers';
 perform pg_temp.check(jsonb_array_length(q)=8,'8 qualifiers');
 -- 3. Manual pairing with avoid_same_pool: a same-pool pair is refused (T4 manual did not check).
  bad:=(select jsonb_agg(v) from (select q->0->>'team' v union all select x0->>'team' from jsonb_array_elements(q)x0 where x0->>'pool'=q->0->>'pool' and x0->>'position'='2' union all select x0->>'team' from jsonb_array_elements(q)x0 where x0->>'pool'<>q->0->>'pool') z);
 perform pg_temp.check(pg_temp.err(format('select pg_temp.adv(%L,''bracket'',%L)',tid,jsonb_build_object('slots',bad))) like '%same_pool_pairing%','manual pairing: same-pool QF refused when avoid_same_pool');
 -- winners vs winners refused by different_positions
 slots:=(select jsonb_agg(x0->>'team' order by (x0->>'position')::int,(x0->>'pool')::int) from jsonb_array_elements(q)x0);
 perform pg_temp.check(pg_temp.err(format('select pg_temp.adv(%L,''bracket'',%L)',tid,jsonb_build_object('slots',slots))) like '%same_position_pairing%','two pool winners refused by different_positions');
 -- a bowl draw: winner of pool k vs runner-up of pool k+1
 slots:=(select jsonb_agg(v order by o) from (select (x0->>'pool')::int*2-1 o,x0->>'team' v from jsonb_array_elements(q)x0 where x0->>'position'='1' union all select ((x0->>'pool')::int%4)*2+2 o,x0->>'team' from jsonb_array_elements(q)x0 where x0->>'position'='2') z);
 r:=pg_temp.adv(tid,'bracket',jsonb_build_object('slots',slots));
 perform pg_temp.check((select count(*) from public.tournament_bracket_nodes where tournament_id=tid and source_a ? 'draw')=2,'each_round: the two SF nodes wait for a draw');
 perform pg_temp.check((select count(*) from public.tournament_bracket_nodes where tournament_id=tid and stage in ('final','third_place') and source_a ? 'node')=2,'final and third place keep fixed sources');
 perform pg_temp.check(pg_temp.err(format('select pg_temp.adv(%L,''round_draw'',%L)',tid,jsonb_build_object('round',2,'method','physical','pairs',(select jsonb_agg(jsonb_build_array(a.id,b.id)) from public.tournament_bracket_nodes a join public.tournament_bracket_nodes b on b.tournament_id=a.tournament_id and b.round_number=1 and b.position=a.position+2 where a.tournament_id=tid and a.round_number=1 and a.position<=2)))) like '%round_draw_locked%','SF draw refused before the QFs are decided');
 -- finish QFs: team_a wins
 for x in select f0.id from public.tournament_fixtures f0 where f0.tournament_id=tid and f0.stage='quarterfinal' loop
  update public.tournament_fixtures set status='finished',court_number=1,started_at=now(),finished_at=now(),scoring_rules='{"points":11,"margin":2,"games":3,"format":"side_out"}',games='[{"a":11,"b":5},{"a":11,"b":5},{"a":11,"b":5}]',winner=team_a where id=x.id;
 end loop;
 perform private.t4_propagate(tid);
 -- physical SF draw: QF1 v QF4, QF2 v QF3
 pairs:=(select jsonb_build_array(jsonb_build_array((select id from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=1),(select id from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=4)),
                                  jsonb_build_array((select id from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=2),(select id from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=3))));
 perform pg_temp.check(pg_temp.err(format('select pg_temp.adv(%L,''round_draw'',%L)',tid,jsonb_build_object('round',2,'method','physical','pairs',jsonb_build_array(pairs->0,pairs->0)))) like '%invalid_round_draw%','a QF used twice is refused');
 r:=pg_temp.adv(tid,'round_draw',jsonb_build_object('round',2,'method','physical','pairs',pairs));
 perform pg_temp.check((select team_a=(select winner from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=1) and team_b=(select winner from public.tournament_bracket_nodes where tournament_id=tid and round_number=1 and position=4) from public.tournament_bracket_nodes where tournament_id=tid and round_number=2 and position=1),'SF1 = winner QF1 v winner QF4');
 perform pg_temp.check((select count(*) from public.tournament_fixtures where tournament_id=tid and stage='semifinal')=2,'SF fixtures created');
 for x in select f0.id from public.tournament_fixtures f0 where f0.tournament_id=tid and f0.stage='semifinal' loop
  update public.tournament_fixtures set status='finished',court_number=1,started_at=now(),finished_at=now(),scoring_rules='{"points":11,"margin":2,"games":3,"format":"side_out"}',games='[{"a":11,"b":5},{"a":11,"b":5},{"a":11,"b":5}]',winner=team_a where id=x.id;
 end loop;
 perform private.t4_propagate(tid);
 perform pg_temp.check((select count(*) from public.tournament_fixtures where tournament_id=tid and stage in ('final','third_place'))=2,'final and third place created from the drawn SFs');
 -- public snapshot
 perform public.admin_set_tournament_publication(tid,0,true,false);
 s:=public.get_tournament_public_board((select public_code from public.tournament_publications where tournament_id=tid))->'board';
 perform pg_temp.check((select bool_or(mm->'rules'->'per_game'->1->>'name'='Deciding game') from jsonb_array_elements(s->'matches')mm),'public match rules carry game names');
 perform pg_temp.check(not (s::text like '%"end"%') and not (s::text like '%confirm_end%'),'public snapshot has no end flag or confirm setting');
 perform pg_temp.check(s->'standings'->0->'rows'->0 ? 'game_difference' and s->'tiebreakers'->>1='game_difference','public standings have game difference and the order');
 raise notice 'ALL SMOKE CHECKS PASSED (event)';
end $$;
-- Ties: pool of 5, A, B, C on 2 wins each (A beat B and C, B beat C). Best of 3, so games differ.
do $$
declare tid uuid; pool uuid; r text; w text; l text; gw int; gl int; rows jsonb; pick jsonb;
 results text[]:=array['A>B:2-1','A>C:2-1','B>C:2-0','D>A:2-0','E>A:2-0','B>E:2-0','D>B:2-1','C>D:2-0','C>E:2-0','D>E:2-1'];
begin
 tid:=public.admin_create_tournament('T8 dummy ties',null,2);
 perform public.admin_import_tournament_teams(tid,0,(select jsonb_agg(jsonb_build_object('name',x,'players',jsonb_build_array('P'))) from unnest(array['A','B','C','D','E'])x));
 perform public.admin_confirm_tournament_draw(tid,1,gen_random_uuid(),2,jsonb_build_array((select jsonb_agg(id order by name) from public.tournament_teams where tournament_id=tid)));
 select id into pool from public.tournament_pools where tournament_id=tid;
 foreach r in array results loop
  w:=split_part(r,'>',1);l:=split_part(split_part(r,'>',2),':',1);gw:=split_part(split_part(r,':',2),'-',1)::int;gl:=split_part(split_part(r,':',2),'-',2)::int;
  update public.tournament_fixtures x set status='finished',court_number=1,started_at=now(),finished_at=now(),scoring_rules='{"points":11,"margin":2,"games":2,"format":"rally"}',
   winner=(select id from public.tournament_teams where tournament_id=tid and name=w),
   games=(select jsonb_agg(case when (select name from public.tournament_teams where id=x.team_a)=w then jsonb_build_object('a',sa,'b',sb) else jsonb_build_object('a',sb,'b',sa) end order by o)
     from (select o,case when o<=gl then 5 else 11 end sa,case when o<=gl then 11 else 5 end sb from generate_series(1,gw+gl)o) g)
  where x.tournament_id=tid and (select name from public.tournament_teams where id=x.team_a) in (w,l) and (select name from public.tournament_teams where id=x.team_b) in (w,l);
 end loop;
 rows:=private.t4_pool(tid,pool,private.t4_default_rules())->'rows';
 raise notice 'T4 preset:      %',(select string_agg(format('%s#%s(%s)',x->>'name',x->>'rank',x->>'decided_by'),' ' order by o) from jsonb_array_elements(rows) with ordinality z(x,o));
 pick:=private.t4_default_rules()||'{"tiebreakers":["head_to_head_pair","game_difference","point_difference"]}';
 rows:=private.t4_pool(tid,pool,pick)->'rows';
 raise notice 'pair→games→pts: %',(select string_agg(format('%s#%s(%s g%s)',x->>'name',x->>'rank',x->>'decided_by',x->>'game_difference'),' ' order by o) from jsonb_array_elements(rows) with ordinality z(x,o));
 perform pg_temp.check((select string_agg(x->>'name','' order by o) from jsonb_array_elements(rows) with ordinality z(x,o) where x->>'wins'='2')='BCA','3-way tie: pair rule skips head-to-head, game difference ranks B (+2), C (+1), A (-2)');
 raise notice 'ALL SMOKE CHECKS PASSED (ties)';
end $$;
-- Categories (data model only): the constraints, before any screen uses them.
do $$
declare tid uuid;
begin
 tid:=public.admin_create_tournament('T8 dummy categories',null,2);
 perform pg_temp.check(pg_temp.err(format($q$update public.tournaments set player_categories='["Intermediate","intermediate"]' where id=%L$q$,tid)) like '%check%','categories: duplicate label (any case) refused');
 update public.tournaments set player_categories='["Intermediate","Beginner"]',team_composition='{"Intermediate":3,"Beginner":3}' where id=tid;
 perform pg_temp.check(pg_temp.err(format($q$update public.tournaments set team_composition='{"Advanced":2}' where id=%L$q$,tid)) like '%check%','composition: unknown category refused');
 insert into public.tournament_teams(tournament_id,name,players,player_categories) values(tid,'Dummy squad',array['P1','P2'],array['Intermediate',null]);
 perform pg_temp.check(pg_temp.err(format($q$insert into public.tournament_teams(tournament_id,name,players,player_categories) values(%L,'Dummy two',array['P1','P2'],array['Beginner'])$q$,tid)) like '%check%','team: one category per player (same length)');
 perform pg_temp.check(not has_column_privilege('anon','public.tournament_teams','player_categories','SELECT') and not has_column_privilege('authenticated','public.tournaments','player_categories','SELECT'),'categories: no direct table access for anon or authenticated');
 raise notice 'ALL SMOKE CHECKS PASSED (categories)';
end $$;
