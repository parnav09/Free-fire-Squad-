-- Object-drag previews are ephemeral broadcasts and require the same live editor grant
-- as cursors/focus; they never create durable rows.
drop policy if exists strat_meet_private_presenter_send on realtime.messages;
create policy strat_meet_private_presenter_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension='broadcast'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (
      (realtime.messages.payload->>'event' in ('board_operation','board_cursor','board_focus','board_preview','board_object_preview')
        and public.strat_meet_can_edit_board(split_part(realtime.topic(),':',2)::uuid))
      or (coalesce(realtime.messages.payload->>'event','') not in ('board_operation','board_cursor','board_focus','board_preview','board_object_preview')
        and public.strat_meet_can_broadcast(split_part(realtime.topic(),':',2)::uuid))
    )
    else false end
);
