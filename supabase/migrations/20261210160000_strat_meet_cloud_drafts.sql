-- Cloud-backed Full Map drafts with bounded payloads and per-user/team/map isolation.
create table if not exists public.strat_meet_drafts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  map_id text not null check (map_id in ('bermuda','purgatory','kalahari','nexterra','solara','alpine','bermuda-remastered')),
  snapshot jsonb not null default '[]'::jsonb,
  revision bigint not null default 1 check (revision > 0),
  client_updated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint strat_meet_drafts_snapshot_shape check (
    case when jsonb_typeof(snapshot)='array'
      then jsonb_array_length(snapshot)<=250 and pg_column_size(snapshot)<=500000
      else false
    end
  )
);
create unique index if not exists strat_meet_drafts_owner_map_uidx
  on public.strat_meet_drafts(team_id,user_id,map_id);
create index if not exists strat_meet_drafts_updated_idx
  on public.strat_meet_drafts(team_id,user_id,updated_at desc);

alter table public.strat_meet_drafts enable row level security;
revoke all on public.strat_meet_drafts from anon, public;
grant select,insert,update,delete on public.strat_meet_drafts to authenticated;

drop policy if exists strat_meet_drafts_select_own on public.strat_meet_drafts;
create policy strat_meet_drafts_select_own on public.strat_meet_drafts
for select to authenticated
using (
  user_id=(select auth.uid())
  and (
    exists(select 1 from public.teams t where t.id=strat_meet_drafts.team_id and t.owner_id=(select auth.uid()))
    or exists(select 1 from public.team_members tm where tm.team_id=strat_meet_drafts.team_id and tm.user_id=(select auth.uid()) and tm.status='active')
  )
);

drop policy if exists strat_meet_drafts_insert_own on public.strat_meet_drafts;
create policy strat_meet_drafts_insert_own on public.strat_meet_drafts
for insert to authenticated
with check (
  user_id=(select auth.uid())
  and (
    exists(select 1 from public.teams t where t.id=strat_meet_drafts.team_id and t.owner_id=(select auth.uid()))
    or exists(select 1 from public.team_members tm where tm.team_id=strat_meet_drafts.team_id and tm.user_id=(select auth.uid()) and tm.status='active')
  )
);

drop policy if exists strat_meet_drafts_update_own on public.strat_meet_drafts;
create policy strat_meet_drafts_update_own on public.strat_meet_drafts
for update to authenticated
using (
  user_id=(select auth.uid())
  and (
    exists(select 1 from public.teams t where t.id=strat_meet_drafts.team_id and t.owner_id=(select auth.uid()))
    or exists(select 1 from public.team_members tm where tm.team_id=strat_meet_drafts.team_id and tm.user_id=(select auth.uid()) and tm.status='active')
  )
)
with check (
  user_id=(select auth.uid())
  and (
    exists(select 1 from public.teams t where t.id=strat_meet_drafts.team_id and t.owner_id=(select auth.uid()))
    or exists(select 1 from public.team_members tm where tm.team_id=strat_meet_drafts.team_id and tm.user_id=(select auth.uid()) and tm.status='active')
  )
);

drop policy if exists strat_meet_drafts_delete_own on public.strat_meet_drafts;
create policy strat_meet_drafts_delete_own on public.strat_meet_drafts
for delete to authenticated
using (
  user_id=(select auth.uid())
  and (
    exists(select 1 from public.teams t where t.id=strat_meet_drafts.team_id and t.owner_id=(select auth.uid()))
    or exists(select 1 from public.team_members tm where tm.team_id=strat_meet_drafts.team_id and tm.user_id=(select auth.uid()) and tm.status='active')
  )
);
