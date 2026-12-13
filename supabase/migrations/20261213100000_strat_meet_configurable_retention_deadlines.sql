-- Centralize ended-board grace and metadata retention; persist the actual export deadline.
create table if not exists public.strat_meet_retention_config(
 singleton boolean primary key default true check(singleton),
 ended_board_grace_hours integer not null default 24 check(ended_board_grace_hours between 1 and 168),
 completed_cleanup_retention_days integer not null default 30 check(completed_cleanup_retention_days between 7 and 180),
 export_handoff_retention_days integer not null default 30 check(export_handoff_retention_days between 7 and 180),
 session_tombstone_retention_days integer not null default 90 check(session_tombstone_retention_days between 30 and 730),
 updated_at timestamptz not null default now()
);
insert into public.strat_meet_retention_config(singleton) values(true) on conflict(singleton) do nothing;
alter table public.strat_meet_retention_config enable row level security;
revoke all on public.strat_meet_retention_config from public,anon,authenticated;
grant select,update on public.strat_meet_retention_config to service_role;

create or replace function public.strat_meet_ended_board_grace_interval()
returns interval language sql stable security definer set search_path=''
as $$
 select make_interval(hours=>c.ended_board_grace_hours)
 from public.strat_meet_retention_config c where c.singleton=true;
$$;
revoke all on function public.strat_meet_ended_board_grace_interval() from public,anon;
grant execute on function public.strat_meet_ended_board_grace_interval() to authenticated,service_role;

alter table public.strat_meet_sessions
 add column if not exists board_export_deadline timestamptz;

create or replace function public.strat_meet_set_board_export_deadline()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.status='ended' then
  if TG_OP='INSERT' then
   new.ended_at:=coalesce(new.ended_at,now());
   new.board_export_deadline:=coalesce(new.board_export_deadline,new.ended_at+public.strat_meet_ended_board_grace_interval());
  elsif old.status is distinct from 'ended' then
   new.ended_at:=coalesce(new.ended_at,now());
   new.board_export_deadline:=coalesce(new.board_export_deadline,new.ended_at+public.strat_meet_ended_board_grace_interval());
  elsif new.board_export_deadline is null and new.ended_at is not null then
   new.board_export_deadline:=new.ended_at+public.strat_meet_ended_board_grace_interval();
  end if;
 end if;
 return new;
end;
$$;
drop trigger if exists strat_meet_set_board_export_deadline on public.strat_meet_sessions;
create trigger strat_meet_set_board_export_deadline
 before insert or update of status,ended_at on public.strat_meet_sessions
 for each row execute function public.strat_meet_set_board_export_deadline();

update public.strat_meet_sessions
set board_export_deadline=ended_at+public.strat_meet_ended_board_grace_interval()
where status='ended' and ended_at is not null and board_export_deadline is null;

drop policy if exists strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state;
create policy strat_meet_live_state_owner_recent_ended_read on public.strat_meet_live_state
for select to authenticated
using (
 exists(
  select 1 from public.strat_meet_sessions s
  join public.teams t on t.id=s.team_id
  where s.id=strat_meet_live_state.session_id
   and s.status='ended'
   and coalesce(s.board_export_deadline,s.ended_at+public.strat_meet_ended_board_grace_interval())>now()
   and s.board_expired_at is null
   and t.owner_id=(select auth.uid())
 )
);

drop policy if exists strat_meet_asset_owner_recent_ended_select on storage.objects;
create policy strat_meet_asset_owner_recent_ended_select on storage.objects
for select to authenticated
using (
 bucket_id='strat-meet-assets'
 and name ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'
 and exists(
  select 1 from public.strat_meet_sessions s
  join public.teams t on t.id=s.team_id
  where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
   and s.status='ended'
   and coalesce(s.board_export_deadline,s.ended_at+public.strat_meet_ended_board_grace_interval())>now()
   and s.board_expired_at is null
   and t.owner_id=(select auth.uid())
 )
);

create or replace function public.strat_meet_expire_ended_boards(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_expired integer:=0;
 v_marked_ended integer:=0;
 v_cleanup_items integer:=0;
 v_count integer:=0;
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
  where s.status='ended' and s.ended_at is not null
   and coalesce(s.board_export_deadline,s.ended_at+public.strat_meet_ended_board_grace_interval())<=now() and s.board_expired_at is null
  order by s.ended_at,s.id
  limit v_limit for update skip locked
 loop
  select * into v_state from public.strat_meet_live_state
   where session_id=v_session.id for update;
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
      where h.session_id=v_session.id and h.board_generation=v_state.board_generation and h.before_payload is not null
     union all
     select h.after_payload from public.strat_meet_operation_history h
      where h.session_id=v_session.id and h.board_generation=v_state.board_generation and h.after_payload is not null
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
   set board_generation=board_generation+1,snapshot='[]'::jsonb,
    operation_checkpoint_snapshot='[]'::jsonb,object_revisions='{}'::jsonb,
    operation_sequence_number=0,checkpoint_operation_sequence=0,
    sequence_number=sequence_number+1,checkpoint_snapshot_sequence_number=sequence_number+1,
    camera='{"zoom":1,"x":0,"y":0}'::jsonb,camera_sequence_number=camera_sequence_number+1,
    focus_state='{}'::jsonb,focus_sequence_number=focus_sequence_number+1,
    updated_by=null,updated_at=now()
   where session_id=v_session.id;
  end if;
  delete from public.strat_meet_tool_access where session_id=v_session.id;
  delete from public.strat_meet_handover_requests where session_id=v_session.id;
  update public.strat_meet_sessions set board_expired_at=now()
   where id=v_session.id and board_expired_at is null;
  if found then v_expired:=v_expired+1; end if;
 end loop;
 return jsonb_build_object('expired_sessions',v_expired,'expired_active_sessions_marked',v_marked_ended,
  'cleanup_items_queued',v_cleanup_items,'grace_period_hours',extract(epoch from public.strat_meet_ended_board_grace_interval())/3600);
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

create or replace function public.strat_meet_prune_storage_cleanup_metadata(p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_outbox integer:=0;v_exports integer:=0;v_sessions integer:=0;v_limit integer;
 v_completed_days integer;v_export_days integer;v_session_days integer;
begin
 v_limit:=least(greatest(coalesce(p_limit,500),1),2000);
 select completed_cleanup_retention_days,export_handoff_retention_days,session_tombstone_retention_days
 into v_completed_days,v_export_days,v_session_days
 from public.strat_meet_retention_config where singleton=true;
 with doomed as (
  select ctid from public.strat_meet_storage_cleanup_outbox
  where status='completed' and updated_at<now()-make_interval(days=>v_completed_days)
  order by updated_at limit v_limit for update skip locked
 )
 delete from public.strat_meet_storage_cleanup_outbox o using doomed d where o.ctid=d.ctid;
 get diagnostics v_outbox=row_count;
 with doomed as (
  select export_id from public.strat_meet_export_handoffs
  where (state='cleared' and cleared_at<now()-make_interval(days=>v_export_days))
     or (state in ('handoff_started','owner_confirmed','cancelled') and created_at<now()-make_interval(days=>v_export_days))
  order by created_at limit v_limit for update skip locked
 )
 delete from public.strat_meet_export_handoffs e using doomed d where e.export_id=d.export_id;
 get diagnostics v_exports=row_count;
 with doomed as (
  select s.id from public.strat_meet_sessions s
  where s.status='ended' and s.board_expired_at is not null
   and s.board_expired_at<now()-make_interval(days=>v_session_days)
   and not exists(select 1 from public.strat_meet_storage_cleanup_outbox o
    where o.session_id=s.id and o.status in ('pending','processing','failed'))
  order by s.board_expired_at,s.id limit v_limit for update skip locked
 )
 delete from public.strat_meet_sessions s using doomed d where s.id=d.id;
 get diagnostics v_sessions=row_count;
 return jsonb_build_object('completed_outbox_rows_pruned',v_outbox,'export_handoffs_pruned',v_exports,
  'expired_session_tombstones_pruned',v_sessions,'failed_outbox_rows_retained',true,
  'retention_config',jsonb_build_object('completed_cleanup_days',v_completed_days,'export_handoff_days',v_export_days,
   'session_tombstone_days',v_session_days));
end;
$$;
revoke all on function public.strat_meet_prune_storage_cleanup_metadata(integer) from public,anon,authenticated;
do $service_role_prune_grant$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_prune_storage_cleanup_metadata(integer) to service_role';
 end if;
end;
$service_role_prune_grant$;
