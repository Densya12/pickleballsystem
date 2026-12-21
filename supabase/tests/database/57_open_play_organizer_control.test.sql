-- OP1 organizer control, using dummy accounts and rolled-back fixtures.
begin;
select plan(61);

create function pg_temp.as_role(user_id uuid, anonymous boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',user_id,'role','authenticated','is_anonymous',anonymous)::text,true);
  perform set_config('role','authenticated',true);
end;
$$;
create function pg_temp.owner() returns void language sql as $$
  select pg_temp.as_role('0f010000-0000-0000-0000-000000000001')
$$;
create function pg_temp.phone() returns void language sql as $$
  select pg_temp.as_role('0f010000-0000-0000-0000-000000000002', true)
$$;
create function pg_temp.other_phone() returns void language sql as $$
  select pg_temp.as_role('0f010000-0000-0000-0000-000000000003', true)
$$;
create function pg_temp.s() returns uuid language sql as $$
  select id from public.sessions where club_id='0f010000-0000-0000-0000-000000000010' and status='live'
$$;
create function pg_temp.c() returns uuid language sql as $$
  select id from public.courts where session_id=pg_temp.s() and number=1
$$;
create function pg_temp.g() returns uuid language sql as $$
  select current_game_id from public.courts where id=pg_temp.c()
$$;
create function pg_temp.lineup() returns uuid[] language sql as $$
  select player_ids from public.games where id=pg_temp.g()
$$;
create function pg_temp.p(name text) returns uuid language sql as $$
  select id from public.session_players where session_id=pg_temp.s() and display_name=name
$$;
create function pg_temp.pos(name text) returns bigint language sql as $$
  select queue_pos from public.session_players where id=pg_temp.p(name)
$$;
create function pg_temp.key(n int) returns uuid language sql as $$
  select ('0f010000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid
$$;

insert into auth.users (id, instance_id, aud, role, email, is_anonymous) values
  ('0f010000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','op1-pgtap-owner@example.com',false),
  ('0f010000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,true),
  ('0f010000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,true),
  ('0f010000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','op1-pgtap-other@example.com',false);
insert into public.clubs (id,name,created_by) values
  (pg_temp.key(10),'Dummy OP1 Club',pg_temp.key(1)), (pg_temp.key(11),'Dummy Other Club',pg_temp.key(4));
insert into public.club_staff (club_id,user_id,role) values
  (pg_temp.key(10),pg_temp.key(1),'owner'), (pg_temp.key(11),pg_temp.key(4),'owner');
select pg_temp.owner();
select public.create_session(pg_temp.key(10),'Dummy OP1 Wait',now(),now()+interval '3 hours',1,11,'all_off',false,0,true,array['doubles']);
select public.set_session_call_mode(pg_temp.s(),'wait');
select public.set_session_matchmaking(pg_temp.s(),'fair_line');
select set_config('op1.s',pg_temp.s()::text,true);
select set_config('op1.c',pg_temp.c()::text,true);
select set_config('op1.code',(select join_code from public.sessions where id=pg_temp.s()),true);
select pg_temp.phone();
select public.join_session(current_setting('op1.code'),'Dummy Absent');
select pg_temp.other_phone();
select public.join_session(current_setting('op1.code'),'Dummy Witness');
select pg_temp.owner();
select public.add_walk_in(pg_temp.s(),name,'unsure') from unnest(array['Dummy Three','Dummy Four','Dummy Next','Dummy Pick']) name;
select public.call_next(pg_temp.c());

create temporary table op1_before as
select pg_temp.g() as game, pg_temp.lineup() as lineup, pg_temp.pos('Dummy Absent') as absent_position,
       pg_temp.pos('Dummy Next') as next_position, pg_temp.pos('Dummy Pick') as pick_position;
grant select on op1_before to authenticated;

select is(public.suggest_open_play_replacement(pg_temp.s(),pg_temp.p('Dummy Absent'),pg_temp.c(),pg_temp.g()),
          pg_temp.p('Dummy Next'),'Suggests the next eligible player');
select is(public.open_play_control(pg_temp.s(),pg_temp.key(100),'not_here',pg_temp.p('Dummy Absent'),pg_temp.c(),pg_temp.g(),pg_temp.lineup())->>'cancelled',
          'false','A replacement is immediate in Wait mode');
select is(pg_temp.pos('Dummy Absent'),(select next_position from op1_before),'A1 takes the replacement position');
select is(pg_temp.pos('Dummy Next'),(select absent_position from op1_before),'The positions are exchanged');
select is((select status from public.session_players where id=pg_temp.p('Dummy Absent')),'paused','Absent entry is paused');
select is(pg_temp.lineup(),array_replace((select lineup from op1_before),pg_temp.p('Dummy Absent'),pg_temp.p('Dummy Next')),
          'The incoming player occupies the exact slot');
select is(public.open_play_missed_calls(pg_temp.s()),array[pg_temp.p('Dummy Absent')],'Staff see the absence flag');
select is(public.open_play_control(pg_temp.s(),pg_temp.key(100),'not_here',pg_temp.p('Dummy Absent'),pg_temp.c(),pg_temp.g(),(select lineup from op1_before))->>'duplicate',
          'true','Replay of the same operation has no new effect');
select is((select count(*) from public.events where session_id=pg_temp.s() and type='open_play_not_here'),1::bigint,'Only one absence event');
select throws_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(101),'not_here',pg_temp.p('Dummy Absent'),pg_temp.c(),pg_temp.g(),(select lineup from op1_before)) $$,
                 'P0001','op1_stale','Fresh request with an old lineup is refused');
select throws_ok($$ select public.finish_open_play_lineup(pg_temp.s(),pg_temp.c(),pg_temp.g(),(select lineup from op1_before)) $$,
                 'P0001','op1_stale','A stale result cannot score the changed lineup');
select throws_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(101)) $$,
                 'P0001','undo_not_available','A different action token cannot undo the latest change');
select pg_temp.phone();
select is(public.open_play_missed_calls(pg_temp.s()),array[pg_temp.p('Dummy Absent')],'Absent player can read their own flag');
select ok(not has_column_privilege('authenticated','public.session_players','missed_call','SELECT'),'Missed call is not a granted Realtime column');
select ok(not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='events'),'Staff audit events are not published');
select throws_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(103),'not_here',pg_temp.p('Dummy Next'),pg_temp.c(),pg_temp.g(),pg_temp.lineup()) $$,
                 '42501','not_organizer_account','Player cannot use the staff write');
select throws_ok($$ select public.suggest_open_play_replacement(pg_temp.s(),pg_temp.p('Dummy Next'),pg_temp.c(),pg_temp.g()) $$,
                 '42501','not_organizer_account','Player cannot use the staff suggestion');
select throws_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(100)) $$,
                 '42501','not_organizer_account','Player cannot use the staff undo');
select pg_temp.other_phone();
select is(public.open_play_missed_calls(pg_temp.s()),'{}'::uuid[],'Another checked-in player cannot identify the absence');
select is((select count(*) from public.events where type='open_play_not_here'),0::bigint,'Another player cannot read the operation log');
select pg_temp.as_role(pg_temp.key(4));
select throws_ok($$ select public.open_play_control(current_setting('op1.s')::uuid,pg_temp.key(104),'not_here',pg_temp.key(2)) $$,
                 'P0001','session_not_found','Organizer from another club is refused');
select pg_temp.owner();

select lives_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(100)) $$,'Exact last event can be undone');
select is(pg_temp.lineup(),(select lineup from op1_before),'Undo restores the ordered lineup');
select is(pg_temp.pos('Dummy Absent'),(select absent_position from op1_before),'Undo restores the absent player position');
select is(pg_temp.pos('Dummy Next'),(select next_position from op1_before),'Undo restores the replacement position');
select is((select status from public.session_players where id=pg_temp.p('Dummy Next')),'queued','Undo restores replacement status');
select is(public.open_play_missed_calls(pg_temp.s()),'{}'::uuid[],'Undo clears the absence flag');
select ok((select quiet_call from public.games where id=pg_temp.g()),'Restored call is silent');
select throws_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(100)) $$,
                 'P0001','undo_not_available','Undo cannot be repeated');

select public.open_play_control(pg_temp.s(),pg_temp.key(105),'not_here',pg_temp.p('Dummy Absent'),pg_temp.c(),pg_temp.g(),pg_temp.lineup());
select public.remove_player(pg_temp.p('Dummy Absent'));
select is(public.open_play_missed_calls(pg_temp.s()),'{}'::uuid[],'A removed player’s reason is hidden');
select is(public.undo_last(pg_temp.s()),'player_removed','Existing Remove undo still works');
select is(public.open_play_missed_calls(pg_temp.s()),array[pg_temp.p('Dummy Absent')],'Remove undo restores the paused absence');
select pg_temp.phone();
select lives_ok($$ select public.player_resume(pg_temp.p('Dummy Absent')) $$,'Player can resume from the missed call');
select is(pg_temp.pos('Dummy Absent'),(select next_position from op1_before),'I’m back keeps the exchanged position');
select is(public.open_play_missed_calls(pg_temp.s()),'{}'::uuid[],'Resume clears the private flag');
select pg_temp.owner();
select throws_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(105)) $$,
                 'P0001','undo_not_available','Undo refuses after player resume changed the queue');

select public.pause_player(pg_temp.p('Dummy Absent'));
select throws_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(106),'replace',pg_temp.p('Dummy Witness'),pg_temp.c(),pg_temp.g(),
                 pg_temp.lineup(),pg_temp.p('Dummy Absent'),true,null,pg_temp.pos('Dummy Absent')) $$,
                 'P0001','op1_ineligible','A paused candidate cannot be selected');
select throws_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(107),'replace',pg_temp.p('Dummy Witness'),pg_temp.c(),pg_temp.g(),
                 pg_temp.lineup(),pg_temp.p('Dummy Pick'),false,null,pg_temp.pos('Dummy Pick')) $$,
                 'P0001','op1_confirm_result','Current game replacement requires result confirmation');
select lives_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(108),'replace',pg_temp.p('Dummy Witness'),pg_temp.c(),pg_temp.g(),
                pg_temp.lineup(),pg_temp.p('Dummy Pick'),true,null,pg_temp.pos('Dummy Pick')) $$,'Explicit eligible pick replaces any called player');
select is(pg_temp.pos('Dummy Witness'),(select pick_position from op1_before),'B1 outgoing takes the explicit pick’s old place');
select is((select payload->>'credit_final_lineup' from public.events where session_id=pg_temp.s() and type='open_play_replaced'),
          'true','Credit policy and replacement are logged');
select public.finish_open_play_lineup(pg_temp.s(),pg_temp.c(),pg_temp.g(),pg_temp.lineup());
select is((select games_played from public.session_players where id=pg_temp.p('Dummy Pick')),1,'Final lineup receives credit');
select is((select games_played from public.session_players where id=pg_temp.p('Dummy Witness')),0,'Removed player receives no game credit');

-- A3: only one doubles group is eligible. The other called players go before
-- paused and held entries; voiding neither scores anyone nor enters standings.
select public.pause_player(pg_temp.p('Dummy Witness'));
select public.call_next(pg_temp.c());
create temporary table op1_cancel as select pg_temp.g() as game, pg_temp.lineup() as lineup,
  (select queue_pos from public.session_players where id=(pg_temp.lineup())[1]) as old_position;
grant select on op1_cancel to authenticated;
select is(public.open_play_control(pg_temp.s(),pg_temp.key(110),'not_here',(pg_temp.lineup())[1],pg_temp.c(),pg_temp.g(),pg_temp.lineup())->>'cancelled',
          'true','No eligible replacement cancels the unstarted call');
select is(pg_temp.g(),null::uuid,'Court is released');
select is((select p.queue_pos from public.session_players p where id=(select lineup[1] from op1_cancel)),
          (select old_position from op1_cancel),'A3 keeps absent player’s own former place');
select is((select array_agg(p.id order by p.queue_pos) from public.session_players p where session_id=pg_temp.s() and status='queued'),
          (select lineup[2:4] from op1_cancel),'Other players return to the front in original call order');
select ok((select voided_at is not null and winner_ids is null from public.games where id=(select game from op1_cancel)),'Cancelled game is void without a winner');
select is((select sum(games) from public.session_standings(pg_temp.s())),4::bigint,'Void game adds nothing to standings');
select lives_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(110)) $$,'Cancelled call can be undone');
select is(pg_temp.lineup(),(select lineup from op1_cancel),'Cancellation Undo restores all call slots');
select ok((select voided_at is null and ended_at is null and quiet_call from public.games where id=pg_temp.g()),'Cancellation Undo restores a silent live game');

-- A queue-only switch keeps a break. Payment holds still apply to any explicit pick.
select public.end_session(pg_temp.s());
select public.create_session(pg_temp.key(10),'Dummy OP1 Pay First',now(),now()+interval '3 hours',1,11,'all_off',true,100,true,array['singles']);
select public.add_walk_in(pg_temp.s(),'Dummy Paid One','unsure','cash_received');
select public.add_walk_in(pg_temp.s(),'Dummy Paid Two','unsure','cash_received');
select public.add_walk_in(pg_temp.s(),'Dummy Held','unsure','later');
select public.pause_player(pg_temp.p('Dummy Paid One'));
create temporary table op1_queue as select pg_temp.pos('Dummy Paid One') as first_pos, pg_temp.pos('Dummy Paid Two') as second_pos;
grant select on op1_queue to authenticated;
select is(public.suggest_open_play_replacement(pg_temp.s(),pg_temp.p('Dummy Paid One')),
          pg_temp.p('Dummy Paid Two'),'Queue suggestion excludes the held player');
select throws_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(120),'replace',pg_temp.p('Dummy Paid One'),
                 p_replacement_id=>pg_temp.p('Dummy Held'),p_queue_pos=>pg_temp.pos('Dummy Paid One'),
                 p_replacement_pos=>pg_temp.pos('Dummy Held')) $$,'P0001','op1_ineligible','Cannot override pay-first eligibility');
select lives_ok($$ select public.open_play_control(pg_temp.s(),pg_temp.key(121),'replace',pg_temp.p('Dummy Paid One'),
                p_replacement_id=>pg_temp.p('Dummy Paid Two'),p_queue_pos=>pg_temp.pos('Dummy Paid One'),
                p_replacement_pos=>pg_temp.pos('Dummy Paid Two')) $$,'Queue replacement changes positions');
select is(pg_temp.pos('Dummy Paid One'),(select second_pos from op1_queue),'Paused entry takes the other position');
select is(pg_temp.pos('Dummy Paid Two'),(select first_pos from op1_queue),'Replacement takes the targeted waiting position');
select is((select status from public.session_players where id=pg_temp.p('Dummy Paid One')),'paused','Queue replacement preserves the break');
select lives_ok($$ select public.undo_open_play_control(pg_temp.s(),pg_temp.key(121)) $$,'Queue replacement is undoable');
select is(pg_temp.pos('Dummy Paid One'),(select first_pos from op1_queue),'Queue undo restores first position');
select is(pg_temp.pos('Dummy Paid Two'),(select second_pos from op1_queue),'Queue undo restores second position');

select * from finish();
rollback;
