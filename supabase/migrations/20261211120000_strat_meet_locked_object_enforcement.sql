-- Enforce object locks inside the serialized operation append path.
-- The checkpoint snapshot is the baseline; later lock/unlock mutations are folded from the journal.
create or replace function public.strat_meet_append_operation_v2(
  p_session_id uuid,
  p_op_id uuid,
  p_client_id uuid,
  p_client_sequence bigint,
  p_board_generation bigint,
  p_base_revision bigint,
  p_operation_type text,
  p_object_id text,
  p_payload jsonb
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_existing public.strat_meet_operations;
  v_state public.strat_meet_live_state;
  v_current_revision bigint := 0;
  v_is_locked boolean := false;
  v_result jsonb;
  v_sequence bigint;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_base_revision is null or p_base_revision < 0 then
    raise exception 'object_revision_invalid' using errcode='22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object'
     or (p_payload ? 'locked' and jsonb_typeof(p_payload->'locked')<>'boolean') then
    raise exception 'object_lock_state_invalid' using errcode='22023';
  end if;

  -- Serialize all revision and lock checks for this board before accepting the operation.
  perform 1 from public.strat_meet_sessions
    where id=p_session_id and status='active' and expires_at>now()
    for update;
  if not found then raise exception 'meeting_not_active' using errcode='55000'; end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;
  select * into v_state from public.strat_meet_live_state
    where session_id=p_session_id for update;
  if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
  if p_board_generation<>v_state.board_generation then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;

  -- An idempotent retry returns its original acknowledgement, even after the object was locked.
  select * into v_existing from public.strat_meet_operations
    where session_id=p_session_id and op_id=p_op_id;
  if v_existing.op_id is not null then
    if v_existing.actor_id<>v_actor or v_existing.client_id<>p_client_id
       or v_existing.client_sequence<>p_client_sequence then
      raise exception 'operation_id_reuse' using errcode='22023';
    end if;
    return jsonb_build_object(
      'accepted',true,'duplicate',true,
      'operation_sequence',v_existing.operation_sequence,
      'board_generation',v_existing.board_generation,
      'op_id',v_existing.op_id,
      'object_revision',v_existing.object_revision
    );
  end if;

  select coalesce(
    (
      select case
        when o.operation_type in ('create','restore') then coalesce((o.payload->>'locked')::boolean,false)
        else coalesce((o.payload->>'locked')::boolean,false)
      end
      from public.strat_meet_operations o
      where o.session_id=p_session_id
        and o.board_generation=p_board_generation
        and o.object_id=p_object_id
        and o.operation_sequence>v_state.checkpoint_operation_sequence
        and (o.operation_type in ('create','restore') or o.payload ? 'locked')
      order by o.operation_sequence desc
      limit 1
    ),
    (
      select case when jsonb_typeof(item->'locked')='boolean' then (item->>'locked')::boolean else false end
      from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,v_state.snapshot,'[]'::jsonb)) item
      where item->>'id'=p_object_id
      limit 1
    ),
    false
  ) into v_is_locked;

  if v_is_locked and not (
    (p_operation_type in ('update','unlock') and p_payload='{"locked":false}'::jsonb)
  ) then
    raise exception 'board_object_locked' using errcode='42501';
  end if;
  if p_operation_type='lock' and p_payload<>'{"locked":true}'::jsonb then
    raise exception 'object_lock_state_invalid' using errcode='22023';
  end if;
  if p_operation_type='unlock' and p_payload<>'{"locked":false}'::jsonb then
    raise exception 'object_lock_state_invalid' using errcode='22023';
  end if;

  select coalesce(max(object_revision),0) into v_current_revision
    from public.strat_meet_operations
    where session_id=p_session_id and board_generation=p_board_generation and object_id=p_object_id;
  if v_current_revision<>p_base_revision then
    raise exception 'object_revision_conflict' using errcode='40001',
      detail=jsonb_build_object('expected',p_base_revision,'current',v_current_revision)::text;
  end if;

  v_result:=public.strat_meet_append_operation(
    p_session_id,p_op_id,p_client_id,p_client_sequence,p_board_generation,
    p_operation_type,p_object_id,p_payload
  );
  v_sequence:=(v_result->>'operation_sequence')::bigint;
  update public.strat_meet_operations
    set object_revision=v_current_revision+1
    where session_id=p_session_id and operation_sequence=v_sequence;
  return v_result||jsonb_build_object('object_revision',v_current_revision+1);
end;
$$;

-- All clients must use the versioned RPC so object revision and lock validation cannot be bypassed.
revoke all on function public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb) to authenticated;
