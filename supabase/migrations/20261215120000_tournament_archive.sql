-- v22 (draft D48, UD-6 and UD-7): delete draft tournaments; archive and restore drawn ones.
-- Platform admins only (D44), checked here, not only hidden in the UI. Tables stay RPC-only (no grants).
--
-- An archived tournament is read-only: the desk, scoring, advancement and team edits are refused with
-- 'tournament_archived' by one guard trigger per table, so no T3–T8 function body is copied or changed.
-- The public board (tournament_publications) is not guarded: publishing, board settings and T5's
-- refresh keep working. Restore ("Move back to Active") clears the archive and nothing else.
begin;

alter table public.tournaments
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id) on delete set null,
  add constraint tournaments_archived_drawn check (archived_at is null or status = 'drawn');

-- The tournament itself: while archived, only the archive fields (and the revision) may change, and it can't be deleted.
create function private.tournament_archive_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.archived_at is not null then raise exception 'tournament_archived'; end if;
    return old;
  end if;
  -- Let the auth foreign keys erase a deleted account's references without reopening the event.
  if old.archived_at is not null and pg_trigger_depth() > 1
    and (new.archived_by is null or new.archived_by is not distinct from old.archived_by)
    and (new.created_by is null or new.created_by is not distinct from old.created_by)
    and (new.archived_by is distinct from old.archived_by or new.created_by is distinct from old.created_by)
    and (to_jsonb(new) - array['archived_by', 'created_by']) = (to_jsonb(old) - array['archived_by', 'created_by']) then
    return new;
  end if;
  if old.archived_at is not null and (new.archived_at is not null
    or (to_jsonb(new) - array['archived_at', 'archived_by', 'revision', 'updated_at'])
       is distinct from (to_jsonb(old) - array['archived_at', 'archived_by', 'revision', 'updated_at'])) then
    raise exception 'tournament_archived';
  end if;
  return new;
end;
$$;
create trigger tournament_archive_guard before update or delete on public.tournaments
  for each row execute function private.tournament_archive_guard();

-- Everything the desk, scorers and advancement write. Rows name their tournament directly or through their match.
create function private.tournament_refuse_archived() returns trigger language plpgsql set search_path = '' as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_id uuid; v_old jsonb;
begin
  v_id := coalesce((v_row->>'tournament_id')::uuid,
    (select f.tournament_id from public.tournament_fixtures f where f.id = (v_row->>'fixture_id')::uuid));
  if exists (select 1 from public.tournaments t where t.id = v_id and t.archived_at is not null) then
    -- Auth user deletion may remove their scorer assignment or clear their audit references.
    -- Scores, audit payloads and every other field remain locked.
    if pg_trigger_depth() > 1 then
      if tg_op = 'DELETE' and tg_table_name = 'tournament_scorers'
        and not exists (select 1 from auth.users u where u.id = (v_row->>'user_id')::uuid) then
        return old;
      end if;
      if tg_op = 'UPDATE' and tg_table_name in ('tournament_score_actions', 'tournament_advancement_actions', 'tournament_exceptions') then
        v_old := to_jsonb(old);
        if v_old->>'actor' is not null and v_row->>'actor' is null
          and (v_row - 'actor') = (v_old - 'actor') then
          return new;
        end if;
      end if;
    end if;
    raise exception 'tournament_archived';
  end if;
  return coalesce(new, old);
end;
$$;
do $$ declare v_table text; begin
  foreach v_table in array array['tournament_teams', 'tournament_pools', 'tournament_pool_teams', 'tournament_fixtures',
    'tournament_bracket_nodes', 'tournament_exceptions', 'tournament_director_orders', 'tournament_advancement_actions',
    'tournament_scorers', 'tournament_score_actions', 'tournament_team_reservations'] loop
    execute format('create trigger tournament_refuse_archived before insert or update or delete on public.%I '
      'for each row execute function private.tournament_refuse_archived()', v_table);
  end loop;
end $$;

-- An archived match can't be on court. A late score action would otherwise fail the
-- score revision/state check before it ever reached the trigger. Preserve authorised,
-- already accepted request replay; the archived guard still rejects every new write.
alter function public.tournament_score(uuid, integer, uuid, text, jsonb) set schema private;
alter function private.tournament_score(uuid, integer, uuid, text, jsonb) rename to tournament_score_pre_archive;
revoke all on function private.tournament_score_pre_archive(uuid, integer, uuid, text, jsonb) from public, anon, authenticated;
create function public.tournament_score(p_match uuid, p_revision integer, p_request uuid, p_kind text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_archived timestamptz; v_court integer; v_admin boolean;
begin
  -- Lock in the existing order so the archive state and scorer assignment can't change under this request.
  select t.id, t.archived_at into v_id, v_archived
    from public.tournaments t join public.tournament_fixtures f on f.tournament_id = t.id
    where f.id = p_match for update of t;
  if v_archived is not null then
    select court_number into v_court from public.tournament_fixtures where id = p_match;
    v_admin := private.assert_tournament_scorer(v_id, v_court);
    if not v_admin and (v_court is null or p_kind = 'correct') then
      raise exception 'tournament_forbidden';
    end if;
    if not exists (select 1 from public.tournament_score_actions where request_id = p_request) then
      raise exception 'tournament_archived';
    end if;
  end if;
  return private.tournament_score_pre_archive(p_match, p_revision, p_request, p_kind, p_args);
end;
$$;
revoke all on function public.tournament_score(uuid, integer, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.tournament_score(uuid, integer, uuid, text, jsonb) to authenticated;

-- Tournaments › Delete (drafts only, before the draw). The same lock as every draft edit: admin, draft, current revision.
create function public.admin_delete_tournament(p_id uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_tournament_draft(p_id, p_revision);
  delete from public.tournaments where id = p_id;
end;
$$;

-- Tournaments › Archive / Move back to Active. Idempotent: asking for the state it is already in changes nothing.
-- Archiving needs the draw (drafts are deleted instead) and no match on a court (called or playing).
create function public.admin_archive_tournament(p_id uuid, p_revision integer, p_archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tournaments;
begin
  perform private.assert_platform_admin();
  if p_archive is null then raise exception 'invalid_archive'; end if;
  select * into v from public.tournaments where id = p_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if (v.archived_at is not null) = p_archive then return; end if;
  if p_revision is null or v.revision <> p_revision then raise exception 'tournament_stale'; end if;
  if p_archive then
    if v.status <> 'drawn' then raise exception 'tournament_not_drawn'; end if;
    if exists (select 1 from public.tournament_fixtures f where f.tournament_id = p_id and f.status in ('called', 'playing')) then
      raise exception 'tournament_busy';
    end if;
    update public.tournaments set archived_at = clock_timestamp(), archived_by = auth.uid(),
      revision = revision + 1, updated_at = clock_timestamp() where id = p_id;
  else
    update public.tournaments set archived_at = null, archived_by = null,
      revision = revision + 1, updated_at = clock_timestamp() where id = p_id;
  end if;
end;
$$;

-- Tournaments list (Active · Drafts · Archived) and the Home card: one row per event with its phase in words
-- (draft, ready, live, finished), worked out from saved data like T7's stage (no status column).
create function public.admin_tournament_list()
returns table (id uuid, name text, event_date date, court_count integer, revision integer, phase text,
  archived_at timestamptz, team_count integer, matches_done integer, matches_total integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query
    select t.id, t.name, t.event_date, t.court_count, t.revision,
      case when t.status = 'draft' then 'draft'
        when exists (select 1 from public.tournament_bracket_nodes n where n.tournament_id = t.id and n.stage = 'final' and n.settled) then 'finished'
        -- Pools only: one pool with one qualifier can never have a knockout (a bracket needs 2 teams, T4), so the
        -- pool decides it. Finished once every pool match is played; a withdrawn team's matches are never played
        -- (as in T7's stage). Any other shape still has a knockout to come after the pools, so it stays 'live'.
        when t.pool_count = 1 and t.qualifiers_per_pool = 1 and not exists (select 1 from public.tournament_fixtures f
          where f.tournament_id = t.id and f.status <> 'finished'
            and private.t4_entry_eligible(t.id, f.team_a, 'pool') and private.t4_entry_eligible(t.id, f.team_b, 'pool')) then 'finished'
        when exists (select 1 from public.tournament_fixtures f where f.tournament_id = t.id and f.status <> 'scheduled') then 'live'
        else 'ready' end,
      t.archived_at,
      (select count(*)::integer from public.tournament_teams r where r.tournament_id = t.id),
      (select count(*)::integer from public.tournament_fixtures f where f.tournament_id = t.id and f.status = 'finished'),
      (select count(*)::integer from public.tournament_fixtures f where f.tournament_id = t.id),
      t.updated_at
    from public.tournaments t
    order by t.archived_at desc nulls first, t.event_date desc nulls last, t.created_at desc, t.id;
end;
$$;

revoke all on function private.tournament_archive_guard(), private.tournament_refuse_archived() from public, anon, authenticated;
revoke all on function public.admin_delete_tournament(uuid, integer), public.admin_archive_tournament(uuid, integer, boolean),
  public.admin_tournament_list() from public, anon, authenticated;
grant execute on function public.admin_delete_tournament(uuid, integer), public.admin_archive_tournament(uuid, integer, boolean),
  public.admin_tournament_list() to authenticated;

commit;
