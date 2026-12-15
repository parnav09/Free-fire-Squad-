create table if not exists public.player_pet_selections (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  team_member_id uuid not null references public.team_members(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pet_id text not null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_pet_selections_one_per_member unique(team_member_id)
);

alter table public.player_pet_selections enable row level security;
grant select,insert,update,delete on public.player_pet_selections to authenticated;

drop policy if exists pps_select_team on public.player_pet_selections;
create policy pps_select_team on public.player_pet_selections for select to authenticated
  using (is_team_member(team_id));

drop policy if exists pps_insert_owner_or_self on public.player_pet_selections;
create policy pps_insert_owner_or_self on public.player_pet_selections for insert to authenticated
  with check (is_team_owner(team_id) or (user_id = (select auth.uid()) and is_team_member(team_id)));

drop policy if exists pps_update_owner_or_self on public.player_pet_selections;
create policy pps_update_owner_or_self on public.player_pet_selections for update to authenticated
  using (is_team_owner(team_id) or (user_id = (select auth.uid()) and is_team_member(team_id)))
  with check (is_team_owner(team_id) or (user_id = (select auth.uid()) and is_team_member(team_id)));

drop policy if exists pps_delete_owner on public.player_pet_selections;
create policy pps_delete_owner on public.player_pet_selections for delete to authenticated
  using (is_team_owner(team_id));

create index if not exists player_pet_selections_team_idx on public.player_pet_selections(team_id);
