-- Privileged cleanup queue inspection and aggregate operational observability.
create or replace function public.strat_meet_list_failed_storage_cleanup(p_limit integer default 100)
returns table(
 id uuid,session_id uuid,bucket_id text,object_path text,attempts integer,
 recovery_cycles integer,last_error text,updated_at timestamptz
) language plpgsql security definer set search_path=''
as $$
begin
 return query
 select o.id,o.session_id,o.bucket_id,o.object_path,o.attempts,o.recovery_cycles,o.last_error,o.updated_at
 from public.strat_meet_storage_cleanup_outbox o
 where o.status='failed'
 order by o.updated_at asc
 limit least(greatest(coalesce(p_limit,100),1),500);
end;
$$;
revoke all on function public.strat_meet_list_failed_storage_cleanup(integer) from public,anon,authenticated;
do $service_role_failed_list_grant$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_list_failed_storage_cleanup(integer) to service_role';
 end if;
end;
$service_role_failed_list_grant$;

create or replace function public.strat_meet_storage_cleanup_stats()
returns jsonb language sql security definer set search_path=''
as $$
 select jsonb_build_object(
  'pending',count(*) filter(where status='pending'),
  'processing',count(*) filter(where status='processing'),
  'failed',count(*) filter(where status='failed'),
  'completed',count(*) filter(where status='completed'),
  'oldest_pending_at',min(created_at) filter(where status='pending'),
  'oldest_failed_at',min(updated_at) filter(where status='failed'),
  'total',count(*)
 )
 from public.strat_meet_storage_cleanup_outbox;
$$;
revoke all on function public.strat_meet_storage_cleanup_stats() from public,anon,authenticated;
do $service_role_cleanup_stats_grant$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  execute 'grant execute on function public.strat_meet_storage_cleanup_stats() to service_role';
 end if;
end;
$service_role_cleanup_stats_grant$;
