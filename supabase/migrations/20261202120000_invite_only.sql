-- Phase 8: invite-only organizers during the pilot (spec D31).
--
-- Signing in stays open. Creating a NEW club requires the signed-in user's
-- email to be on private.organizer_allowlist, which the owner of Pilaball
-- edits in the Supabase SQL editor (docs/ops/invite-only.md). Joining an
-- existing club through a valid club invite link does not need the allowlist
-- (accept_invite is unchanged: the club's owner vouches for them). Players
-- (anonymous, via QR) are not affected.
--
-- Everyone who is already staff of any club is added to the allowlist here,
-- from the database (no emails in code).
--
-- Backward compatible: create_club keeps its signature, grants, SECURITY
-- DEFINER and search_path = ''. The deployed app's /club/new form gets the
-- 'not_invited' error for a user who isn't on the list (its generic error
-- message); the new app shows the invite-only screen instead of the form.

-- ===========================================================================
-- 1. THE ALLOWLIST (private: no grants to anon or authenticated)
-- ===========================================================================

create table if not exists private.organizer_allowlist (
  email    text primary key,
  note     text,
  added_at timestamptz not null default now(),
  constraint organizer_allowlist_email_normalized check (email = lower(btrim(email)) and email <> '')
);

-- Accept "  Person@Example.com " from the SQL editor: store it trimmed and lower-case.
create or replace function private.organizer_allowlist_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end;
$$;

drop trigger if exists organizer_allowlist_normalize on private.organizer_allowlist;
create trigger organizer_allowlist_normalize
  before insert or update on private.organizer_allowlist
  for each row execute function private.organizer_allowlist_normalize();

alter table private.organizer_allowlist enable row level security;
revoke all on private.organizer_allowlist from public, anon, authenticated;
revoke execute on function private.organizer_allowlist_normalize() from public, anon, authenticated;

-- Seed: everyone who is already staff of a club keeps full access (their
-- emails come from the database). A function so the seed can be tested; it is
-- safe to run again. Returns how many emails were added.
create or replace function private.seed_organizer_allowlist()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_added integer;
begin
  insert into private.organizer_allowlist (email, note)
  select distinct lower(btrim(u.email)), 'existing staff'
  from public.club_staff s
  join auth.users u on u.id = s.user_id
  where u.email is not null and btrim(u.email) <> ''
  on conflict (email) do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

revoke execute on function private.seed_organizer_allowlist() from public, anon, authenticated;

select private.seed_organizer_allowlist();

-- ===========================================================================
-- 2. CHECKS
-- ===========================================================================

-- The caller's email is on the list. Anonymous callers and callers without an
-- email (in the token) are not.
create or replace function private.is_allowlisted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is false
     and nullif(btrim(auth.jwt() ->> 'email'), '') is not null
     and exists (
       select 1 from private.organizer_allowlist a
       where a.email = lower(btrim(auth.jwt() ->> 'email'))
     );
$$;

revoke execute on function private.is_allowlisted() from public, anon, authenticated;

-- For the UI (/club/new): may the caller create a club? An organizer account
-- (signed in, not anonymous) whose email is on the list.
create or replace function public.can_create_club()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and private.is_allowlisted();
$$;

revoke execute on function public.can_create_club() from public, anon, authenticated;
grant execute on function public.can_create_club() to authenticated;

-- ===========================================================================
-- 3. CREATE A CLUB: allowlisted organizers only (same signature and grants)
-- ===========================================================================

create or replace function public.create_club(p_name text, p_city text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_club_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Players will use Supabase anonymous sign-in (Phase 4), which also gets the
  -- authenticated role. Only real organizer accounts may become staff.
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_organizer_account' using errcode = '42501';
  end if;

  -- D31: during the pilot, only people on the allowlist create clubs.
  if not private.is_allowlisted() then
    raise exception 'not_invited' using errcode = 'P0001';
  end if;

  insert into public.clubs (name, city, created_by)
  values (p_name, p_city, v_uid)
  returning id into v_club_id;

  insert into public.club_staff (club_id, user_id, role)
  values (v_club_id, v_uid, 'owner');

  return v_club_id;
end;
$$;

revoke execute on function public.create_club(text, text) from public, anon;
grant execute on function public.create_club(text, text) to authenticated;
