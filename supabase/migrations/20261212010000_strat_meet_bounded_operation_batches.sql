-- Bounded, atomic durable-operation batches reduce RPC round trips for multi-object edits.
-- The batch is deliberately small so a single large object cannot monopolize a session lock.
create or replace function public.strat_meet_append_operations_batch(
  p_session_id uuid,
  p_operations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_operation jsonb;
  v_ack jsonb;
  v_results jsonb := '[]'::jsonb;
  v_count integer;
  v_client_id uuid;
  v_previous_client_id uuid := null;
  v_client_sequence bigint;
  v_previous_client_sequence bigint := 0;
  v_before_payload jsonb;
  v_before_index integer;
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if jsonb_typeof(p_operations) is distinct from 'array' then
    raise exception 'operation_batch_invalid' using errcode='22023';
  end if;
  v_count := jsonb_array_length(p_operations);
  if v_count < 1 or v_count > 10 or pg_column_size(p_operations) > 750000 then
    raise exception 'operation_batch_limit_exceeded' using errcode='22023';
  end if;

  -- Lock the session once for the complete batch. Nested append RPCs re-use this
  -- transaction lock, preserving one authoritative sequence and atomic rollback.
  perform 1 from public.strat_meet_sessions
    where id=p_session_id and status='active' and expires_at > now()
    for update;
  if not found then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  for v_operation in
    select value from jsonb_array_elements(p_operations) with ordinality as batch(value,position)
    order by position
  loop
    if jsonb_typeof(v_operation) is distinct from 'object'
      or v_operation->>'session_id' is distinct from p_session_id::text
      or jsonb_typeof(v_operation->'payload') is distinct from 'object'
      or coalesce(v_operation->>'op_id','')=''
      or coalesce(v_operation->>'client_id','')=''
      or coalesce(v_operation->>'client_sequence','')=''
      or coalesce(v_operation->>'board_generation','')=''
      or coalesce(v_operation->>'base_revision','')=''
      or coalesce(v_operation->>'operation_type','')=''
      or coalesce(v_operation->>'object_id','')='' then
      raise exception 'operation_batch_invalid' using errcode='22023';
    end if;

    v_client_id := (v_operation->>'client_id')::uuid;
    v_client_sequence := (v_operation->>'client_sequence')::bigint;
    if v_previous_client_id is not null and v_previous_client_id <> v_client_id then
      raise exception 'operation_batch_client_mismatch' using errcode='22023';
    end if;
    if v_previous_client_id = v_client_id and v_client_sequence <= v_previous_client_sequence then
      raise exception 'operation_batch_order_invalid' using errcode='22023';
    end if;
    v_previous_client_id := v_client_id;
    v_previous_client_sequence := v_client_sequence;

    if v_operation ? 'history_before_payload' then
      if jsonb_typeof(v_operation->'history_before_payload') not in ('object','null') then
        raise exception 'operation_history_payload_invalid' using errcode='22023';
      end if;
      v_before_payload := case when jsonb_typeof(v_operation->'history_before_payload')='null'
        then null else v_operation->'history_before_payload' end;
      v_before_index := case when v_operation ? 'history_before_index'
        and jsonb_typeof(v_operation->'history_before_index')='number'
        then (v_operation->>'history_before_index')::integer else null end;
      v_ack := public.strat_meet_append_operation_with_history(
        p_session_id,(v_operation->>'op_id')::uuid,v_client_id,v_client_sequence,
        (v_operation->>'board_generation')::bigint,(v_operation->>'base_revision')::bigint,
        v_operation->>'operation_type',v_operation->>'object_id',v_operation->'payload',
        v_before_payload,v_before_index
      );
    else
      v_ack := public.strat_meet_append_operation_v2(
        p_session_id,(v_operation->>'op_id')::uuid,v_client_id,v_client_sequence,
        (v_operation->>'board_generation')::bigint,(v_operation->>'base_revision')::bigint,
        v_operation->>'operation_type',v_operation->>'object_id',v_operation->'payload'
      );
    end if;
    v_ack := v_ack || jsonb_build_object(
      'accepted_at',(select accepted_at from public.strat_meet_operations
        where session_id=p_session_id and op_id=(v_operation->>'op_id')::uuid)
    );
    v_results := v_results || jsonb_build_array(v_ack);
  end loop;

  return v_results;
end;
$$;

revoke all on function public.strat_meet_append_operations_batch(uuid,jsonb) from public,anon;
grant execute on function public.strat_meet_append_operations_batch(uuid,jsonb) to authenticated;
