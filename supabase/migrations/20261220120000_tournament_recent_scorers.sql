-- D44, TUX-09 / PD-F. Only the platform admin can see recent scorer candidates.
begin;

create function public.admin_recent_tournament_scorers(p_search text default '')
returns table (name text, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  query text := pg_catalog.lower(pg_catalog.left(pg_catalog.btrim(coalesce(p_search, '')), 120));
begin
  perform private.assert_platform_admin();

  return query
  select candidate.display_name, u.email::text
  from auth.users u
  cross join lateral (
    select coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), '')
    ) as display_name
  ) candidate
  where u.last_sign_in_at >= pg_catalog.now() - interval '14 days'
    and not coalesce(u.is_anonymous, false)
    and nullif(pg_catalog.btrim(u.email), '') is not null
    and (query = ''
      or pg_catalog.strpos(pg_catalog.lower(u.email), query) > 0
      or pg_catalog.strpos(pg_catalog.lower(candidate.display_name), query) > 0)
  order by u.last_sign_in_at desc, u.email, u.id
  limit 50;
end;
$$;

revoke all on function public.admin_recent_tournament_scorers(text) from public, anon, authenticated;
grant execute on function public.admin_recent_tournament_scorers(text) to authenticated;

commit;
