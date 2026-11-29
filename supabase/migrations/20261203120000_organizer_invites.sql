-- Phase 8.1: organizer invite links and the admin page (spec D32).
--
-- The owner of Pilaball no longer needs the SQL editor to add an organizer
-- (D31): an admin makes a link in /admin, sends it, and whoever opens it and
-- signs in is added to private.organizer_allowlist and can create a club.
--
-- Admins are emails in private.platform_admins (empty after this migration;
-- the owner adds himself once in the SQL editor, docs/ops/invite-only.md).
-- Who did what is kept on the invite rows (created_by, used_by, used_email,
-- used_at, revoked_by, revoked_at): public.events is per session, so it
-- doesn't fit platform-level actions.
--
-- New tables and functions only: no existing function, grant or policy
-- changes. The tables are private (RLS on, no grants); everything goes
-- through SECURITY DEFINER functions with search_path = ''.

-- ===========================================================================
-- 1. TABLES
-- ===========================================================================

create table if not exists private.platform_admins (
  email    text primary key,
  added_at timestamptz not null default now(),
  constraint platform_admins_email_normalized check (email = lower(btrim(email)) and email <> '')
);

-- Stored trimmed and lower-case, like the allowlist (same trigger function).
drop trigger if exists platform_admins_normalize on private.platform_admins;
create trigger platform_admins_normalize
  before insert or update on private.platform_admins
  for each row execute function private.organizer_allowlist_normalize();

create table if not exists private.organizer_invites (
  id         uuid primary key default gen_random_uuid(),
  -- 32 random bytes, base64url without padding (43 chars), like club invites.
  token      text not null unique
             default translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_'),
  note       text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by    uuid references auth.users (id) on delete set null,
  used_email text,
  used_at    timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  constraint organizer_invites_note_length check (note is null or char_length(note) between 1 and 60)
);

create index if not exists organizer_invites_created_at_idx on private.organizer_invites (created_at desc);

alter table private.platform_admins enable row level security;
alter table private.organizer_invites enable row level security;
revoke all on private.platform_admins, private.organizer_invites from public, anon, authenticated;

-- ===========================================================================
-- 2. CHECKS
-- ===========================================================================

-- The caller's email (from the token) is an admin's. Anonymous: never.
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is false
     and nullif(btrim(auth.jwt() ->> 'email'), '') is not null
     and exists (
       select 1 from private.platform_admins a
       where a.email = lower(btrim(auth.jwt() ->> 'email'))
     );
$$;

create or replace function private.assert_platform_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_platform_admin() then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
end;
$$;

-- A note: trimmed, blank = none, at most 60 characters.
create or replace function private.clean_note(p_note text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(p_note), '');
begin
  if v_note is not null and char_length(v_note) > 60 then
    raise exception 'invalid_note' using errcode = 'P0001';
  end if;
  return v_note;
end;
$$;

revoke execute on function
  private.is_platform_admin(),
  private.assert_platform_admin(),
  private.clean_note(text)
from public, anon, authenticated;

-- For the UI: show "Admin" in Settings and open /admin.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and private.is_platform_admin();
$$;

-- ===========================================================================
-- 3. ADMIN: invite links
-- ===========================================================================

create or replace function public.admin_create_organizer_invite(p_note text default null)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  return query
  insert into private.organizer_invites (note, created_by)
  values (private.clean_note(p_note), auth.uid())
  returning organizer_invites.token, organizer_invites.expires_at;
end;
$$;

-- Newest first. The token is returned so the admin can copy an unused link again.
create or replace function public.admin_list_organizer_invites()
returns table (
  id uuid,
  token text,
  note text,
  created_at timestamptz,
  expires_at timestamptz,
  status text,
  used_email text,
  used_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  return query
  select i.id, i.token, i.note, i.created_at, i.expires_at,
         case
           when i.revoked_at is not null then 'revoked'
           when i.used_at is not null then 'used'
           when i.expires_at <= now() then 'expired'
           else 'unused'
         end,
         i.used_email, i.used_at, i.revoked_at
  from private.organizer_invites i
  order by i.created_at desc, i.id;
end;
$$;

-- Revoke an unused link. Revoking twice is fine; a used link can't be revoked.
create or replace function public.admin_revoke_organizer_invite(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite private.organizer_invites%rowtype;
begin
  perform private.assert_platform_admin();
  select * into v_invite from private.organizer_invites i where i.id = p_id for update;
  if not found then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if v_invite.revoked_at is not null then
    return;
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used' using errcode = 'P0001';
  end if;
  update private.organizer_invites set revoked_at = now(), revoked_by = auth.uid() where id = p_id;
end;
$$;

-- ===========================================================================
-- 4. ADMIN: the allowlist
-- ===========================================================================

create or replace function public.admin_list_allowlist()
returns table (email text, note text, added_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  return query
  select a.email, a.note, a.added_at from private.organizer_allowlist a order by a.added_at desc, a.email;
end;
$$;

-- Adds an email (trimmed, lower-case). Returns false when it was already there.
create or replace function public.admin_add_to_allowlist(p_email text, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_note text;
  v_added integer;
begin
  perform private.assert_platform_admin();
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  v_note := private.clean_note(p_note);
  insert into private.organizer_allowlist (email, note) values (v_email, v_note) on conflict (email) do nothing;
  get diagnostics v_added = row_count;
  return v_added > 0;
end;
$$;

-- Removes an email. Their existing clubs are not touched (they only can't
-- create new ones). Returns false when it wasn't on the list.
create or replace function public.admin_remove_from_allowlist(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed integer;
begin
  perform private.assert_platform_admin();
  delete from private.organizer_allowlist a where a.email = lower(btrim(coalesce(p_email, '')));
  get diagnostics v_removed = row_count;
  return v_removed > 0;
end;
$$;

-- ===========================================================================
-- 5. OPENING A LINK (/start/<token>)
-- ===========================================================================

-- The caller is an organizer account with an email (not an anonymous player).
create or replace function private.assert_organizer_with_email()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) or v_email = '' then
    raise exception 'not_organizer_account' using errcode = '42501';
  end if;
  return v_email;
end;
$$;

revoke execute on function private.assert_organizer_with_email() from public, anon, authenticated;

-- Status only (never who used it): valid, used, expired, revoked, invalid,
-- already_allowed (the caller can already create a club).
create or replace function public.organizer_invite_preview(p_token text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_invite private.organizer_invites%rowtype;
begin
  perform private.assert_organizer_with_email();
  select * into v_invite from private.organizer_invites i where i.token = p_token;
  if not found then
    return 'invalid';
  end if;
  if private.is_allowlisted() then
    return 'already_allowed';
  end if;
  return case
    when v_invite.revoked_at is not null then 'revoked'
    when v_invite.used_at is not null then 'used'
    when v_invite.expires_at <= now() then 'expired'
    else 'valid'
  end;
end;
$$;

-- Adds the caller's email to the allowlist (note from the invite) and uses
-- up the invite. Already allowlisted: returns 'already_allowed' and leaves
-- the invite unused. Single use.
create or replace function public.accept_organizer_invite(p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := private.assert_organizer_with_email();
  v_invite private.organizer_invites%rowtype;
begin
  select * into v_invite from private.organizer_invites i where i.token = p_token for update;
  if not found then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if private.is_allowlisted() then
    return 'already_allowed';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_revoked' using errcode = 'P0001';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used' using errcode = 'P0001';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;

  insert into private.organizer_allowlist (email, note) values (v_email, v_invite.note) on conflict (email) do nothing;
  update private.organizer_invites
  set used_by = auth.uid(), used_email = v_email, used_at = now()
  where id = v_invite.id;
  return 'added';
end;
$$;

-- ===========================================================================
-- 6. PRIVILEGES: signed-in users only (each function checks the rest)
-- ===========================================================================

revoke execute on function
  public.is_platform_admin(),
  public.admin_create_organizer_invite(text),
  public.admin_list_organizer_invites(),
  public.admin_revoke_organizer_invite(uuid),
  public.admin_list_allowlist(),
  public.admin_add_to_allowlist(text, text),
  public.admin_remove_from_allowlist(text),
  public.organizer_invite_preview(text),
  public.accept_organizer_invite(text)
from public, anon, authenticated;

grant execute on function
  public.is_platform_admin(),
  public.admin_create_organizer_invite(text),
  public.admin_list_organizer_invites(),
  public.admin_revoke_organizer_invite(uuid),
  public.admin_list_allowlist(),
  public.admin_add_to_allowlist(text, text),
  public.admin_remove_from_allowlist(text),
  public.organizer_invite_preview(text),
  public.accept_organizer_invite(text)
to authenticated;
