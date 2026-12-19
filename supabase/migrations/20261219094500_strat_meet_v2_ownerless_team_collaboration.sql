-- Ownerless Strat Meet: every authenticated team member who joins an active
-- session can immediately collaborate. Keep the historical consent/lease tables
-- intact for rollback and audit; remove them from the active authorization path.

drop trigger if exists strat_meet_v2_require_live_sync_consent
  on public.strat_meet_operations_v2;
drop function if exists private.strat_meet_require_live_sync_consent_v2();

-- Editing is intentionally lock-free. The operation log's board-state row lock
-- remains the single server-side sequencer for durable commits.
revoke all on function private.strat_meet_claim_object_v2(uuid, text, boolean)
  from public, anon, authenticated;
revoke all on function public.strat_meet_claim_object_v2(uuid, text, boolean)
  from public, anon, authenticated;

-- Retire the old consent and end-vote RPCs from the active API surface.
-- Their tables remain untouched for historical audit/rollback.
revoke all on function private.strat_meet_set_live_sync_consent_v2(uuid, boolean)
  from public, anon, authenticated;
revoke all on function public.strat_meet_set_live_sync_consent_v2(uuid, boolean)
  from public, anon, authenticated;
revoke all on function private.strat_meet_propose_end_v2(uuid)
  from public, anon, authenticated;
revoke all on function public.strat_meet_propose_end_v2(uuid)
  from public, anon, authenticated;
revoke all on function private.strat_meet_cast_end_vote_v2(uuid, text)
  from public, anon, authenticated;
revoke all on function public.strat_meet_cast_end_vote_v2(uuid, text)
  from public, anon, authenticated;

-- A team member may publish/receive transient board frames only while actively
-- participating in an active session belonging to their own team.
create policy "strat meet v2 team members receive ownerless board broadcasts"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and event = any (array[
    'cursor','cursor_leave','operation','focus','preview','object-preview',
    'route-preview','shape-preview','clear-previews','player_state'
  ]::text[])
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring(
      (select realtime.topic())
      from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$'
    )::uuid
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

create policy "strat meet v2 team members send ownerless board broadcasts"
on realtime.messages
for insert
to authenticated
with check (
  extension = 'broadcast'
  and event = any (array[
    'cursor','cursor_leave','operation','focus','preview','object-preview',
    'route-preview','shape-preview','clear-previews','player_state'
  ]::text[])
  and payload ->> 'actor_id' = (select auth.uid())::text
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring(
      (select realtime.topic())
      from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$'
    )::uuid
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

comment on table public.strat_meet_live_sync_consents_v2 is
  'Deprecated for ownerless Strat Meet collaboration. Retained as historical data; active operations no longer require per-user consent.';
comment on table public.strat_meet_object_leases_v2 is
  'Deprecated for ownerless Strat Meet collaboration. Retained for rollback/audit; active editing is lock-free.';
