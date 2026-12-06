-- T8 batch 3 (draft D47, RD-8 to RD-12; 20261214120000): first-round pairing options and a draw for each later round.
-- avoid_same_pool, different_positions and knockout_draw are optional advancement-rule keys; absent means T4.
begin;
select plan(56);
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d4480000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8kd-admin@example.com',false),
('d4480000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8kd-org@example.com',false),
('d4480000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t8kd-scorer@example.com',false);
insert into private.platform_admins(email) values('t8kd-admin@example.com');
insert into public.clubs(id,name,created_by) values('d4480000-0000-0000-0000-000000000010','T8 dummy draw club','d4480000-0000-0000-0000-000000000002');
insert into public.club_staff(club_id,user_id,role) values('d4480000-0000-0000-0000-000000000010','d4480000-0000-0000-0000-000000000002','owner');
create function pg_temp.claims(n integer) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',jsonb_build_object('sub','d4480000-0000-0000-0000-'||lpad(n::text,12,'0'),'email',case n when 1 then 't8kd-admin@example.com' when 2 then 't8kd-org@example.com' else 't8kd-scorer@example.com' end,'role','authenticated','is_anonymous',false)::text,true);end$$;
create function pg_temp.err(q text) returns text language plpgsql as $$begin execute q;return 'no error';exception when others then return sqlerrm;end$$;
create function pg_temp.id(k text) returns uuid language sql as $$select current_setting('t8kd.'||k)::uuid$$;
create function pg_temp.rev(k text) returns integer language sql as $$select revision from public.tournaments where id=pg_temp.id(k)$$;
select set_config('t8kd.preset',private.t4_default_rules()::text,true);
create function pg_temp.rules(extra jsonb default '{}') returns jsonb language sql as $$select current_setting('t8kd.preset')::jsonb||extra$$;
-- 16 teams in 4 pools of 4, 2 go on from each; every pool match finished, the lower name winning (Team 01 and 02 top pool 1).
create function pg_temp.event(k text) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare id uuid;pools jsonb;
begin
 id:=public.admin_create_tournament('T8 dummy draw '||k,null,2);
 perform public.admin_import_tournament_teams(id,0,(select jsonb_agg(jsonb_build_object('name','Team '||lpad(i::text,2,'0'),'players',jsonb_build_array('Player '||i))) from generate_series(1,16)i));
 select jsonb_agg(ids order by bucket) into pools from(select bucket,jsonb_agg(x.id order by x.name)ids from(select r.id,r.name,ntile(4) over(order by r.name)bucket from public.tournament_teams r where r.tournament_id=id)x group by bucket)y;
 perform public.admin_confirm_tournament_draw(id,1,gen_random_uuid(),2,pools);
 perform public.admin_tournament_desk(id,2,'settings','{"courts":2,"rest":0,"points":3,"margin":1,"needed":1,"format":"rally","confirmed":true}');
 update public.tournament_fixtures f set status='finished',court_number=1,scoring_rules='{"points":3,"margin":1,"games":1,"format":"rally"}',started_at=clock_timestamp(),finished_at=clock_timestamp(),score_revision=1,
  games=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then '[{"a":3,"b":0}]'::jsonb else '[{"a":0,"b":3}]'::jsonb end,
  winner=case when (select z.name from public.tournament_teams z where z.id=f.team_a)<(select z.name from public.tournament_teams z where z.id=f.team_b) then team_a else team_b end where tournament_id=id;
 update public.tournament_teams set arrived_at=clock_timestamp() where tournament_id=id;
 perform set_config('t8kd.'||k,id::text,true);return id;
end $$;
create function pg_temp.team(k text,n integer) returns text language sql as $$select id::text from public.tournament_teams where tournament_id=pg_temp.id(k) and name='Team '||lpad(n::text,2,'0')$$;
create function pg_temp.slots(k text,variadic n integer[]) returns jsonb language sql as $$select jsonb_agg(pg_temp.team(k,x) order by o) from unnest(n) with ordinality u(x,o)$$;
create function pg_temp.args(a jsonb) returns jsonb language sql as $$select a||'{"reason":"Dummy T8 draw review"}'$$;
create function pg_temp.preview(k text,kind text,a jsonb) returns text language sql as $$select pg_temp.err(format('select public.admin_preview_tournament_advancement(%L,%L,%L)',pg_temp.id(k),kind,pg_temp.args(a)))$$;
create function pg_temp.action(k text,kind text,a jsonb) returns jsonb language plpgsql as $$declare p jsonb;begin
 p:=public.admin_preview_tournament_advancement(pg_temp.id(k),kind,pg_temp.args(a));return public.admin_confirm_tournament_advancement(pg_temp.id(k),p->>'token',gen_random_uuid(),kind,pg_temp.args(a),true);end$$;
create function pg_temp.node(k text,rn integer,pos integer,st text default null) returns public.tournament_bracket_nodes language sql as $$select * from public.tournament_bracket_nodes where tournament_id=pg_temp.id(k) and round_number=rn and position=pos and (st is null or stage=st)$$;
create function pg_temp.qf(k text,pos integer) returns text language sql as $$select (pg_temp.node(k,1,pos)).id::text$$;
create function pg_temp.draw(k text,method text,a integer,b integer,c integer,d integer) returns jsonb language sql as $$
 select jsonb_build_object('round',2,'method',method,'pairs',jsonb_build_array(jsonb_build_array(pg_temp.qf(k,a),pg_temp.qf(k,b)),jsonb_build_array(pg_temp.qf(k,c),pg_temp.qf(k,d))))$$;
create function pg_temp.fixture(k text,rn integer,pos integer) returns public.tournament_fixtures language sql as $$select f.* from public.tournament_fixtures f where f.id=(pg_temp.node(k,rn,pos)).fixture_id$$;
-- A knockout match through the real desk call and scoring: side a wins 3–0.
create function pg_temp.play(mid uuid) returns void language plpgsql as $$declare f public.tournament_fixtures;r jsonb;begin
 select * into f from public.tournament_fixtures where id=mid;
 perform public.admin_tournament_desk(f.tournament_id,(select revision from public.tournaments where id=f.tournament_id),'call',jsonb_build_object('match',mid,'court',1));
 select * into f from public.tournament_fixtures where id=mid;
 r:=public.tournament_score(mid,f.score_revision,gen_random_uuid(),'start','{}');
 for i in 1..3 loop r:=public.tournament_score(mid,(r->>'score_revision')::integer,gen_random_uuid(),'point','{"side":"a","delta":1}');end loop;
 perform public.tournament_score(mid,(r->>'score_revision')::integer,gen_random_uuid(),'finalize','{}');end $$;
select pg_temp.claims(1);

-- Seeds: 1 Team 01 (pool 1 #1), 2 Team 05, 3 Team 09, 4 Team 13, 5 Team 02 (pool 1 #2), 6 Team 06, 7 Team 10, 8 Team 14.
-- Valid with every option: winners v runners-up from another pool.  Same pool: 01 v 02 …  Winner v winner: 01 v 05 …
select pg_temp.event('opts');
select set_config('t8kd.valid',pg_temp.slots('opts',1,6,5,2,9,14,13,10)::text,true);
select set_config('t8kd.same',pg_temp.slots('opts',1,2,5,6,9,10,13,14)::text,true);
select set_config('t8kd.winners',pg_temp.slots('opts',1,5,2,6,9,13,10,14)::text,true);

-- Compatibility: rules without the new keys keep T4's checks.
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"pairing":"manual"}')));
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.same')::jsonb)),'no error','Legacy manual pairing (no avoid_same_pool) still allows a same-pool pair');
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules()));
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.same')::jsonb)),'same_pool_pairing','Legacy cross_pool (no avoid_same_pool) still refuses a same-pool pair');
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.winners')::jsonb)),'no error','Legacy rules allow winner v winner (different_positions absent = off)');
-- The new options.
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"pairing":"manual","avoid_same_pool":true}')));
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.same')::jsonb)),'same_pool_pairing','avoid_same_pool with manual pairing refuses a same-pool pair (new)');
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"avoid_same_pool":false}')));
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.same')::jsonb)),'no error','avoid_same_pool:false with cross_pool allows it');
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"different_positions":true}')));
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.winners')::jsonb)),'same_position_pairing','different_positions refuses winner v winner');
select is(pg_temp.preview('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.valid')::jsonb)),'no error','…and allows winners v runners-up from other pools');
-- Validation of the keys.
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"avoid_same_pool":"yes"}'))),'invalid_advancement_rules','avoid_same_pool must be a boolean');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"different_positions":1}'))),'invalid_advancement_rules','different_positions must be a boolean');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"random"}'))),'invalid_advancement_rules','knockout_draw is fixed or each_round');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"each_round","avoid_same_pool":true,"different_positions":false}'))),'no error','Valid knockout keys pass');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"tiebreakers":["head_to_head_pair","game_difference","point_difference"],"knockout_draw":"fixed"}'))),'no error','Batch 2 tiebreakers still valid next to the batch 3 keys');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"stages":{"final":{"points":21,"margin":2,"games":1,"format":"rally","confirm_end":true}}}'))),'no error','Batch 1 stage scoring with confirm_end still valid');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"stages":{"final":{"points":0,"margin":2,"games":1,"format":"rally"}}}'))),'invalid_advancement_rules','…and t8_valid_scoring still refuses bad stage scoring');

-- Draw each round: 8 qualifiers → quarterfinals (round 1), semifinals drawn (round 2), final and third place fixed (round 3).
select pg_temp.action('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"each_round","avoid_same_pool":true,"different_positions":true,"third_place":true}')));
select pg_temp.action('opts','bracket',jsonb_build_object('slots',current_setting('t8kd.valid')::jsonb));
select is((select jsonb_agg(jsonb_build_array(source_a,source_b) order by position) from public.tournament_bracket_nodes where tournament_id=pg_temp.id('opts') and round_number=2),'[[{"draw":true},{"draw":true}],[{"draw":true},{"draw":true}]]'::jsonb,'each_round: both semifinals start with draw sources');
select is(jsonb_build_array((pg_temp.node('opts',3,1,'final')).source_a->>'node',(pg_temp.node('opts',3,1,'final')).source_b->>'node'),jsonb_build_array((pg_temp.node('opts',2,1)).id::text,(pg_temp.node('opts',2,2)).id::text),'The final stays fixed: winners of semifinals 1 and 2');
select is(jsonb_build_array((pg_temp.node('opts',3,2,'third_place')).source_a->>'outcome',(pg_temp.node('opts',3,2,'third_place')).source_b->>'outcome'),'["loser","loser"]'::jsonb,'Third place stays fixed: the semifinal losers');
select is((select count(*)::int from public.tournament_bracket_nodes where tournament_id=pg_temp.id('opts') and round_number=2 and fixture_id is not null),0,'No semifinal match exists before the draw');
-- The shape is locked once the bracket exists.
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"fixed","avoid_same_pool":true,"different_positions":true,"third_place":true}'))),'bracket_shape_locked','knockout_draw can''t change after the bracket');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"each_round","avoid_same_pool":false,"different_positions":true,"third_place":true}'))),'bracket_shape_locked','avoid_same_pool can''t change after the bracket');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"each_round","avoid_same_pool":true,"third_place":true}'))),'bracket_shape_locked','different_positions can''t be dropped after the bracket');
select is(pg_temp.preview('opts','rules',jsonb_build_object('rules',pg_temp.rules('{"knockout_draw":"each_round","avoid_same_pool":true,"different_positions":true,"third_place":true,"exceptions":"retain_results"}'))),'no error','Other rules can still change');

-- Public: an undrawn side is {"draw":true}, with no node or team.
do $$begin perform public.admin_set_tournament_publication(pg_temp.id('opts'),0,true,false);
 perform set_config('t8kd.code',public.admin_get_tournament_publication(pg_temp.id('opts'))->>'code',true);end$$;
set local role anon;
select is((select jsonb_agg(jsonb_build_array(x->'source_a',x->'source_b',x->'a',x->'b') order by (x->>'position')::int) from jsonb_array_elements(public.get_tournament_public_board(current_setting('t8kd.code'))->'board'->'bracket')x where x->>'stage'='semifinal'),
 '[[{"draw":true},{"draw":true},null,null],[{"draw":true},{"draw":true},null,null]]'::jsonb,'anon: undrawn semifinal sides are {"draw":true}, no node, no team');
reset role;select pg_temp.claims(1);

-- Who may draw: not anon, not a club organizer, not the court's scorer.
select public.admin_tournament_desk(pg_temp.id('opts'),pg_temp.rev('opts'),'assign','{"court":1,"email":"t8kd-scorer@example.com"}');
select set_config('t8kd.drawargs',pg_temp.args(pg_temp.draw('opts','physical',1,4,2,3))::text,true);
set local role anon;
select ok(pg_temp.err(format('select public.admin_preview_tournament_advancement(%L,''round_draw'',%L)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))) like 'permission denied%','anon: round_draw preview denied');
select ok(pg_temp.err(format('select public.admin_confirm_tournament_advancement(%L,''x'',gen_random_uuid(),''round_draw'',%L,true)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))) like 'permission denied%','anon: round_draw confirm denied');
reset role;select pg_temp.claims(2);set local role authenticated;
select is(pg_temp.err(format('select public.admin_preview_tournament_advancement(%L,''round_draw'',%L)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))),'not_admin','club organizer: round_draw preview → not_admin');
select is(pg_temp.err(format('select public.admin_confirm_tournament_advancement(%L,''x'',gen_random_uuid(),''round_draw'',%L,true)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))),'not_admin','club organizer: round_draw confirm → not_admin');
reset role;select pg_temp.claims(3);set local role authenticated;
select is(pg_temp.err(format('select public.admin_preview_tournament_advancement(%L,''round_draw'',%L)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))),'not_admin','assigned scorer: round_draw preview → not_admin');
select is(pg_temp.err(format('select public.admin_confirm_tournament_advancement(%L,''x'',gen_random_uuid(),''round_draw'',%L,true)',pg_temp.id('opts'),current_setting('t8kd.drawargs'))),'not_admin','assigned scorer: confirm → not_admin');
reset role;select pg_temp.claims(1);

-- Refused draws (invalid_round_draw), then the lock before the quarterfinals are decided.
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','physical',1,4,2,3)-'method'),'invalid_round_draw','A draw without its method is refused');
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','coin',1,4,2,3)),'invalid_round_draw','An unknown method is refused');
select is(pg_temp.preview('opts','round_draw',jsonb_build_object('round',2,'method','physical','pairs',jsonb_build_array(jsonb_build_array(pg_temp.qf('opts',1),pg_temp.qf('opts',4))))),'invalid_round_draw','Wrong count: one pair for two semifinals');
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','physical',1,1,2,3)),'invalid_round_draw','A quarterfinal used twice is refused');
select is(pg_temp.preview('opts','round_draw',jsonb_build_object('round',2,'method','physical','pairs',jsonb_build_array(jsonb_build_array(pg_temp.qf('opts',1),(pg_temp.node('opts',2,1)).id::text),jsonb_build_array(pg_temp.qf('opts',2),pg_temp.qf('opts',3))))),'invalid_round_draw','A match from the wrong round is refused');
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','physical',1,4,2,3)||'{"round":1}'),'invalid_round_draw','The first round is never drawn this way');
select is(pg_temp.preview('opts','round_draw',jsonb_build_object('round',3,'method','physical','pairs',jsonb_build_array(jsonb_build_array((pg_temp.node('opts',2,1)).id::text,(pg_temp.node('opts',2,2)).id::text)))),'invalid_round_draw','The final is fixed, never drawn');
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','physical',1,4,2,3)),'round_draw_locked','Before the quarterfinals are decided the draw is locked');

-- Quarterfinals played (side a wins: Team 01, 05, 09, 13), then a physical draw: QF1 v QF4, QF2 v QF3.
select pg_temp.play((pg_temp.node('opts',1,p)).fixture_id) from generate_series(1,4)p;
select lives_ok($$select pg_temp.action('opts','round_draw',pg_temp.draw('opts','physical',1,4,2,3))$$,'Physical draw confirmed once the quarterfinals are decided');
select is(jsonb_build_array((pg_temp.node('opts',2,1)).team_a::text,(pg_temp.node('opts',2,1)).team_b::text),jsonb_build_array(pg_temp.team('opts',1),pg_temp.team('opts',13)),'SF1 = winner QF1 v winner QF4');
select is(jsonb_build_array((pg_temp.node('opts',2,2)).team_a::text,(pg_temp.node('opts',2,2)).team_b::text),jsonb_build_array(pg_temp.team('opts',5),pg_temp.team('opts',9)),'SF2 = winner QF2 v winner QF3');
select is((select count(*)::int from public.tournament_bracket_nodes n join public.tournament_fixtures f on f.id=n.fixture_id where n.tournament_id=pg_temp.id('opts') and n.round_number=2 and not f.needs_review),2,'Both semifinal matches exist, ready to call');
select is((select payload->'args'->>'method' from public.tournament_advancement_actions where tournament_id=pg_temp.id('opts') and payload->>'kind'='round_draw' order by created_at desc limit 1),'physical','The draw and its method are audited');
select set_config('t8kd.sf1',(pg_temp.node('opts',2,1)).fixture_id::text,true);

-- Redraw before any call (an app draw): the same matches get the new teams, and they can still be started.
select lives_ok($$select pg_temp.action('opts','round_draw',pg_temp.draw('opts','app',1,2,3,4))$$,'Redraw allowed before a semifinal is called');
select is(jsonb_build_array((pg_temp.node('opts',2,1)).team_a::text,(pg_temp.node('opts',2,1)).team_b::text),jsonb_build_array(pg_temp.team('opts',1),pg_temp.team('opts',5)),'After the redraw SF1 = winner QF1 v winner QF2');
select is((pg_temp.node('opts',2,1)).fixture_id::text,current_setting('t8kd.sf1'),'…on the same match record');
select is((select count(*)::int from public.tournament_bracket_nodes n join public.tournament_fixtures f on f.id=n.fixture_id where n.tournament_id=pg_temp.id('opts') and n.round_number=2 and f.needs_review),0,'A redraw needs no second review: both semifinals can start');
select is((select payload->'args'->>'method' from public.tournament_advancement_actions where tournament_id=pg_temp.id('opts') and payload->>'kind'='round_draw' order by created_at desc limit 1),'app','The app draw is audited as "app", with its pairs');

-- A QF correction after the draw moves the SF participant and flags it for review.
do $$declare f public.tournament_fixtures:=pg_temp.fixture('opts',1,4);begin
 perform pg_temp.action('opts','correct',jsonb_build_object('match',f.id,'score_revision',f.score_revision,'score_request',gen_random_uuid(),'games','[{"a":1,"b":3}]'::jsonb));end$$;
select is((pg_temp.node('opts',2,2)).team_b::text,pg_temp.team('opts',10),'QF4 corrected: its new winner (Team 10) moves into SF2');
select is((pg_temp.fixture('opts',2,2)).needs_review,true,'…and SF2 is flagged for the desk''s review');

-- Once a semifinal is called, the draw is locked.
select public.admin_tournament_desk(pg_temp.id('opts'),pg_temp.rev('opts'),'call',jsonb_build_object('match',(pg_temp.node('opts',2,1)).fixture_id,'court',1));
select is(pg_temp.preview('opts','round_draw',pg_temp.draw('opts','physical',1,4,2,3)),'round_draw_locked','After a semifinal is called, no redraw');

-- A fixed bracket has no draws.
select pg_temp.event('fixed');
select pg_temp.action('fixed','rules',jsonb_build_object('rules',pg_temp.rules('{"third_place":true}')));
select pg_temp.action('fixed','bracket',jsonb_build_object('slots',pg_temp.slots('fixed',1,6,5,2,9,14,13,10)));
select is((pg_temp.node('fixed',2,1)).source_a->>'node',pg_temp.qf('fixed',1),'Fixed bracket (no knockout_draw): SF1 still comes from QF1 and QF2, as in T4');
select is(pg_temp.preview('fixed','round_draw',pg_temp.draw('fixed','physical',1,4,2,3)),'invalid_round_draw','round_draw is refused on a fixed bracket');

select ok(not has_function_privilege(r,f,'EXECUTE'),r||' has no EXECUTE on '||f) from unnest(array['anon','authenticated'])r cross join unnest(array['private.t4_apply(uuid,text,jsonb,boolean)','private.t4_propagate(uuid,boolean,text)'])f;
select * from finish();rollback;
