-- Retain minimal expired-session tombstones for 90 days, but never remove a
-- session while a pending, processing, or failed Storage cleanup row depends on it.
create or replace function public.strat_meet_prune_storage_cleanup_metadata(p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_outbox integer:=0;
 v_exports integer:=0;
 v_sessions integer:=0;
 v_limit integer;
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

 with doomed as (
  select s.id from public.strat_meet_sessions s
  where s.status='ended' and s.board_expired_at is not null
   and s.board_expired_at<now()-interval '90 days'
   and not exists(
    select 1 from public.strat_meet_storage_cleanup_outbox o
    where o.session_id=s.id and o.status in ('pending','processing','failed')
   )
  order by s.board_expired_at,s.id
  limit v_limit for update skip locked
 )
 delete from public.strat_meet_sessions s using doomed d where s.id=d.id;
 get diagnostics v_sessions=row_count;

 return jsonb_build_object(
  'completed_outbox_rows_pruned',v_outbox,
  'export_handoffs_pruned',v_exports,
  'expired_session_tombstones_pruned',v_sessions,
  'failed_outbox_rows_retained',true
 );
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
