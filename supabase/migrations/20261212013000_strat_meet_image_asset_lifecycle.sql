-- Complete private image editing metadata and safe lifecycle cleanup.
-- Preserve the original validator by wrapping it and storing only image-specific
-- extension fields after the existing authorization, generation and object checks.
alter function public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb)
 rename to strat_meet_append_operation_legacy;
revoke all on function public.strat_meet_append_operation_legacy(uuid,uuid,uuid,bigint,bigint,text,text,jsonb)
 from public,anon,authenticated;

create or replace function public.strat_meet_append_operation(
 p_session_id uuid,p_op_id uuid,p_client_id uuid,p_client_sequence bigint,
 p_board_generation bigint,p_operation_type text,p_object_id text,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_image_fields jsonb;
 v_clean_payload jsonb;
 v_result jsonb;
 v_current jsonb;
 v_reapply_asset_path text;
 v_asset_path text;
begin
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then
  raise exception 'board_operation_invalid' using errcode='22023';
 end if;
 v_image_fields:=p_payload-array['cropX','cropY','cropZoom','flipX','flipY','imageWidth','imageHeight','aspectRatioLocked'];
 v_clean_payload:=p_payload-array['cropX','cropY','cropZoom','flipX','flipY','imageWidth','imageHeight','aspectRatioLocked'];
 v_asset_path:=p_payload->>'asset_path';

 if (p_payload ? 'cropX' and (jsonb_typeof(p_payload->'cropX')<>'number' or (p_payload->>'cropX')::numeric not between 0 and 1))
  or (p_payload ? 'cropY' and (jsonb_typeof(p_payload->'cropY')<>'number' or (p_payload->>'cropY')::numeric not between 0 and 1))
  or (p_payload ? 'cropZoom' and (jsonb_typeof(p_payload->'cropZoom')<>'number' or (p_payload->>'cropZoom')::numeric not between 1 and 3))
  or (p_payload ? 'flipX' and jsonb_typeof(p_payload->'flipX')<>'boolean')
  or (p_payload ? 'flipY' and jsonb_typeof(p_payload->'flipY')<>'boolean')
  or (p_payload ? 'aspectRatioLocked' and jsonb_typeof(p_payload->'aspectRatioLocked')<>'boolean')
  or (p_payload ? 'imageWidth' and (jsonb_typeof(p_payload->'imageWidth')<>'number' or (p_payload->>'imageWidth')::numeric not between .25 and 2.5))
  or (p_payload ? 'imageHeight' and (jsonb_typeof(p_payload->'imageHeight')<>'number' or (p_payload->>'imageHeight')::numeric not between .25 and 2.5)) then
  raise exception 'board_image_edit_metadata_invalid' using errcode='22023';
 end if;

 if v_image_fields<>'{}'::jsonb then
  if p_operation_type in ('create','restore') then
   if coalesce(p_payload->>'kind','')<>'image' then
    raise exception 'board_image_edit_requires_image_object' using errcode='22023';
   end if;
  elsif p_operation_type in ('update','move','resize','rotate','group','ungroup','lock','unlock') then
   v_current:=public.strat_meet_history_current_object(p_session_id,p_board_generation,p_object_id)->'object';
   if v_current is null or coalesce(v_current->>'kind','')<>'image' then
    raise exception 'board_image_edit_requires_image_object' using errcode='22023';
   end if;
  else
   raise exception 'board_image_edit_operation_invalid' using errcode='22023';
  end if;
 end if;

 -- Undo/redo can legitimately restore a path uploaded by another editor.
 -- Only allow that exception when the exact path is present in this object's
 -- server-authored collaborative history for this same session.
 if v_asset_path is not null
  and v_asset_path not like 'strat-meet/'||p_session_id::text||'/'||auth.uid()::text||'/%' then
  if p_operation_type not in ('update','restore')
   or not exists(select 1 from public.strat_meet_operation_history h
     where h.session_id=p_session_id and h.object_id=p_object_id
      and (h.before_payload->>'asset_path'=v_asset_path or h.after_payload->>'asset_path'=v_asset_path)) then
   raise exception 'board_image_asset_path_not_owned_or_historical' using errcode='42501';
  end if;
  v_reapply_asset_path:=v_asset_path;
  v_clean_payload:=v_clean_payload-'asset_path';
  if p_operation_type='restore' and not (v_clean_payload ? 'imageData') then
   v_clean_payload:=v_clean_payload||jsonb_build_object('imageData','');
  end if;
 end if;

 v_result:=public.strat_meet_append_operation_legacy(
  p_session_id,p_op_id,p_client_id,p_client_sequence,p_board_generation,
  p_operation_type,p_object_id,v_clean_payload
 );
 if (v_image_fields<>'{}'::jsonb or v_reapply_asset_path is not null)
  and not coalesce((v_result->>'duplicate')::boolean,false) then
  update public.strat_meet_operations
   set payload=(payload-'imageData')
     ||case when v_reapply_asset_path is not null then jsonb_build_object('asset_path',v_reapply_asset_path) else '{}'::jsonb end
     ||v_image_fields
   where session_id=p_session_id and op_id=p_op_id;
 end if;
 return v_result;
end;
$$;
revoke all on function public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb) from public,anon;
grant execute on function public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb) to authenticated;

-- Register every uploaded object before it is attached to a board operation.
-- Unattached uploads become collectible after a one-hour grace period; live board
-- and undo references are checked again by the claim RPC before deletion.
create or replace function public.strat_meet_register_asset_cleanup_candidate(
 p_session_id uuid,p_object_path text
) returns jsonb language plpgsql security definer set search_path=''
as $
declare v_session public.strat_meet_sessions;v_state public.strat_meet_live_state;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then
  raise exception 'board_edit_not_authorized' using errcode='42501';
 end if;
 if p_object_path is null or length(p_object_path)>200
  or p_object_path not like 'strat-meet/'||p_session_id::text||'/'||auth.uid()::text||'/%'
  or p_object_path !~* ('^strat-meet/'||p_session_id::text||'/'||auth.uid()::text||'/[a-z0-9._-]{1,120}create or replace function public.strat_meet_queue_replaced_image_asset()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_old_path text;v_new_path text;
begin
 v_old_path:=new.before_payload->>'asset_path';
 v_new_path:=new.after_payload->>'asset_path';
 if v_old_path is not null and v_old_path is distinct from v_new_path
  and v_old_path like 'strat-meet/'||new.session_id::text||'/%'
  and v_old_path ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$' then
  insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path)
  values(new.session_id,new.board_generation,'strat-meet-assets',v_old_path)
  on conflict(bucket_id,object_path) do nothing;
 end if;
 return new;
end;
$$;
drop trigger if exists strat_meet_queue_replaced_image_asset on public.strat_meet_operation_history;
create trigger strat_meet_queue_replaced_image_asset
 after insert on public.strat_meet_operation_history
 for each row execute function public.strat_meet_queue_replaced_image_asset();

-- Do not collect an asset while any current or undoable board state still needs it.
create or replace function public.strat_meet_claim_storage_cleanup(p_limit integer default 20)
returns table(id uuid,session_id uuid,bucket_id text,object_path text,attempts integer)
language plpgsql security definer set search_path=''
as $$
begin
 update public.strat_meet_storage_cleanup_outbox
 set status='failed',last_error=coalesce(last_error,'cleanup worker lease expired at retry limit'),updated_at=now()
 where status='processing' and updated_at<now()-interval '5 minutes' and attempts>=8;

 return query
 with due as (
  select o.id from public.strat_meet_storage_cleanup_outbox o
  where o.attempts<8 and (
    (o.status='pending' and o.next_attempt_at<=now())
    or (o.status='processing' and o.updated_at<now()-interval '5 minutes')
  )
  and not exists(
   select 1 from public.strat_meet_live_state s
   where s.session_id=o.session_id and s.board_generation=o.board_generation
    and (
     exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.snapshot)='array' then s.snapshot else '[]'::jsonb end) item
       where item->>'asset_path'=o.object_path)
     or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.operation_checkpoint_snapshot)='array' then s.operation_checkpoint_snapshot else '[]'::jsonb end) item
       where item->>'asset_path'=o.object_path)
     or exists(select 1 from public.strat_meet_operations op
       where op.session_id=o.session_id and op.board_generation=o.board_generation
        and op.operation_sequence>s.checkpoint_operation_sequence and op.payload->>'asset_path'=o.object_path)
     or exists(select 1 from public.strat_meet_operation_history h
       where h.session_id=o.session_id and h.board_generation=o.board_generation
        and h.history_state in ('applied','undone')
        and (h.before_payload->>'asset_path'=o.object_path or h.after_payload->>'asset_path'=o.object_path))
    )
  )
  order by o.next_attempt_at,o.created_at
  limit least(greatest(coalesce(p_limit,20),1),50)
  for update skip locked
 )
 update public.strat_meet_storage_cleanup_outbox o
 set status='processing',attempts=o.attempts+1,updated_at=now(),last_error=null
 from due where o.id=due.id
 returning o.id,o.session_id,o.bucket_id,o.object_path,o.attempts;
end;
$$;
revoke all on function public.strat_meet_claim_storage_cleanup(integer) from public,anon,authenticated;
do $service_role_image_cleanup_grants$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_claim_storage_cleanup(integer) to service_role';
 end if;
end;
$service_role_image_cleanup_grants$;
) then
  raise exception 'board_image_asset_path_invalid' using errcode='22023';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path,next_attempt_at)
 values(p_session_id,v_state.board_generation,'strat-meet-assets',p_object_path,now()+interval '1 hour')
 on conflict(bucket_id,object_path) do nothing;
 return jsonb_build_object('registered',true,'grace_seconds',3600,'board_generation',v_state.board_generation);
end;
$;
revoke all on function public.strat_meet_register_asset_cleanup_candidate(uuid,text) from public,anon;
grant execute on function public.strat_meet_register_asset_cleanup_candidate(uuid,text) to authenticated;

-- Queue old image paths from server-verified history, not from client-supplied deletes.
create or replace function public.strat_meet_queue_replaced_image_asset()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_old_path text;v_new_path text;
begin
 v_old_path:=new.before_payload->>'asset_path';
 v_new_path:=new.after_payload->>'asset_path';
 if v_old_path is not null and v_old_path is distinct from v_new_path
  and v_old_path like 'strat-meet/'||new.session_id::text||'/%'
  and v_old_path ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$' then
  insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path)
  values(new.session_id,new.board_generation,'strat-meet-assets',v_old_path)
  on conflict(bucket_id,object_path) do nothing;
 end if;
 return new;
end;
$$;
drop trigger if exists strat_meet_queue_replaced_image_asset on public.strat_meet_operation_history;
create trigger strat_meet_queue_replaced_image_asset
 after insert on public.strat_meet_operation_history
 for each row execute function public.strat_meet_queue_replaced_image_asset();

-- Do not collect an asset while any current or undoable board state still needs it.
create or replace function public.strat_meet_claim_storage_cleanup(p_limit integer default 20)
returns table(id uuid,session_id uuid,bucket_id text,object_path text,attempts integer)
language plpgsql security definer set search_path=''
as $$
begin
 update public.strat_meet_storage_cleanup_outbox
 set status='failed',last_error=coalesce(last_error,'cleanup worker lease expired at retry limit'),updated_at=now()
 where status='processing' and updated_at<now()-interval '5 minutes' and attempts>=8;

 return query
 with due as (
  select o.id from public.strat_meet_storage_cleanup_outbox o
  where o.attempts<8 and (
    (o.status='pending' and o.next_attempt_at<=now())
    or (o.status='processing' and o.updated_at<now()-interval '5 minutes')
  )
  and not exists(
   select 1 from public.strat_meet_live_state s
   where s.session_id=o.session_id and s.board_generation=o.board_generation
    and (
     exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.snapshot)='array' then s.snapshot else '[]'::jsonb end) item
       where item->>'asset_path'=o.object_path)
     or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.operation_checkpoint_snapshot)='array' then s.operation_checkpoint_snapshot else '[]'::jsonb end) item
       where item->>'asset_path'=o.object_path)
     or exists(select 1 from public.strat_meet_operations op
       where op.session_id=o.session_id and op.board_generation=o.board_generation
        and op.operation_sequence>s.checkpoint_operation_sequence and op.payload->>'asset_path'=o.object_path)
     or exists(select 1 from public.strat_meet_operation_history h
       where h.session_id=o.session_id and h.board_generation=o.board_generation
        and h.history_state in ('applied','undone')
        and (h.before_payload->>'asset_path'=o.object_path or h.after_payload->>'asset_path'=o.object_path))
    )
  )
  order by o.next_attempt_at,o.created_at
  limit least(greatest(coalesce(p_limit,20),1),50)
  for update skip locked
 )
 update public.strat_meet_storage_cleanup_outbox o
 set status='processing',attempts=o.attempts+1,updated_at=now(),last_error=null
 from due where o.id=due.id
 returning o.id,o.session_id,o.bucket_id,o.object_path,o.attempts;
end;
$$;
revoke all on function public.strat_meet_claim_storage_cleanup(integer) from public,anon,authenticated;
do $service_role_image_cleanup_grants$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_claim_storage_cleanup(integer) to service_role';
 end if;
end;
$service_role_image_cleanup_grants$;
