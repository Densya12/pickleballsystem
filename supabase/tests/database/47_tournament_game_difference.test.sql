-- T8 batch 2 (draft D47, RD-5, RD-6, RD-7; 20261213120000): game difference and head-to-head for two tied teams only.
-- Standings rows gain games_won, games_lost and game_difference; the public board gains the tiebreak order.
begin;
select plan(47);
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4470000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8gd-admin@example.com',false),
('d4470000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8gd-org@example.com',false),
('d4470000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8gd-scorer@example.com',false);
insert into private.platform_admins(email) values('t8gd-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4470000-0000-0000-0000-000000000010','T8 dummy games club','d4470000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4470000-0000-0000-0000-000000000010','d4470000-0000-0000-0000-000000000002','owner');
create function pg_temp.claims(n integer) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',jsonb_build_object('sub','d4470000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't8gd-admin@example.com' when 2 then 't8gd-org@example.com' else 't8gd-scorer@example.com' end,'role','authenticated','is_anonymous',false)::text,true);end$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.id(k text) returns uuid language sql as $$select current_setting('t8gd.'||k)::uuid$$;
create function pg_temp.pool(k text) returns uuid language sql as $$select id from public.tournament_pools where tournament_id=pg_temp.id(k)$$;
create function pg_temp.team(k text,n text) returns text language sql as $$select id::text from public.tournament_teams where tournament_id=pg_temp.id(k) and name=n$$;
-- The default rules live in the private schema: read them once as postgres.
select set_config('t8gd.preset',private.t4_default_rules()::text,true);
create function pg_temp.preset() returns jsonb language sql as $$select current_setting('t8gd.preset')::jsonb$$;
create function pg_temp.with_ties(variadic k text[]) returns jsonb language sql as $$select pg_temp.preset()||jsonb_build_object('tiebreakers',to_jsonb(k))$$;
-- One pool of the given teams; each result 'W>L:2-1' is a best-of-3 match to 11 (the loser's games first, 5–11, then 11–5).
create function pg_temp.event(k text,names text[],results text[]) returns uuid language plpgsql as $$
declare v_id uuid;r text;w text;l text;gw int;gl int;
begin
 v_id:=public.admin_create_tournament('T8 dummy games '||k,null,2);
 perform public.admin_import_tournament_teams(v_id,0,(select jsonb_agg(jsonb_build_object('name',x,'players',jsonb_build_array('Player '||x))) from unnest(names)x));
 perform public.admin_confirm_tournament_draw(v_id,1,gen_random_uuid(),2,jsonb_build_array((select jsonb_agg(id order by name) from public.tournament_teams where tournament_id=v_id)));
 perform public.admin_tournament_desk(v_id,(select revision from public.tournaments where id=v_id),'settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":2,"format":"rally","confirmed":true}');
 foreach r in array results loop
  w:=split_part(r,'>',1);l:=split_part(split_part(r,'>',2),':',1);gw:=split_part(split_part(r,':',2),'-',1)::int;gl:=split_part(split_part(r,':',2),'-',2)::int;
  update public.tournament_fixtures x set status='finished',court_number=1,started_at=now(),finished_at=now(),score_revision=1,scoring_rules='{"points":11,"margin":2,"games":2,"format":"rally"}',
   winner=(select id from public.tournament_teams where tournament_id=v_id and name=w),
   games=(select jsonb_agg(case when (select name from public.tournament_teams where id=x.team_a)=w then jsonb_build_object('a',sa,'b',sb) else jsonb_build_object('a',sb,'b',sa) end order by o)
     from (select o,case when o<=gl then 5 else 11 end sa,case when o<=gl then 11 else 5 end sb from generate_series(1,gw+gl)o) g)
  where x.tournament_id=v_id and (select name from public.tournament_teams where id=x.team_a) in (w,l) and (select name from public.tournament_teams where id=x.team_b) in (w,l);
 end loop;
 perform set_config('t8gd.'||k,v_id::text,true);return v_id;
end $$;
create function pg_temp.rows(k text,rules jsonb) returns jsonb language sql as $$select private.t4_pool(pg_temp.id(k),pg_temp.pool(k),rules)->'rows'$$;
create function pg_temp.order_of(k text,rules jsonb) returns text language sql as $$select string_agg(format('%s%s',x->>'name',x->>'rank'),' ' order by o) from jsonb_array_elements(pg_temp.rows(k,rules)) with ordinality z(x,o)$$;
create function pg_temp.row_of(k text,rules jsonb,n text) returns jsonb language sql as $$select x from jsonb_array_elements(pg_temp.rows(k,rules))x where x->>'name'=n$$;
create function pg_temp.action(k text,kind text,a jsonb) returns jsonb language plpgsql as $$declare p jsonb;args jsonb:=a||'{"reason":"Dummy T8 games review"}';begin
 p:=public.admin_preview_tournament_advancement(pg_temp.id(k),kind,args);return public.admin_confirm_tournament_advancement(pg_temp.id(k),p->>'token',gen_random_uuid(),kind,args,true);end$$;
select pg_temp.claims(1);

-- Pool of 5 (the proposal's case): D 3 wins; A, B, C 2 wins each (A beat B and C, B beat C); E 1 win.
-- Games: A 4–6 (−2), B 6–4 (+2), C 5–4 (+1).
select pg_temp.event('five',array['A','B','C','D','E'],array['A>B:2-1','A>C:2-1','B>C:2-0','D>A:2-0','E>A:2-0','B>E:2-0','D>B:2-1','C>D:2-0','C>E:2-0','D>E:2-1']);
-- Pool of 4 with a 2-team tie: W and X on 2 wins, X beat W, but W has the better game difference (+3 against +1).
select pg_temp.event('four',array['W','X','Y','Z'],array['X>W:2-1','W>Y:2-0','W>Z:2-0','X>Y:2-1','Z>X:2-1','Y>Z:2-1']);

-- anon, club organizer and assigned scorer can't preview or confirm rules with the new keys.
select public.admin_tournament_desk(pg_temp.id('five'),(select revision from public.tournaments where id=pg_temp.id('five')),'assign','{"court":1,"email":"t8gd-scorer@example.com"}');
set local role anon;
select ok(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_difference'),'reason','x'))$$) like 'permission denied%','anon: preview of rules with game_difference denied');
select ok(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id('five'),'x',gen_random_uuid(),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_difference'),'reason','x'),true)$$) like 'permission denied%','anon: confirm denied');
reset role;select pg_temp.claims(2);set local role authenticated;
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('head_to_head_pair','game_difference'),'reason','x'))$$),'not_admin','club organizer: preview with the new keys → not_admin');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id('five'),'x',gen_random_uuid(),'rules',jsonb_build_object('rules',pg_temp.with_ties('head_to_head_pair','game_difference'),'reason','x'),true)$$),'not_admin','club organizer: confirm → not_admin');
reset role;select pg_temp.claims(3);set local role authenticated;
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_difference'),'reason','x'))$$),'not_admin','assigned scorer: preview → not_admin');
select is(pg_temp.err($$select public.admin_confirm_tournament_advancement(pg_temp.id('five'),'x',gen_random_uuid(),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_difference'),'reason','x'),true)$$),'not_admin','assigned scorer: confirm → not_admin');
reset role;select pg_temp.claims(1);
select ok(not has_function_privilege(r,f,'EXECUTE'),r||' has no EXECUTE on '||f) from unnest(array['anon','authenticated'])r cross join unnest(array['private.t4_validate_rules(jsonb)','private.t4_pool(uuid,uuid,jsonb)','private.t5_derived(uuid)'])f;

-- Games won and lost, from played games.
select is(pg_temp.row_of('five',pg_temp.preset(),'A')->>'games_won','4','A won 4 games');
select is(pg_temp.row_of('five',pg_temp.preset(),'A')->>'games_lost','6','A lost 6 games');
select is((select jsonb_object_agg(x->>'name',(x->>'game_difference')::int) from jsonb_array_elements(pg_temp.rows('five',pg_temp.preset()))x),'{"A":-2,"B":2,"C":1,"D":2,"E":-3}'::jsonb,'Game difference for every team (games won − lost)');
select is((select count(*)::int from jsonb_array_elements(pg_temp.rows('five',pg_temp.preset()))x where (x->>'games_won')::int-(x->>'games_lost')::int<>(x->>'game_difference')::int),0,'game_difference is always games_won − games_lost');

-- The preset is unchanged: same ranks and the same 5 criteria as before T8.
select is(pg_temp.order_of('five',pg_temp.preset()),'D1 A2 B3 C4 E5','T4 preset: head-to-head in the original group decides A, B, C (as before T8)');
select is((select jsonb_agg(x->>'decided_by' order by o) from jsonb_array_elements(pg_temp.rows('five',pg_temp.preset())) with ordinality z(x,o)),'["wins","head_to_head","head_to_head","head_to_head","wins"]'::jsonb,'T4 preset: separated by wins and head-to-head');
select is((select count(*)::int from jsonb_array_elements(pg_temp.rows('five',pg_temp.preset()))x where jsonb_array_length(x->'metrics')<>5),0,'T4 preset: still 5 criteria a row');
select is(pg_temp.preset()->'tiebreakers','["head_to_head","point_difference","tied_point_difference","next_highest_difference","points_scored"]'::jsonb,'The preset itself has no new key');

-- Pair → games → points: head-to-head (2 teams) separates no one in a 3-way tie; game difference gives B, C, A.
select is(pg_temp.order_of('five',pg_temp.with_ties('head_to_head_pair','game_difference','point_difference')),'D1 B2 C3 A4 E5','Pool of 5, pair → games → points: B, C, A');
select is((select jsonb_agg(x->>'decided_by' order by o) from jsonb_array_elements(pg_temp.rows('five',pg_temp.with_ties('head_to_head_pair','game_difference','point_difference'))) with ordinality z(x,o) where x->>'wins'='2'),'["game_difference","game_difference","game_difference"]'::jsonb,'…separated by game difference');
select is((select jsonb_agg((x->'metrics'->>0)::int) from jsonb_array_elements(pg_temp.rows('five',pg_temp.with_ties('head_to_head_pair','game_difference','point_difference')))x where x->>'wins'='2'),'[0,0,0]'::jsonb,'head_to_head_pair is 0 for every team of a 3-way tie');
select is((select jsonb_agg((x->'metrics'->>0)::int order by x->>'name') from jsonb_array_elements(pg_temp.rows('five',pg_temp.with_ties('head_to_head','game_difference')))x where x->>'wins'='2'),'[2,1,0]'::jsonb,'…while the original head_to_head counts A 2, B 1, C 0');
select is((select count(*)::int from jsonb_array_elements(pg_temp.rows('five',pg_temp.with_ties('head_to_head_pair')))x where x->>'unresolved'='true'),3,'head_to_head_pair alone: the 3-way tie stays unresolved (director decides)');
select is(pg_temp.order_of('five',pg_temp.with_ties('game_difference')),'D1 B2 C3 A4 E5','game_difference alone orders the tie');
-- D (3 wins) and E (1 win) are alone on their wins: separated by wins, never by the new keys.
select is(pg_temp.row_of('five',pg_temp.with_ties('game_difference'),'D')->>'decided_by','wins','A team alone on its wins is separated by wins');

-- 2-team tie: head_to_head_pair equals head_to_head.
select is(pg_temp.order_of('four',pg_temp.with_ties('head_to_head_pair','game_difference')),pg_temp.order_of('four',pg_temp.with_ties('head_to_head','game_difference')),'2 tied teams: head_to_head_pair ranks like head_to_head');
select is(pg_temp.order_of('four',pg_temp.with_ties('head_to_head_pair','game_difference')),'X1 W2 Y3 Z4','…X beat W, Y beat Z');
select is((select jsonb_agg(x->'metrics'->0 order by x->>'name') from jsonb_array_elements(pg_temp.rows('four',pg_temp.with_ties('head_to_head_pair')))x),(select jsonb_agg(x->'metrics'->0 order by x->>'name') from jsonb_array_elements(pg_temp.rows('four',pg_temp.with_ties('head_to_head')))x),'…with the same values');
select is(pg_temp.row_of('four',pg_temp.with_ties('head_to_head_pair','game_difference'),'X')->>'decided_by','head_to_head_pair','…separated by head_to_head_pair');
select is(pg_temp.order_of('four',pg_temp.with_ties('game_difference','head_to_head_pair')),'W1 X2 Y3 Z4','game difference first: W (+3) before X (+1)');
select is(pg_temp.row_of('four',pg_temp.with_ties('game_difference','head_to_head_pair'),'W')->>'decided_by','game_difference','…separated by game_difference');

-- Validation (invalid_advancement_rules): unknown key, a repeated key, more than 7; exactly 7 is fine.
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_points'),'reason','x'))$$),'invalid_advancement_rules','Unknown tiebreaker refused');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('game_difference','point_difference','game_difference'),'reason','x'))$$),'invalid_advancement_rules','A repeated tiebreaker refused');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored','game_difference','head_to_head_pair','head_to_head'),'reason','x'))$$),'invalid_advancement_rules','More than 7 refused');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.with_ties('head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored','game_difference','head_to_head_pair'),'reason','x'))$$),'no error','All 7, each once, is valid');
select is(pg_temp.err($$select public.admin_preview_tournament_advancement(pg_temp.id('five'),'rules',jsonb_build_object('rules',pg_temp.preset(),'reason','x'))$$),'no error','The T4 preset is still valid');

-- Games from administrative scores (RD-6): Z forfeits its unplayed match against Y; the awarded 11–0, 11–0 count as games.
select pg_temp.event('admin',array['V','X','Y','Z'],array['X>Y:2-1']);
select pg_temp.action('admin','rules',jsonb_build_object('rules',pg_temp.preset()||'{"exceptions":"retain_results"}'));
select pg_temp.action('admin','exception',jsonb_build_object('team',pg_temp.team('admin','Z'),'kind','forfeit','match',(select id from public.tournament_fixtures where tournament_id=pg_temp.id('admin') and pg_temp.team('admin','Z')::uuid in (team_a,team_b) and pg_temp.team('admin','Y')::uuid in (team_a,team_b))));
select is((select administrative_kind from public.tournament_fixtures where tournament_id=pg_temp.id('admin') and pg_temp.team('admin','Z')::uuid in (team_a,team_b) and pg_temp.team('admin','Y')::uuid in (team_a,team_b)),'forfeit','The forfeit is recorded');
select is(format('%s–%s',pg_temp.row_of('admin',pg_temp.preset()||'{"exceptions":"retain_results"}','Y')->>'games_won',pg_temp.row_of('admin',pg_temp.preset()||'{"exceptions":"retain_results"}','Y')->>'games_lost'),'3–2','Y: 1–2 played against X plus 2–0 awarded against Z');
select is(format('%s–%s',pg_temp.row_of('admin',pg_temp.preset()||'{"exceptions":"retain_results"}','Z')->>'games_won',pg_temp.row_of('admin',pg_temp.preset()||'{"exceptions":"retain_results"}','Z')->>'games_lost'),'0–2','Z: 0–2 awarded against Y');

-- Existing director orders keep their basis: the basis is still md5(matches, rules, pool exceptions), with no T8 input.
select pg_temp.event('cycle',array['P','Q','R','S'],array['P>Q:2-1','Q>R:2-1','R>P:2-1','P>S:2-0','Q>S:2-0','R>S:2-0']);
select pg_temp.action('cycle','rules',jsonb_build_object('rules',pg_temp.preset()));
select pg_temp.action('cycle','order',jsonb_build_object('pool',1,'teams',jsonb_build_array(pg_temp.team('cycle','R'),pg_temp.team('cycle','P'),pg_temp.team('cycle','Q'),pg_temp.team('cycle','S'))));
select is(private.t4_pool(pg_temp.id('cycle'),pg_temp.pool('cycle'),pg_temp.preset())->>'basis',
 md5((select jsonb_agg(to_jsonb(f) order by f.id) from public.tournament_fixtures f where f.pool_id=pg_temp.pool('cycle'))::text||pg_temp.preset()::text||'[]'),'The tie basis has the same inputs as T4');
select is(pg_temp.order_of('cycle',pg_temp.preset()),'R1 P2 Q3 S4','The saved director order still decides the cycle');
select is((select jsonb_agg(x->>'decided_by' order by o) from jsonb_array_elements(pg_temp.rows('cycle',pg_temp.preset())) with ordinality z(x,o) where x->>'wins'='2'),'["director","director","director"]'::jsonb,'…separated by the director order');

-- Public: standings rows carry the games columns, and the board carries the tiebreak order.
select pg_temp.action('five','rules',jsonb_build_object('rules',pg_temp.with_ties('head_to_head_pair','game_difference','point_difference')));
do $$begin perform public.admin_set_tournament_publication(pg_temp.id('five'),0,true,false);
 perform set_config('t8gd.code',public.admin_get_tournament_publication(pg_temp.id('five'))->>'code',true);end$$;
set local role anon;
select is(public.get_tournament_public_board(current_setting('t8gd.code'))->'board'->'tiebreakers','["head_to_head_pair","game_difference","point_difference"]'::jsonb,'anon: the board carries the event''s tiebreak order');
select is((select jsonb_agg(jsonb_build_array(x->>'rank',x->>'games_won',x->>'games_lost',x->>'game_difference') order by o) from jsonb_array_elements(public.get_tournament_public_board(current_setting('t8gd.code'))->'board'->'standings'->0->'rows') with ordinality z(x,o)),
 '[["1","6","4","2"],["2","6","4","2"],["3","5","4","1"],["4","4","6","-2"],["5","3","6","-3"]]'::jsonb,'anon: rows in rank order with games won, lost and difference');
select ok(not (public.get_tournament_public_board(current_setting('t8gd.code'))->'board'->'standings'->0->'rows'->0 ?| array['metrics','decided_by','director_position','name']),'anon: no tiebreak internals or names in a standings row');
reset role;
select * from finish();rollback;
