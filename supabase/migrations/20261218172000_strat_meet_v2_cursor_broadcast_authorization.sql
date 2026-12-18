-- Scope Strat Meet v2 cursor broadcasts to authenticated active meeting participants.
-- Cursor frames remain transient Realtime messages and are never persisted to board operations.
create policy "strat meet v2 participants receive cursor broadcasts"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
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
