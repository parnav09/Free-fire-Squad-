-- Ownerless Strat Meet: every authenticated team member who joins an active
-- session can immediately collaborate. Keep the historical consent/lease tables
-- intact for rollback and audit; remove them from the active authorization path.

drop trigger if exists strat_meet_v2_require_live_sync_consent
  on public.strat_meet_operations_v2;
drop function if exists private.strat_meet_require_live_sync_consent_v2();

-- Editing is intentionally lock-free in the current client. Keep the legacy RPCs
-- executable during rollout so already-open older clients are not broken. The
-- new client never claims leases, asks for consent, or proposes end votes.
comment on function public.strat_meet_claim_object_v2(uuid, text, boolean) is
  'Deprecated for ownerless Strat Meet collaboration. Retained temporarily for in-flight older clients; the current client does not use object leases.';
comment on function public.strat_meet_set_live_sync_consent_v2(uuid, boolean) is
  'Deprecated for ownerless Strat Meet collaboration. Retained temporarily for in-flight older clients; consent no longer gates durable operations or broadcasts.';
comment on function public.strat_meet_propose_end_v2(uuid) is
  'Deprecated for ownerless Strat Meet collaboration. The current client ends sessions directly; no vote is required.';
comment on function public.strat_meet_cast_end_vote_v2(uuid, text) is
  'Deprecated for ownerless Strat Meet collaboration. The current client ends sessions directly; no vote is required.';

-- Replace the legacy consent-gated broadcast policies. PostgreSQL combines
-- permissive policies with OR, so remove the old policies rather than leaving
-- confusing owner/consent restrictions beside the team-wide policy.
drop policy if exists "strat meet v2 participants receive live previews" on realtime.messages;
drop policy if exists "strat meet v2 participants send live previews" on realtime.messages;

create policy "strat meet v2 team members receive ownerless board broadcasts"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and event = any (array['cursor','cursor_leave','operation','focus','preview','object-preview','route-preview','shape-preview','clear-previews','player_state']::text[])
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1 from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and s.status = 'active' and p.user_id = (select auth.uid())
      and p.left_at is null and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

create policy "strat meet v2 team members send ownerless board broadcasts"
on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and event = any (array['cursor','cursor_leave','operation','focus','preview','object-preview','route-preview','shape-preview','clear-previews','player_state']::text[])
  and payload ->> 'actor_id' = (select auth.uid())::text
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1 from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and s.status = 'active' and p.user_id = (select auth.uid())
      and p.left_at is null and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

-- Restore the direct end-session RPC after the old vote-to-end migration
-- revoked it. The function itself enforces authenticated team membership.
grant execute on function public.strat_meet_end_v2(uuid) to authenticated;
grant execute on function private.strat_meet_end_v2(uuid) to authenticated;

-- The personal editor has its own per-user cloud draft, separate from the
-- live collaborative board. Recreate this missing table without touching data
-- in any other Strat Meet table.
create table if not exists public.strat_meet_drafts (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  map_id text not null check (char_length(map_id) between 1 and 80),
  snapshot jsonb not null default '[]'::jsonb,
  revision bigint not null default 0,
  client_updated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (team_id, user_id, map_id),
  check (jsonb_typeof(snapshot) = 'array')
);
alter table public.strat_meet_drafts enable row level security;
drop policy if exists "strat meet personal drafts select own team member" on public.strat_meet_drafts;
drop policy if exists "strat meet personal drafts insert own team member" on public.strat_meet_drafts;
drop policy if exists "strat meet personal drafts update own team member" on public.strat_meet_drafts;
create policy "strat meet personal drafts select own team member"
on public.strat_meet_drafts for select to authenticated
using (user_id = (select auth.uid()) and private.strat_meet_is_team_member(team_id));
create policy "strat meet personal drafts insert own team member"
on public.strat_meet_drafts for insert to authenticated
with check (user_id = (select auth.uid()) and private.strat_meet_is_team_member(team_id));
create policy "strat meet personal drafts update own team member"
on public.strat_meet_drafts for update to authenticated
using (user_id = (select auth.uid()) and private.strat_meet_is_team_member(team_id))
with check (user_id = (select auth.uid()) and private.strat_meet_is_team_member(team_id));
grant select, insert, update on public.strat_meet_drafts to authenticated;

comment on table public.strat_meet_live_sync_consents_v2 is
  'Deprecated for ownerless Strat Meet collaboration. Retained as historical data; active operations no longer require per-user consent.';
comment on table public.strat_meet_object_leases_v2 is
  'Deprecated for ownerless Strat Meet collaboration. Retained for rollback/audit; active editing is lock-free.';
