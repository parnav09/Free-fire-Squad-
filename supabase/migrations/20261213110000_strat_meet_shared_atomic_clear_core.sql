-- One shared atomic board-clear core is used by Owner Clear and scheduled expiry.
create or replace function public.strat_meet_clear_board_core(
 p_session_id uuid,p_map_id text,p_expected_generation bigint,p_allow_ended boolean default false
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_cleanup_count integer:=0;
 v_new_generation bigint;
 v_new_sequence bigint;
begin
 if p_session_id is null or p_map_id is null or length(p_map_id)>64
   or p_expected_generation is null or p_expected_generation<1 then
  raise exception 'board_clear_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null then raise exception 'meeting_not_found' using errcode='P0002'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 if coalesce(p_allow_ended,false) then
  if v_session.status<>'ended'
   or coalesce(v_session.board_export_deadline,v_session.ended_at+public.strat_meet_ended_board_grace_interval())>now()
   or v_session.board_expired_at is not null then
   raise exception 'board_not_expired_for_cleanup' using errcode='55000';
  end if;
 else
  if v_session.status<>'active' or v_session.expires_at<=now() then
   raise exception 'meeting_not_active' using errcode='55000';
  end if;
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 if v_state.board_generation=p_expected_generation+1
   and v_state.operation_sequence_number=0
   and coalesce(v_state.snapshot,'[]'::jsonb)='[]'::jsonb
   and coalesce(v_state.operation_checkpoint_snapshot,'[]'::jsonb)='[]'::jsonb then
  return jsonb_build_object('session_id',p_session_id,'map_id',p_map_id,
   'board_generation',v_state.board_generation,'sequence_number',v_state.sequence_number,
   'cleared',true,'duplicate',true,'cleanup_items_queued',0);
 end if;
 if v_state.board_generation<>p_expected_generation then
  raise exception 'board_generation_conflict' using errcode='40001',
   detail=jsonb_build_object('expected',p_expected_generation,'current',v_state.board_generation)::text;
 end if;
 insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path)
 select p_session_id,v_state.board_generation,'strat-meet-assets',paths.object_path
 from (
  select distinct coalesce(payload->>'asset_path',payload->>'storage_path') as object_path
  from (
   select value as payload from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,'[]'::jsonb))
   union all
   select value as payload from jsonb_array_elements(coalesce(v_state.snapshot,'[]'::jsonb))
   union all
   select o.payload from public.strat_meet_operations o
    where o.session_id=p_session_id and o.board_generation=v_state.board_generation
   union all
   select h.before_payload from public.strat_meet_operation_history h
    where h.session_id=p_session_id and h.board_generation=v_state.board_generation and h.before_payload is not null
   union all
   select h.after_payload from public.strat_meet_operation_history h
    where h.session_id=p_session_id and h.board_generation=v_state.board_generation and h.after_payload is not null
  ) board_objects
  where coalesce(payload->>'asset_path',payload->>'storage_path') like 'strat-meet/'||p_session_id::text||'/%'
 ) paths
 on conflict(bucket_id,object_path) do update
  set status='pending',next_attempt_at=now(),updated_at=now(),last_error=null;
 get diagnostics v_cleanup_count=row_count;
 delete from public.strat_meet_operation_history where session_id=p_session_id;
 delete from public.strat_meet_operations where session_id=p_session_id;
 v_new_generation:=v_state.board_generation+1;
 v_new_sequence:=v_state.sequence_number+1;
 update public.strat_meet_live_state
 set board_generation=v_new_generation,snapshot='[]'::jsonb,operation_checkpoint_snapshot='[]'::jsonb,
  object_revisions='{}'::jsonb,operation_sequence_number=0,checkpoint_operation_sequence=0,
  sequence_number=v_new_sequence,checkpoint_snapshot_sequence_number=v_new_sequence,
  camera='{"zoom":1,"x":0,"y":0}'::jsonb,camera_sequence_number=camera_sequence_number+1,
  focus_state='{}'::jsonb,focus_sequence_number=focus_sequence_number+1,
  updated_by=auth.uid(),updated_at=now()
 where session_id=p_session_id;
 return jsonb_build_object('session_id',p_session_id,'map_id',p_map_id,
  'previous_generation',v_state.board_generation,'board_generation',v_new_generation,
  'sequence_number',v_new_sequence,'cleared',true,'duplicate',false,'cleanup_items_queued',v_cleanup_count);
end;
$$;
revoke all on function public.strat_meet_clear_board_core(uuid,text,bigint,boolean) from public,anon,authenticated;

create or replace function public.strat_meet_clear_board(
 p_session_id uuid,p_map_id text,p_expected_generation bigint
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_session public.strat_meet_sessions;v_owner uuid;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_map_id is null or p_expected_generation is null then
  raise exception 'board_clear_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
 return public.strat_meet_clear_board_core(p_session_id,p_map_id,p_expected_generation,false);
end;
$$;
revoke all on function public.strat_meet_clear_board(uuid,text,bigint) from public,anon;
grant execute on function public.strat_meet_clear_board(uuid,text,bigint) to authenticated;

create or replace function public.strat_meet_expire_ended_boards(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_result jsonb;
 v_expired integer:=0;
 v_marked_ended integer:=0;
 v_cleanup_items integer:=0;
 v_limit integer:=least(greatest(coalesce(p_limit,20),1),50);
begin
 with expired_active as (
  select id from public.strat_meet_sessions
  where status='active' and expires_at<=now()
  order by expires_at,id limit v_limit for update skip locked
 )
 update public.strat_meet_sessions s
 set status='ended',ended_at=coalesce(s.ended_at,s.expires_at)
 from expired_active e where s.id=e.id;
 get diagnostics v_marked_ended=row_count;
 for v_session in
  select s.* from public.strat_meet_sessions s
  where s.status='ended'
   and coalesce(s.board_export_deadline,s.ended_at+public.strat_meet_ended_board_grace_interval())<=now()
   and s.board_expired_at is null
  order by s.ended_at,s.id limit v_limit for update skip locked
 loop
  select * into v_state from public.strat_meet_live_state where session_id=v_session.id for update;
  if v_state.session_id is not null then
   v_result:=public.strat_meet_clear_board_core(v_session.id,v_session.map_id,v_state.board_generation,true);
   v_cleanup_items:=v_cleanup_items+coalesce((v_result->>'cleanup_items_queued')::integer,0);
  end if;
  delete from public.strat_meet_tool_access where session_id=v_session.id;
  delete from public.strat_meet_handover_requests where session_id=v_session.id;
  update public.strat_meet_sessions set board_expired_at=now()
   where id=v_session.id and board_expired_at is null;
  if found then v_expired:=v_expired+1; end if;
 end loop;
 return jsonb_build_object('expired_sessions',v_expired,'expired_active_sessions_marked',v_marked_ended,
  'cleanup_items_queued',v_cleanup_items,
  'grace_period_hours',extract(epoch from public.strat_meet_ended_board_grace_interval())/3600);
end;
$$;
revoke all on function public.strat_meet_expire_ended_boards(integer) from public,anon,authenticated;
do $service_role_expiry_grant$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_expire_ended_boards(integer) to service_role';
 end if;
end;
$service_role_expiry_grant$;
