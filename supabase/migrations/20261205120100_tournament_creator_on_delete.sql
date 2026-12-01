-- D44 / T1: keep drafts when the account that created them is deleted.
alter table public.tournaments
  alter column created_by drop not null,
  drop constraint tournaments_created_by_fkey,
  add constraint tournaments_created_by_fkey
    foreign key (created_by) references auth.users (id) on delete set null;
