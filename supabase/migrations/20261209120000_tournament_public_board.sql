-- D44/T5 only: explicit publication and a read-only, whitelisted spectator projection.
begin;
create table public.tournament_publications(
 tournament_id uuid primary key references public.tournaments(id) on delete cascade,
 public_code text not null unique default replace(gen_random_uuid()::text,'-','') check(public_code ~ '^[0-9a-f]{32}$'),
 enabled boolean not null default false,
 show_players boolean not null default false,
 settings_revision integer not null default 0,
 version bigint not null default 0,
 dirty boolean not null default true,
 derived_dirty boolean not null default true,
 derived_builds bigint not null default 0,
 derived jsonb,
 snapshot jsonb
);
alter table public.tournament_publications enable row level security;
revoke all on public.tournament_publications from public,anon,authenticated;

create function private.t5_ref(p_id text) returns text language sql immutable set search_path='' as $$select case when p_id is null then null else md5(p_id) end$$;
create function private.t5_source(p_source jsonb) returns jsonb language sql immutable set search_path='' as $$
 select case when p_source ? 'seed' then jsonb_build_object('seed',(p_source->>'seed')::integer)
 when p_source ? 'bye' then '{"bye":true}'::jsonb
 when p_source ? 'node' then jsonb_build_object('from',private.t5_ref(p_source->>'node'),'outcome',case when p_source->>'outcome'='loser' then 'loser' else 'winner' end)
 else '{}'::jsonb end;
$$;
-- Nested JSON is whitelisted too: corrections may retain extra private game metadata.
create function private.t5_games(p_games jsonb) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('a',(g->>'a')::integer,'b',(g->>'b')::integer) order by ord),'[]')
 from jsonb_array_elements(p_games) with ordinality x(g,ord);
$$;
-- Never persist the private T4 response. Construct each public object and field explicitly.
create function private.t5_derived(p_id uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare v_model jsonb;v_pools jsonb;v_nodes jsonb;v_qualifiers jsonb;
begin
 v_model:=private.t4_model(p_id);
 select coalesce(jsonb_agg(jsonb_build_object('number',(p->>'number')::integer,'complete',(p->>'complete')::boolean,'rows',
  (select coalesce(jsonb_agg(jsonb_build_object('team',private.t5_ref(r->>'team'),'rank',(r->>'rank')::integer,
   'played',(r->>'played')::integer,'wins',(r->>'wins')::integer,'losses',(r->>'losses')::integer,'scored',(r->>'scored')::integer,
   'conceded',(r->>'conceded')::integer,'difference',(r->>'difference')::integer,'eligible',(r->>'eligible')::boolean,
   'unresolved',(r->>'unresolved')::boolean) order by ord),'[]') from jsonb_array_elements(p->'rows') with ordinality x(r,ord))) order by (p->>'number')::integer),'[]') into v_pools from jsonb_array_elements(v_model->'pools')p;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(n->>'id'),'round',(n->>'round_number')::integer,'position',(n->>'position')::integer,
  'stage',n->>'stage','a',private.t5_ref(n->>'team_a'),'b',private.t5_ref(n->>'team_b'),'winner',private.t5_ref(n->>'winner'),
  'match',private.t5_ref(n->>'fixture_id'),'bye',(n->>'bye')::boolean,'settled',(n->>'settled')::boolean,
  'source_a',private.t5_source(n->'source_a'),'source_b',private.t5_source(n->'source_b'),
  'director_reviewed',coalesce(n->'director_override'->>'pending'='false',false))
  order by (n->>'round_number')::integer,(n->>'position')::integer),'[]') into v_nodes from jsonb_array_elements(v_model->'nodes')n;
 select coalesce(jsonb_agg(jsonb_build_object('team',private.t5_ref(q->>'team'),'pool',(q->>'pool')::integer,'position',(q->>'position')::integer,'seed',(q->>'seed')::integer) order by (q->>'seed')::integer),'[]') into v_qualifiers from jsonb_array_elements(v_model->'qualifiers')q;
 return jsonb_build_object('standings',v_pools,'qualifiers',v_qualifiers,'bracket',v_nodes,'champion',private.t5_ref(v_model->>'champion'),
  'rules_confirmed',(v_model->>'rules_confirmed')::boolean,'qualification_pending',(v_model->>'qualification_pending')::boolean,
  'qualification_state',case v_model->>'qualification_issue' when 'advancement_rules_required' then 'rules_pending' when 'pool_unsettled' then 'unsettled'
    when 'replacement_required' then 'director_review' when 'insufficient_qualifiers' then 'insufficient'
    else case when v_model->>'qualification_issue' is null then 'ready' else 'director_review' end end,
  'outcomes',coalesce((select jsonb_agg(jsonb_build_object('team',private.t5_ref(e.team_id::text),'match',private.t5_ref(e.fixture_id::text),'kind',e.kind,'stage',e.stage) order by e.created_at,e.id) from public.tournament_exceptions e where e.tournament_id=p_id),'[]'),
  'director_reviewed',coalesce(v_model->'qualification_resolution'->>'pending'='false',false) or exists(select 1 from public.tournament_director_orders o where o.tournament_id=p_id));
end $$;
create function private.t5_refresh(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_p public.tournament_publications;v_t public.tournaments;v_derived jsonb;v_matches jsonb;v_teams jsonb;v_up_next jsonb;
begin
 select * into v_p from public.tournament_publications where tournament_id=p_id for update;
 if not found or not v_p.dirty then return;end if;
 if not v_p.enabled then update public.tournament_publications set snapshot=null,derived=null,dirty=false,derived_dirty=false,version=version+1 where tournament_id=p_id;return;end if;
 select * into v_t from public.tournaments where id=p_id;
 if v_t.status<>'drawn' then raise exception 'tournament_not_drawn';end if;
 v_derived:=v_p.derived;
 if v_derived is null or v_p.derived_dirty then v_derived:=private.t5_derived(p_id);end if;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(r.id::text),'name',r.name)||case when v_p.show_players then jsonb_build_object('players',r.players) else '{}'::jsonb end order by r.name,r.id),'[]') into v_teams from public.tournament_teams r where r.tournament_id=p_id;
 select coalesce(jsonb_agg(jsonb_build_object('ref',private.t5_ref(f.id::text),'a',private.t5_ref(f.team_a::text),'b',private.t5_ref(f.team_b::text),
  'stage',f.stage,'pool',p.pool_number,'round',f.round_number,'court',f.court_number,'status',f.status,'games',private.t5_games(f.games),
  'rules',case when f.scoring_rules is null then null else jsonb_build_object('points',(f.scoring_rules->>'points')::integer,'margin',(f.scoring_rules->>'margin')::integer,'games',(f.scoring_rules->>'games')::integer) end,
  'winner',private.t5_ref(f.winner::text),'finished_at',f.finished_at,'needs_review',f.needs_review,
  'outcome',case when f.administrative_kind is null then null else jsonb_build_object('kind',f.administrative_kind,'reported_games',case when f.administrative_scores is null then null else private.t5_games(f.administrative_scores) end) end)
  order by f.stage,f.round_number,p.pool_number,f.id),'[]') into v_matches
 from public.tournament_fixtures f left join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=p_id;
 -- These are ordered suggestions, never promised start times or automatic court assignments.
 select coalesce(jsonb_agg(jsonb_build_object('match',private.t5_ref(x.id::text),'kind',case when x.status='called' then 'called' else 'suggested' end) order by x.priority,x.round_number,x.pool_number,x.id),'[]') into v_up_next
 from(select f.id,f.status,f.round_number,p.pool_number,case when f.status='called' then 0 else 1 end priority
 from public.tournament_fixtures f left join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=p_id and
 (f.status='called' or (f.status='scheduled' and not f.needs_review and (f.stage='pool' or not v_t.qualification_pending)))
 and private.t4_entry_eligible(p_id,f.team_a,f.stage) and private.t4_entry_eligible(p_id,f.team_b,f.stage)
 and not exists(select 1 from public.tournament_bracket_nodes n where n.fixture_id=f.id and (n.bye or n.team_a is distinct from f.team_a or n.team_b is distinct from f.team_b))
 order by priority,f.round_number,p.pool_number,f.id limit 80)x;
 update public.tournament_publications set version=version+1,dirty=false,derived_dirty=false,derived=v_derived,
  derived_builds=derived_builds+case when v_p.derived is null or v_p.derived_dirty then 1 else 0 end,
  snapshot=v_derived||jsonb_build_object('code',v_p.public_code,'version',v_p.version+1,'generated_at',clock_timestamp(),
   'event',jsonb_build_object('name',v_t.name,'date',v_t.event_date,'courts',coalesce(v_t.court_count,0),'players_visible',v_p.show_players),
   'teams',v_teams,'matches',v_matches,'up_next',v_up_next) where tournament_id=p_id;
end $$;
create function private.t5_dirty() returns trigger language plpgsql security definer set search_path='' as $$
declare v_new jsonb;v_old jsonb;v_id uuid;v_old_id uuid;v_derived boolean:=true;v_key text;
begin
 v_new:=case when tg_op='DELETE' then null else to_jsonb(new) end;v_old:=case when tg_op='INSERT' then null else to_jsonb(old) end;
 if tg_op='UPDATE' and v_new is not distinct from v_old then return null;end if;
 v_key:=case when tg_table_name='tournaments' then 'id' else 'tournament_id' end;
 v_id:=(v_new->>v_key)::uuid;v_old_id:=(v_old->>v_key)::uuid;
 if tg_table_name='tournament_fixtures' and tg_op='UPDATE' then
  v_derived:=v_new->>'status'='finished' or v_old->>'status'='finished';
 elsif tg_table_name='tournaments' and tg_op='UPDATE' then
  v_derived:=v_new->'advancement_rules' is distinct from v_old->'advancement_rules' or v_new->'qualification_pending' is distinct from v_old->'qualification_pending'
   or v_new->'qualification_overrides' is distinct from v_old->'qualification_overrides' or v_new->'bracket_slots' is distinct from v_old->'bracket_slots'
   or v_new->'bracket_qualifiers' is distinct from v_old->'bracket_qualifiers' or v_new->'qualification_resolution' is distinct from v_old->'qualification_resolution';
 end if;
 update public.tournament_publications set dirty=true,derived_dirty=derived_dirty or v_derived where tournament_id=any(array[v_id,v_old_id]) and enabled;
 return null;
end $$;
create function private.t5_flush() returns trigger language plpgsql security definer set search_path='' as $$
declare v_new jsonb;v_old jsonb;v_id uuid;v_old_id uuid;v_key text;
begin
 v_new:=case when tg_op='DELETE' then null else to_jsonb(new) end;v_old:=case when tg_op='INSERT' then null else to_jsonb(old) end;
 v_key:=case when tg_table_name='tournaments' then 'id' else 'tournament_id' end;v_id:=(v_new->>v_key)::uuid;v_old_id:=(v_old->>v_key)::uuid;
 if v_id is not null then perform private.t5_refresh(v_id);end if;
 if v_old_id is not null and v_old_id is distinct from v_id then perform private.t5_refresh(v_old_id);end if;
 return null;
end $$;
do $$declare v_table text;begin
 foreach v_table in array array['tournaments','tournament_teams','tournament_pools','tournament_pool_teams','tournament_fixtures','tournament_bracket_nodes','tournament_exceptions','tournament_director_orders'] loop
  execute format('create trigger t5_mark_public_dirty after insert or update or delete on public.%I for each row execute function private.t5_dirty()',v_table);
  execute format('create constraint trigger t5_refresh_public after insert or update or delete on public.%I deferrable initially deferred for each row execute function private.t5_flush()',v_table);
 end loop;
end $$;

create function public.admin_get_tournament_publication(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_p public.tournament_publications;
begin
 perform private.assert_platform_admin();if not exists(select 1 from public.tournaments where id=p_id) then raise exception 'tournament_not_found';end if;
 select * into v_p from public.tournament_publications where tournament_id=p_id;
 return jsonb_build_object('code',v_p.public_code,'enabled',coalesce(v_p.enabled,false),'show_players',coalesce(v_p.show_players,false),'revision',coalesce(v_p.settings_revision,0));
end $$;
create function public.admin_set_tournament_publication(p_id uuid,p_revision integer,p_enabled boolean,p_show_players boolean,p_confirm_names boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments;v_p public.tournament_publications;
begin
 perform private.assert_platform_admin();select * into v_t from public.tournaments where id=p_id for update;
 if not found then raise exception 'tournament_not_found';end if;
 if p_enabled is null or p_show_players is null then raise exception 'invalid_publication';end if;
 if p_enabled and v_t.status<>'drawn' then raise exception 'tournament_not_drawn';end if;
 insert into public.tournament_publications(tournament_id) values(p_id) on conflict do nothing;
 select * into v_p from public.tournament_publications where tournament_id=p_id for update;
 if p_revision is distinct from v_p.settings_revision then raise exception 'publication_stale';end if;
 if p_show_players and not v_p.show_players and p_confirm_names is distinct from true then raise exception 'public_names_confirmation_required';end if;
 update public.tournament_publications set enabled=p_enabled,show_players=p_show_players,settings_revision=settings_revision+1,dirty=true,derived_dirty=true where tournament_id=p_id;
 perform private.t5_refresh(p_id);return public.admin_get_tournament_publication(p_id);
end $$;
-- No writes and no private-table grants: every spectator read checks publication again, including unchanged requests.
create function public.get_tournament_public_board(p_code text,p_known_version bigint default -1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_p public.tournament_publications;
begin
 if p_code is null or p_code !~* '^[0-9a-f]{32}$' then return null;end if;
 select p.* into v_p from public.tournament_publications p join public.tournaments t on t.id=p.tournament_id
 where p.public_code=lower(p_code) and p.enabled and t.status='drawn';
 if not found or v_p.snapshot is null then return null;end if;
 if p_known_version=v_p.version then return jsonb_build_object('kind','unchanged','code',v_p.public_code,'version',v_p.version);end if;
 return jsonb_build_object('kind','snapshot','code',v_p.public_code,'version',v_p.version,'board',v_p.snapshot);
end $$;
revoke all on function private.t5_ref(text),private.t5_source(jsonb),private.t5_games(jsonb),private.t5_derived(uuid),private.t5_refresh(uuid),private.t5_dirty(),private.t5_flush() from public,anon,authenticated;
revoke all on function public.admin_get_tournament_publication(uuid),public.admin_set_tournament_publication(uuid,integer,boolean,boolean,boolean),public.get_tournament_public_board(text,bigint) from public,anon,authenticated;
grant execute on function public.admin_get_tournament_publication(uuid),public.admin_set_tournament_publication(uuid,integer,boolean,boolean,boolean) to authenticated;
grant execute on function public.get_tournament_public_board(text,bigint) to anon,authenticated;
commit;
