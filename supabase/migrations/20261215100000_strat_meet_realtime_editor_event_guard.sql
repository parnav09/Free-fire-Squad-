-- Realtime board-edit signals must use the same live edit authorization as
-- durable operations. A revoked Tool Access grant must not retain cursor/focus/
-- preview broadcast rights merely because the user still holds a presenter lease.
-- Keep board clearing Owner-only and non-edit lifecycle broadcasts Presenter-scoped.
drop policy if exists strat_meet_private_presenter_send on realtime.messages;
create policy strat_meet_private_presenter_send on realtime.messages
for insert to authenticated
with check (
  realtime.messages.extension='broadcast'
  and case
    when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (
      (
        coalesce(realtime.messages.payload->>'event','') in (
          'board_operation',
          'board_cursor',
          'board_focus',
          'board_preview',
          'board_object_preview'
        )
        and public.strat_meet_can_edit_board(split_part(realtime.topic(),':',2)::uuid)
      )
      or (
        realtime.messages.payload->>'event'='board_cleared'
        and exists(
          select 1
          from public.strat_meet_sessions s
          join public.teams t on t.id=s.team_id
          where s.id=split_part(realtime.topic(),':',2)::uuid
            and s.status='active'
            and s.expires_at>now()
            and t.owner_id=(select auth.uid())
        )
      )
      or (
        coalesce(realtime.messages.payload->>'event','') not in (
          'board_operation',
          'board_cursor',
          'board_focus',
          'board_preview',
          'board_object_preview',
          'board_cleared'
        )
        and public.strat_meet_can_broadcast(split_part(realtime.topic(),':',2)::uuid)
      )
    )
    else false
  end
);
