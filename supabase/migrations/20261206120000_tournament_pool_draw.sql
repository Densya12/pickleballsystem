-- D44 / T2 only. Private pools and team fixtures. No courts, points, or categories.
begin;
alter table public.tournaments drop constraint tournaments_status_check;
alter table public.tournaments add constraint tournaments_status_check check (status in ('draft', 'drawn'));
alter table public.tournaments
  add column pool_count integer,
  add column qualifiers_per_pool integer,
  add column draw_request_id uuid unique,
  add column draw_source_revision integer,
  add column draw_payload jsonb,
  add constraint tournaments_draw_state_check check (
    (status = 'draft' and pool_count is null and qualifiers_per_pool is null and draw_request_id is null
      and draw_source_revision is null and draw_payload is null)
    or (status = 'drawn' and pool_count between 1 and 32 and qualifiers_per_pool between 1 and 64
      and pool_count is not null and qualifiers_per_pool is not null and draw_request_id is not null
      and draw_source_revision is not null and draw_source_revision >= 0 and draw_payload is not null)
  );
-- T1's lock_tournament_draft already rejects every write after draft -> drawn.
alter table public.tournament_teams add constraint tournament_teams_id_event_key unique(id, tournament_id);

create table public.tournament_pools (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  pool_number integer not null check (pool_number between 1 and 32),
  unique(tournament_id, pool_number),
  unique(id, tournament_id)
);
create table public.tournament_pool_teams (
  tournament_id uuid not null,
  pool_id uuid not null,
  team_id uuid not null,
  slot integer not null check (slot between 1 and 64),
  primary key(tournament_id, team_id),
  unique(pool_id, slot),
  unique(pool_id, team_id),
  foreign key(pool_id, tournament_id) references public.tournament_pools(id, tournament_id) on delete cascade,
  foreign key(team_id, tournament_id) references public.tournament_teams(id, tournament_id)
);
create table public.tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  pool_id uuid not null,
  round_number integer not null check (round_number between 1 and 63),
  team_a uuid not null,
  team_b uuid not null,
  check (team_a <> team_b),
  foreign key(pool_id, tournament_id) references public.tournament_pools(id, tournament_id) on delete cascade,
  foreign key(pool_id, team_a) references public.tournament_pool_teams(pool_id, team_id),
  foreign key(pool_id, team_b) references public.tournament_pool_teams(pool_id, team_id)
);
create unique index tournament_fixture_pair_key on public.tournament_fixtures(pool_id, least(team_a,team_b), greatest(team_a,team_b));
create index tournament_fixtures_event_round_idx on public.tournament_fixtures(tournament_id, pool_id, round_number);
alter table public.tournament_pools enable row level security;
alter table public.tournament_pool_teams enable row level security;
alter table public.tournament_fixtures enable row level security;
revoke all on public.tournament_pools, public.tournament_pool_teams, public.tournament_fixtures from public, anon, authenticated;

-- Same circle method as the preview. Odd pools rotate one null (idle) slot.
create function private.tournament_round_robin(p_teams uuid[])
returns table(round_number integer, team_a uuid, team_b uuid)
language plpgsql immutable set search_path = '' as $$
declare v_ring uuid[] := p_teams; v_size integer; i integer; r integer;
begin
  if cardinality(v_ring) < 2 then return; end if;
  if cardinality(v_ring) % 2 = 1 then v_ring := array_append(v_ring, null::uuid); end if;
  v_size := cardinality(v_ring);
  for r in 1..v_size-1 loop
    for i in 1..v_size/2 loop
      if v_ring[i] is not null and v_ring[v_size+1-i] is not null then
        round_number := r; team_a := v_ring[i]; team_b := v_ring[v_size+1-i]; return next;
      end if;
    end loop;
    v_ring := array[v_ring[1],v_ring[v_size]] || v_ring[2:v_size-1];
  end loop;
end;
$$;
revoke all on function private.tournament_round_robin(uuid[]) from public, anon, authenticated;

-- In addition to pair uniqueness, no participant can occupy both sides of different fixtures in a round.
-- All application inserts are serialized on the tournament row by the confirmation RPC.
create function private.check_tournament_fixture_round()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from public.tournament_fixtures f where f.pool_id = new.pool_id
    and f.round_number = new.round_number and f.id <> new.id
    and (new.team_a in (f.team_a,f.team_b) or new.team_b in (f.team_a,f.team_b))) then
    raise exception 'tournament_round_conflict';
  end if;
  return new;
end;
$$;
revoke all on function private.check_tournament_fixture_round() from public, anon, authenticated;
create trigger tournament_fixture_round before insert or update on public.tournament_fixtures
for each row execute function private.check_tournament_fixture_round();

create function public.admin_confirm_tournament_draw(p_id uuid, p_revision integer, p_request_id uuid,
  p_qualifiers integer, p_pools jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v public.tournaments; v_count integer; v_pool_count integer; v_pool jsonb;
  v_ids uuid[]; v_all uuid[] := '{}'; v_pool_id uuid; v_number integer := 0;
  v_payload jsonb := jsonb_build_object('pools',p_pools,'qualifiers',p_qualifiers);
  v_fixture_count integer;
begin
  perform private.assert_platform_admin();
  select * into v from public.tournaments where id = p_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if v.status <> 'draft' then
    if v.draw_request_id = p_request_id then
      if v.draw_source_revision = p_revision and v.draw_payload = v_payload then
        return (select count(*)::integer from public.tournament_fixtures where tournament_id = p_id);
      end if;
      raise exception 'tournament_draw_conflict';
    end if;
    raise exception 'tournament_not_draft';
  end if;
  if p_revision is null or v.revision <> p_revision then raise exception 'tournament_stale'; end if;
  if p_request_id is null or p_qualifiers is null or p_qualifiers < 1
    or p_pools is null or jsonb_typeof(p_pools) <> 'array' then raise exception 'invalid_tournament_draw'; end if;
  select count(*)::integer into v_count from public.tournament_teams where tournament_id = p_id;
  v_pool_count := jsonb_array_length(p_pools);
  if v_count not between 4 and 64 or v_pool_count not between 1 and v_count/2 then
    raise exception 'invalid_tournament_draw';
  end if;
  -- Validate the entire preview before inserting anything. Ownership and coverage are checked again below.
  for v_pool in select value from jsonb_array_elements(p_pools) loop
    if jsonb_typeof(v_pool) <> 'array' then raise exception 'invalid_tournament_draw'; end if;
    if jsonb_array_length(v_pool) < v_count/v_pool_count
      or jsonb_array_length(v_pool) > (v_count+v_pool_count-1)/v_pool_count
      or jsonb_array_length(v_pool) < p_qualifiers then raise exception 'invalid_tournament_draw'; end if;
    if exists(select 1 from jsonb_array_elements(v_pool) x where jsonb_typeof(x) <> 'string') then
      raise exception 'invalid_tournament_draw'; end if;
    begin
      select array_agg(value::uuid order by ord) into v_ids
        from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    exception when invalid_text_representation then raise exception 'invalid_tournament_draw'; end;
    v_all := v_all || v_ids;
  end loop;
  if cardinality(v_all) <> v_count or (select count(distinct x) from unnest(v_all) x) <> v_count
    or exists(select 1 from unnest(v_all) x where not exists(
      select 1 from public.tournament_teams t where t.id = x and t.tournament_id = p_id)) then
    raise exception 'invalid_tournament_draw';
  end if;
  for v_pool in select value from jsonb_array_elements(p_pools) loop
    v_number := v_number + 1;
    insert into public.tournament_pools(tournament_id,pool_number) values(p_id,v_number) returning id into v_pool_id;
    insert into public.tournament_pool_teams(tournament_id,pool_id,team_id,slot)
      select p_id,v_pool_id,value::uuid,ord::integer from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    select array_agg(value::uuid order by ord) into v_ids from jsonb_array_elements_text(v_pool) with ordinality x(value,ord);
    insert into public.tournament_fixtures(tournament_id,pool_id,round_number,team_a,team_b)
      select p_id,v_pool_id,r.round_number,r.team_a,r.team_b from private.tournament_round_robin(v_ids) r;
  end loop;
  update public.tournaments set status = 'drawn', pool_count = v_pool_count, qualifiers_per_pool = p_qualifiers,
    draw_request_id = p_request_id, draw_source_revision = p_revision, draw_payload = v_payload,
    revision = revision + 1, updated_at = now() where id = p_id;
  select count(*)::integer into v_fixture_count from public.tournament_fixtures where tournament_id = p_id;
  return v_fixture_count;
end;
$$;

-- One consistent snapshot including the roster and saved draw; preserves the original T1 read RPC.
create function public.admin_get_tournament_state(p_id uuid)
returns table(id uuid, name text, event_date date, court_count integer, revision integer,
  status text, teams jsonb, draw jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query select t.id,t.name,t.event_date,t.court_count,t.revision,t.status,
    coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'players',r.players)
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
revoke all on function public.admin_confirm_tournament_draw(uuid,integer,uuid,integer,jsonb),
  public.admin_get_tournament_state(uuid) from public, anon, authenticated;
grant execute on function public.admin_confirm_tournament_draw(uuid,integer,uuid,integer,jsonb),
  public.admin_get_tournament_state(uuid) to authenticated;
commit;
