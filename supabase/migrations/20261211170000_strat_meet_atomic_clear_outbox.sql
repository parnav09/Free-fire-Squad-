-- Owner-confirmed, generation-checked shared board clear with scoped cleanup outbox.
create table if not exists public.strat_meet_storage_cleanup_outbox(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null,
 board_generation bigint not null,
 bucket_id text not null,
 object_path text not null,
 status text not null default 'pending' check(status in ('pending','processing','completed','failed')),
 attempts integer not null default 0 check(attempts>=0),
 next_attempt_at timestamptz not null default now(),
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(bucket_id,object_path)
);
create index if not exists strat_meet_storage_cleanup_due_idx
 on public.strat_meet_storage_cleanup_outbox(status,next_attempt_at,created_at);
alter table public.strat_meet_storage_cleanup_outbox enable row level security;
revoke all on public.strat_meet_storage_cleanup_outbox from public,anon,authenticated;

create or replace function public.strat_meet_clear_board(
 p_session_id uuid,p_map_id text,p_expected_generation bigint
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_owner uuid;
 v_new_generation bigint;
 v_new_sequence bigint;
 v_cleanup_count integer:=0;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_map_id is null or length(p_map_id)>64 or p_expected_generation is null or p_expected_generation<1 then
  raise exception 'board_clear_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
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
   -- Preserve assets referenced only by authoritative before/after history patches.
   -- This covers images replaced or deleted after the last checkpoint.
   select h.before_payload from public.strat_meet_operation_history h
    where h.session_id=p_session_id and h.board_generation=v_state.board_generation
      and h.before_payload is not null
   union all
   select h.after_payload from public.strat_meet_operation_history h
    where h.session_id=p_session_id and h.board_generation=v_state.board_generation
      and h.after_payload is not null
  ) board_objects
  where coalesce(payload->>'asset_path',payload->>'storage_path') like 'strat-meet/'||p_session_id::text||'/%'
 ) paths
 on conflict(bucket_id,object_path) do update set status='pending',next_attempt_at=now(),updated_at=now();
 get diagnostics v_cleanup_count=row_count;
 -- Remove old-generation journal and collaborative history in the same transaction.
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
revoke all on function public.strat_meet_clear_board(uuid,text,bigint) from public,anon;
grant execute on function public.strat_meet_clear_board(uuid,text,bigint) to authenticated;


-- Service-role worker lease and bounded retry RPCs. Clients cannot read or mutate the outbox.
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

create or replace function public.strat_meet_complete_storage_cleanup(p_id uuid,p_error text default null)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_row public.strat_meet_storage_cleanup_outbox;v_next integer;
begin
 if p_id is null then raise exception 'cleanup_item_required' using errcode='22023'; end if;
 select * into v_row from public.strat_meet_storage_cleanup_outbox where id=p_id for update;
 if v_row.id is null then raise exception 'cleanup_item_missing' using errcode='P0002'; end if;
 if v_row.status<>'processing' then
  if v_row.status='completed' then return jsonb_build_object('id',p_id,'status','completed','duplicate',true); end if;
  raise exception 'cleanup_item_not_claimed' using errcode='55000';
 end if;
 if p_error is null or length(trim(p_error))=0 then
  update public.strat_meet_storage_cleanup_outbox
   set status='completed',last_error=null,updated_at=now() where id=p_id;
  return jsonb_build_object('id',p_id,'status','completed','duplicate',false);
 end if;
 if v_row.attempts>=8 then
  update public.strat_meet_storage_cleanup_outbox
   set status='failed',last_error=left(p_error,500),updated_at=now() where id=p_id;
  return jsonb_build_object('id',p_id,'status','failed','attempts',v_row.attempts);
 end if;
 v_next:=least(3600,(5*power(2,least(v_row.attempts,9)))::integer+floor(random()*5)::integer);
 update public.strat_meet_storage_cleanup_outbox
  set status='pending',last_error=left(p_error,500),next_attempt_at=now()+make_interval(secs=>v_next),updated_at=now()
  where id=p_id;
 return jsonb_build_object('id',p_id,'status','pending','attempts',v_row.attempts,'retry_after_seconds',v_next);
end;
$$;

revoke all on function public.strat_meet_claim_storage_cleanup(integer) from public,anon,authenticated;
revoke all on function public.strat_meet_complete_storage_cleanup(uuid,text) from public,anon,authenticated;
do $service_role_grants$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_claim_storage_cleanup(integer) to service_role';
  execute 'grant execute on function public.strat_meet_complete_storage_cleanup(uuid,text) to service_role';
 end if;
end;
$service_role_grants$;
