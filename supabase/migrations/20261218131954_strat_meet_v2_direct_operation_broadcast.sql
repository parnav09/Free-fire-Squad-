drop policy if exists "strat meet v2 participants receive live previews" on realtime.messages;
drop policy if exists "strat meet v2 participants send live previews" on realtime.messages;

create policy "strat meet v2 participants receive live previews"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and event = any (array['cursor','cursor_leave','focus','preview','object-preview','route-preview','shape-preview','clear-previews','operation']::text[])
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    join public.strat_meet_live_sync_consents_v2 c on c.session_id = s.id and c.user_id = p.user_id
    where s.id = substring((select realtime.topic()), '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

create policy "strat meet v2 participants send live previews"
on realtime.messages
for insert
to authenticated
with check (
  extension = 'broadcast'
  and event = any (array['cursor','cursor_leave','focus','preview','object-preview','route-preview','shape-preview','clear-previews','operation']::text[])
  and payload ->> 'actor_id' = (select auth.uid())::text
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    join public.strat_meet_live_sync_consents_v2 c on c.session_id = s.id and c.user_id = p.user_id
    where s.id = substring((select realtime.topic()), '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
      and (
        event <> 'clear-previews'
        or exists (select 1 from public.teams t where t.id = s.team_id and t.owner_id = (select auth.uid()))
      )
  )
);