-- T8 batch 1 (20261212120000, draft D47): per-game rules, game names and "Game over?" (confirm_end),
-- by role. Dummy names and example.com only.
begin;
select plan(71);
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4510000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8g-admin@example.com',false),
('d4510000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8g-org@example.com',false),
('d4510000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8g-scorer@example.com',false);
insert into private.platform_admins(email) values('t8g-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4510000-0000-0000-0000-000000000010','T8 dummy rules club','d4510000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4510000-0000-0000-0000-000000000010','d4510000-0000-0000-0000-000000000002','owner');
create function pg_temp.as_user(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','d4510000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't8g-admin@example.com' when 2 then 't8g-org@example.com' else 't8g-scorer@example.com' end,'role','authenticated','is_anonymous',false)::text,true);
 perform set_config('role','authenticated',true);
end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.eid() returns uuid language sql as $$select current_setting('t8g.id')::uuid$$;
create function pg_temp.m(n integer) returns uuid language sql as $$select current_setting('t8g.m'||n)::uuid$$;
create function pg_temp.state() returns jsonb language sql as $$select public.tournament_desk_state(pg_temp.eid())$$;
create function pg_temp.op(k text,a jsonb) returns void language sql as $$select public.admin_tournament_desk(pg_temp.eid(),(pg_temp.state()->>'revision')::integer,k,a)$$;
create function pg_temp.settings(extra jsonb default '{}') returns void language sql as $$
 select pg_temp.op('settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true}'::jsonb||extra)$$;
-- Score with the revision the caller can see (0 when the match isn't theirs: the call is refused before it matters).
create function pg_temp.score(n integer,k text,a jsonb default '{}') returns jsonb language sql as $$
 select public.tournament_score(pg_temp.m(n),coalesce((select (x->>'score_revision')::integer from jsonb_array_elements(pg_temp.state()->'fixtures')x where x->>'id'=pg_temp.m(n)::text),0),gen_random_uuid(),k,a)$$;
create function pg_temp.pts(n integer,side text,k integer) returns void language plpgsql as $$begin for i in 1..k loop perform pg_temp.score(n,'point',jsonb_build_object('side',side,'delta',1));end loop;end$$;
create function pg_temp.game(n integer,i integer) returns jsonb language sql as $$select x->'games'->i from jsonb_array_elements(pg_temp.state()->'fixtures')x where x->>'id'=pg_temp.m(n)::text$$;

-- anon: no way in.
set local role anon;
select ok(pg_temp.err($$select public.admin_tournament_desk(gen_random_uuid(),0,'settings','{}')$$) like 'permission denied%','anon: admin_tournament_desk is permission denied');
select ok(pg_temp.err($$select public.tournament_desk_state(gen_random_uuid())$$) like 'permission denied%','anon: tournament_desk_state is permission denied');
select ok(pg_temp.err($$select public.tournament_score(gen_random_uuid(),0,gen_random_uuid(),'end_game','{}')$$) like 'permission denied%','anon: tournament_score is permission denied');
reset role;
select ok(not has_function_privilege(r,f,'EXECUTE'),r||' has no EXECUTE on '||f)
from unnest(array['anon','authenticated'])r cross join unnest(array['private.t8_valid_scoring(jsonb)','private.t8_game_rules(jsonb,integer)','private.t8_game_winner(jsonb,jsonb)','private.t8_event_rules(public.tournaments)'])f;

-- Platform admin: an event of 4 teams; matches 1 and 2 share no team.
select pg_temp.as_user(1);
select set_config('t8g.id',public.admin_create_tournament('T8 dummy game rules')::text,true);
select public.admin_import_tournament_teams(pg_temp.eid(),0,'[{"name":"Dummy A","players":["a"]},{"name":"Dummy B","players":["b"]},{"name":"Dummy C","players":["c"]},{"name":"Dummy D","players":["d"]}]');
select public.admin_confirm_tournament_draw(pg_temp.eid(),1,gen_random_uuid(),2,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(pg_temp.eid()),jsonb_array_elements(teams)x));
select set_config('t8g.m1',pg_temp.state()->'fixtures'->0->>'id',true);
select set_config('t8g.m2',pg_temp.state()->'fixtures'->1->>'id',true);

-- Legacy rules (no new keys) are exactly T3's.
select pg_temp.settings();
select is(pg_temp.state()->'per_game','[]'::jsonb,'Desk state: no per-game rules by default');
select is(pg_temp.state()->'confirm_end','false'::jsonb,'Desk state: no Game over? by default');
reset role;
select is((select private.t8_event_rules(t) from public.tournaments t where id=pg_temp.eid()),'{"points":11,"margin":2,"games":3,"format":"side_out"}'::jsonb,'Legacy: the start snapshot is exactly T3''s');
select is(private.tournament_result('[{"a":11,"b":9},{"a":12,"b":10},{"a":11,"b":0}]','{"points":11,"margin":2,"games":3,"format":"side_out"}',true),1,'Legacy: a 3-0 result is accepted');
select is(pg_temp.err($$select private.tournament_result('[{"a":13,"b":3}]','{"points":11,"margin":2,"games":3,"format":"side_out"}',false)$$),'invalid_score','Legacy: a game still stops at its first winning point');
select is(private.t8_game_winner('{"a":11,"b":3}','{"points":11,"margin":2,"format":"side_out","confirm_end":false}'),1,'Legacy: a game ends by itself at its winning score');
select pg_temp.as_user(1);

-- Refused settings.
select is(pg_temp.err(format($q$select pg_temp.settings('{"per_game":%s}')$q$,c)),'invalid_settings','Refused: '||what)
from (values
 ('[{"game":6,"points":21}]','game 6 in best of 5'),
 ('[{"game":1,"name":"Dummy one"},{"game":1,"name":"Dummy two"}]','a repeated game'),
 ('[{"game":1,"colour":"red"}]','an unknown key'),
 ('[{"game":1}]','an entry with only game'),
 ('[{"game":1,"name":"'||repeat('x',41)||'"}]','a name of 41 characters'),
 ('[{"game":1,"name":" Dummy "}]','a name with outer spaces'),
 ('[{"game":2,"points":0}]','points 0'),
 ('[{"game":2,"format":"x"}]','format "x"'),
 ('[{"game":2,"confirm_end":"yes"}]','confirm_end "yes" in a game')) v(c,what);
select is(pg_temp.err($$select pg_temp.settings('{"confirm_end":"yes"}')$$),'invalid_settings','Refused: confirm_end "yes" for every game');
select is(pg_temp.state()->'per_game','[]'::jsonb,'A refused form saves nothing');

-- Saved, and kept by a form without the new keys.
select lives_ok($$select pg_temp.settings('{"per_game":[{"game":1,"name":"Open Doubles"},{"game":5,"name":"Deciding game","points":21,"format":"rally","confirm_end":true}]}')$$,'Valid per-game rules save');
select is(jsonb_array_length(pg_temp.state()->'per_game'),2,'Desk state carries the saved per-game rules');
select lives_ok($$select pg_temp.settings()$$,'An older form without per_game or confirm_end saves');
select is(pg_temp.state()->'per_game'->1->>'name','Deciding game','…and keeps the per-game rules');
select is(pg_temp.state()->'confirm_end','false'::jsonb,'…and the Game over? setting');

-- Club organizer (signed in, not a platform admin).
reset role;select pg_temp.as_user(2);
select is(pg_temp.err($$select public.admin_tournament_desk(pg_temp.eid(),0,'settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true,"per_game":[{"game":1,"name":"Dummy"}]}')$$),'not_admin','Organizer: settings with per_game → not_admin');
select is(pg_temp.err($$select pg_temp.state()$$),'tournament_forbidden','Organizer: desk state → tournament_forbidden');
select is(pg_temp.err($$select pg_temp.score(1,'end_game')$$),'tournament_forbidden','Organizer: end_game → tournament_forbidden');
reset role;select pg_temp.as_user(1);

-- Both matches start; the scorer gets court 2.
do $$declare x jsonb;begin for x in select value from jsonb_array_elements(pg_temp.state()->'teams') loop perform pg_temp.op('arrival',jsonb_build_object('team',x->>'id','arrived',true));end loop;end$$;
select pg_temp.op('call',jsonb_build_object('match',pg_temp.m(1),'court',1));
select pg_temp.op('call',jsonb_build_object('match',pg_temp.m(2),'court',2));
select pg_temp.op('assign','{"court":2,"email":"t8g-scorer@example.com"}');
select set_config('t8g.snap',(pg_temp.score(1,'start')->'scoring_rules')::text,true);
select is(current_setting('t8g.snap')::jsonb->'per_game'->1->>'name','Deciding game','Start: the snapshot has the per-game rules');
select ok(not (current_setting('t8g.snap')::jsonb ? 'confirm_end'),'Start: no confirm_end key when the event doesn''t use it for every game');
select pg_temp.score(2,'start');

-- Admin scoring, match 1: games 1–4 end by themselves at 11 (2–2).
select pg_temp.pts(1,'a',11);
select is(pg_temp.err($$select pg_temp.score(1,'point','{"side":"b","delta":1}')$$),'game_complete','Auto game: 11–0 then +1 → game_complete');
select is(pg_temp.err($$select pg_temp.score(1,'end_game')$$),'invalid_action','end_game on an auto game → invalid_action');
select pg_temp.score(1,'next');select pg_temp.pts(1,'b',11);select pg_temp.score(1,'next');
select pg_temp.pts(1,'a',11);select pg_temp.score(1,'next');select pg_temp.pts(1,'b',11);select pg_temp.score(1,'next');
-- Game 5: rally to 21, ends only when confirmed.
select pg_temp.pts(1,'a',20);select pg_temp.pts(1,'b',19);
select is(pg_temp.err($$select pg_temp.score(1,'end_game')$$),'incomplete_score','Game over? game: 20–19 end_game → incomplete_score');
select pg_temp.pts(1,'a',1);
select is(pg_temp.err($$select pg_temp.score(1,'finalize')$$),'incomplete_score','Game over? game: 21–19 not confirmed, finalize → incomplete_score');
select is(pg_temp.err($$select pg_temp.score(1,'reopen_game')$$),'match_state','reopen_game on an unconfirmed game → match_state');
select lives_ok($$select pg_temp.pts(1,'b',1)$$,'Play goes on past the winning score (21–20)');
select lives_ok($$select pg_temp.pts(1,'a',2)$$,'…to 23–20');
select lives_ok($$select pg_temp.score(1,'end_game')$$,'Game over? game: 23–20 end_game');
select is(pg_temp.game(1,4),'{"a":23,"b":20,"end":true}'::jsonb,'…the game is marked confirmed');
select is(pg_temp.err($$select pg_temp.score(1,'point','{"side":"b","delta":-1}')$$),'game_complete','−1 after confirming → game_complete');
select is(pg_temp.err($$select pg_temp.score(1,'end_game')$$),'game_complete','end_game twice → game_complete');
select lives_ok($$select pg_temp.score(1,'reopen_game')$$,'reopen_game');
select is(pg_temp.game(1,4),'{"a":23,"b":20}'::jsonb,'…the game is open again');
select lives_ok($$select pg_temp.score(1,'end_game')$$,'…and confirmed again');
select is(pg_temp.score(1,'finalize')->>'status','finished','Finalize after confirming');

-- Corrections: a Game over? game counts as confirmed and may go past its first winning score.
select is(pg_temp.score(1,'correct','{"games":[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":24,"b":21}],"reason":"Dummy fix"}')->'games'->4,'{"a":24,"b":21,"end":true}'::jsonb,'Correction: 24–21 accepted with end');
select is(pg_temp.err($$select pg_temp.score(1,'correct','{"games":[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":20,"b":18}],"reason":"Dummy fix"}')$$),'invalid_score','Correction: 20–18 in a game to 21 → invalid_score');
select is(pg_temp.err($$select pg_temp.score(1,'correct','{"games":[{"a":12,"b":0},{"a":0,"b":11},{"a":11,"b":9},{"a":0,"b":11},{"a":24,"b":21}],"reason":"Dummy fix"}')$$),'invalid_score','Correction: auto game 12–0 → invalid_score');

-- Assigned scorer (court 2): match 2 is in game 5 at 21–15.
reset role;
update public.tournament_fixtures set games='[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":0},{"a":0,"b":11},{"a":21,"b":15}]' where id=pg_temp.m(2);
select pg_temp.as_user(3);
select is(pg_temp.state()->'per_game'->1->>'name','Deciding game','Scorer: desk state carries the event''s per_game');
select is(pg_temp.state()->'confirm_end','false'::jsonb,'Scorer: desk state carries the event''s confirm_end');
select is((select array_agg(x->>'id') from jsonb_array_elements(pg_temp.state()->'fixtures')x),array[pg_temp.m(2)::text],'Scorer: only their own court''s match');
select lives_ok($$select pg_temp.score(2,'end_game')$$,'Scorer: end_game on their own court');
select lives_ok($$select pg_temp.score(2,'reopen_game')$$,'Scorer: reopen_game on their own court');
select is(pg_temp.err($$select pg_temp.score(1,'end_game')$$),'tournament_forbidden','Scorer: another court → tournament_forbidden');
select is(pg_temp.err($$select pg_temp.score(1,'correct','{"games":[{"a":11,"b":0}],"reason":"Dummy"}')$$),'tournament_forbidden','Scorer: correct → tournament_forbidden');
select is(pg_temp.err($$select public.admin_tournament_desk(pg_temp.eid(),0,'settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":3,"format":"side_out","confirmed":true,"per_game":[]}')$$),'not_admin','Scorer: settings → not_admin');
reset role;

-- A retirement in game 5 at 10–12: the open game is awarded at its own target (21), not 11.
select is((select private.t4_awarded(jsonb_populate_record(f,'{"games":[{"a":11,"b":0},{"a":0,"b":11},{"a":11,"b":0},{"a":0,"b":11},{"a":10,"b":12}]}'),f.team_b,'retirement')->4 from public.tournament_fixtures f where id=pg_temp.m(2)),
 '{"a":21,"b":12}'::jsonb,'Retirement in game 5 at 10–12 is awarded 21–12 to the opponent');

-- Public board: names and targets only.
select pg_temp.as_user(1);
select public.admin_set_tournament_publication(pg_temp.eid(),0,true,false);
select set_config('t8g.code',public.admin_get_tournament_publication(pg_temp.eid())->>'code',true);
reset role;set local role anon;
select is((select m->'rules'->'per_game' from jsonb_array_elements(public.get_tournament_public_board(current_setting('t8g.code'))->'board'->'matches')m where m->>'status'='finished' limit 1),
 '[{"game":1,"name":"Open Doubles"},{"game":5,"name":"Deciding game","points":21}]'::jsonb,'Public: per_game has only game, name and (when a game has its own) points');
select ok((public.get_tournament_public_board(current_setting('t8g.code'))->'board')::text not like '%"end"%','Public: no end flag anywhere');
select ok((public.get_tournament_public_board(current_setting('t8g.code'))->'board')::text not like '%confirm_end%','Public: no confirm_end anywhere');
reset role;

-- Changing them after results, once advancement rules are confirmed, goes through the review.
select set_config('t8g.rules',private.t4_default_rules()::text,true);
select pg_temp.as_user(1);
do $$declare p jsonb;args jsonb:=jsonb_build_object('rules',current_setting('t8g.rules')::jsonb,'reason','Dummy review');begin
 p:=public.admin_preview_tournament_advancement(pg_temp.eid(),'rules',args);perform public.admin_confirm_tournament_advancement(pg_temp.eid(),p->>'token',gen_random_uuid(),'rules',args,true);end$$;
select is(pg_temp.err($$select pg_temp.settings('{"per_game":[]}')$$),'scoring_review_required','After results with confirmed rules: changing per_game → scoring_review_required');
select is(pg_temp.err($$select pg_temp.settings('{"confirm_end":true}')$$),'scoring_review_required','…and changing confirm_end → scoring_review_required');
select lives_ok($$select pg_temp.settings()$$,'…while the same settings from an older form still save');
reset role;
select * from finish();rollback;
