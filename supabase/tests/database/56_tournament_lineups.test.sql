begin;
select no_plan();

-- Line-ups (20261221120000): who plays each game. Dummy accounts and data only.
insert into auth.users(id,instance_id,aud,role,email,is_anonymous) values
('d5600000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lineups-admin@example.com',false),
('d5600000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lineups-scorer@example.com',false);
insert into private.platform_admins(email) values ('lineups-admin@example.com');
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','d5600000-0000-0000-0000-'||lpad(n::text,12,'0'),
   'email',case n when 1 then 'lineups-admin@example.com' else 'lineups-scorer@example.com' end,
   'role','authenticated','is_anonymous',false)::text,true);
end
$$;
create function pg_temp.ev() returns uuid language sql as $$ select current_setting('lu.event')::uuid $$;
create function pg_temp.st() returns jsonb language sql as $$ select public.tournament_desk_state(pg_temp.ev()) $$;
create function pg_temp.rev() returns int language sql as $$ select (pg_temp.st()->>'revision')::int $$;
create function pg_temp.desk(kind text,args jsonb) returns void language sql as $$
 select public.admin_tournament_desk(pg_temp.ev(),pg_temp.rev(),kind,args)
$$;
create function pg_temp.save(rows jsonb,reason text default null) returns jsonb language sql as $$
 select public.admin_tournament_lineups(pg_temp.ev(),pg_temp.rev(),'save',
   jsonb_build_object('rows',rows)||case when reason is null then '{}'::jsonb else jsonb_build_object('reason',reason) end)
$$;
create function pg_temp.team(name text) returns text language sql as $$
 select x->>'id' from jsonb_array_elements(pg_temp.st()->'teams') x where x->>'name'=name
$$;
create function pg_temp.row(name text,game int,players jsonb) returns jsonb language sql as $$
 select jsonb_build_array(jsonb_build_object('team',pg_temp.team(name),'game',game,'players',players))
$$;
create function pg_temp.match(a text,b text) returns jsonb language sql as $$
 select x from jsonb_array_elements(pg_temp.st()->'fixtures') x
  where array[x->>'team_a',x->>'team_b'] @> array[pg_temp.team(a),pg_temp.team(b)]
$$;
create function pg_temp.board_lineup() returns jsonb language sql as $$
 select x->'lineup' from jsonb_array_elements(public.get_tournament_public_board(current_setting('lu.code'))->'board'->'matches') x where x ? 'lineup'
$$;
create function pg_temp.flush() returns void language plpgsql as $$begin set constraints all immediate;set constraints all deferred;end$$;
-- A drawn event: one pool of four teams of three, best of 3, everyone here.
create function pg_temp.event(name text,per_game jsonb) returns void language plpgsql as $$
declare t text;
begin
 perform set_config('lu.event',public.admin_create_tournament(name)::text,true);
 perform public.admin_import_tournament_teams(pg_temp.ev(),0,
  '[{"name":"Alpha","players":["Ana Cruz","Bea Santos","Cai Reyes"]},{"name":"Bravo","players":["Ben","Bo","Bud"]},
    {"name":"Charlie","players":["Cy","Cel","Cid"]},{"name":"Delta","players":["Dan","Dee","Dom"]}]');
 perform public.admin_confirm_tournament_draw(pg_temp.ev(),1,gen_random_uuid(),1,
  (select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(pg_temp.ev()),jsonb_array_elements(teams)x));
 perform pg_temp.desk('settings',jsonb_build_object('courts',2,'rest',0,'points',2,'margin',1,'needed',2,'format','rally','confirmed',true,'per_game',per_game));
 for t in select x->>'id' from jsonb_array_elements(pg_temp.st()->'teams') x loop
  perform pg_temp.desk('arrival',jsonb_build_object('team',t,'arrived',true));
 end loop;
end
$$;

-- Access: RPC-only tables, a definer writer with an empty search path.
select ok((select relrowsecurity from pg_class where oid='public.tournament_lineups'::regclass),'RLS is on for line-ups');
select ok((select relrowsecurity from pg_class where oid='public.tournament_lineup_actions'::regclass),'RLS is on for the line-up log');
select ok(not has_table_privilege('authenticated','public.tournament_lineups','SELECT,INSERT,UPDATE,DELETE'),'No direct line-up grants');
select ok(not has_table_privilege('authenticated','public.tournament_lineup_actions','SELECT,INSERT,UPDATE,DELETE'),'No direct log grants');
select ok(not has_table_privilege('anon','public.tournament_lineups','SELECT'),'Anonymous cannot read line-ups');
select ok(not has_function_privilege('anon','public.admin_tournament_lineups(uuid,integer,text,jsonb)','EXECUTE'),'Anonymous cannot call the writer');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
  where oid='public.admin_tournament_lineups(uuid,integer,text,jsonb)'::regprocedure),'The writer is a definer with an empty search path');
select ok(not has_function_privilege('authenticated','private.t9_public_lineup(uuid,uuid,integer)','EXECUTE'),'Helpers stay private');

-- Setup › Scoring: per_game may say who plays each game; the rule is for pairs.
select ok(private.t8_valid_scoring('{"points":11,"margin":2,"games":3,"format":"side_out","per_game":[{"game":1,"lineup":"pair","rule":{"kind":"both","category":"Intermediate"}},{"game":3,"lineup":"pair","rule":{"kind":"mixed","categories":["Intermediate","Beginner"]}},{"game":5,"name":"DreamBreaker","lineup":"team"},{"game":2,"lineup":"single"}]}'),'Line-up modes and rules are valid game settings');
select ok(not private.t8_valid_scoring('{"points":11,"margin":2,"games":3,"format":"side_out","per_game":[{"game":1,"lineup":"trio"}]}'),'An unknown line-up mode is refused');
select ok(not private.t8_valid_scoring('{"points":11,"margin":2,"games":3,"format":"side_out","per_game":[{"game":1,"lineup":"single","rule":{"kind":"both","category":"A"}}]}'),'A category rule needs a pair');
select ok(not private.t8_valid_scoring('{"points":11,"margin":2,"games":3,"format":"side_out","per_game":[{"game":1,"lineup":"pair","rule":{"kind":"mixed","categories":["A","a"]}}]}'),'A mixed rule names two different categories');
select ok(not private.t9_lineups_on('[{"game":1,"name":"Opener"}]') and private.t9_lineups_on('[{"game":5,"lineup":"team"}]'),'Line-ups are on only when a game says who plays');

set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.event('Dummy line-ups','[{"game":1,"lineup":"pair","rule":{"kind":"both","category":"Intermediate"}},{"game":2,"lineup":"single"},{"game":3,"name":"DreamBreaker","lineup":"team"}]');
select is(pg_temp.st()->'lineups'->>'locked_at',null,'Line-ups start unlocked');
select is(jsonb_typeof(pg_temp.st()->'lineups'->'teams'),'object','The desk receives the line-ups block when they are set up');
select is(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Alpha')->'players','["Ana Cruz","Bea Santos","Cai Reyes"]','The block carries roster names in order');
select set_config('lu.poll',public.tournament_desk_poll(pg_temp.ev())::text,true);

-- Saving: positions, current revision, the event's teams and games.
select throws_ok($$select public.admin_tournament_lineups(pg_temp.ev(),pg_temp.rev()-1,'save',jsonb_build_object('rows',pg_temp.row('Alpha',1,'[1,2]')))$$,'P0001','tournament_stale','A stale revision is refused');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'[1,4]'))$$,'P0001','invalid_lineup','A position past the roster is refused');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',4,'[1,2]'))$$,'P0001','invalid_lineup','A game past best of 3 is refused');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'["1"]'))$$,'P0001','invalid_lineup','Positions are numbers');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'[1,2]')||pg_temp.row('Alpha',1,'[2,3]'))$$,'P0001','invalid_lineup','A team and game appear once per save');
select throws_ok($$select pg_temp.save(jsonb_build_array(jsonb_build_object('team',gen_random_uuid(),'game',1,'players','[1]'::jsonb)))$$,'P0001','tournament_team_not_found','Another event''s team is refused');
select is((pg_temp.save(pg_temp.row('Alpha',1,'[2,1]')||pg_temp.row('Alpha',2,'[3]')||pg_temp.row('Alpha',3,'[1,2,3]')||pg_temp.row('Bravo',1,'[1,2]')||pg_temp.row('Bravo',3,'[3,2,1]'))->>'changed')::int,5,'A bulk save of several teams and games');
select is(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Alpha')->'games'->'1','{"p":[2,1],"c":false}','Order is kept, as positions, not changed after lock');
select lives_ok($$select pg_temp.save(pg_temp.row('Bravo',2,'[1,1]'))$$,'The same player twice in one game only warns (saved)');
select is((pg_temp.save(pg_temp.row('Alpha',1,'[2,1]'))->>'changed')::int,0,'Saving the same line-up changes nothing');
select ok(public.tournament_desk_poll(pg_temp.ev())->'hashes'->>'lineups' <> current_setting('lu.poll')::jsonb->'hashes'->>'lineups','The line-ups fingerprint changes');
select ok(public.tournament_desk_poll(pg_temp.ev(),current_setting('lu.poll')::jsonb->'hashes') ? 'lineups','The poll sends the changed line-ups');
select is((select count(*)::int from jsonb_array_elements(pg_temp.st()->'audit') x where x->'payload'->>'kind' like 'lineup%'),0,'Changes before the lock are not logged');
select pg_temp.save(pg_temp.row('Bravo',2,'[]'));
select is(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Bravo')->'games'->'2',null,'An empty list clears a game');

-- The public board: nothing before the lock, even with names public and a match called.
select pg_temp.desk('call',jsonb_build_object('match',pg_temp.match('Alpha','Bravo')->>'id','court',1));
select set_config('lu.code',public.admin_set_tournament_publication(pg_temp.ev(),0,true,true,true)->>'code',true);
select pg_temp.flush();
set local role anon;
select ok(public.get_tournament_public_board(current_setting('lu.code'))->'board'->>'matches' !~ '"lineup"','No line-ups on the board before the lock');
set local role authenticated;
select pg_temp.as_user(1);

-- The scorer: the line-ups of their court's matches, with who is here; no categories; cannot write.
select pg_temp.desk('assign','{"court":1,"email":"lineups-scorer@example.com"}');
select pg_temp.desk('attendance',jsonb_build_object('team',pg_temp.team('Alpha'),'present','[1]'::jsonb,'expected','[1,2,3]'::jsonb));
select pg_temp.as_user(2);
select is((select count(*)::int from jsonb_object_keys(pg_temp.st()->'lineups'->'teams')),2,'A scorer gets only the teams on their court');
select is((select x->'present' from jsonb_each(pg_temp.st()->'lineups'->'teams') e(k,x) where x->'players'->>0='Ana Cruz'),'[1]','A scorer sees who of the line-up is here');
select ok((pg_temp.st()->'lineups')::text !~ '"categories"','A scorer gets no categories');
select throws_ok($$select public.admin_tournament_lineups(current_setting('lu.event')::uuid,0,'lock','{}')$$,'P0001','not_admin','A scorer cannot lock');
select pg_temp.as_user(1);
select ok(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Alpha')->'present' is null,'The desk reads attendance from teams, not the block');

-- Lock line-ups (Setup): once, logged; then a change needs a reason, is logged and marked.
select lives_ok($$select public.admin_tournament_lineups(pg_temp.ev(),pg_temp.rev(),'lock','{}')$$,'The desk locks the line-ups');
select ok(pg_temp.st()->'lineups'->>'locked_at' is not null and not (pg_temp.st()->'lineups'->>'auto')::boolean,'Locked by hand');
select throws_ok($$select public.admin_tournament_lineups(pg_temp.ev(),pg_temp.rev(),'lock','{}')$$,'P0001','lineups_locked','A second lock is refused');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'[1,3]'))$$,'P0001','lineup_reason_required','A change after the lock needs a reason');
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'[1,3]'),'   ')$$,'P0001','lineup_reason_required','A blank reason is not a reason');
select is((pg_temp.save(pg_temp.row('Alpha',1,'[1,3]'),'Bea injured her wrist')->>'changed')::int,1,'A change with a reason is saved');
select is(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Alpha')->'games'->'1','{"p":[1,3],"c":true}','The game is marked changed after lock');
select is(pg_temp.st()->'lineups'->'teams'->pg_temp.team('Alpha')->'games'->'2'->'c','false','Other games stay unmarked');
select is((select x->'payload' from jsonb_array_elements(pg_temp.st()->'audit') x where x->'payload'->>'kind'='lineup'),
  jsonb_build_object('kind','lineup','args',jsonb_build_object('team',pg_temp.team('Alpha'),'team_name','Alpha','game',1,'reason','Bea injured her wrist',
    'before',jsonb_build_array('Bea Santos','Ana Cruz'),'after',jsonb_build_array('Ana Cruz','Cai Reyes'),'auto',false)),'The change is in the score log with its reason, before and after');
select ok(exists(select 1 from jsonb_array_elements(pg_temp.st()->'audit') x where x->'payload'->>'kind'='lineup_lock' and x->>'actor'='d5600000-0000-0000-0000-000000000001'),'The lock is in the score log');
select is((select count(*)::int from jsonb_array_elements(pg_temp.st()->'audit') x where x->'payload'->>'kind' like 'lineup%'),2,'Lock and one change logged');

-- The public board after the lock: the called match's game 1, names only, never attendance.
select pg_temp.flush();
set local role anon;
select is((pg_temp.board_lineup()->>'game')::int,1,'The called match shows game 1');
select ok(pg_temp.board_lineup() in ('{"game":1,"a":["Ana Cruz","Cai Reyes"],"b":["Ben","Bo"]}','{"game":1,"b":["Ana Cruz","Cai Reyes"],"a":["Ben","Bo"]}'),'Both teams'' players of the current game, in order');
select is((select count(*)::int from jsonb_array_elements(public.get_tournament_public_board(current_setting('lu.code'))->'board'->'matches') x where x ? 'lineup'),1,'Only the match on court carries a line-up');
select ok(public.get_tournament_public_board(current_setting('lu.code'))::text !~ '"(present|present_players|attendance|changed_after_lock|categories|c)"[[:space:]]*:','No attendance, flags or categories on the board');
set local role authenticated;
select pg_temp.as_user(1);
select public.admin_set_tournament_publication(pg_temp.ev(),1,true,false);
select pg_temp.flush();
set local role anon;
select ok(public.get_tournament_public_board(current_setting('lu.code'))::text !~ '"lineup"','No line-ups while player names are private');
set local role authenticated;
select pg_temp.as_user(1);

-- Archived: read-only, by the RPC and by the table guard.
select pg_temp.desk('cancel',jsonb_build_object('match',pg_temp.match('Alpha','Bravo')->>'id'));
select public.admin_archive_tournament(pg_temp.ev(),pg_temp.rev(),true);
select throws_ok($$select pg_temp.save(pg_temp.row('Alpha',1,'[2,3]'),'late')$$,'P0001','tournament_archived','The writer refuses an archived event');
reset role;
select throws_ok($$update public.tournament_lineups set players='{3}' where tournament_id=pg_temp.ev()$$,'P0001','tournament_archived','The table guard refuses an archived event');
select throws_ok($$insert into public.tournament_lineup_actions(tournament_id,kind) values(pg_temp.ev(),'lock')$$,'P0001','tournament_archived','The log guard refuses an archived event');

-- The automatic lock: the first match starts, nobody locked them yet.
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.event('Dummy auto lock','[{"game":3,"name":"DreamBreaker","lineup":"team"}]');
select set_config('lu.m',pg_temp.match('Alpha','Bravo')->>'id',true);
select pg_temp.desk('call',jsonb_build_object('match',current_setting('lu.m'),'court',1));
select is(pg_temp.st()->'lineups'->>'locked_at',null,'A call does not lock');
select public.tournament_score(current_setting('lu.m')::uuid,(pg_temp.match('Alpha','Bravo')->>'score_revision')::int,gen_random_uuid(),'start','{}');
select ok(pg_temp.st()->'lineups'->>'locked_at' is not null and (pg_temp.st()->'lineups'->>'auto')::boolean,'The first start locks the line-ups automatically');
select ok(exists(select 1 from jsonb_array_elements(pg_temp.st()->'audit') x where x->'payload'->>'kind'='lineup_lock' and (x->'payload'->'args'->>'auto')::boolean),'The automatic lock is logged');
select throws_ok($$select pg_temp.save(pg_temp.row('Charlie',3,'[1,2,3]'))$$,'P0001','lineup_reason_required','After the automatic lock a change needs a reason');

-- Without line-ups nothing is locked or sent.
select pg_temp.event('Dummy no line-ups','[]');
select is(pg_temp.st()->'lineups','null','No line-ups block when they are not set up');
select set_config('lu.m',pg_temp.match('Alpha','Bravo')->>'id',true);
select pg_temp.desk('call',jsonb_build_object('match',current_setting('lu.m'),'court',1));
select public.tournament_score(current_setting('lu.m')::uuid,(pg_temp.match('Alpha','Bravo')->>'score_revision')::int,gen_random_uuid(),'start','{}');
select is(pg_temp.st()->'lineups','null','An event without line-ups is never locked');
reset role;
select is((select lineups_locked_at from public.tournaments where id=pg_temp.ev()),null,'An event without line-ups is never locked');

select * from finish();
rollback;
