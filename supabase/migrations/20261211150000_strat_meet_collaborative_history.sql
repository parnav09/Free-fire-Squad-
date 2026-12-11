-- Durable collaborative undo/redo for accepted Strat Meet operations.
create table if not exists public.strat_meet_operation_history (
 session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
 op_id uuid not null, actor_id uuid not null references auth.users(id),
 operation_sequence bigint not null check(operation_sequence>0),
 board_generation bigint not null check(board_generation>=1),
 operation_type text not null check(operation_type in ('create','update','move','resize','rotate','delete','restore','reorder','group','ungroup','lock','unlock')),
 object_id text not null check(length(object_id) between 1 and 100),
 expected_revision bigint not null check(expected_revision>0),
 before_payload jsonb, after_payload jsonb, before_index integer, after_index integer,
 history_state text not null default 'applied' check(history_state in ('applied','undone','discarded')),
 undo_op_id uuid, redo_op_id uuid, updated_at timestamptz not null default now(),
 primary key(session_id,op_id),
 foreign key(session_id,op_id) references public.strat_meet_operations(session_id,op_id) on delete cascade,
 check(before_index is null or before_index between 0 and 249),
 check(after_index is null or after_index between 0 and 249),
 check(before_payload is null or pg_column_size(before_payload)<=500000),
 check(after_payload is null or pg_column_size(after_payload)<=500000)
);
create index if not exists strat_meet_operation_history_actor_idx on public.strat_meet_operation_history(session_id,actor_id,operation_sequence desc);
alter table public.strat_meet_operation_history enable row level security;
revoke all on public.strat_meet_operation_history from public,anon,authenticated;

create or replace function public.strat_meet_append_operation_with_history(
 p_session_id uuid,p_op_id uuid,p_client_id uuid,p_client_sequence bigint,
 p_board_generation bigint,p_base_revision bigint,p_operation_type text,
 p_object_id text,p_payload jsonb,p_before_payload jsonb,p_before_index integer default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_ack jsonb; v_actor uuid:=auth.uid(); v_sequence bigint; v_revision bigint;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if (p_before_payload is not null and pg_column_size(p_before_payload)>500000)
    or (p_before_index is not null and p_before_index not between 0 and 249) then
  raise exception 'operation_history_payload_invalid' using errcode='22023';
 end if;
 v_ack:=public.strat_meet_append_operation_v2(p_session_id,p_op_id,p_client_id,p_client_sequence,p_board_generation,p_base_revision,p_operation_type,p_object_id,p_payload);
 if coalesce((v_ack->>'duplicate')::boolean,false)=false then
  update public.strat_meet_operation_history set history_state='discarded',updated_at=now()
   where session_id=p_session_id and actor_id=v_actor and board_generation=p_board_generation and history_state='undone';
 end if;
 v_sequence:=(v_ack->>'operation_sequence')::bigint; v_revision:=(v_ack->>'object_revision')::bigint;
 insert into public.strat_meet_operation_history(session_id,op_id,actor_id,operation_sequence,board_generation,operation_type,object_id,expected_revision,before_payload,after_payload,before_index,after_index)
 values(p_session_id,p_op_id,v_actor,v_sequence,p_board_generation,p_operation_type,p_object_id,v_revision,p_before_payload,case when p_operation_type='delete' then null else p_payload end,p_before_index,case when p_operation_type='reorder' then (p_payload->>'index')::integer else null end)
 on conflict(session_id,op_id) do nothing;
 return v_ack;
end;
$$;

create or replace function public.strat_meet_history_status(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_generation bigint; v_undo public.strat_meet_operation_history; v_redo public.strat_meet_operation_history; v_current bigint;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then return jsonb_build_object('can_undo',false,'can_redo',false,'undo_op_id',null,'redo_op_id',null); end if;
 select board_generation into v_generation from public.strat_meet_live_state where session_id=p_session_id;
 select h.* into v_undo from public.strat_meet_operation_history h where h.session_id=p_session_id and h.actor_id=v_actor and h.board_generation=v_generation and h.history_state='applied' order by h.operation_sequence desc limit 1;
 if v_undo.op_id is not null then
  select coalesce(max(object_revision),0) into v_current from public.strat_meet_operations where session_id=p_session_id and board_generation=v_generation and object_id=v_undo.object_id;
  if v_current<>v_undo.expected_revision then v_undo.op_id:=null; end if;
 end if;
 select h.* into v_redo from public.strat_meet_operation_history h where h.session_id=p_session_id and h.actor_id=v_actor and h.board_generation=v_generation and h.history_state='undone' and h.undo_op_id is not null order by h.updated_at desc limit 1;
 if v_redo.op_id is not null then
  select coalesce(max(object_revision),0) into v_current from public.strat_meet_operations where session_id=p_session_id and board_generation=v_generation and object_id=v_redo.object_id;
  if v_current<>v_redo.expected_revision then v_redo.op_id:=null; end if;
 end if;
 return jsonb_build_object('can_undo',v_undo.op_id is not null,'undo_op_id',v_undo.op_id,'can_redo',v_redo.op_id is not null,'redo_op_id',v_redo.op_id);
end;
$$;

create or replace function public.strat_meet_history_action(
 p_session_id uuid,p_action text,p_op_id uuid,p_compensation_op_id uuid,p_client_id uuid,p_client_sequence bigint,p_board_generation bigint
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_session public.strat_meet_sessions; v_state public.strat_meet_live_state; v_history public.strat_meet_operation_history;
 v_current_revision bigint; v_operation_type text; v_payload jsonb; v_ack jsonb; v_new_revision bigint; v_existing public.strat_meet_operations;
begin
 if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_action not in ('undo','redo') or p_op_id is null or p_compensation_op_id is null or p_client_id is null or p_client_sequence is null or p_client_sequence<1 then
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
 -- A retry with the same compensation ID returns the already accepted operation.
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
 select coalesce(max(object_revision),0) into v_current_revision from public.strat_meet_operations where session_id=p_session_id and board_generation=p_board_generation and object_id=v_history.object_id;
 if v_current_revision<>v_history.expected_revision then raise exception 'object_revision_conflict' using errcode='40001',detail=jsonb_build_object('expected',v_history.expected_revision,'current',v_current_revision)::text; end if;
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
 v_ack:=public.strat_meet_append_operation_v2(p_session_id,p_compensation_op_id,p_client_id,p_client_sequence,p_board_generation,v_current_revision,v_operation_type,v_history.object_id,v_payload);
 v_new_revision:=(v_ack->>'object_revision')::bigint;
 -- Only this actor's own history for this object advances with their accepted compensation.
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

-- A clear-generation transition deletes the old journal and its cascading undo history.
create or replace function public.strat_meet_clear_operation_history_on_generation_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.board_generation is distinct from old.board_generation then
  delete from public.strat_meet_operations where session_id=new.session_id;
 end if;
 return new;
end;
$$;
drop trigger if exists strat_meet_clear_operation_history_on_generation_change on public.strat_meet_live_state;
create trigger strat_meet_clear_operation_history_on_generation_change
after update of board_generation on public.strat_meet_live_state
for each row execute function public.strat_meet_clear_operation_history_on_generation_change();
revoke all on function public.strat_meet_clear_operation_history_on_generation_change() from public,anon,authenticated;
