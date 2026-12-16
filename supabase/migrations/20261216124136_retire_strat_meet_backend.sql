-- Retire the legacy Strat Meet backend only.
-- This is safe on a fresh database and leaves all non-Strat Meet objects untouched.
drop table if exists
  public.strat_meet_export_handoffs,
  public.strat_meet_export_jobs,
  public.strat_meet_handover_requests,
  public.strat_meet_live_state,
  public.strat_meet_operation_history,
  public.strat_meet_operations,
  public.strat_meet_retention_config,
  public.strat_meet_storage_cleanup_outbox,
  public.strat_meet_tool_access,
  public.strat_meet_drafts,
  public.strat_meet_sessions
cascade;

do $$
declare
  r record;
begin
  for r in
    select n.nspname, p.proname, p.prokind,
           pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.proname like 'strat_meet%'
      and p.prokind in ('f','p')
      and n.nspname not in ('pg_catalog','information_schema')
  loop
    execute format(
      'drop %s if exists %I.%I(%s) cascade',
      case when r.prokind = 'p' then 'procedure' else 'function' end,
      r.nspname, r.proname, r.identity_args
    );
  end loop;
end
$$;

drop policy if exists strat_meet_asset_delete on storage.objects;
drop policy if exists strat_meet_asset_insert on storage.objects;
drop policy if exists strat_meet_asset_owner_recent_ended_select on storage.objects;
drop policy if exists strat_meet_asset_select on storage.objects;
drop policy if exists strat_meet_export_artifacts_delete_own on storage.objects;
drop policy if exists strat_meet_export_artifacts_insert_own on storage.objects;
drop policy if exists strat_meet_export_artifacts_select_own on storage.objects;
