-- v22 (draft D48, UD-9): each public board keeps its own language and theme (Public board › Display).
-- DRAFT for review: lives in docs/design/v22-apple/sql/ until its build batch moves it to supabase/migrations/.
-- The TV always shows them; on a phone they are the starting choice, and a viewer's own EN | TL or theme
-- switch on that device still wins (D20, D34). Platform admins only (D44); the table stays RPC-only.
begin;

alter table public.tournament_publications
  add column display_locale text not null default 'en' check (display_locale in ('en', 'fil')),
  add column display_theme text not null default 'light' check (display_theme in ('light', 'dark'));

-- Board settings for the admin (body of 20261209120000, its only definition, plus locale and theme).
create or replace function public.admin_get_tournament_publication(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_p public.tournament_publications;
begin
 perform private.assert_platform_admin();if not exists(select 1 from public.tournaments where id=p_id) then raise exception 'tournament_not_found';end if;
 select * into v_p from public.tournament_publications where tournament_id=p_id;
 return jsonb_build_object('code',v_p.public_code,'enabled',coalesce(v_p.enabled,false),'show_players',coalesce(v_p.show_players,false),'revision',coalesce(v_p.settings_revision,0)
  -- v22: the board's language and theme (the defaults until the row exists).
  ,'locale',coalesce(v_p.display_locale,'en'),'theme',coalesce(v_p.display_theme,'light'));
end $$;

-- Public board › Display. Same revision as the other board settings, so two admins can't overwrite each other.
create function public.admin_set_tournament_board_display(p_id uuid, p_revision integer, p_locale text, p_theme text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_p public.tournament_publications;
begin
  perform private.assert_platform_admin();
  if not exists (select 1 from public.tournaments where id = p_id) then raise exception 'tournament_not_found'; end if;
  if p_locale is null or p_locale not in ('en', 'fil') or p_theme is null or p_theme not in ('light', 'dark') then
    raise exception 'invalid_publication';
  end if;
  insert into public.tournament_publications(tournament_id) values (p_id) on conflict do nothing;
  select * into v_p from public.tournament_publications where tournament_id = p_id for update;
  if p_revision is distinct from v_p.settings_revision then raise exception 'publication_stale'; end if;
  -- Display only: the standings and bracket (derived) don't change, so derived_dirty stays as it is.
  update public.tournament_publications set display_locale = p_locale, display_theme = p_theme,
    settings_revision = settings_revision + 1, dirty = true where tournament_id = p_id;
  perform private.t5_refresh(p_id);
  return public.admin_get_tournament_publication(p_id);
end;
$$;

-- The public snapshot carries the board's display (body of 20261212120000 plus one key in 'event').
create or replace function private.t5_refresh(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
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
  'rules',case when f.scoring_rules is null then null else jsonb_build_object('points',(f.scoring_rules->>'points')::integer,'margin',(f.scoring_rules->>'margin')::integer,'games',(f.scoring_rules->>'games')::integer)
   -- T8: each game's public name and target (never the scorer's confirm setting or any other key).
   ||case when jsonb_typeof(f.scoring_rules->'per_game')='array' and jsonb_array_length(f.scoring_rules->'per_game')>0 then jsonb_build_object('per_game',
     (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('game',(g->>'game')::integer,'name',g->>'name','points',(g->>'points')::integer)) order by (g->>'game')::integer) from jsonb_array_elements(f.scoring_rules->'per_game')g)) else '{}'::jsonb end end,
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
   'event',jsonb_build_object('name',v_t.name,'date',v_t.event_date,'courts',coalesce(v_t.court_count,0),'players_visible',v_p.show_players,'qualifiers_per_pool',v_t.qualifiers_per_pool
    -- v22: the board's language and theme.
    ,'display',jsonb_build_object('locale',v_p.display_locale,'theme',v_p.display_theme)),
   'teams',v_teams,'matches',v_matches,'up_next',v_up_next) where tournament_id=p_id;
end $$;

revoke all on function private.t5_refresh(uuid) from public, anon, authenticated;
revoke all on function public.admin_get_tournament_publication(uuid), public.admin_set_tournament_board_display(uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_get_tournament_publication(uuid), public.admin_set_tournament_board_display(uuid, integer, text, text)
  to authenticated;

-- Rebuild published boards of drawn tournaments so their snapshots carry 'display' (same pattern as 20261212120000).
update public.tournament_publications p set dirty=true from public.tournaments t where t.id=p.tournament_id and p.enabled and t.status='drawn';
do $$declare v_id uuid;begin
 for v_id in select p.tournament_id from public.tournament_publications p join public.tournaments t on t.id=p.tournament_id where p.enabled and t.status='drawn' loop
  perform private.t5_refresh(v_id);
 end loop;
end $$;

commit;
