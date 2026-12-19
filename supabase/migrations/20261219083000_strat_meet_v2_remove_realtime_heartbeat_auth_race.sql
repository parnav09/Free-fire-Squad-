-- Keep private channel authorization stable across short or delayed presence heartbeats.
-- Realtime evaluates the SELECT policy at channel join; a 45-second freshness check
-- can reject an active joined member and block both camera-follow and live previews.
drop policy if exists "strat meet v2 team members receive ownerless board broadcasts" on realtime.messages;
create policy "strat meet v2 team members receive ownerless board broadcasts"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1 from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and private.strat_meet_is_team_member(s.team_id)
  )
);
drop policy if exists "strat meet v2 team members send ownerless board broadcasts" on realtime.messages;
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
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and private.strat_meet_is_team_member(s.team_id)
  )
);
