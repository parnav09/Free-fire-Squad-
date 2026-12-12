-- Per-object optimistic concurrency for the durable Strat Meet operation journal.
-- This is additive: legacy snapshots, camera sequence and personal drafts remain untouched.
alter table public.strat_meet_operations
  add column if not exists object_revision bigint not null default 1
  check (object_revision > 0),
  add column if not exists base_revision bigint not null default 0
  check (base_revision >= 0);

with ranked as (
  select session_id, operation_sequence,
    row_number() over (partition by session_id, board_generation, object_id order by operation_sequence) as revision
  from public.strat_meet_operations
)
update public.strat_meet_operations o
  set object_revision=ranked.revision
  from ranked
  where o.session_id=ranked.session_id and o.operation_sequence=ranked.operation_sequence;

update public.strat_meet_operations
  set base_revision=greatest(0,object_revision-1);

create index if not exists strat_meet_operations_object_revision_idx
  on public.strat_meet_operations(session_id, board_generation, object_id, object_revision desc);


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
  v_current_revision bigint := 0;
  v_result jsonb;
  v_sequence bigint;
  v_baseline_snapshot jsonb := '[]'::jsonb;
  v_live_sequence bigint := 0;
  v_checkpoint_snapshot_sequence bigint := 0;
  v_operation_sequence bigint := 0;
  v_last_operation_type text;
  v_object_exists boolean := false;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_base_revision is null or p_base_revision < 0 then
    raise exception 'object_revision_invalid' using errcode='22023';
  end if;

  -- Serialize revision checks with all other appends for this board.
  perform 1 from public.strat_meet_sessions
    where id=p_session_id and status='active' and expires_at > now()
    for update;
  if not found then raise exception 'meeting_not_active' using errcode='55000'; end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  -- An idempotent retry returns its original revision even if later edits exist.
  select * into v_existing from public.strat_meet_operations
    where session_id=p_session_id and op_id=p_op_id;
  if v_existing.op_id is not null then
    if v_existing.actor_id <> v_actor or v_existing.client_id <> p_client_id
       or v_existing.client_sequence <> p_client_sequence then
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

  select coalesce(max(object_revision),0) into v_current_revision
    from public.strat_meet_operations
    where session_id=p_session_id and board_generation=p_board_generation and object_id=p_object_id;

  select coalesce(operation_checkpoint_snapshot,snapshot,'[]'::jsonb),
         sequence_number,checkpoint_snapshot_sequence_number,operation_sequence_number
    into v_baseline_snapshot,v_live_sequence,v_checkpoint_snapshot_sequence,v_operation_sequence
    from public.strat_meet_live_state
    where session_id=p_session_id;
  if v_operation_sequence=0 and v_live_sequence>v_checkpoint_snapshot_sequence then
    raise exception 'legacy_checkpoint_required' using errcode='55000';
  end if;
  select operation_type into v_last_operation_type
    from public.strat_meet_operations
    where session_id=p_session_id and board_generation=p_board_generation and object_id=p_object_id
    order by operation_sequence desc limit 1;
  v_object_exists:=exists(
    select 1 from jsonb_array_elements(v_baseline_snapshot) as baseline(value)
    where baseline.value->>'id'=p_object_id
  );
  if v_last_operation_type is not null then
    v_object_exists:=v_last_operation_type<>'delete';
  end if;

  if p_operation_type='create' and (v_object_exists or v_current_revision>0) then
    raise exception 'object_revision_conflict' using errcode='40001';
  elsif p_operation_type='restore' and (v_last_operation_type is distinct from 'delete' or v_object_exists) then
    raise exception 'object_restore_not_allowed' using errcode='40001';
  elsif p_operation_type not in ('create','restore') and not v_object_exists then
    raise exception 'object_missing_conflict' using errcode='40001';
  end if;

  if v_current_revision <> p_base_revision then
    raise exception 'object_revision_conflict' using errcode='40001',
      detail=jsonb_build_object('expected',p_base_revision,'current',v_current_revision)::text;
  end if;

  v_result := public.strat_meet_append_operation(
    p_session_id,p_op_id,p_client_id,p_client_sequence,p_board_generation,
    p_operation_type,p_object_id,p_payload
  );
  v_sequence := (v_result->>'operation_sequence')::bigint;
  update public.strat_meet_operations
    set object_revision=v_current_revision+1, base_revision=p_base_revision
    where session_id=p_session_id and operation_sequence=v_sequence;
  return v_result || jsonb_build_object('object_revision',v_current_revision+1);
end;
$$;

revoke all on function public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb) from public, anon;
grant execute on function public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb) to authenticated;
