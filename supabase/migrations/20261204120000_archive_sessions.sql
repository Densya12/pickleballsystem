-- Phase 13: archive past sessions (spec D35).
--
-- Organizers clean up Home by archiving ended sessions, and can restore them.
-- Archiving only hides a session from Home's Past list: the session, its
-- games, standings, payments and CSV are unchanged, and players' links keep
-- working. Only ended sessions can be archived (never draft or live). Any
-- staff of the club can archive and restore.
--
-- New: two nullable columns (existing sessions start unarchived), a check
-- that only ended sessions are archived, and two RPCs.
--
-- Changed, because it is strictly needed: clients read sessions through
-- column grants (display_token is never granted), so the two new columns get
-- a select grant like every other column. No existing function, policy or
-- other grant changes. The existing sessions_before_write trigger allows the
-- update (the status doesn't change).

-- ===========================================================================
-- 1. COLUMNS
-- ===========================================================================

alter table public.sessions
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users (id) on delete set null;

-- Only ended sessions are archived; who archived it is only set while archived
-- (it can become null later if that account is deleted).
alter table public.sessions drop constraint if exists sessions_archived_only_ended;
alter table public.sessions add constraint sessions_archived_only_ended check (
  (archived_at is null and archived_by is null)
  or (archived_at is not null and status = 'ended')
);

-- Home lists a club's archived sessions (and counts them).
create index if not exists sessions_club_archived_idx on public.sessions (club_id, archived_at)
  where archived_at is not null;

grant select (archived_at, archived_by) on public.sessions to authenticated;

-- ===========================================================================
-- 2. ARCHIVE / RESTORE (staff of the session's club, organizer accounts)
-- ===========================================================================

-- Archive an ended session. Archiving again keeps the first time and person.
-- Draft or live: 'session_not_ended'. Other clubs' and unknown sessions:
-- 'session_not_found' (same error, so ids can't be probed).
create or replace function public.archive_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.assert_organizer_account();
  v_session public.sessions%rowtype;
begin
  v_session := private.lock_staff_session(p_session_id);
  if v_session.status <> 'ended' then
    raise exception 'session_not_ended' using errcode = 'P0001';
  end if;
  if v_session.archived_at is not null then
    return;
  end if;
  update public.sessions set archived_at = now(), archived_by = v_uid where id = p_session_id;
end;
$$;

-- Restore an archived session to Home's Past list. Restoring a session that
-- isn't archived does nothing.
create or replace function public.unarchive_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
begin
  perform private.assert_organizer_account();
  v_session := private.lock_staff_session(p_session_id);
  if v_session.archived_at is null then
    return;
  end if;
  update public.sessions set archived_at = null, archived_by = null where id = p_session_id;
end;
$$;

-- ===========================================================================
-- 3. PRIVILEGES: signed-in users only (each function checks the rest)
-- ===========================================================================

revoke execute on function
  public.archive_session(uuid),
  public.unarchive_session(uuid)
from public, anon, authenticated;

grant execute on function
  public.archive_session(uuid),
  public.unarchive_session(uuid)
to authenticated;
