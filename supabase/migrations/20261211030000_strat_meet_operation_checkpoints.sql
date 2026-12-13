-- Atomic operation checkpointing. Snapshot/camera and operation sequence domains remain separate.
alter table public.strat_meet_live_state
  add column if not exists object_revisions jsonb not null default '{}'::jsonb check (jsonb_typeof(object_revisions)='object'),
  add column if not exists operation_checkpoint_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(operation_checkpoint_snapshot)='array'),
  add column if not exists checkpoint_snapshot_sequence_number bigint not null default 0 check (checkpoint_snapshot_sequence_number>=0);

update public.strat_meet_live_state
  set operation_checkpoint_snapshot=snapshot,
      checkpoint_snapshot_sequence_number=sequence_number;

create or replace function public.strat_meet_checkpoint_board(
  p_session_id uuid,
  p_snapshot jsonb,
  p_operation_sequence bigint,
  p_board_generation bigint,
  p_object_revisions jsonb
)
returns public.strat_meet_live_state
language plpgsql security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array'
     or jsonb_array_length(p_snapshot)>250
     or pg_column_size(p_snapshot)>500000
     or p_operation_sequence is null or p_operation_sequence<0
     or p_board_generation is null or p_board_generation<1
     or p_object_revisions is null or jsonb_typeof(p_object_revisions)<>'object'
     or pg_column_size(p_object_revisions)>32768 then
    raise exception 'board_checkpoint_invalid' using errcode='22023';
  end if;
  select * into v_session from public.strat_meet_sessions
    where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;
  select * into v_state from public.strat_meet_live_state
    where session_id=p_session_id for update;
  if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
  if p_board_generation<>v_state.board_generation then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;
  if p_operation_sequence<v_state.checkpoint_operation_sequence
     or p_operation_sequence>v_state.operation_sequence_number then
    raise exception 'checkpoint_sequence_conflict' using errcode='40001';
  end if;
  update public.strat_meet_live_state
    set snapshot=p_snapshot,
        sequence_number=sequence_number+1,
        checkpoint_operation_sequence=p_operation_sequence,
        operation_checkpoint_snapshot=p_snapshot,
        checkpoint_snapshot_sequence_number=sequence_number+1,
        object_revisions=p_object_revisions,
        updated_by=auth.uid(),
        updated_at=now()
    where session_id=p_session_id
    returning * into v_state;
  return v_state;
end;
$$;
revoke all on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) from public, anon;
grant execute on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) to authenticated;
