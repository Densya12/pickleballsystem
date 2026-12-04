-- T7 (D46, PD-9, QA-02): platform admins see each court scorer's email on the desk.
-- A court scorer still sees only their own assignment, without an email.
-- Redefines the T4 version (20261208120000) with the same signature and return
-- type; the access checks stay in private.tournament_desk_state_t3.

create or replace function public.tournament_desk_state(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s jsonb;
  ko jsonb;
  admin boolean;
  assignments jsonb;
begin
  -- Raises tournament_forbidden for anyone who isn't a platform admin or a scorer of this event.
  s := private.tournament_desk_state_t3(p_id);
  admin := (s->>'admin')::boolean;

  -- Knockout fixtures: unchanged from T4.
  select coalesce(jsonb_agg(
           to_jsonb(f) || jsonb_build_object(
             'name_a', a.name,
             'name_b', b.name,
             'pool_number', null,
             'ineligible', case when admin then private.tournament_ineligible(f.id) else null end)
           order by f.round_number, f.id), '[]')
    into ko
    from public.tournament_fixtures f
    join public.tournament_teams a on a.id = f.team_a
    join public.tournament_teams b on b.id = f.team_b
   where f.tournament_id = p_id
     and f.stage <> 'pool'
     and (admin or exists (
       select 1 from public.tournament_scorers x
        where x.tournament_id = p_id
          and x.court_number = f.court_number
          and x.user_id = auth.uid()));

  -- New: emails only for platform admins (checked again here, not only through the T3 flag).
  if admin and private.is_platform_admin() then
    select coalesce(jsonb_agg(
             jsonb_build_object('court', sc.court_number, 'user', sc.user_id, 'email', u.email)
             order by sc.court_number), '[]')
      into assignments
      from public.tournament_scorers sc
      left join auth.users u on u.id = sc.user_id
     where sc.tournament_id = p_id;
  else
    assignments := s->'assignments';
  end if;

  return s || jsonb_build_object(
    'fixtures', (s->'fixtures') || ko,
    'assignments', assignments,
    'advancement_confirmed', (select bracket_slots is not null from public.tournaments where id = p_id));
end
$$;

-- Grants unchanged (same as 20261208120000): signed-in users only; the function checks the role.
revoke all on function public.tournament_desk_state(uuid) from public, anon, authenticated;
grant execute on function public.tournament_desk_state(uuid) to authenticated;
