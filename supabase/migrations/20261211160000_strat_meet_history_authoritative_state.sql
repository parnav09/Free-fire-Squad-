-- Derive collaborative history from the server-authoritative checkpoint and accepted journal.
-- Client before_payload is verified against this state; it is never trusted as history data.

create or replace function public.strat_meet_history_current_object(
  p_session_id uuid,
  p_board_generation bigint,
  p_object_id text
) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  v_state public.strat_meet_live_state;
  v_board jsonb;
  v_op record;
  v_object jsonb;
  v_index integer;
  v_target integer;
  v_patch jsonb;
  v_unset jsonb;
  v_key text;
  v_item jsonb;
  v_next jsonb;
begin
  select * into v_state
  from public.strat_meet_live_state
  where session_id=p_session_id and board_generation=p_board_generation;
  if v_state.session_id is null then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;
  v_board:=coalesce(v_state.operation_checkpoint_snapshot,v_state.snapshot,'[]'::jsonb);

  for v_op in
    select operation_type,object_id,payload,operation_sequence
    from public.strat_meet_operations
    where session_id=p_session_id and board_generation=p_board_generation
      and operation_sequence>v_state.checkpoint_operation_sequence
    order by operation_sequence
  loop
    select value,ordinality::integer-1 into v_object,v_index
    from jsonb_array_elements(v_board) with ordinality
    where value->>'id'=v_op.object_id
    limit 1;

    if v_op.operation_type in ('create','restore') then
      if v_object is null then v_board:=v_board||jsonb_build_array(v_op.payload); end if;
    elsif v_op.operation_type='delete' then
      select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into v_board
      from jsonb_array_elements(v_board) with ordinality
      where value->>'id'<>v_op.object_id;
    elsif v_op.operation_type='reorder' then
      if v_object is not null then
        v_target:=greatest(0,least(jsonb_array_length(v_board)-1,coalesce((v_op.payload->>'index')::integer,0)));
        select coalesce(jsonb_agg(item order by position),'[]'::jsonb) into v_board
        from (
          select value as item,
            case when ordinality-1<v_target then ordinality-1 else ordinality end as position
          from jsonb_array_elements(v_board) with ordinality
          where value->>'id'<>v_op.object_id
          union all
          select v_object as item,v_target as position
        ) ordered_items;
      end if;
    else
      if v_object is not null then
        v_patch:=v_op.payload-'__unset';
        v_next:=v_object||v_patch;
        v_unset:=coalesce(v_op.payload->'__unset','[]'::jsonb);
        if jsonb_typeof(v_unset)='array' then
          for v_key in select jsonb_array_elements_text(v_unset)
          loop v_next:=v_next-v_key; end loop;
        end if;
        select coalesce(jsonb_agg(case when value->>'id'=v_op.object_id then v_next else value end order by ordinality),'[]'::jsonb)
          into v_board
        from jsonb_array_elements(v_board) with ordinality;
      end if;
    end if;
    v_object:=null;v_index:=null;
  end loop;

  select value,ordinality::integer-1 into v_object,v_index
  from jsonb_array_elements(v_board) with ordinality
  where value->>'id'=p_object_id
  limit 1;
  return jsonb_build_object('object',v_object,'index',v_index);
end;
$$;

revoke all on function public.strat_meet_history_current_object(uuid,bigint,text) from public,anon,authenticated;

-- Keep the existing operation RPC contract, but preserve explicit property-unset markers
-- after validating the ordinary patch through the established operation validator.
create or replace function public.strat_meet_append_operation_v2(
  p_session_id uuid,p_op_id uuid,p_client_id uuid,p_client_sequence bigint,
  p_board_generation bigint,p_base_revision bigint,p_operation_type text,
  p_object_id text,p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_existing public.strat_meet_operations;
  v_state public.strat_meet_live_state;
  v_current_revision bigint:=0;
  v_is_locked boolean:=false;
  v_result jsonb;
  v_sequence bigint;
  v_unset jsonb;
  v_last_operation_type text;
  v_object_exists boolean:=false;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_base_revision is null or p_base_revision<0 then
    raise exception 'object_revision_invalid' using errcode='22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>500000
    or (p_payload ? 'locked' and jsonb_typeof(p_payload->'locked')<>'boolean') then
    raise exception 'board_operation_payload_invalid' using errcode='22023';
  end if;
  if p_payload ? '__unset' then
    v_unset:=p_payload->'__unset';
    if jsonb_typeof(v_unset)<>'array' or jsonb_array_length(v_unset)>24
      or exists(select 1 from jsonb_array_elements(v_unset) as unset_items(value)
        where jsonb_typeof(unset_items.value)<>'string'
          or unset_items.value#>>'{}' not in ('x','y','label','points','color','fill','opacity','width','variant','shape','dash','arrowhead','layer','groupId','rotation','size','fontSize','pinType','layerOrder','locked','imageData','imageAlt','playerId','asset_path','visible')) then
      raise exception 'board_operation_patch_invalid' using errcode='22023';
    end if;
  end if;

  perform 1 from public.strat_meet_sessions
    where id=p_session_id and status='active' and expires_at>now() for update;
  if not found then raise exception 'meeting_not_active' using errcode='55000'; end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;
  select * into v_state from public.strat_meet_live_state
    where session_id=p_session_id for update;
  if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
  if v_state.operation_sequence_number=0
    and v_state.sequence_number>v_state.checkpoint_snapshot_sequence_number then
    raise exception 'legacy_checkpoint_required' using errcode='55000';
  end if;
  if p_board_generation<>v_state.board_generation then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;
  select * into v_existing from public.strat_meet_operations
    where session_id=p_session_id and op_id=p_op_id;
  if v_existing.op_id is not null then
    if v_existing.actor_id<>v_actor or v_existing.client_id<>p_client_id
      or v_existing.client_sequence<>p_client_sequence
      or v_existing.board_generation<>p_board_generation
      or v_existing.base_revision is distinct from p_base_revision
      or v_existing.operation_type is distinct from p_operation_type
      or v_existing.object_id is distinct from p_object_id
      or v_existing.payload is distinct from p_payload then
      raise exception 'operation_id_reuse' using errcode='22023';
    end if;
    return jsonb_build_object('accepted',true,'duplicate',true,
      'operation_sequence',v_existing.operation_sequence,'board_generation',v_existing.board_generation,
      'op_id',v_existing.op_id,'object_revision',v_existing.object_revision);
  end if;

  select coalesce(
    (select case when jsonb_typeof(o.payload->'locked')='boolean' then (o.payload->>'locked')::boolean else false end
     from public.strat_meet_operations o
     where o.session_id=p_session_id and o.board_generation=p_board_generation and o.object_id=p_object_id
       and o.operation_sequence>v_state.checkpoint_operation_sequence
       and (o.operation_type in ('create','restore') or o.payload ? 'locked')
     order by o.operation_sequence desc limit 1),
    (select case when jsonb_typeof(item->'locked')='boolean' then (item->>'locked')::boolean else false end
     from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,v_state.snapshot,'[]'::jsonb)) item
     where item->>'id'=p_object_id limit 1),
    false
  ) into v_is_locked;
  if v_is_locked and not (
    p_operation_type in ('update','unlock') and (p_payload-'__unset')='{"locked":false}'::jsonb
  ) then raise exception 'board_object_locked' using errcode='42501'; end if;
  if p_operation_type='lock' and (p_payload-'__unset')<>'{"locked":true}'::jsonb then
    raise exception 'object_lock_state_invalid' using errcode='22023';
  end if;
  if p_operation_type='unlock' and (p_payload-'__unset')<>'{"locked":false}'::jsonb then
    raise exception 'object_lock_state_invalid' using errcode='22023';
  end if;

  select coalesce(max(object_revision),0) into v_current_revision
  from public.strat_meet_operations
  where session_id=p_session_id and board_generation=p_board_generation and object_id=p_object_id;

  select operation_type into v_last_operation_type
  from public.strat_meet_operations
  where session_id=p_session_id and board_generation=p_board_generation and object_id=p_object_id
  order by operation_sequence desc limit 1;
  v_object_exists:=exists(
    select 1 from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,v_state.snapshot,'[]'::jsonb)) as baseline(value)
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

  if v_current_revision<>p_base_revision then
    raise exception 'object_revision_conflict' using errcode='40001',
      detail=jsonb_build_object('expected',p_base_revision,'current',v_current_revision)::text;
  end if;

  -- The base append validator already accepts and validates the bounded __unset
  -- marker. Pass it through on the original INSERT so the append-only journal is
  -- never mutated afterward merely to restore property-removal metadata.
  v_result:=public.strat_meet_append_operation(
    p_session_id,p_op_id,p_client_id,p_client_sequence,p_board_generation,
    p_operation_type,p_object_id,p_payload
  );
  v_sequence:=(v_result->>'operation_sequence')::bigint;
  update public.strat_meet_operations
  set object_revision=v_current_revision+1,base_revision=p_base_revision
  where session_id=p_session_id and operation_sequence=v_sequence;
  return v_result||jsonb_build_object('object_revision',v_current_revision+1);
end;
$$;

revoke all on function public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb) from public,anon;
grant execute on function public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb) to authenticated;

-- Rebuild and verify the inverse patch before accepting the history-bearing operation.
create or replace function public.strat_meet_append_operation_with_history(
 p_session_id uuid,p_op_id uuid,p_client_id uuid,p_client_sequence bigint,
 p_board_generation bigint,p_base_revision bigint,p_operation_type text,
 p_object_id text,p_payload jsonb,p_before_payload jsonb,p_before_index integer default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_ack jsonb;v_actor uuid:=auth.uid();v_sequence bigint;v_revision bigint;
 v_current jsonb;v_before jsonb;v_after jsonb;v_current_index integer;
 v_key text;v_unset jsonb:='[]'::jsonb;v_expected_unset jsonb:='[]'::jsonb;
 v_history_state text;v_existing_history public.strat_meet_operation_history;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_before_index is not null and p_before_index not between 0 and 249 then
  raise exception 'operation_history_payload_invalid' using errcode='22023';
 end if;
 -- Idempotent retries must not attempt to reconstruct history against a later board state.
 if exists(select 1 from public.strat_meet_operations where session_id=p_session_id and op_id=p_op_id) then
  select * into v_existing_history from public.strat_meet_operation_history
   where session_id=p_session_id and op_id=p_op_id;
  if v_existing_history.op_id is null
    or v_existing_history.actor_id<>v_actor
    or v_existing_history.operation_type is distinct from p_operation_type
    or v_existing_history.object_id is distinct from p_object_id
    or v_existing_history.before_payload is distinct from p_before_payload
    or v_existing_history.before_index is distinct from p_before_index then
   raise exception 'operation_id_reuse' using errcode='22023';
  end if;
  return public.strat_meet_append_operation_v2(p_session_id,p_op_id,p_client_id,p_client_sequence,
   p_board_generation,p_base_revision,p_operation_type,p_object_id,p_payload);
 end if;
 perform 1 from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if not found then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then
  raise exception 'board_edit_not_authorized' using errcode='42501';
 end if;
 perform 1 from public.strat_meet_live_state
  where session_id=p_session_id and board_generation=p_board_generation for update;
 if not found then raise exception 'board_generation_conflict' using errcode='40001'; end if;

 v_current:=nullif(public.strat_meet_history_current_object(p_session_id,p_board_generation,p_object_id)->'object','null'::jsonb);
 v_current_index:=(public.strat_meet_history_current_object(p_session_id,p_board_generation,p_object_id)->>'index')::integer;
 if p_operation_type in ('create','restore') then
  if v_current is not null then raise exception 'operation_history_before_state_mismatch' using errcode='22023'; end if;
  v_before:=null;
 elsif v_current is null then
  raise exception 'operation_history_before_state_mismatch' using errcode='22023';
 elsif p_operation_type='delete' then
  v_before:=v_current;
  if p_before_payload is distinct from v_before then
   raise exception 'operation_history_before_state_mismatch' using errcode='22023';
  end if;
 elsif p_operation_type='reorder' then
  v_before:=null;
  if p_before_index is distinct from v_current_index then
   raise exception 'operation_history_before_state_mismatch' using errcode='22023';
  end if;
 else
  v_before:='{}'::jsonb;
  for v_key in select jsonb_object_keys(p_payload-'__unset')
  loop
   if v_current ? v_key then v_before:=v_before||jsonb_build_object(v_key,v_current->v_key);
   else v_expected_unset:=v_expected_unset||jsonb_build_array(v_key); end if;
  end loop;
  if p_payload ? '__unset' then
   for v_key in select jsonb_array_elements_text(p_payload->'__unset')
   loop
    if not (v_current ? v_key) then
     raise exception 'operation_history_before_state_mismatch' using errcode='22023';
    end if;
    v_before:=v_before||jsonb_build_object(v_key,v_current->v_key);
   end loop;
  end if;
  if jsonb_array_length(v_expected_unset)>0 then v_before:=v_before||jsonb_build_object('__unset',v_expected_unset); end if;
  if p_before_payload is distinct from v_before then
   raise exception 'operation_history_before_state_mismatch' using errcode='22023';
  end if;
 end if;

 v_ack:=public.strat_meet_append_operation_v2(p_session_id,p_op_id,p_client_id,p_client_sequence,
  p_board_generation,p_base_revision,p_operation_type,p_object_id,p_payload);
 if coalesce((v_ack->>'duplicate')::boolean,false)=false then
  update public.strat_meet_operation_history set history_state='discarded',updated_at=now()
   where session_id=p_session_id and actor_id=v_actor and board_generation=p_board_generation and history_state='undone';
 end if;
 v_sequence:=(v_ack->>'operation_sequence')::bigint;v_revision:=(v_ack->>'object_revision')::bigint;
 insert into public.strat_meet_operation_history(session_id,op_id,actor_id,operation_sequence,board_generation,
  operation_type,object_id,expected_revision,before_payload,after_payload,before_index,after_index)
 values(p_session_id,p_op_id,v_actor,v_sequence,p_board_generation,p_operation_type,p_object_id,v_revision,
  v_before,case when p_operation_type='delete' then null else p_payload end,
  case when p_operation_type='reorder' then v_current_index else null end,
  case when p_operation_type='reorder' then (p_payload->>'index')::integer else null end)
 on conflict(session_id,op_id) do nothing;
 return v_ack;
end;
$$;

-- Enforce stack ordering even when a client calls the history RPC directly.
create or replace function public.strat_meet_history_action(
 p_session_id uuid,p_action text,p_op_id uuid,p_compensation_op_id uuid,p_client_id uuid,p_client_sequence bigint,p_board_generation bigint
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();v_session public.strat_meet_sessions;v_state public.strat_meet_live_state;
 v_history public.strat_meet_operation_history;v_current_revision bigint;v_operation_type text;
 v_payload jsonb;v_ack jsonb;v_new_revision bigint;v_existing public.strat_meet_operations;
 v_latest uuid;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_action not in ('undo','redo') or p_op_id is null or p_compensation_op_id is null
  or p_client_id is null or p_client_sequence is null or p_client_sequence<1 then
  raise exception 'operation_history_action_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then raise exception 'board_edit_not_authorized' using errcode='42501'; end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null or v_state.board_generation<>p_board_generation then raise exception 'board_generation_conflict' using errcode='40001'; end if;
 select * into v_history from public.strat_meet_operation_history where session_id=p_session_id and op_id=p_op_id for update;
 if v_history.op_id is null then raise exception 'operation_history_missing' using errcode='P0002'; end if;
 if v_history.actor_id<>v_actor then raise exception 'operation_history_actor_mismatch' using errcode='42501'; end if;
 if v_history.board_generation<>v_state.board_generation then raise exception 'board_generation_conflict' using errcode='40001'; end if;
 select * into v_existing from public.strat_meet_operations where session_id=p_session_id and op_id=p_compensation_op_id;
 if v_existing.op_id is not null then
  if v_existing.actor_id<>v_actor or v_existing.client_id<>p_client_id or v_existing.client_sequence<>p_client_sequence then
   raise exception 'operation_id_reuse' using errcode='22023';
  end if;
  if (p_action='undo' and v_history.undo_op_id=p_compensation_op_id)
   or (p_action='redo' and v_history.redo_op_id=p_compensation_op_id) then
   return jsonb_build_object('accepted',true,'duplicate',true,'operation_sequence',v_existing.operation_sequence,
    'board_generation',v_existing.board_generation,'op_id',v_existing.op_id,'object_revision',v_existing.object_revision)
    ||jsonb_build_object('action',p_action,'history_op_id',p_op_id);
  end if;
  raise exception 'operation_id_reuse' using errcode='22023';
 end if;
 if p_action='undo' then
  select op_id into v_latest from public.strat_meet_operation_history
   where session_id=p_session_id and actor_id=v_actor and board_generation=p_board_generation and history_state='applied'
   order by operation_sequence desc limit 1;
 elsif p_action='redo' then
  select op_id into v_latest from public.strat_meet_operation_history
   where session_id=p_session_id and actor_id=v_actor and board_generation=p_board_generation and history_state='undone' and undo_op_id is not null
   order by updated_at desc,operation_sequence desc limit 1;
 end if;
 if v_latest is distinct from p_op_id then raise exception 'operation_history_order_conflict' using errcode='40001'; end if;

 select coalesce(max(object_revision),0) into v_current_revision from public.strat_meet_operations
  where session_id=p_session_id and board_generation=p_board_generation and object_id=v_history.object_id;
 if v_current_revision<>v_history.expected_revision then
  raise exception 'object_revision_conflict' using errcode='40001',
   detail=jsonb_build_object('expected',v_history.expected_revision,'current',v_current_revision)::text;
 end if;
 if p_action='undo' then
  if v_history.history_state<>'applied' then raise exception 'operation_not_undoable' using errcode='22023'; end if;
  if v_history.operation_type in ('create','restore') then v_operation_type:='delete';v_payload:='{}'::jsonb;
  elsif v_history.operation_type='delete' then v_operation_type:='restore';v_payload:=v_history.before_payload;
  elsif v_history.operation_type='reorder' then v_operation_type:='reorder';v_payload:=jsonb_build_object('index',v_history.before_index);
  else v_operation_type:='update';v_payload:=v_history.before_payload; end if;
 else
  if v_history.history_state<>'undone' or v_history.undo_op_id is null then raise exception 'operation_not_redoable' using errcode='22023'; end if;
  if v_history.operation_type in ('create','restore') then v_operation_type:='restore';v_payload:=v_history.after_payload;
  elsif v_history.operation_type='delete' then v_operation_type:='delete';v_payload:='{}'::jsonb;
  elsif v_history.operation_type='reorder' then v_operation_type:='reorder';v_payload:=jsonb_build_object('index',v_history.after_index);
  else v_operation_type:='update';v_payload:=v_history.after_payload; end if;
 end if;
 if v_payload is null then raise exception 'operation_history_payload_missing' using errcode='22023'; end if;
 v_ack:=public.strat_meet_append_operation_v2(p_session_id,p_compensation_op_id,p_client_id,p_client_sequence,
  p_board_generation,v_current_revision,v_operation_type,v_history.object_id,v_payload);
 v_new_revision:=(v_ack->>'object_revision')::bigint;
 update public.strat_meet_operation_history set expected_revision=v_new_revision,
  history_state=case when op_id=p_op_id then case when p_action='undo' then 'undone' else 'applied' end else history_state end,
  undo_op_id=case when op_id=p_op_id and p_action='undo' then p_compensation_op_id else undo_op_id end,
  redo_op_id=case when op_id=p_op_id and p_action='redo' then p_compensation_op_id else redo_op_id end,
  updated_at=case when op_id=p_op_id then now() else updated_at end
 where session_id=p_session_id and actor_id=v_actor and object_id=v_history.object_id and board_generation=p_board_generation;
 return v_ack||jsonb_build_object('action',p_action,'history_op_id',p_op_id);
end;
$$;

revoke all on function public.strat_meet_append_operation_with_history(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb,jsonb,integer) from public,anon;
revoke all on function public.strat_meet_history_status(uuid) from public,anon;
revoke all on function public.strat_meet_history_action(uuid,text,uuid,uuid,uuid,bigint,bigint) from public,anon;
grant execute on function public.strat_meet_append_operation_with_history(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb,jsonb,integer) to authenticated;
grant execute on function public.strat_meet_history_status(uuid) to authenticated;
grant execute on function public.strat_meet_history_action(uuid,text,uuid,uuid,uuid,bigint,bigint) to authenticated;
