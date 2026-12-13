-- Bind Owner save confirmation to the exact durable board sequence, not only its generation.
alter table public.strat_meet_export_handoffs
 add column if not exists board_sequence_number bigint not null default 0 check(board_sequence_number>=0);

drop function if exists public.strat_meet_confirm_export_and_clear_board(uuid,text,bigint,uuid);
create or replace function public.strat_meet_register_export_handoff(
 p_session_id uuid,p_map_id text,p_expected_generation bigint,p_export_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_owner uuid;
 v_existing public.strat_meet_export_handoffs;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_export_id is null or p_map_id is null or length(p_map_id)>64
   or p_expected_generation is null or p_expected_generation<1 then
  raise exception 'export_handoff_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 if v_state.board_generation<>p_expected_generation then
  raise exception 'board_generation_conflict' using errcode='40001',
   detail=jsonb_build_object('expected_generation',p_expected_generation,'current_generation',v_state.board_generation)::text;
 end if;
 insert into public.strat_meet_export_handoffs(export_id,session_id,map_id,board_generation,board_sequence_number,created_by)
 values(p_export_id,p_session_id,p_map_id,p_expected_generation,v_state.operation_sequence_number,auth.uid())
 on conflict(export_id) do nothing;
 select * into v_existing from public.strat_meet_export_handoffs where export_id=p_export_id for update;
 if v_existing.session_id<>p_session_id or v_existing.map_id<>p_map_id
   or v_existing.board_generation<>p_expected_generation
   or v_existing.board_sequence_number<>v_state.operation_sequence_number
   or v_existing.created_by<>auth.uid()
   or v_existing.state not in ('handoff_started','owner_confirmed','cleared') then
  raise exception 'export_handoff_id_conflict' using errcode='23505';
 end if;
 return jsonb_build_object('export_id',p_export_id,'board_generation',v_existing.board_generation,
  'operation_sequence_number',v_existing.board_sequence_number,'state',v_existing.state);
end;
$$;
revoke all on function public.strat_meet_register_export_handoff(uuid,text,bigint,uuid) from public,anon;
grant execute on function public.strat_meet_register_export_handoff(uuid,text,bigint,uuid) to authenticated;

create or replace function public.strat_meet_confirm_export_and_clear_board(
 p_session_id uuid,p_map_id text,p_expected_generation bigint,p_expected_operation_sequence bigint,p_export_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_owner uuid;
 v_export public.strat_meet_export_handoffs;
 v_result jsonb;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_export_id is null or p_map_id is null
   or p_expected_generation is null or p_expected_generation<1
   or p_expected_operation_sequence is null or p_expected_operation_sequence<0 then
  raise exception 'export_clear_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 select * into v_export from public.strat_meet_export_handoffs where export_id=p_export_id for update;
 if v_export.export_id is null or v_export.session_id<>p_session_id or v_export.map_id<>p_map_id
   or v_export.created_by<>auth.uid() or v_export.board_generation<>p_expected_generation
   or v_export.board_sequence_number<>p_expected_operation_sequence then
  raise exception 'export_handoff_not_found' using errcode='P0002';
 end if;
 if v_export.state not in ('handoff_started','owner_confirmed','cleared') then
  raise exception 'export_handoff_not_confirmable' using errcode='55000';
 end if;
 -- Idempotent retry is accepted only when this exact export already cleared
 -- this generation and the board has not advanced again.
 if v_export.state='cleared'
   and v_state.board_generation=p_expected_generation+1
   and v_state.operation_sequence_number=0
   and coalesce(v_state.snapshot,'[]'::jsonb)='[]'::jsonb
   and coalesce(v_state.operation_checkpoint_snapshot,'[]'::jsonb)='[]'::jsonb then
  return jsonb_build_object('export_id',p_export_id,'board_generation',v_state.board_generation,
   'operation_sequence_number',v_state.operation_sequence_number,'save_confirmed',true,'cleared',true,'duplicate',true);
 end if;
 if v_state.board_generation<>p_expected_generation then
  raise exception 'board_generation_conflict' using errcode='40001',
   detail=jsonb_build_object('expected',p_expected_generation,'current',v_state.board_generation)::text;
 end if;
 if v_state.operation_sequence_number<>p_expected_operation_sequence then
  raise exception 'board_changed_after_export' using errcode='40001',
   detail=jsonb_build_object('export_sequence',p_expected_operation_sequence,'current_sequence',v_state.operation_sequence_number)::text;
 end if;
 if v_export.state='handoff_started' then
  update public.strat_meet_export_handoffs set state='owner_confirmed',confirmed_at=now()
   where export_id=p_export_id;
 end if;
 v_result:=public.strat_meet_clear_board(p_session_id,p_map_id,p_expected_generation);
 update public.strat_meet_export_handoffs set state='cleared',cleared_at=coalesce(cleared_at,now())
  where export_id=p_export_id;
 return v_result||jsonb_build_object('export_id',p_export_id,'save_confirmed',true);
end;
$$;
revoke all on function public.strat_meet_confirm_export_and_clear_board(uuid,text,bigint,bigint,uuid) from public,anon;
grant execute on function public.strat_meet_confirm_export_and_clear_board(uuid,text,bigint,bigint,uuid) to authenticated;

-- Operator recovery for exhausted items is explicit and service-role only; it
-- preserves the prior error and restarts a bounded eight-attempt retry cycle.
create or replace function public.strat_meet_requeue_failed_storage_cleanup(p_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_row public.strat_meet_storage_cleanup_outbox;
begin
 if p_id is null then raise exception 'cleanup_item_required' using errcode='22023'; end if;
 select * into v_row from public.strat_meet_storage_cleanup_outbox where id=p_id for update;
 if v_row.id is null then raise exception 'cleanup_item_missing' using errcode='P0002'; end if;
 if v_row.status<>'failed' then
  return jsonb_build_object('id',p_id,'status',v_row.status,'requeued',false);
 end if;
 update public.strat_meet_storage_cleanup_outbox
 set status='pending',attempts=0,next_attempt_at=now(),updated_at=now(),
  last_error=left('Manually requeued after exhausted retry cycle. Previous error: '||coalesce(v_row.last_error,'unknown'),500)
 where id=p_id;
 return jsonb_build_object('id',p_id,'status','pending','requeued',true);
end;
$$;
revoke all on function public.strat_meet_requeue_failed_storage_cleanup(uuid) from public,anon,authenticated;
do $grant_cleanup_requeue$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_requeue_failed_storage_cleanup(uuid) to service_role';
 end if;
end;
$grant_cleanup_requeue$;
