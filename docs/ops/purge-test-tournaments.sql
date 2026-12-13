-- Purge test tournaments: a one-off that Kenji runs by hand in the Supabase SQL Editor.
--
-- It deletes, for good, the tournaments whose ids you list in step ① below, with every row they own:
-- teams, pools, pool teams, matches (fixtures), bracket nodes, exceptions (withdrawals and the like),
-- director orders, advancement actions, scorers, score actions, court reservations and the public board.
-- It's for test events only. Real events are archived from the app (Setup › Archive), never deleted.
-- The app can delete only drafts; this script also removes drawn and archived test events.
--
-- How to run it: docs/RUNBOOK.md, section l. In short: back up first, paste your ids into ①, run it as it is
-- (a dry run that changes nothing), read the report, then change the one marked word in ⑧ to commit and run it again.
--
-- What it does:
--   ①–② set-up: the id list and two read-only helpers, kept in session-only temp tables and functions.
--      Nothing in the database changes here.
--   ③ the plan: reads, for each id, the name, status, archived_at and the rows it would remove, table by table.
--      It stops if an id doesn't exist, the example id is still there, or a table it doesn't know points at a
--      tournament table (then this script is out of date: don't run it, ask for an update).
--   ④–⑦ one transaction: it checks the plan still holds, takes a fingerprint of every other row in the public and
--      private schemas, reopens archived events, deletes in a safe order, then checks that every listed event is
--      gone and that nothing else changed. Any failure stops with an error and nothing is deleted.
--   ⑧ the switch: rollback (the default, a dry run) or commit (delete for real).
--   ⑨ the report: one row per id. It reads the database as it is now, so it's right after a dry run and after a
--      commit.
--
-- The Supabase SQL Editor shows only the last result. That's the report in ⑨. The RAISE NOTICE lines are extra,
-- for psql. If the editor shows an error instead, run `rollback;` on its own before anything else, then fix what
-- the error says.

-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- ① THE LIST: one tournament id per line, nothing else. Copy each id from the event's address in the app
--    (…/admin/tournaments/<id>/…). No names, no patterns, no "all": only these ids are ever touched.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
drop table if exists pg_temp.purge_ids;
create temp table purge_ids (id uuid primary key);
insert into purge_ids (id) values
  ('00000000-0000-0000-0000-000000000000')   -- <test event name>: replace this example line with real ids
  -- ,('00000000-0000-0000-0000-000000000000')   -- <another test event>
;

-- ② Helpers (session-only; they read, never write).
-- The rows each listed event owns, table by table: directly (tournament_id), or through its teams and fixtures.
create or replace function pg_temp.purge_counts()
returns table (
  id uuid, name text, status text, archived_at timestamptz,
  teams bigint, pools bigint, pool_teams bigint, fixtures bigint, bracket_nodes bigint, exceptions bigint,
  director_orders bigint, advancement_actions bigint, scorers bigint, score_actions bigint, reservations bigint,
  publications bigint)
language sql stable as $$
  select i.id, t.name, t.status, t.archived_at,
    (select count(*) from public.tournament_teams x where x.tournament_id = i.id),
    (select count(*) from public.tournament_pools x where x.tournament_id = i.id),
    (select count(*) from public.tournament_pool_teams x where x.tournament_id = i.id),
    (select count(*) from public.tournament_fixtures x where x.tournament_id = i.id),
    (select count(*) from public.tournament_bracket_nodes x where x.tournament_id = i.id),
    (select count(*) from public.tournament_exceptions x where x.tournament_id = i.id),
    (select count(*) from public.tournament_director_orders x where x.tournament_id = i.id),
    (select count(*) from public.tournament_advancement_actions x where x.tournament_id = i.id),
    (select count(*) from public.tournament_scorers x where x.tournament_id = i.id),
    (select count(*) from public.tournament_score_actions x
      where x.fixture_id in (select f.id from public.tournament_fixtures f where f.tournament_id = i.id)),
    (select count(*) from public.tournament_team_reservations x
      where x.team_id in (select m.id from public.tournament_teams m where m.tournament_id = i.id)
         or x.fixture_id in (select f.id from public.tournament_fixtures f where f.tournament_id = i.id)),
    (select count(*) from public.tournament_publications x where x.tournament_id = i.id)
  from pg_temp.purge_ids i left join public.tournaments t on t.id = i.id
$$;

-- A fingerprint (row count + hash of every row) of each table in the public and private schemas, leaving out the
-- rows of the listed events. Taken before and after the deletes: if anything else changed, the two differ.
create or replace function pg_temp.purge_fingerprint()
returns table (tbl text, n bigint, hash text)
language plpgsql stable as $$
declare
  r record;
  v_ids uuid[] := array(select p.id from pg_temp.purge_ids p);
  v_where text;
begin
  for r in
    select s.nspname as sch, c.relname as rel, format('%I.%I', s.nspname, c.relname) as name
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname in ('public', 'private') and c.relkind = 'r'
    order by 3
  loop
    v_where := case
      when r.name = 'public.tournaments' then 'x.id <> all($1)'
      when r.name = 'public.tournament_score_actions' then
        'x.fixture_id not in (select f.id from public.tournament_fixtures f where f.tournament_id = any($1))'
      when r.name = 'public.tournament_team_reservations' then
        'x.team_id not in (select m.id from public.tournament_teams m where m.tournament_id = any($1))
         and x.fixture_id not in (select f.id from public.tournament_fixtures f where f.tournament_id = any($1))'
      when exists (select 1 from information_schema.columns k
                   where k.table_schema = r.sch and k.table_name = r.rel and k.column_name = 'tournament_id')
        then 'x.tournament_id <> all($1)'
      else 'true'
    end;
    return query execute format(
      'select %L::text, count(*), md5(coalesce(string_agg(md5(x::text), %L order by md5(x::text)), %L)) from %s x where %s',
      r.name, '', '', r.name, v_where) using v_ids;
  end loop;
end $$;

-- ③ The plan: what would be removed, read before anything changes.
drop table if exists pg_temp.purge_plan;
create temp table purge_plan as select * from pg_temp.purge_counts();

do $$
declare
  r record;
  v_known regclass[] := array[
    'public.tournaments', 'public.tournament_teams', 'public.tournament_pools', 'public.tournament_pool_teams',
    'public.tournament_fixtures', 'public.tournament_bracket_nodes', 'public.tournament_exceptions',
    'public.tournament_director_orders', 'public.tournament_advancement_actions', 'public.tournament_scorers',
    'public.tournament_score_actions', 'public.tournament_team_reservations', 'public.tournament_publications'];
  v_unknown text;
begin
  if not exists (select 1 from pg_temp.purge_ids) then
    raise exception 'purge: the list in step 1 is empty';
  end if;
  if exists (select 1 from pg_temp.purge_ids where id = '00000000-0000-0000-0000-000000000000') then
    raise exception 'purge: replace the example id 00000000-… in step 1 with the ids of the test events';
  end if;
  for r in select * from pg_temp.purge_plan order by name loop
    if r.name is null then
      raise exception 'purge: no tournament has the id % (a typo, or already deleted?)', r.id;
    end if;
    raise notice 'plan: "%" % (%, archived %): teams %, pools %, pool teams %, fixtures %, bracket nodes %, exceptions %, director orders %, advancement actions %, scorers %, score actions %, reservations %, publications %',
      r.name, r.id, r.status, coalesce(r.archived_at::text, 'no'), r.teams, r.pools, r.pool_teams, r.fixtures,
      r.bracket_nodes, r.exceptions, r.director_orders, r.advancement_actions, r.scorers, r.score_actions,
      r.reservations, r.publications;
  end loop;
  -- A table this script doesn't know that points at one of the tournament tables, or has a tournament_id column,
  -- means a newer migration added one: stop rather than guess how to delete its rows.
  select string_agg(distinct t, ', ') into v_unknown from (
    select c.conrelid::regclass::text as t from pg_constraint c
    where c.contype = 'f' and c.confrelid = any(v_known) and c.conrelid <> all(v_known)
    union
    select format('%I.%I', k.table_schema, k.table_name) from information_schema.columns k
    where k.column_name = 'tournament_id' and k.table_schema not in ('pg_catalog', 'information_schema')
      and format('%I.%I', k.table_schema, k.table_name)::regclass <> all(v_known)
  ) u;
  if v_unknown is not null then
    raise exception 'purge: this script is out of date: % also refers to tournaments. Do not run it; ask for an update.', v_unknown;
  end if;
end $$;

commit;   -- ends the set-up above. It made only session-only temp tables: nothing in the database changed.
          -- (The editor may show "WARNING: there is no transaction in progress" for this line. That's expected.)

-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- ④–⑦ ONE TRANSACTION. Repeatable read: everything below sees one consistent view of the database.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
begin isolation level repeatable read;

-- ④ The plan still holds (nobody changed these events since ③), and a fingerprint of every other row.
do $$
begin
  if exists (select * from pg_temp.purge_counts() except select * from pg_temp.purge_plan)
     or exists (select * from pg_temp.purge_plan except select * from pg_temp.purge_counts()) then
    raise exception 'purge: a listed event changed since the plan was read. Nothing was deleted; run the script again.';
  end if;
end $$;
drop table if exists pg_temp.purge_before;
create temp table purge_before on commit drop as select * from pg_temp.purge_fingerprint();

-- ⑤ Reopen the archived ones. The v22-4 archive guard refuses every change to an archived event, its delete
-- included, so an archived event can't be deleted as it is. The one change the guard allows is clearing
-- archived_at (and archived_by) with nothing else touched: the app's own Restore (Setup › Restore). That's safe
-- here because it happens inside this transaction. Nobody else ever sees the event reopened: they see it archived
-- until the commit, then not at all. If anything below fails, or this is a dry run, the reopening rolls back with
-- everything else. The guard itself isn't switched off or changed, and it keeps protecting every other event.
update public.tournaments set archived_at = null, archived_by = null
where id in (select id from pg_temp.purge_ids) and archived_at is not null;

-- ⑥ Delete, children first, so no foreign key or cascade decides anything on its own.
--    The public board goes first: the board's refresh triggers then have nothing left to rebuild for these events.
delete from public.tournament_publications where tournament_id in (select id from pg_temp.purge_ids);
--    Rows that hang off fixtures or teams.
delete from public.tournament_score_actions
where fixture_id in (select f.id from public.tournament_fixtures f where f.tournament_id in (select id from pg_temp.purge_ids));
delete from public.tournament_team_reservations
where team_id in (select m.id from public.tournament_teams m where m.tournament_id in (select id from pg_temp.purge_ids))
   or fixture_id in (select f.id from public.tournament_fixtures f where f.tournament_id in (select id from pg_temp.purge_ids));
delete from public.tournament_advancement_actions where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_exceptions where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_director_orders where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_bracket_nodes where tournament_id in (select id from pg_temp.purge_ids);
--    Then the matches, the pools, the scorers and the teams, then the events themselves.
delete from public.tournament_fixtures where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_pool_teams where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_pools where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_scorers where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournament_teams where tournament_id in (select id from pg_temp.purge_ids);
delete from public.tournaments where id in (select id from pg_temp.purge_ids);

-- Run the board's deferred refresh triggers now instead of at commit, so the check below sees everything they do.
set constraints all immediate;

-- ⑦ The check: every listed event is gone, with all its rows, and every other row is exactly as it was.
do $$
declare v_left bigint; v_changed text;
begin
  select coalesce(sum(teams + pools + pool_teams + fixtures + bracket_nodes + exceptions + director_orders
    + advancement_actions + scorers + score_actions + reservations + publications), 0) + count(name)
  into v_left from pg_temp.purge_counts();
  if v_left <> 0 then
    raise exception 'purge check failed: % rows of the listed events are still there. Nothing was deleted.', v_left;
  end if;
  select string_agg(coalesce(b.tbl, a.tbl), ', ') into v_changed
  from purge_before b full join pg_temp.purge_fingerprint() a on a.tbl = b.tbl
  where a.tbl is null or b.tbl is null or a.n <> b.n or a.hash <> b.hash;
  if v_changed is not null then
    raise exception 'purge check failed: other rows changed in %. Nothing was deleted.', v_changed;
  end if;
  raise notice 'check passed: every listed event is gone and nothing else changed';
end $$;

-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- ⑧ THE SWITCH ▶▶▶  rollback = DRY RUN (the default, nothing is deleted).
--                  To delete for real, change the next line to:   commit;
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
rollback;

-- ⑨ The report, one row per id (the last result, the one the SQL Editor shows). The counts are the plan from ③.
select
  case when exists (select 1 from public.tournaments t where t.id = p.id)
    then 'DRY RUN: checks passed, nothing deleted. A commit would remove the rows counted here.'
    else 'DELETED: checks passed and committed.'
  end as result,
  p.name, p.id, p.status, p.archived_at,
  p.teams, p.pools, p.pool_teams, p.fixtures, p.bracket_nodes, p.exceptions, p.director_orders,
  p.advancement_actions, p.scorers, p.score_actions, p.reservations, p.publications
from pg_temp.purge_plan p
order by p.name;
