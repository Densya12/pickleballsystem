begin;
select plan(22);

insert into auth.users(id,instance_id,aud,role,email,is_anonymous)
values ('d4530000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','quotients-admin@example.com',false);
insert into private.platform_admins(email) values ('quotients-admin@example.com');
select set_config('request.jwt.claims','{"sub":"d4530000-0000-0000-0000-000000000001","email":"quotients-admin@example.com","role":"authenticated","is_anonymous":false}',true);

create function pg_temp.event(label text) returns uuid language plpgsql as $$
declare event_id uuid;
begin
 event_id:=public.admin_create_tournament(label,null,1);
 perform public.admin_import_tournament_teams(event_id,0,
  (select jsonb_agg(jsonb_build_object('name',name,'players',jsonb_build_array('Dummy '||name))) from unnest(array['A','B','C','D']) name));
 perform public.admin_confirm_tournament_draw(event_id,1,gen_random_uuid(),2,
  jsonb_build_array((select jsonb_agg(id order by name) from public.tournament_teams where tournament_id=event_id)));
 perform public.admin_tournament_desk(event_id,(select revision from public.tournaments where id=event_id),'settings',
  '{"courts":1,"rest":0,"points":11,"margin":2,"needed":2,"format":"rally","confirmed":true}');
 return event_id;
end $$;

create function pg_temp.team(event_id uuid, team_name text) returns uuid language sql as $$
 select id from public.tournament_teams where tournament_id=event_id and name=team_name
$$;

create function pg_temp.result(event_id uuid, winner_name text, loser_name text, winner_scores integer[], loser_scores integer[])
returns void language sql as $$
 update public.tournament_fixtures f set status='finished',court_number=1,started_at=now(),finished_at=now(),
  score_revision=1,scoring_rules='{"points":11,"margin":2,"games":2,"format":"rally"}',
  winner=pg_temp.team(event_id,winner_name),
  games=(select jsonb_agg(case when f.team_a=pg_temp.team(event_id,winner_name)
   then jsonb_build_object('a',w,'b',l) else jsonb_build_object('a',l,'b',w) end order by n)
   from unnest(winner_scores,loser_scores) with ordinality s(w,l,n))
 where f.tournament_id=event_id and pg_temp.team(event_id,winner_name) in (f.team_a,f.team_b)
  and pg_temp.team(event_id,loser_name) in (f.team_a,f.team_b)
$$;

create function pg_temp.rules(keys text[], policy text default 'exclude_entry') returns jsonb language sql as $$
 select private.t4_default_rules()||jsonb_build_object('tiebreakers',keys,'exceptions',policy)
$$;

create function pg_temp.rows(event_id uuid, rules jsonb) returns setof jsonb language sql as $$
 select value from jsonb_array_elements(private.t4_pool(event_id,
  (select id from public.tournament_pools where tournament_id=event_id),rules)->'rows')
$$;

create function pg_temp.row_for(event_id uuid, rules jsonb, team_name text) returns jsonb language sql as $$
 select r from pg_temp.rows(event_id,rules) r where r->>'name'=team_name
$$;

create function pg_temp.confirm(event_id uuid, kind text, args jsonb) returns jsonb language plpgsql as $$
declare preview jsonb;
begin
 args:=args||'{"reason":"Dummy quotient rehearsal"}';
 preview:=public.admin_preview_tournament_advancement(event_id,kind,args);
 return public.admin_confirm_tournament_advancement(event_id,preview->>'token',gen_random_uuid(),kind,args,true);
end $$;

create temp table quotient_events as select pg_temp.event('Dummy quotient pool') as normal,
 pg_temp.event('Dummy zero denominators') as zero_loss, pg_temp.event('Dummy quotient forfeit') as exceptions;
select pg_temp.result(normal,'A','B',array[11,11],array[3,3]) from quotient_events;
select pg_temp.result(normal,'B','C',array[11,11],array[0,0]) from quotient_events;
select pg_temp.result(normal,'C','A',array[11,11],array[0,0]) from quotient_events;
select pg_temp.result(normal,'A','D',array[11,11],array[0,0]) from quotient_events;
select pg_temp.result(normal,'B','D',array[11,11],array[5,5]) from quotient_events;
select pg_temp.result(normal,'C','D',array[11,11],array[0,0]) from quotient_events;

select is(private.t4_default_rules()->'tiebreakers',
 '["head_to_head","point_difference","tied_point_difference","next_highest_difference","points_scored"]'::jsonb,
 'The standard preset keeps its five original keys');
select is((select string_agg(r->>'name',',' order by (r->>'rank')::int) from pg_temp.rows(normal,private.t4_default_rules()) r),
 'C,B,A,D','The standard preset still chooses point difference after the circular tie') from quotient_events;
select is((select string_agg(r->>'name',',' order by (r->>'rank')::int) from pg_temp.rows(normal,pg_temp.rules(array['point_quotient'])) r),
 'C,A,B,D','Point quotient separates the same wins in a different order') from quotient_events;
select is(pg_temp.row_for(normal,pg_temp.rules(array['point_quotient']),'A')->>'decided_by','point_quotient','Point quotient is credited in the detail') from quotient_events;
select is(round((pg_temp.row_for(normal,pg_temp.rules(array['point_quotient']),'A')->'metrics'->>0)::numeric,3),
 1.571::numeric,'A won 44 points and lost 28') from quotient_events;
select ok((pg_temp.row_for(normal,pg_temp.rules(array['game_quotient']),'A')->>'unresolved')::boolean,
 'Equal nonzero game quotients remain tied') from quotient_events;
select pg_temp.result(normal,'A','B',array[5,11,11],array[11,3,3]) from quotient_events;
select is(pg_temp.row_for(normal,pg_temp.rules(array['game_quotient']),'B')->>'decided_by','game_quotient','Game quotient separates teams with equal match wins') from quotient_events;
select is((pg_temp.row_for(normal,pg_temp.rules(array['game_quotient']),'B')->'metrics'->>0)::numeric,
 2.5::numeric,'B won five games and lost two') from quotient_events;

select pg_temp.result(zero_loss,'A','C',array[11,11],array[0,0]) from quotient_events;
select pg_temp.result(zero_loss,'B','D',array[5,11,11],array[11,1,2]) from quotient_events;
select is(pg_temp.row_for(zero_loss,pg_temp.rules(array['point_quotient','game_quotient']),'A')->'metrics',
 '["Infinity","Infinity"]'::jsonb,'A conceded zero points and games') from quotient_events;
select is((pg_temp.row_for(zero_loss,pg_temp.rules(array['point_quotient']),'A')->>'rank')::int,1,'Zero points lost ranks above a finite point quotient') from quotient_events;
select is((pg_temp.row_for(zero_loss,pg_temp.rules(array['game_quotient']),'A')->>'rank')::int,1,'Zero games lost ranks above a finite game quotient') from quotient_events;
select pg_temp.result(zero_loss,'B','D',array[11,11],array[0,0]) from quotient_events;
select ok((pg_temp.row_for(zero_loss,pg_temp.rules(array['point_quotient']),'B')->>'unresolved')::boolean,
 'Two zero point denominators remain tied') from quotient_events;
select ok((pg_temp.row_for(zero_loss,pg_temp.rules(array['game_quotient']),'B')->>'unresolved')::boolean,
 'Two zero game denominators remain tied') from quotient_events;
select lives_ok($$select private.t4_validate_rules(pg_temp.rules(array['point_quotient','game_quotient','head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored','game_difference','head_to_head_pair']))$$,
 'Both quotients can appear first alongside all original criteria');
select throws_ok($$select private.t4_validate_rules(pg_temp.rules(array['game_quotient','game_quotient']))$$,
 'P0001','invalid_advancement_rules','Duplicate quotient still rejected');

select pg_temp.result(exceptions,'A','B',array[11,11],array[5,5]) from quotient_events;
select pg_temp.confirm(exceptions,'rules',jsonb_build_object('rules',pg_temp.rules(array['point_quotient','game_quotient'],'retain_results'))) from quotient_events;
select pg_temp.confirm(exceptions,'exception',jsonb_build_object('team',pg_temp.team(exceptions,'C'),'kind','forfeit','match',
 (select id from public.tournament_fixtures f where f.tournament_id=exceptions
  and pg_temp.team(exceptions,'B') in (team_a,team_b) and pg_temp.team(exceptions,'C') in (team_a,team_b)))) from quotient_events;
select is((pg_temp.row_for(exceptions,pg_temp.rules(array['point_quotient'],'retain_results'),'B')->'metrics'->>0)::numeric,
 32::numeric(50,40)/22,'Retained forfeit scores add 22 points won and zero lost') from quotient_events;
select is((pg_temp.row_for(exceptions,pg_temp.rules(array['game_quotient'],'retain_results'),'B')->'metrics'->>0)::numeric,
 1::numeric,'Retained forfeit scores add two games won and zero lost') from quotient_events;
select is((pg_temp.row_for(exceptions,pg_temp.rules(array['point_quotient']),'B')->'metrics'->>0)::numeric,
 10::numeric(50,40)/22,'Excluding the forfeiting team removes its points') from quotient_events;
select is((pg_temp.row_for(exceptions,pg_temp.rules(array['game_quotient']),'B')->'metrics'->>0)::numeric,
 0::numeric,'Excluding the forfeiting team removes its games') from quotient_events;

select pg_temp.confirm(exceptions,'exception',jsonb_build_object('team',pg_temp.team(exceptions,'A'),'kind','withdrawal')) from quotient_events;
select is(pg_temp.row_for(exceptions,pg_temp.rules(array['point_quotient'],'retain_results'),'A')->>'eligible',
 'false','The withdrawn team is ineligible even when results are retained') from quotient_events;
select is(pg_temp.row_for(exceptions,pg_temp.rules(array['point_quotient','game_quotient'],'retain_results'),'B')->'metrics',
 jsonb_build_array(32::numeric(50,40)/22,1::numeric),'Retaining results preserves both quotients against the withdrawn team') from quotient_events;
select is(pg_temp.row_for(exceptions,pg_temp.rules(array['point_quotient','game_quotient']),'B')->'metrics',
 '["Infinity","Infinity"]'::jsonb,'Excluding both exceptional opponents removes their totals') from quotient_events;

select * from finish();
rollback;
