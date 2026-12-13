-- Keep exhausted cleanup rows recoverable; never prune an unresolved Storage path.
alter table public.strat_meet_storage_cleanup_outbox
 add column if not exists recovery_cycles integer not null default 0 check(recovery_cycles between 0 and 3),
 add column if not exists last_requeued_at timestamptz;

create or replace function public.strat_meet_prune_storage_cleanup_metadata(p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_outbox integer:=0;v_exports integer:=0;v_limit integer;
begin
 v_limit:=least(greatest(coalesce(p_limit,500),1),2000);
 with doomed as (
  select ctid from public.strat_meet_storage_cleanup_outbox
  where status='completed' and updated_at<now()-interval '30 days'
  order by updated_at limit v_limit for update skip locked
 )
 delete from public.strat_meet_storage_cleanup_outbox o using doomed d where o.ctid=d.ctid;
 get diagnostics v_outbox=row_count;
 with doomed as (
  select export_id from public.strat_meet_export_handoffs
  where (state='cleared' and cleared_at<now()-interval '30 days')
     or (state in ('handoff_started','owner_confirmed','cancelled') and created_at<now()-interval '30 days')
  order by created_at limit v_limit for update skip locked
 )
 delete from public.strat_meet_export_handoffs e using doomed d where e.export_id=d.export_id;
 get diagnostics v_exports=row_count;
 return jsonb_build_object('completed_outbox_rows_pruned',v_outbox,'export_handoffs_pruned',v_exports,
  'failed_outbox_rows_retained',true);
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
 if v_row.recovery_cycles>=3 then
  raise exception 'cleanup_recovery_limit_reached' using errcode='54000';
 end if;
 update public.strat_meet_storage_cleanup_outbox
 set status='pending',attempts=0,recovery_cycles=recovery_cycles+1,
  last_requeued_at=now(),next_attempt_at=now(),updated_at=now(),
  last_error=left('Manual recovery cycle '||(recovery_cycles+1)::text||'. Previous error: '||coalesce(v_row.last_error,'unknown'),500)
 where id=p_id;
 return jsonb_build_object('id',p_id,'status','pending','requeued',true,'recovery_cycles',v_row.recovery_cycles+1);
end;
$$;
revoke all on function public.strat_meet_requeue_failed_storage_cleanup(uuid) from public,anon,authenticated;
do $service_role_requeue_grant$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_requeue_failed_storage_cleanup(uuid) to service_role';
 end if;
end;
$service_role_requeue_grant$;
