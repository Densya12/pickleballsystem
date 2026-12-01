-- D44 / T1 only: private tournament drafts. No clubs, payments, draw or match model.
begin;

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and name ~ '[^[:space:]]' and char_length(name) between 1 and 120),
  event_date date,
  court_count integer check (court_count between 1 and 64),
  status text not null default 'draft' check (status = 'draft'),
  revision integer not null default 0 check (revision >= 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Shared by the constraint and RPCs. A draft entry is a pair or a squad, not exactly two.
create function private.valid_tournament_players(p_players text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(array_ndims(p_players) = 1 and cardinality(p_players) between 1 and 64
    and not exists (select 1 from unnest(p_players) p where p is null or p <> btrim(p)
      or p !~ '[^[:space:]]' or char_length(p) not between 1 and 100), false);
$$;
revoke all on function private.valid_tournament_players(text[]) from public, anon, authenticated;

create table public.tournament_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null check (name = btrim(name) and name ~ '[^[:space:]]' and char_length(name) between 1 and 120),
  players text[] not null check (private.valid_tournament_players(players)),
  created_at timestamptz not null default now()
);
create index tournament_teams_tournament_idx on public.tournament_teams(tournament_id);
alter table public.tournaments enable row level security;
alter table public.tournament_teams enable row level security;
-- No table access, including SELECT: all T1 reads/writes go through checked RPCs.
revoke all on public.tournaments, public.tournament_teams from public, anon, authenticated;

-- Serialize every edit on the parent. A stale screen must reload rather than overwrite.
create function private.lock_tournament_draft(p_id uuid, p_revision integer)
returns void language plpgsql set search_path = '' as $$
declare v public.tournaments;
begin
  perform private.assert_platform_admin();
  select * into v from public.tournaments where id = p_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if v.status <> 'draft' then raise exception 'tournament_not_draft'; end if;
  if p_revision is null or v.revision <> p_revision then raise exception 'tournament_stale'; end if;
end;
$$;
revoke all on function private.lock_tournament_draft(uuid, integer) from public, anon, authenticated;

create function public.admin_create_tournament(p_name text, p_event_date date default null, p_court_count integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.assert_platform_admin();
  insert into public.tournaments(name, event_date, court_count, created_by)
    values (btrim(p_name), p_event_date, p_court_count, auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

create function public.admin_list_tournaments()
returns setof public.tournaments language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query select * from public.tournaments order by created_at desc, id;
end;
$$;

-- One snapshot for the event, revision and roster; no inconsistent parallel reads.
create function public.admin_get_tournament(p_id uuid)
returns table (id uuid, name text, event_date date, court_count integer, revision integer, teams jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query select t.id, t.name, t.event_date, t.court_count, t.revision,
    coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'players', r.players)
      order by r.created_at, r.id) from public.tournament_teams r where r.tournament_id = t.id), '[]'::jsonb)
    from public.tournaments t where t.id = p_id;
end;
$$;

create function public.admin_update_tournament(p_id uuid, p_revision integer, p_name text,
  p_event_date date default null, p_court_count integer default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  perform private.lock_tournament_draft(p_id, p_revision);
  update public.tournaments set name = btrim(p_name), event_date = p_event_date, court_count = p_court_count,
    revision = revision + 1, updated_at = now() where id = p_id;
end;
$$;

create function public.admin_save_tournament_team(p_tournament_id uuid, p_revision integer, p_name text,
  p_players text[], p_team_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_players text[];
begin
  perform private.assert_platform_admin();
  perform private.lock_tournament_draft(p_tournament_id, p_revision);
  select array_agg(btrim(p) order by ord) into v_players from unnest(p_players) with ordinality u(p, ord);
  if p_team_id is null then
    if (select count(*) from public.tournament_teams where tournament_id = p_tournament_id) >= 64
      then raise exception 'tournament_roster_limit'; end if;
    insert into public.tournament_teams(tournament_id, name, players)
      values (p_tournament_id, btrim(p_name), v_players) returning id into v_id;
  else
    update public.tournament_teams set name = btrim(p_name), players = v_players
      where id = p_team_id and tournament_id = p_tournament_id returning id into v_id;
    if not found then raise exception 'tournament_team_not_found'; end if;
  end if;
  update public.tournaments set revision = revision + 1, updated_at = now() where id = p_tournament_id;
  return v_id;
end;
$$;

create function public.admin_remove_tournament_team(p_tournament_id uuid, p_revision integer, p_team_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  perform private.lock_tournament_draft(p_tournament_id, p_revision);
  delete from public.tournament_teams where id = p_team_id and tournament_id = p_tournament_id;
  if not found then raise exception 'tournament_team_not_found'; end if;
  update public.tournaments set revision = revision + 1, updated_at = now() where id = p_tournament_id;
end;
$$;

-- Append only. Any malformed row raises an exception, rolling back the ENTIRE call.
create function public.admin_import_tournament_teams(p_tournament_id uuid, p_revision integer, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_count integer; v_name text; v_players text[];
begin
  perform private.assert_platform_admin();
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
    insert into public.tournament_teams(tournament_id, name, players) values (p_tournament_id, v_name, v_players);
  end loop;
  update public.tournaments set revision = revision + 1, updated_at = now() where id = p_tournament_id;
  return v_count;
end;
$$;

revoke all on function public.admin_create_tournament(text,date,integer), public.admin_list_tournaments(),
  public.admin_get_tournament(uuid), public.admin_update_tournament(uuid,integer,text,date,integer),
  public.admin_save_tournament_team(uuid,integer,text,text[],uuid),
  public.admin_remove_tournament_team(uuid,integer,uuid), public.admin_import_tournament_teams(uuid,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_create_tournament(text,date,integer), public.admin_list_tournaments(),
  public.admin_get_tournament(uuid), public.admin_update_tournament(uuid,integer,text,date,integer),
  public.admin_save_tournament_team(uuid,integer,text,text[],uuid),
  public.admin_remove_tournament_team(uuid,integer,uuid), public.admin_import_tournament_teams(uuid,integer,jsonb)
  to authenticated;
commit;
