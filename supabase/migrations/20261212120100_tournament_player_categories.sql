-- T8 extra (draft D47), DATA MODEL ONLY: player categories and an optional team composition rule.
-- Shipped with batch 1 so the tables change once; the screens, the upload column and the warning
-- come in a later build step (batch 5). Nothing reads these columns until then.
--   tournaments.player_categories  ["Intermediate","Beginner"]        organizer-defined, 0–8 labels; [] = none
--   tournaments.team_composition   {"Intermediate":3,"Beginner":3}    optional; warns, never blocks
--   tournament_teams.player_categories  one label (or null) per player, same order as players; null = not set
begin;

create function private.t8_valid_categories(p jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(p)='array' and jsonb_array_length(p)<=8
  and not exists(select 1 from jsonb_array_elements(p)x where jsonb_typeof(x)<>'string' or x#>>'{}'<>btrim(x#>>'{}') or char_length(x#>>'{}') not between 1 and 40)
  and (select count(distinct lower(x)) from jsonb_array_elements_text(p)x)=jsonb_array_length(p),false);
$$;

-- Every label in the rule is a category of the event; each count 1–64.
create function private.t8_valid_composition(p jsonb,p_categories jsonb) returns boolean language sql immutable set search_path='' as $$
 select p is null or coalesce(jsonb_typeof(p)='object' and exists(select 1 from jsonb_object_keys(p))
  and not exists(select 1 from jsonb_each(p)e where not p_categories ? e.key or jsonb_typeof(e.value)<>'number' or (e.value#>>'{}') !~ '^\d{1,2}$' or (e.value#>>'{}')::integer not between 1 and 64),false);
$$;

alter table public.tournaments
 add column player_categories jsonb not null default '[]' check (private.t8_valid_categories(player_categories)),
 add column team_composition jsonb,
 add constraint tournaments_team_composition_check check (private.t8_valid_composition(team_composition,player_categories));

-- Parallel to players (text[] since T1), so no existing roster, draw or public projection changes shape.
-- Whether each label is one of the event's categories is checked by the roster RPCs (batch 5), like names are today.
alter table public.tournament_teams
 add column player_categories text[] check (player_categories is null or (array_ndims(player_categories)=1 and cardinality(player_categories)=cardinality(players)));

revoke all on function private.t8_valid_categories(jsonb),private.t8_valid_composition(jsonb,jsonb) from public,anon,authenticated;
commit;
