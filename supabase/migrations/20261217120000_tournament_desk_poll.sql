-- Batch C (P1, scale rehearsal P2-3): poll the desk without downloading what the client already has.
--
-- tournament_desk_state (unchanged) returns everything, about 320 KB for an admin on a 63-match event,
-- and the desk polled it every 2 s. tournament_desk_poll returns the same state, but split into parts,
-- each with a fingerprint (the first 16 hex digits of the md5 of its JSON, like an HTTP ETag). The client
-- sends back the fingerprints it holds and gets only what differs:
--   {"kind":"unchanged","all":…}  when nothing changed (about 100 bytes);
--   {"kind":"changes",…}          with only the changed parts and only the changed fixtures.
-- The fingerprint is of the answer itself, not a trigger-bumped counter, because part of the answer
-- depends on the clock (a team rests until finished_at + rest; private.tournament_ineligible): when rest
-- ends the fixture's JSON changes, so its fingerprint does too, with no row changing.
-- The score log (audit, about 240 KB) comes only when p_audit is true: Setup › Score log and a match's
-- history ask for it while they are open.
-- Security: invoker. It reads through public.tournament_desk_state, so the same checks apply and each
-- caller sees exactly what that function shows them (platform admin: everything; scorer: their court).

create function public.tournament_desk_poll(p_id uuid, p_known jsonb default '{}'::jsonb, p_audit boolean default false)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  s jsonb;
  meta jsonb;
  known jsonb := coalesce(p_known, '{}'::jsonb);
  known_fixtures jsonb := coalesce(p_known->'fixtures', '{}'::jsonb);
  h_meta text;
  h_teams text;
  h_audit text;
  h_order text;
  h_all text;
  fixture_hashes jsonb;
  ids jsonb;
  changed jsonb;
  changed_hashes jsonb;
  result jsonb;
begin
  -- Raises tournament_forbidden / tournament_not_drawn exactly as before.
  s := public.tournament_desk_state(p_id);
  meta := s - 'audit' - 'teams' - 'fixtures';

  h_meta := left(md5(meta::text), 16);
  h_teams := left(md5((s->'teams')::text), 16);
  h_audit := case when p_audit then left(md5((s->'audit')::text), 16) end;

  select coalesce(jsonb_object_agg(x->>'id', left(md5(x::text), 16)), '{}'::jsonb),
         coalesce(jsonb_agg(x->>'id' order by n), '[]'::jsonb)
    into fixture_hashes, ids
    from jsonb_array_elements(s->'fixtures') with ordinality e(x, n);
  h_order := left(md5(ids::text), 16);
  h_all := left(md5(concat_ws('|', h_meta, h_teams, coalesce(h_audit, '-'), h_order, fixture_hashes::text)), 16);

  if known->>'all' = h_all then
    return jsonb_build_object('kind', 'unchanged', 'all', h_all);
  end if;

  select coalesce(jsonb_agg(x order by n), '[]'::jsonb),
         coalesce(jsonb_object_agg(x->>'id', fixture_hashes->>(x->>'id')), '{}'::jsonb)
    into changed, changed_hashes
    from jsonb_array_elements(s->'fixtures') with ordinality e(x, n)
   where known_fixtures->>(x->>'id') is distinct from fixture_hashes->>(x->>'id');

  result := jsonb_build_object(
    'kind', 'changes',
    'all', h_all,
    'hashes', jsonb_build_object('meta', h_meta, 'teams', h_teams, 'audit', h_audit, 'order', h_order, 'fixtures', changed_hashes),
    'fixtures', changed);
  if known->>'meta' is distinct from h_meta then result := result || jsonb_build_object('meta', meta); end if;
  if known->>'teams' is distinct from h_teams then result := result || jsonb_build_object('teams', s->'teams'); end if;
  if p_audit and known->>'audit' is distinct from h_audit then result := result || jsonb_build_object('audit', s->'audit'); end if;
  if known->>'order' is distinct from h_order then result := result || jsonb_build_object('ids', ids); end if;
  return result;
end
$$;

revoke all on function public.tournament_desk_poll(uuid, jsonb, boolean) from public, anon;
grant execute on function public.tournament_desk_poll(uuid, jsonb, boolean) to authenticated;
