-- T8 batch 5 (draft D47, RD-13): the existing draft RPCs read and write player categories.
-- The columns and their checks are from 20261212120100 (tournaments.player_categories,
-- tournaments.team_composition, tournament_teams.player_categories); this file adds no column.
--
-- Replaced, each from its latest body (marked lines are new; the rest is unchanged):
--   public.admin_update_tournament       20261205120000_tournament_drafts.sql   + categories, rule, renames (optional)
--   public.admin_save_tournament_team    20261205120000_tournament_drafts.sql   + one category per player (optional)
--   public.admin_import_tournament_teams 20261205120000_tournament_drafts.sql   + rows may carry "categories"
--   public.admin_get_tournament_state    20261206120000_tournament_pool_draw.sql + each team's "categories" when set
-- New: private.t8_team_categories (checks one team's labels against the event's).
--
-- The composition rule warns only: no RPC refuses a team because it breaks the rule.
-- An archived event (v22-4) is refused with 'tournament_archived' before the draft lock;
-- its guard triggers stay as the last line. Public functions are untouched: categories are
-- never in the public board or the TV.
-- A team without categories keeps player_categories = null, so T1–T7 rosters are unchanged.
begin;

-- One team's labels: one per player, each null (not set) or one of the event's categories
-- in any case, stored in the event's spelling. All unset is stored as null.
create function private.t8_team_categories(p_tournament_id uuid, p_players text[], p_categories text[])
returns text[] language plpgsql stable set search_path = '' as $$
declare v_labels jsonb; v_out text[] := '{}'; v_label text; v_match text;
begin
  if p_categories is null then return null; end if;
  if array_ndims(p_categories) is distinct from 1 and cardinality(p_categories) > 0 then raise exception 'invalid_player_categories'; end if;
  if cardinality(p_categories) <> cardinality(p_players) then raise exception 'invalid_player_categories'; end if;
  select player_categories into v_labels from public.tournaments where id = p_tournament_id;
  foreach v_label in array p_categories loop
    v_label := nullif(btrim(v_label), '');
    if v_label is null then v_out := v_out || null::text; continue; end if;
    v_match := null;
    select x into v_match from jsonb_array_elements_text(v_labels) x where lower(x) = lower(v_label);
    if v_match is null then raise exception 'invalid_player_categories'; end if;
    v_out := v_out || v_match;
  end loop;
  if not exists (select 1 from unnest(v_out) c where c is not null) then return null; end if;
  return v_out;
end;
$$;

-- Event settings. Categories and the rule are saved together: p_player_categories null keeps both
-- as they are (the Event details form); otherwise the rule is set as given (null: no rule).
-- p_category_renames {"old":"new"} carries renamed labels into the saved teams; a removed label
-- becomes "not set" on its players.
drop function public.admin_update_tournament(uuid, integer, text, date, integer);
create function public.admin_update_tournament(p_id uuid, p_revision integer, p_name text,
  p_event_date date default null, p_court_count integer default null,
  p_player_categories jsonb default null, p_team_composition jsonb default null, p_category_renames jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_labels jsonb; v_rule jsonb; -- T8 batch 5
begin
  perform private.assert_platform_admin();
  if exists (select 1 from public.tournaments where id = p_id and archived_at is not null) then raise exception 'tournament_archived'; end if; -- T8 batch 5
  perform private.lock_tournament_draft(p_id, p_revision);
  if p_player_categories is null then -- T8 batch 5: the Event details form
    if p_team_composition is not null or p_category_renames is not null then raise exception 'invalid_player_categories'; end if;
    update public.tournaments set name = btrim(p_name), event_date = p_event_date, court_count = p_court_count,
      revision = revision + 1, updated_at = now() where id = p_id;
    return;
  end if;
  -- T8 batch 5: trimmed labels, 0–8, distinct in any case, 1–40 characters each.
  if jsonb_typeof(p_player_categories) <> 'array'
    or exists (select 1 from jsonb_array_elements(p_player_categories) x where jsonb_typeof(x) <> 'string')
    then raise exception 'invalid_player_categories'; end if;
  select coalesce(jsonb_agg(btrim(x) order by ord), '[]'::jsonb) into v_labels
    from jsonb_array_elements_text(p_player_categories) with ordinality u(x, ord);
  if not private.t8_valid_categories(v_labels) then raise exception 'invalid_player_categories'; end if;
  -- The rule: known labels, whole counts 1–64, and a team of at most 64 players (the roster limit).
  v_rule := case when p_team_composition = 'null'::jsonb then null else p_team_composition end;
  if v_rule is not null and (not private.t8_valid_composition(v_rule, v_labels)
    or (select sum((value#>>'{}')::integer) from jsonb_each(v_rule)) > 64) then raise exception 'invalid_team_composition'; end if;
  -- Renames: every old label was saved, every new one is in the new list.
  select player_categories into v_old from public.tournaments where id = p_id;
  if p_category_renames is not null and (jsonb_typeof(p_category_renames) <> 'object'
    or exists (select 1 from jsonb_each(p_category_renames) e where jsonb_typeof(e.value) <> 'string'
      or not v_old ? e.key or not v_labels ? btrim(e.value#>>'{}'))) then raise exception 'invalid_player_categories'; end if;
  update public.tournaments set name = btrim(p_name), event_date = p_event_date, court_count = p_court_count,
    player_categories = v_labels, team_composition = v_rule,
    revision = revision + 1, updated_at = now() where id = p_id;
  -- Saved teams follow: renamed labels move, removed ones become not set; all unset is null again.
  update public.tournament_teams r set player_categories = (
      select case when bool_or(n is not null) then array_agg(n order by ord) end
      from (select ord, case
          when p_category_renames ? c then btrim(p_category_renames->>c)
          when v_labels ? c then c
        end n
        from unnest(r.player_categories) with ordinality u(c, ord)) mapped)
    where r.tournament_id = p_id and r.player_categories is not null;
end;
$$;

drop function public.admin_save_tournament_team(uuid, integer, text, text[], uuid);
create function public.admin_save_tournament_team(p_tournament_id uuid, p_revision integer, p_name text,
  p_players text[], p_team_id uuid default null, p_player_categories text[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_players text[]; v_categories text[]; -- T8 batch 5
begin
  perform private.assert_platform_admin();
  if exists (select 1 from public.tournaments where id = p_tournament_id and archived_at is not null) then raise exception 'tournament_archived'; end if; -- T8 batch 5
  perform private.lock_tournament_draft(p_tournament_id, p_revision);
  select array_agg(btrim(p) order by ord) into v_players from unnest(p_players) with ordinality u(p, ord);
  v_categories := private.t8_team_categories(p_tournament_id, v_players, p_player_categories); -- T8 batch 5
  if p_team_id is null then
    if (select count(*) from public.tournament_teams where tournament_id = p_tournament_id) >= 64
      then raise exception 'tournament_roster_limit'; end if;
    insert into public.tournament_teams(tournament_id, name, players, player_categories) -- T8 batch 5
      values (p_tournament_id, btrim(p_name), v_players, v_categories) returning id into v_id;
  else
    update public.tournament_teams set name = btrim(p_name), players = v_players, player_categories = v_categories -- T8 batch 5
      where id = p_team_id and tournament_id = p_tournament_id returning id into v_id;
    if not found then raise exception 'tournament_team_not_found'; end if;
  end if;
  update public.tournaments set revision = revision + 1, updated_at = now() where id = p_tournament_id;
  return v_id;
end;
$$;

-- Append only. Any malformed row raises an exception, rolling back the ENTIRE call.
create or replace function public.admin_import_tournament_teams(p_tournament_id uuid, p_revision integer, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_count integer; v_name text; v_players text[]; v_categories text[]; -- T8 batch 5
begin
  perform private.assert_platform_admin();
  if exists (select 1 from public.tournaments where id = p_tournament_id and archived_at is not null) then raise exception 'tournament_archived'; end if; -- T8 batch 5
  perform private.lock_tournament_draft(p_tournament_id, p_revision);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'invalid_tournament_roster'; end if;
  v_count := jsonb_array_length(p_rows);
  if v_count not between 1 and 64 then raise exception 'invalid_tournament_roster'; end if;
  if (select count(*) from public.tournament_teams where tournament_id = p_tournament_id) + v_count > 64
    then raise exception 'tournament_roster_limit'; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) <> 'object' or jsonb_typeof(v_row->'name') is distinct from 'string'
      or jsonb_typeof(v_row->'players') is distinct from 'array' then raise exception 'invalid_tournament_roster'; end if;
    if exists(select 1 from jsonb_array_elements(v_row->'players') p where jsonb_typeof(p) <> 'string')
      then raise exception 'invalid_tournament_roster'; end if;
    v_name := btrim(v_row->>'name');
    select array_agg(btrim(value) order by ord) into v_players
      from jsonb_array_elements_text(v_row->'players') with ordinality u(value, ord);
    if char_length(v_name) not between 1 and 120 or not private.valid_tournament_players(v_players)
      then raise exception 'invalid_tournament_roster'; end if;
    -- T8 batch 5: optional "categories", one string or null per player.
    v_categories := null;
    if v_row ? 'categories' and jsonb_typeof(v_row->'categories') <> 'null' then
      if jsonb_typeof(v_row->'categories') <> 'array'
        or exists (select 1 from jsonb_array_elements(v_row->'categories') c where jsonb_typeof(c) not in ('string', 'null'))
        then raise exception 'invalid_player_categories'; end if;
      select coalesce(array_agg(c #>> '{}' order by ord), '{}') into v_categories
        from jsonb_array_elements(v_row->'categories') with ordinality u(c, ord);
      v_categories := private.t8_team_categories(p_tournament_id, v_players, v_categories);
    end if;
    insert into public.tournament_teams(tournament_id, name, players, player_categories) -- T8 batch 5
      values (p_tournament_id, v_name, v_players, v_categories);
  end loop;
  update public.tournaments set revision = revision + 1, updated_at = now() where id = p_tournament_id;
  return v_count;
end;
$$;

create or replace function public.admin_get_tournament_state(p_id uuid)
returns table(id uuid, name text, event_date date, court_count integer, revision integer,
  status text, teams jsonb, draw jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query select t.id,t.name,t.event_date,t.court_count,t.revision,t.status,
    coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'players',r.players)
      || case when r.player_categories is null then '{}'::jsonb else jsonb_build_object('categories',to_jsonb(r.player_categories)) end -- T8 batch 5
      order by r.created_at,r.id) from public.tournament_teams r where r.tournament_id = t.id),'[]'::jsonb),
    case when t.status = 'draft' then null::jsonb else jsonb_build_object(
      'pool_count',t.pool_count,'qualifiers_per_pool',t.qualifiers_per_pool,
      'pools',coalesce((select jsonb_agg(jsonb_build_object('number',p.pool_number,'team_ids',
        (select jsonb_agg(m.team_id order by m.slot) from public.tournament_pool_teams m where m.pool_id=p.id))
        order by p.pool_number) from public.tournament_pools p where p.tournament_id=t.id),'[]'::jsonb),
      'fixtures',coalesce((select jsonb_agg(jsonb_build_object('pool_number',p.pool_number,'round_number',f.round_number,
        'team_a',f.team_a,'team_b',f.team_b) order by p.pool_number,f.round_number,f.id)
        from public.tournament_fixtures f join public.tournament_pools p on p.id=f.pool_id where f.tournament_id=t.id),'[]'::jsonb)
    ) end from public.tournaments t where t.id=p_id;
end;
$$;

revoke all on function private.t8_team_categories(uuid, text[], text[]) from public, anon, authenticated;
revoke all on function public.admin_update_tournament(uuid, integer, text, date, integer, jsonb, jsonb, jsonb),
  public.admin_save_tournament_team(uuid, integer, text, text[], uuid, text[]),
  public.admin_import_tournament_teams(uuid, integer, jsonb),
  public.admin_get_tournament_state(uuid) from public, anon, authenticated;
grant execute on function public.admin_update_tournament(uuid, integer, text, date, integer, jsonb, jsonb, jsonb),
  public.admin_save_tournament_team(uuid, integer, text, text[], uuid, text[]),
  public.admin_import_tournament_teams(uuid, integer, jsonb),
  public.admin_get_tournament_state(uuid) to authenticated;
commit;
