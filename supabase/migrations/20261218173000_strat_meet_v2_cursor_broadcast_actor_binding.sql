-- Bind cursor broadcast identity to the authenticated sender and narrow allowed events.
drop policy if exists "strat meet v2 participants receive cursor broadcasts" on realtime.messages;
drop policy if exists "strat meet v2 participants send cursor broadcasts" on realtime.messages;

create policy "strat meet v2 participants receive cursor broadcasts"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and event in ('cursor','cursor_leave')
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

create policy "strat meet v2 participants send cursor broadcasts"
on realtime.messages
for insert
to authenticated
with check (
  extension = 'broadcast'
  and event in ('cursor','cursor_leave')
  and payload ->> 'actor_id' = (select auth.uid())::text
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);
