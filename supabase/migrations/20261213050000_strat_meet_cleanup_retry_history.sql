-- Preserve retry history across worker claims, which intentionally clear last_error while processing.
alter table public.strat_meet_storage_cleanup_outbox
 add column if not exists previous_error text;

create or replace function public.strat_meet_requeue_failed_storage_cleanup(p_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_row public.strat_meet_storage_cleanup_outbox;v_history text;
begin
 if p_id is null then raise exception 'cleanup_item_required' using errcode='22023'; end if;
 select * into v_row from public.strat_meet_storage_cleanup_outbox where id=p_id for update;
 if v_row.id is null then raise exception 'cleanup_item_missing' using errcode='P0002'; end if;
 if v_row.status<>'failed' then
  return jsonb_build_object('id',p_id,'status',v_row.status,'requeued',false);
 end if;
 if v_row.recovery_cycles>=3 then raise exception 'cleanup_recovery_limit_reached' using errcode='54000'; end if;
 v_history:=left(concat_ws(E'\n',nullif(v_row.previous_error,''),'Recovery cycle '||(v_row.recovery_cycles+1)::text||' prior error: '||coalesce(v_row.last_error,'unknown')),4000);
 update public.strat_meet_storage_cleanup_outbox
 set status='pending',attempts=0,recovery_cycles=recovery_cycles+1,
  last_requeued_at=now(),next_attempt_at=now(),updated_at=now(),
  previous_error=v_history,last_error=null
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

drop function if exists public.strat_meet_list_failed_storage_cleanup(integer);
create or replace function public.strat_meet_list_failed_storage_cleanup(p_limit integer default 100)
returns table(
 id uuid,session_id uuid,bucket_id text,object_path text,attempts integer,
 recovery_cycles integer,last_error text,previous_error text,updated_at timestamptz
) language plpgsql security definer set search_path=''
as $$
begin
 return query
 select o.id,o.session_id,o.bucket_id,o.object_path,o.attempts,o.recovery_cycles,
  o.last_error,o.previous_error,o.updated_at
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
