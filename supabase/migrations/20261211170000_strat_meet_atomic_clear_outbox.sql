-- Owner-confirmed, generation-checked shared board clear with scoped cleanup outbox.
create table if not exists public.strat_meet_storage_cleanup_outbox(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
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
   select o.payload from public.strat_meet_operations o
    where o.session_id=p_session_id and o.board_generation=v_state.board_generation
  ) board_objects
  where coalesce(payload->>'asset_path',payload->>'storage_path') like 'strat-meet/'||p_session_id::text||'/%'
 ) paths
 on conflict(bucket_id,object_path) do update set status='pending',next_attempt_at=now(),updated_at=now();
 get diagnostics v_cleanup_count=row_count;

 v_new_generation:=v_state.board_generation+1;
 v_new_sequence:=v_state.sequence_number+1;
 update public.strat_meet_live_state
 set board_generation=v_new_generation,snapshot='[]'::jsonb,operation_checkpoint_snapshot='[]'::jsonb,
     object_revisions='{}'::jsonb,operation_sequence_number=0,checkpoint_operation_sequence=0,
     sequence_number=v_new_sequence,checkpoint_snapshot_sequence_number=v_new_sequence,
     focus_state='{}'::jsonb,focus_sequence_number=focus_sequence_number+1,
     updated_by=auth.uid(),updated_at=now()
 where session_id=p_session_id;
 return jsonb_build_object('session_id',p_session_id,'map_id',p_map_id,
  'previous_generation',v_state.board_generation,'board_generation',v_new_generation,
  'sequence_number',v_new_sequence,'cleared',true,'cleanup_items_queued',v_cleanup_count);
end;
$$;
revoke all on function public.strat_meet_clear_board(uuid,text,bigint) from public,anon;
grant execute on function public.strat_meet_clear_board(uuid,text,bigint) to authenticated;
