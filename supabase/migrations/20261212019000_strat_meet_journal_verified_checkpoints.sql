-- Rebuild every checkpoint candidate from the accepted journal while holding the
-- same session lock used by operation append. Client snapshots are comparison inputs,
-- never the source of truth.
create or replace function public.strat_meet_checkpoint_board(
  p_session_id uuid,
  p_snapshot jsonb,
  p_operation_sequence bigint,
  p_board_generation bigint,
  p_object_revisions jsonb
)
returns public.strat_meet_live_state
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
  v_snapshot jsonb;
  v_revisions jsonb;
  v_operation public.strat_meet_operations;
  v_count bigint;
  v_expected_sequence bigint;
  v_current_revision bigint;
  v_current_index integer;
  v_target_index integer;
  v_position integer;
  v_item jsonb;
  v_moved jsonb;
  v_next_snapshot jsonb;
  v_unset text;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array'
     or jsonb_array_length(p_snapshot)>250 or pg_column_size(p_snapshot)>500000
     or p_operation_sequence is null or p_operation_sequence<0
     or p_board_generation is null or p_board_generation<1
     or p_object_revisions is null or jsonb_typeof(p_object_revisions)<>'object'
     or pg_column_size(p_object_revisions)>32768 then
    raise exception 'board_checkpoint_invalid' using errcode='22023';
  end if;

  -- Appends and checkpoints acquire locks in this same order. The journal boundary
  -- therefore cannot move while this function validates and commits its projection.
  select * into v_session from public.strat_meet_sessions
    where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;
  select * into v_state from public.strat_meet_live_state
    where session_id=p_session_id for update;
  if v_state.session_id is null then
    raise exception 'board_state_missing' using errcode='P0002';
  end if;
  if p_board_generation<>v_state.board_generation then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;

  -- A legacy snapshot may be adopted exactly once before journal mode begins.
  -- It must equal the server's current legacy snapshot; the client cannot choose
  -- a different baseline even though the operation sequence is still zero.
  if p_operation_sequence=v_state.checkpoint_operation_sequence then
    if v_state.checkpoint_operation_sequence=0
       and v_state.operation_sequence_number=0
       and v_state.sequence_number>v_state.checkpoint_snapshot_sequence_number then
      v_snapshot:=v_state.snapshot;
      v_revisions:=v_state.object_revisions;
      for v_item in select value from jsonb_array_elements(v_snapshot)
      loop
        if jsonb_typeof(v_item->'id')='string' and not (v_revisions ? (v_item->>'id')) then
          v_revisions:=jsonb_set(v_revisions,array[v_item->>'id'],'0'::jsonb,true);
        end if;
      end loop;
      if p_snapshot is distinct from v_snapshot or p_object_revisions is distinct from v_revisions then
        raise exception 'checkpoint_snapshot_mismatch' using errcode='40001';
      end if;
      update public.strat_meet_live_state
        set operation_checkpoint_snapshot=v_snapshot,
            checkpoint_snapshot_sequence_number=sequence_number,
            object_revisions=v_revisions,
            updated_by=auth.uid(),
            updated_at=now()
        where session_id=p_session_id
        returning * into v_state;
      return v_state;
    end if;
    -- Exact retries are safe; a retry cannot replace a checkpoint at the same sequence.
    if p_snapshot is distinct from v_state.operation_checkpoint_snapshot
       or p_object_revisions is distinct from v_state.object_revisions then
      raise exception 'checkpoint_snapshot_mismatch' using errcode='40001';
    end if;
    return v_state;
  end if;
  if p_operation_sequence<v_state.checkpoint_operation_sequence
     or p_operation_sequence>v_state.operation_sequence_number then
    raise exception 'checkpoint_sequence_conflict' using errcode='40001';
  end if;

  v_snapshot:=v_state.operation_checkpoint_snapshot;
  v_revisions:=v_state.object_revisions;
  -- Match the client projection's canonical revision map for legacy baseline objects.
  for v_item in select value from jsonb_array_elements(v_snapshot)
  loop
    if jsonb_typeof(v_item->'id')='string' and not (v_revisions ? (v_item->>'id')) then
      v_revisions:=jsonb_set(v_revisions,array[v_item->>'id'],'0'::jsonb,true);
    end if;
  end loop;
  v_expected_sequence:=v_state.checkpoint_operation_sequence+1;

  -- Every accepted sequence in the requested interval must exist exactly once and
  -- belong to this generation. No gaps, omitted rows or cross-generation rows.
  select count(*) into v_count
    from public.strat_meet_operations o
    where o.session_id=p_session_id
      and o.operation_sequence>v_state.checkpoint_operation_sequence
      and o.operation_sequence<=p_operation_sequence;
  if v_count<>(p_operation_sequence-v_state.checkpoint_operation_sequence) then
    raise exception 'checkpoint_journal_gap' using errcode='40001';
  end if;
  if exists(
    select 1 from public.strat_meet_operations o
    where o.session_id=p_session_id
      and o.operation_sequence>v_state.checkpoint_operation_sequence
      and o.operation_sequence<=p_operation_sequence
      and o.board_generation<>p_board_generation
  ) then
    raise exception 'checkpoint_generation_mismatch' using errcode='40001';
  end if;

  for v_operation in
    select * from public.strat_meet_operations
    where session_id=p_session_id
      and operation_sequence>v_state.checkpoint_operation_sequence
      and operation_sequence<=p_operation_sequence
    order by operation_sequence
  loop
    if v_operation.operation_sequence<>v_expected_sequence
       or v_operation.board_generation<>p_board_generation then
      raise exception 'checkpoint_journal_gap' using errcode='40001';
    end if;
    v_expected_sequence:=v_expected_sequence+1;
    v_current_revision:=coalesce((v_revisions->>v_operation.object_id)::bigint,0);
    if v_operation.object_revision<>v_current_revision+1 then
      raise exception 'checkpoint_revision_mismatch' using errcode='40001';
    end if;

    v_current_index:=null;
    v_item:=null;
    select (entry.ordinality-1)::integer,entry.value
      into v_current_index,v_item
      from jsonb_array_elements(v_snapshot) with ordinality as entry(value,ordinality)
      where entry.value->>'id'=v_operation.object_id
      limit 1;

    if v_operation.operation_type in ('create','restore') then
      if v_current_index is not null
         or v_operation.payload->>'id' is distinct from v_operation.object_id then
        raise exception 'checkpoint_projection_conflict' using errcode='40001';
      end if;
      v_snapshot:=v_snapshot||jsonb_build_array(v_operation.payload);
    elsif v_operation.operation_type='delete' then
      if v_current_index is null then
        raise exception 'checkpoint_projection_conflict' using errcode='40001';
      end if;
      select coalesce(jsonb_agg(entry.value order by entry.ordinality),'[]'::jsonb)
        into v_next_snapshot
        from jsonb_array_elements(v_snapshot) with ordinality as entry(value,ordinality)
        where entry.ordinality-1<>v_current_index;
      v_snapshot:=v_next_snapshot;
    elsif v_operation.operation_type='reorder' then
      if v_current_index is null
         or jsonb_typeof(v_operation.payload->'index')<>'number'
         or (v_operation.payload->>'index')::numeric<>trunc((v_operation.payload->>'index')::numeric) then
        raise exception 'checkpoint_projection_conflict' using errcode='40001';
      end if;
      v_target_index:=greatest(0,least(jsonb_array_length(v_snapshot)-1,(v_operation.payload->>'index')::integer));
      v_moved:=v_item;
      v_next_snapshot:='[]'::jsonb;
      v_position:=0;
      for v_item in select value from jsonb_array_elements(v_snapshot) with ordinality order by ordinality
      loop
        if v_position=v_current_index then
          v_position:=v_position+1;
          continue;
        end if;
        if jsonb_array_length(v_next_snapshot)=v_target_index then
          v_next_snapshot:=v_next_snapshot||jsonb_build_array(v_moved);
        end if;
        v_next_snapshot:=v_next_snapshot||jsonb_build_array(v_item);
        v_position:=v_position+1;
      end loop;
      if jsonb_array_length(v_next_snapshot)<jsonb_array_length(v_snapshot) then
        v_next_snapshot:=v_next_snapshot||jsonb_build_array(v_moved);
      end if;
      v_snapshot:=v_next_snapshot;
    else
      if v_current_index is null then
        raise exception 'checkpoint_projection_conflict' using errcode='40001';
      end if;
      v_item:=v_item|| (v_operation.payload-'__unset');
      if jsonb_typeof(v_operation.payload->'__unset')='array' then
        for v_unset in select jsonb_array_elements_text(v_operation.payload->'__unset')
        loop
          v_item:=v_item-v_unset;
        end loop;
      end if;
      select coalesce(jsonb_agg(
        case when entry.ordinality-1=v_current_index then v_item else entry.value end
        order by entry.ordinality),'[]'::jsonb)
        into v_next_snapshot
        from jsonb_array_elements(v_snapshot) with ordinality as entry(value,ordinality);
      v_snapshot:=v_next_snapshot;
    end if;

    v_revisions:=jsonb_set(v_revisions,array[v_operation.object_id],to_jsonb(v_operation.object_revision),true);
    if jsonb_array_length(v_snapshot)>250 or pg_column_size(v_snapshot)>500000 then
      raise exception 'checkpoint_projection_limit' using errcode='22023';
    end if;
  end loop;

  if v_expected_sequence<>p_operation_sequence+1 then
    raise exception 'checkpoint_journal_gap' using errcode='40001';
  end if;

  -- Validate the complete reconstructed projection, including the legacy baseline.
  if exists(
    select 1 from jsonb_array_elements(v_snapshot) as entry(value)
    where coalesce(jsonb_typeof(entry.value),'')<>'object'
      or coalesce(jsonb_typeof(entry.value->'id'),'')<>'string'
      or length(coalesce(entry.value->>'id','')) not between 1 and 100
      or (entry.value ? 'x' and case when jsonb_typeof(entry.value->'x')='number'
          then (entry.value->>'x')::numeric not between 0 and 1 else true end)
      or (entry.value ? 'y' and case when jsonb_typeof(entry.value->'y')='number'
          then (entry.value->>'y')::numeric not between 0 and 1 else true end)
      or (entry.value ? 'label' and (jsonb_typeof(entry.value->'label') not in ('string','null')
          or (jsonb_typeof(entry.value->'label')='string' and length(entry.value->>'label')>180)))
      or (entry.value ? 'points' and case when jsonb_typeof(entry.value->'points')='array'
          then jsonb_array_length(entry.value->'points')>100 or exists(
            select 1 from jsonb_array_elements(entry.value->'points') as point(value)
            where coalesce(jsonb_typeof(point.value),'')<>'object'
              or jsonb_typeof(point.value->'x')<>'number'
              or jsonb_typeof(point.value->'y')<>'number'
              or (point.value->>'x')::numeric not between 0 and 1
              or (point.value->>'y')::numeric not between 0 and 1
          ) when jsonb_typeof(entry.value->'points')='null' then false else true end)
  ) then
    raise exception 'checkpoint_projection_schema_invalid' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_array_elements(v_snapshot) as entry(value)
    group by entry.value->>'id' having count(*)>1
  ) then
    raise exception 'checkpoint_duplicate_object_id' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_each(v_revisions) as revision(key,value)
    where length(revision.key) not between 1 and 100
      or jsonb_typeof(revision.value)<>'number'
      or (revision.value #>> '{}')::numeric<0
      or (revision.value #>> '{}')::numeric<>trunc((revision.value #>> '{}')::numeric)
  ) then
    raise exception 'checkpoint_revision_schema_invalid' using errcode='22023';
  end if;
  if p_snapshot is distinct from v_snapshot
     or p_object_revisions is distinct from v_revisions then
    raise exception 'checkpoint_snapshot_mismatch snapshot_match=% revision_match=% derived_snapshot=% derived_revisions=%',
      p_snapshot is not distinct from v_snapshot,
      p_object_revisions is not distinct from v_revisions,
      v_snapshot,v_revisions using errcode='40001';
  end if;

  update public.strat_meet_live_state
    set snapshot=v_snapshot,
        sequence_number=sequence_number+1,
        checkpoint_operation_sequence=p_operation_sequence,
        operation_checkpoint_snapshot=v_snapshot,
        checkpoint_snapshot_sequence_number=sequence_number+1,
        object_revisions=v_revisions,
        updated_by=auth.uid(),
        updated_at=now()
    where session_id=p_session_id
    returning * into v_state;
  return v_state;
end;
$$;

revoke all on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) from public,anon;
grant execute on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) to authenticated;
 
-- Keep the old snapshot writer only for genuinely legacy sessions. Once a session
-- has accepted journal operations or a journal checkpoint, all shared edits must
-- use the operation RPC; otherwise a stale full snapshot could race the journal.
create or replace function public.strat_meet_commit_board(
  p_session_id uuid,
  p_snapshot jsonb,
  p_sequence bigint
)
returns public.strat_meet_live_state
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array'
    or jsonb_array_length(p_snapshot)>250
    or pg_column_size(p_snapshot)>500000
    or exists(
      select 1 from jsonb_array_elements(p_snapshot) as entry(value)
      where coalesce(jsonb_typeof(entry.value),'')<>'object'
        or coalesce(jsonb_typeof(entry.value->'id'),'')<>'string'
        or length(coalesce(entry.value->>'id','')) not between 1 and 100
        or coalesce(jsonb_typeof(entry.value->'kind'),'')<>'string'
        or coalesce(entry.value->>'kind','') not in ('pin','player','text','route','draw','shape','zone','marker')
        or coalesce(jsonb_typeof(entry.value->'label'),'')<>'string'
        or length(coalesce(entry.value->>'label',''))>180
        or case when jsonb_typeof(entry.value->'x')='number' then (entry.value->>'x')::numeric not between 0 and 1 else true end
        or case when jsonb_typeof(entry.value->'y')='number' then (entry.value->>'y')::numeric not between 0 and 1 else true end
        or (entry.value->'points' is not null and (jsonb_typeof(entry.value->'points')<>'array' or jsonb_array_length(entry.value->'points')>100))
        or (entry.value->>'kind'='pin' and coalesce(entry.value->>'pinType','') not in ('PLAN','HOLD','DANGER'))
        or (entry.value->>'kind'='player' and coalesce(jsonb_typeof(entry.value->'playerId'),'')<>'string')
    ) then
    raise exception 'board_snapshot_invalid' using errcode='22023';
  end if;

  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id
  for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now()
    or not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  select * into v_state
  from public.strat_meet_live_state
  where session_id=p_session_id
  for update;
  if v_state.session_id is null then
    raise exception 'board_state_missing' using errcode='P0002';
  end if;
  if v_state.operation_sequence_number>0 or v_state.checkpoint_operation_sequence>0 then
    raise exception 'legacy_snapshot_writer_disabled' using errcode='55000';
  end if;
  if p_sequence<=v_state.sequence_number then return v_state; end if;
  if p_sequence<>v_state.sequence_number+1 then
    raise exception 'sequence_conflict' using errcode='40001';
  end if;

  update public.strat_meet_live_state
  set snapshot=p_snapshot,sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
  where session_id=p_session_id
  returning * into v_state;

  update public.strat_meet_sessions
  set last_activity_at=now(),
      expires_at=now()+interval '2 hours',
      presenter_lease_expires_at=case
        when current_presenter_id=auth.uid() then now()+interval '60 seconds'
        else presenter_lease_expires_at
      end
  where id=p_session_id;
  return v_state;
end
$$;
revoke all on function public.strat_meet_commit_board(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_board(uuid,jsonb,bigint) to authenticated;

  ) then
    raise exception 'checkpoint_revision_schema_invalid' using errcode='22023';
  end if;

  if p_snapshot is distinct from v_snapshot
     or p_object_revisions is distinct from v_revisions then
    raise exception 'checkpoint_snapshot_mismatch snapshot_match=% revision_match=% derived_snapshot=% derived_revisions=%',
      p_snapshot is not distinct from v_snapshot,
      p_object_revisions is not distinct from v_revisions,
      v_snapshot,v_revisions using errcode='40001';
  end if;

  update public.strat_meet_live_state
    set snapshot=v_snapshot,
        sequence_number=sequence_number+1,
        checkpoint_operation_sequence=p_operation_sequence,
        operation_checkpoint_snapshot=v_snapshot,
        checkpoint_snapshot_sequence_number=sequence_number+1,
        object_revisions=v_revisions,
        updated_by=auth.uid(),
        updated_at=now()
    where session_id=p_session_id
    returning * into v_state;
  return v_state;
end;
$$;

revoke all on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) from public,anon;
grant execute on function public.strat_meet_checkpoint_board(uuid,jsonb,bigint,bigint,jsonb) to authenticated;
 
-- Keep the old snapshot writer only for genuinely legacy sessions. Once a session
-- has accepted journal operations or a journal checkpoint, all shared edits must
-- use the operation RPC; otherwise a stale full snapshot could race the journal.
create or replace function public.strat_meet_commit_board(
  p_session_id uuid,
  p_snapshot jsonb,
  p_sequence bigint
)
returns public.strat_meet_live_state
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array'
    or jsonb_array_length(p_snapshot)>250
    or pg_column_size(p_snapshot)>500000
    or exists(
      select 1 from jsonb_array_elements(p_snapshot) as entry(value)
      where coalesce(jsonb_typeof(entry.value),'')<>'object'
        or coalesce(jsonb_typeof(entry.value->'id'),'')<>'string'
        or length(coalesce(entry.value->>'id','')) not between 1 and 100
        or coalesce(jsonb_typeof(entry.value->'kind'),'')<>'string'
        or coalesce(entry.value->>'kind','') not in ('pin','player','text','route','draw','shape','zone','marker')
        or coalesce(jsonb_typeof(entry.value->'label'),'')<>'string'
        or length(coalesce(entry.value->>'label',''))>180
        or case when jsonb_typeof(entry.value->'x')='number' then (entry.value->>'x')::numeric not between 0 and 1 else true end
        or case when jsonb_typeof(entry.value->'y')='number' then (entry.value->>'y')::numeric not between 0 and 1 else true end
        or (entry.value->'points' is not null and (jsonb_typeof(entry.value->'points')<>'array' or jsonb_array_length(entry.value->'points')>100))
        or (entry.value->>'kind'='pin' and coalesce(entry.value->>'pinType','') not in ('PLAN','HOLD','DANGER'))
        or (entry.value->>'kind'='player' and coalesce(jsonb_typeof(entry.value->'playerId'),'')<>'string')
    ) then
    raise exception 'board_snapshot_invalid' using errcode='22023';
  end if;

  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id
  for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now()
    or not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  select * into v_state
  from public.strat_meet_live_state
  where session_id=p_session_id
  for update;
  if v_state.session_id is null then
    raise exception 'board_state_missing' using errcode='P0002';
  end if;
  if v_state.operation_sequence_number>0 or v_state.checkpoint_operation_sequence>0 then
    raise exception 'legacy_snapshot_writer_disabled' using errcode='55000';
  end if;
  if p_sequence<=v_state.sequence_number then return v_state; end if;
  if p_sequence<>v_state.sequence_number+1 then
    raise exception 'sequence_conflict' using errcode='40001';
  end if;

  update public.strat_meet_live_state
  set snapshot=p_snapshot,sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
  where session_id=p_session_id
  returning * into v_state;

  update public.strat_meet_sessions
  set last_activity_at=now(),
      expires_at=now()+interval '2 hours',
      presenter_lease_expires_at=case
        when current_presenter_id=auth.uid() then now()+interval '60 seconds'
        else presenter_lease_expires_at
      end
  where id=p_session_id;
  return v_state;
end
$$;
revoke all on function public.strat_meet_commit_board(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_board(uuid,jsonb,bigint) to authenticated;
