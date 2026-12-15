-- Make live operation history authoritative on the server and shared focus last-write-wins.
-- A stale client-side inverse patch must not poison the entire tactical operation batch.
-- Board revisions still protect real concurrent object edits; history metadata is derived
-- from the locked, replayed server board immediately before the operation is appended.

create or replace function public.strat_meet_append_operation_with_history(
 p_session_id uuid,p_op_id uuid,p_client_id uuid,p_client_sequence bigint,
 p_board_generation bigint,p_base_revision bigint,p_operation_type text,
 p_object_id text,p_payload jsonb,p_before_payload jsonb,p_before_index integer default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_ack jsonb;v_actor uuid:=auth.uid();v_sequence bigint;v_revision bigint;
 v_current jsonb;v_before jsonb;v_current_index integer;
 v_key text;v_expected_unset jsonb:='[]'::jsonb;
 v_existing_history public.strat_meet_operation_history;
 v_current_result jsonb;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_before_index is not null and p_before_index not between 0 and 249 then
  raise exception 'operation_history_payload_invalid' using errcode='22023';
 end if;

 -- Idempotent retries validate the immutable operation identity. The before-state
 -- is server-derived and can legitimately differ from the stale client retry payload.
 if exists(select 1 from public.strat_meet_operations where session_id=p_session_id and op_id=p_op_id) then
  select * into v_existing_history from public.strat_meet_operation_history
   where session_id=p_session_id and op_id=p_op_id;
  if v_existing_history.op_id is null
    or v_existing_history.actor_id<>v_actor
    or v_existing_history.operation_type is distinct from p_operation_type
    or v_existing_history.object_id is distinct from p_object_id then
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

 v_current_result:=public.strat_meet_history_current_object(p_session_id,p_board_generation,p_object_id);
 v_current:=nullif(v_current_result->'object','null'::jsonb);
 v_current_index:=(v_current_result->>'index')::integer;

 if p_operation_type in ('create','restore') then
  if v_current is not null then raise exception 'object_revision_conflict' using errcode='40001'; end if;
  v_before:=null;
 elsif v_current is null then
  raise exception 'object_missing_conflict' using errcode='40001';
 elsif p_operation_type='delete' then
  v_before:=v_current;
 elsif p_operation_type='reorder' then
  v_before:=null;
 else
  -- Derive the inverse patch from the authoritative object. Do not trust or require
  -- the client copy: it may have been produced before a remote operation was observed.
  v_before:='{}'::jsonb;
  for v_key in select jsonb_object_keys(p_payload-'__unset')
  loop
   if v_current ? v_key then v_before:=v_before||jsonb_build_object(v_key,v_current->v_key);
   else v_expected_unset:=v_expected_unset||jsonb_build_array(v_key); end if;
  end loop;
  if p_payload ? '__unset' then
   for v_key in select jsonb_array_elements_text(p_payload->'__unset')
   loop
    if v_current ? v_key then
     v_before:=v_before||jsonb_build_object(v_key,v_current->v_key);
    else
     v_expected_unset:=v_expected_unset||jsonb_build_array(v_key);
    end if;
   end loop;
  end if;
  if jsonb_array_length(v_expected_unset)>0 then
   v_before:=v_before||jsonb_build_object('__unset',v_expected_unset);
  end if;
 end if;

 v_ack:=public.strat_meet_append_operation_v2(p_session_id,p_op_id,p_client_id,p_client_sequence,
  p_board_generation,p_base_revision,p_operation_type,p_object_id,p_payload);
 if coalesce((v_ack->>'duplicate')::boolean,false)=false then
  update public.strat_meet_operation_history set history_state='discarded',updated_at=now()
   where session_id=p_session_id and actor_id=v_actor and board_generation=p_board_generation and history_state='undone';
 end if;
 v_sequence:=(v_ack->>'operation_sequence')::bigint;
 v_revision:=(v_ack->>'object_revision')::bigint;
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

revoke all on function public.strat_meet_append_operation_with_history(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb,jsonb,integer) from public,anon;
grant execute on function public.strat_meet_append_operation_with_history(uuid,uuid,uuid,bigint,bigint,bigint,text,text,jsonb,jsonb,integer) to authenticated;

-- Focus is a latest-value viewport signal, not a compare-and-swap board mutation.
-- Serialize commits on the session row and allocate the sequence on the server. This
-- removes the permanent stale-client cursor loop while retaining monotonic ordering.
create or replace function public.strat_meet_commit_focus(
 p_session_id uuid,p_focus jsonb,p_sequence bigint
) returns public.strat_meet_live_state
language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_region jsonb;
 v_x numeric;v_y numeric;v_width numeric;v_height numeric;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if jsonb_typeof(p_focus) is distinct from 'object' or jsonb_typeof(p_focus->'region') is distinct from 'object'
  or jsonb_typeof(p_focus->'region'->'x') is distinct from 'number'
  or jsonb_typeof(p_focus->'region'->'y') is distinct from 'number'
  or jsonb_typeof(p_focus->'region'->'width') is distinct from 'number'
  or jsonb_typeof(p_focus->'region'->'height') is distinct from 'number'
  or p_focus->>'actor_id' is distinct from auth.uid()::text then
  raise exception 'focus_state_invalid' using errcode='22023';
 end if;
 v_region:=p_focus->'region';
 v_x:=(v_region->>'x')::numeric;v_y:=(v_region->>'y')::numeric;
 v_width:=(v_region->>'width')::numeric;v_height:=(v_region->>'height')::numeric;
 if v_x<0 or v_y<0 or v_width<=0 or v_height<=0 or v_x+v_width>1.001 or v_y+v_height>1.001 then
  raise exception 'focus_region_out_of_range' using errcode='22023';
 end if;
 if p_sequence is null or p_sequence<1 then raise exception 'focus_sequence_invalid' using errcode='22023'; end if;

 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then
  raise exception 'focus_publish_not_authorized' using errcode='42501';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;

 -- Exact retries are idempotent even if another client has advanced the cursor.
 if v_state.focus_state=p_focus then return v_state; end if;

 update public.strat_meet_live_state
  set focus_state=p_focus,focus_sequence_number=v_state.focus_sequence_number+1,
      updated_by=auth.uid(),updated_at=now()
  where session_id=p_session_id returning * into v_state;
 update public.strat_meet_sessions set last_activity_at=now(),expires_at=greatest(expires_at,now()+interval '2 hours')
  where id=p_session_id;
 return v_state;
end;
$$;

revoke all on function public.strat_meet_commit_focus(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_focus(uuid,jsonb,bigint) to authenticated;
