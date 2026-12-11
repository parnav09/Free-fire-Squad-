-- Expire ended Strat Meet boards after the documented 24-hour export grace window.

-- This is a service-role-only worker RPC; it never deletes team, map, character,
-- pet, or personal-draft data. Uploaded files are handed to the existing scoped
-- storage-cleanup outbox.
alter table public.strat_meet_sessions
  add column if not exists board_expired_at timestamptz;

-- Only the Team Owner may reopen an ended board for export during its grace window.
drop policy if exists strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state;
create policy strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state
for select to authenticated
using (
  exists(
    select 1
    from public.strat_meet_sessions s
    join public.teams t on t.id=s.team_id
    where s.id=strat_meet_live_state.session_id
      and s.status='ended'
      and s.ended_at>now()-interval '24 hours'
      and s.board_expired_at is null
      and t.owner_id=(select auth.uid())
  )
);

-- Private image assets stay readable by the Team Owner for the same export grace window.
drop policy if exists strat_meet_asset_owner_recent_ended_select on storage.objects;
create policy strat_meet_asset_owner_recent_ended_select on storage.objects
for select to authenticated
using (
  bucket_id='strat-meet-assets'
  and name ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'
  and exists(
    select 1
    from public.strat_meet_sessions s
    join public.teams t on t.id=s.team_id
    where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
      and s.status='ended'
      and s.ended_at>now()-interval '24 hours'
      and s.board_expired_at is null
      and t.owner_id=(select auth.uid())
  )
);


create index if not exists strat_meet_ended_board_expiry_idx
  on public.strat_meet_sessions(ended_at,id)
  where status='ended' and ended_at is not null and board_expired_at is null;

create or replace function public.strat_meet_expire_ended_boards(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
  v_expired integer:=0;
  v_cleanup_items integer:=0;
  v_count integer:=0;
begin
  for v_session in
    select s.*
    from public.strat_meet_sessions s
    where s.status='ended'
      and s.ended_at is not null
      and s.ended_at<=now()-interval '24 hours'
      and s.board_expired_at is null
    order by s.ended_at,s.id
    limit least(greatest(coalesce(p_limit,20),1),50)
    for update skip locked
  loop
    select * into v_state
    from public.strat_meet_live_state
    where session_id=v_session.id
    for update;

    if v_state.session_id is not null then
      insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path)
      select v_session.id,v_state.board_generation,'strat-meet-assets',paths.object_path
      from (
        select distinct coalesce(payload->>'asset_path',payload->>'storage_path') as object_path
        from (
          select value as payload from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,'[]'::jsonb))
          union all
          select value as payload from jsonb_array_elements(coalesce(v_state.snapshot,'[]'::jsonb))
          union all
          select o.payload from public.strat_meet_operations o
            where o.session_id=v_session.id and o.board_generation=v_state.board_generation
          union all
          select h.before_payload from public.strat_meet_operation_history h
            where h.session_id=v_session.id and h.board_generation=v_state.board_generation
              and h.before_payload is not null
          union all
          select h.after_payload from public.strat_meet_operation_history h
            where h.session_id=v_session.id and h.board_generation=v_state.board_generation
              and h.after_payload is not null
        ) board_objects
        where coalesce(payload->>'asset_path',payload->>'storage_path')
          like 'strat-meet/'||v_session.id::text||'/%'
      ) paths
      on conflict(bucket_id,object_path) do update
        set status='pending',next_attempt_at=now(),updated_at=now(),last_error=null;
      get diagnostics v_count=row_count;
      v_cleanup_items:=v_cleanup_items+v_count;

      delete from public.strat_meet_operation_history where session_id=v_session.id;
      delete from public.strat_meet_operations where session_id=v_session.id;

      update public.strat_meet_live_state
      set board_generation=board_generation+1,
          snapshot='[]'::jsonb,
          operation_checkpoint_snapshot='[]'::jsonb,
          object_revisions='{}'::jsonb,
          operation_sequence_number=0,
          checkpoint_operation_sequence=0,
          sequence_number=sequence_number+1,
          checkpoint_snapshot_sequence_number=sequence_number+1,
          camera='{"zoom":1,"x":0,"y":0}'::jsonb,
          camera_sequence_number=camera_sequence_number+1,
          focus_state='{}'::jsonb,
          focus_sequence_number=focus_sequence_number+1,
          updated_by=null,
          updated_at=now()
      where session_id=v_session.id;
    end if;

    delete from public.strat_meet_tool_access where session_id=v_session.id;
    delete from public.strat_meet_handover_requests where session_id=v_session.id;

    update public.strat_meet_sessions
    set board_expired_at=now()
    where id=v_session.id and board_expired_at is null;

    if found then v_expired:=v_expired+1; end if;
  end loop;

  return jsonb_build_object(
    'expired_sessions',v_expired,
    'cleanup_items_queued',v_cleanup_items,
    'grace_period_hours',24
  );
end;
$$;

revoke all on function public.strat_meet_expire_ended_boards(integer) from public,anon,authenticated;
do $service_role_grant$
begin
  if exists(select 1 from pg_roles where rolname='service_role') then
    execute 'grant execute on function public.strat_meet_expire_ended_boards(integer) to service_role';
  end if;
end;
$service_role_grant$;

  and exists(
    select 1
    from public.strat_meet_sessions s
    join public.teams t on t.id=s.team_id
    where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
      and s.status='ended'
      and s.ended_at>now()-interval '24 hours'
      and s.board_expired_at is null
      and t.owner_id=(select auth.uid())
  )
);

-- Only the Team Owner may reopen an ended board for export during its grace window.
drop policy if exists strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state;
create policy strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state
for select to authenticated
using (
  exists(
    select 1
    from public.strat_meet_sessions s
    join public.teams t on t.id=s.team_id
    where s.id=strat_meet_live_state.session_id
      and s.status='ended'
      and s.ended_at>now()-interval '24 hours'
      and s.board_expired_at is null
      and t.owner_id=(select auth.uid())
  )
);
-- This is a service-role-only worker RPC; it never deletes team, map, character,
-- pet, or personal-draft data. Uploaded files are handed to the existing scoped
-- storage-cleanup outbox.
alter table public.strat_meet_sessions
  add column if not exists board_expired_at timestamptz;

create index if not exists strat_meet_ended_board_expiry_idx
  on public.strat_meet_sessions(ended_at,id)
  where status='ended' and ended_at is not null and board_expired_at is null;

create or replace function public.strat_meet_expire_ended_boards(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
  v_expired integer:=0;
  v_cleanup_items integer:=0;
  v_count integer:=0;
begin
  for v_session in
    select s.*
    from public.strat_meet_sessions s
    where s.status='ended'
      and s.ended_at is not null
      and s.ended_at<=now()-interval '24 hours'
      and s.board_expired_at is null
    order by s.ended_at,s.id
    limit least(greatest(coalesce(p_limit,20),1),50)
    for update skip locked
  loop
    select * into v_state
    from public.strat_meet_live_state
    where session_id=v_session.id
    for update;

    if v_state.session_id is not null then
      insert into public.strat_meet_storage_cleanup_outbox(session_id,board_generation,bucket_id,object_path)
      select v_session.id,v_state.board_generation,'strat-meet-assets',paths.object_path
      from (
        select distinct coalesce(payload->>'asset_path',payload->>'storage_path') as object_path
        from (
          select value as payload from jsonb_array_elements(coalesce(v_state.operation_checkpoint_snapshot,'[]'::jsonb))
          union all
          select value as payload from jsonb_array_elements(coalesce(v_state.snapshot,'[]'::jsonb))
          union all
          select o.payload from public.strat_meet_operations o
            where o.session_id=v_session.id and o.board_generation=v_state.board_generation
          union all
          select h.before_payload from public.strat_meet_operation_history h
            where h.session_id=v_session.id and h.board_generation=v_state.board_generation
              and h.before_payload is not null
          union all
          select h.after_payload from public.strat_meet_operation_history h
            where h.session_id=v_session.id and h.board_generation=v_state.board_generation
              and h.after_payload is not null
        ) board_objects
        where coalesce(payload->>'asset_path',payload->>'storage_path')
          like 'strat-meet/'||v_session.id::text||'/%'
      ) paths
      on conflict(bucket_id,object_path) do update
        set status='pending',next_attempt_at=now(),updated_at=now(),last_error=null;
      get diagnostics v_count=row_count;
      v_cleanup_items:=v_cleanup_items+v_count;

      delete from public.strat_meet_operation_history where session_id=v_session.id;
      delete from public.strat_meet_operations where session_id=v_session.id;

      update public.strat_meet_live_state
      set board_generation=board_generation+1,
          snapshot='[]'::jsonb,
          operation_checkpoint_snapshot='[]'::jsonb,
          object_revisions='{}'::jsonb,
          operation_sequence_number=0,
          checkpoint_operation_sequence=0,
          sequence_number=sequence_number+1,
          checkpoint_snapshot_sequence_number=sequence_number+1,
          camera='{"zoom":1,"x":0,"y":0}'::jsonb,
          camera_sequence_number=camera_sequence_number+1,
          focus_state='{}'::jsonb,
          focus_sequence_number=focus_sequence_number+1,
          updated_by=null,
          updated_at=now()
      where session_id=v_session.id;
    end if;

    delete from public.strat_meet_tool_access where session_id=v_session.id;
    delete from public.strat_meet_handover_requests where session_id=v_session.id;

    update public.strat_meet_sessions
    set board_expired_at=now()
    where id=v_session.id and board_expired_at is null;

    if found then v_expired:=v_expired+1; end if;
  end loop;

  return jsonb_build_object(
    'expired_sessions',v_expired,
    'cleanup_items_queued',v_cleanup_items,
    'grace_period_hours',24
  );
end;
$$;

revoke all on function public.strat_meet_expire_ended_boards(integer) from public,anon,authenticated;
do $service_role_grant$
begin
  if exists(select 1 from pg_roles where rolname='service_role') then
    execute 'grant execute on function public.strat_meet_expire_ended_boards(integer) to service_role';
  end if;
end;
$service_role_grant$;
