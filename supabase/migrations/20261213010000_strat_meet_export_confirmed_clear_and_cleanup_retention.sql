-- Generation-bound export handoff, Owner save attestation, and bounded cleanup metadata retention.
create table if not exists public.strat_meet_export_handoffs(
  export_id uuid primary key,
  session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
  map_id text not null,
  board_generation bigint not null check(board_generation>0),
  created_by uuid not null,
  state text not null default 'handoff_started' check(state in ('handoff_started','owner_confirmed','cleared','cancelled')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  cleared_at timestamptz
);
create index if not exists strat_meet_export_handoffs_session_idx
 on public.strat_meet_export_handoffs(session_id,board_generation,created_at desc);
alter table public.strat_meet_export_handoffs enable row level security;
revoke all on public.strat_meet_export_handoffs from public,anon,authenticated;

create or replace function public.strat_meet_register_export_handoff(
 p_session_id uuid,p_map_id text,p_expected_generation bigint,p_export_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_session public.strat_meet_sessions;v_state public.strat_meet_live_state;v_existing public.strat_meet_export_handoffs;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_export_id is null or p_map_id is null or length(p_map_id)>64
   or p_expected_generation is null or p_expected_generation<1 then
  raise exception 'export_handoff_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 if not public.strat_meet_can_edit_board(p_session_id) then
  raise exception 'board_edit_not_authorized' using errcode='42501';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 if v_state.board_generation<>p_expected_generation then
  raise exception 'board_generation_conflict' using errcode='40001',
   detail=jsonb_build_object('expected',p_expected_generation,'current',v_state.board_generation)::text;
 end if;
 insert into public.strat_meet_export_handoffs(export_id,session_id,map_id,board_generation,created_by)
 values(p_export_id,p_session_id,p_map_id,p_expected_generation,auth.uid())
 on conflict(export_id) do nothing;
 select * into v_existing from public.strat_meet_export_handoffs where export_id=p_export_id for update;
 if v_existing.session_id<>p_session_id or v_existing.map_id<>p_map_id
   or v_existing.board_generation<>p_expected_generation or v_existing.created_by<>auth.uid()
   or v_existing.state not in ('handoff_started','owner_confirmed','cleared') then
  raise exception 'export_handoff_id_conflict' using errcode='23505';
 end if;
 return jsonb_build_object('export_id',p_export_id,'board_generation',v_existing.board_generation,'state',v_existing.state);
end;
$$;
revoke all on function public.strat_meet_register_export_handoff(uuid,text,bigint,uuid) from public,anon;
grant execute on function public.strat_meet_register_export_handoff(uuid,text,bigint,uuid) to authenticated;

create or replace function public.strat_meet_confirm_export_and_clear_board(
 p_session_id uuid,p_map_id text,p_expected_generation bigint,p_export_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_session public.strat_meet_sessions;
 v_state public.strat_meet_live_state;
 v_owner uuid;
 v_export public.strat_meet_export_handoffs;
 v_result jsonb;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_export_id is null or p_map_id is null
   or p_expected_generation is null or p_expected_generation<1 then
  raise exception 'export_clear_request_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now() for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 if v_session.map_id<>p_map_id then raise exception 'board_map_mismatch' using errcode='22023'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
 select * into v_export from public.strat_meet_export_handoffs where export_id=p_export_id for update;
 if v_export.export_id is null or v_export.session_id<>p_session_id or v_export.map_id<>p_map_id
   or v_export.created_by<>auth.uid() or v_export.board_generation<>p_expected_generation then
  raise exception 'export_handoff_not_found' using errcode='P0002';
 end if;
 if v_export.state not in ('handoff_started','owner_confirmed','cleared') then
  raise exception 'export_handoff_not_confirmable' using errcode='55000';
 end if;
 if v_state.board_generation<>p_expected_generation
   and not (v_export.state='cleared' and v_state.board_generation=p_expected_generation+1) then
  raise exception 'board_generation_conflict' using errcode='40001',
   detail=jsonb_build_object('expected',p_expected_generation,'current',v_state.board_generation)::text;
 end if;
 if v_export.state='handoff_started' then
  update public.strat_meet_export_handoffs set state='owner_confirmed',confirmed_at=now()
   where export_id=p_export_id;
 end if;
 -- Existing atomic clear locks and validates the same session and generation.
 -- Any failure rolls back the save attestation in this transaction.
 v_result:=public.strat_meet_clear_board(p_session_id,p_map_id,p_expected_generation);
 update public.strat_meet_export_handoffs set state='cleared',cleared_at=coalesce(cleared_at,now())
  where export_id=p_export_id;
 return v_result||jsonb_build_object('export_id',p_export_id,'save_confirmed',true);
end;
$$;
revoke all on function public.strat_meet_confirm_export_and_clear_board(uuid,text,bigint,uuid) from public,anon;
grant execute on function public.strat_meet_confirm_export_and_clear_board(uuid,text,bigint,uuid) to authenticated;

-- Keep a bounded audit window: completed work is short-lived; exhausted failures remain visible longer.
create or replace function public.strat_meet_prune_storage_cleanup_metadata(p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_outbox integer:=0;v_exports integer:=0;v_limit integer;
begin
 v_limit:=least(greatest(coalesce(p_limit,500),1),2000);
 with doomed as (
  select ctid from public.strat_meet_storage_cleanup_outbox
  where (status='completed' and updated_at<now()-interval '30 days')
     or (status='failed' and updated_at<now()-interval '90 days')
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
 return jsonb_build_object('outbox_rows_pruned',v_outbox,'export_handoffs_pruned',v_exports);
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
