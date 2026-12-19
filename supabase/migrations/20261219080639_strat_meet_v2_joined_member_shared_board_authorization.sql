-- Strat Meet: authorize joined teammates for the single shared board and its live channel.
-- All joined team members have equal editing rights; no presenter/consent grant is required.

drop policy if exists "strat meet v2 team members receive ownerless board broadcasts" on realtime.messages;
create policy "strat meet v2 team members receive ownerless board broadcasts"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

-- Keep the sender event allowlist and actor binding. Only joined team members
-- can send; every joined member can send every supported board event.
-- Recreate explicitly so the policy contract remains auditable.
drop policy if exists "strat meet v2 team members send ownerless board broadcasts" on realtime.messages;
create policy "strat meet v2 team members send ownerless board broadcasts"
on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and event = any (array[
    'cursor','cursor_leave','operation','focus','preview',
    'object-preview','route-preview','shape-preview',
    'clear-previews','player_state'
  ]::text[])
  and payload ->> 'actor_id' = (select auth.uid())::text
  and (select realtime.topic()) ~ '^strat-meet-v2-cursors:[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = substring((select realtime.topic()) from '^strat-meet-v2-cursors:([0-9a-fA-F-]{36})$')::uuid
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.last_seen_at > now() - interval '45 seconds'
      and private.strat_meet_is_team_member(s.team_id)
  )
);

-- A team member must join the active session before reading the shared journal
-- or submitting edits. Once joined, no role or presenter grant is checked.
drop policy if exists "strat meet v2 members read operations" on public.strat_meet_operations_v2;
create policy "strat meet v2 members read operations"
on public.strat_meet_operations_v2 for select to authenticated
using (
  exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = strat_meet_operations_v2.session_id
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and private.strat_meet_is_team_member(s.team_id)
  )
);

drop policy if exists "strat meet v2 members read board state" on public.strat_meet_board_state_v2;
create policy "strat meet v2 members read board state"
on public.strat_meet_board_state_v2 for select to authenticated
using (
  exists (
    select 1
    from public.strat_meet_sessions_v2 s
    join public.strat_meet_participants_v2 p on p.session_id = s.id
    where s.id = strat_meet_board_state_v2.session_id
      and s.status = 'active'
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and private.strat_meet_is_team_member(s.team_id)
  )
);

create or replace function private.strat_meet_append_operation_v2(
  p_session_id uuid,
  p_op_id uuid,
  p_client_id uuid,
  p_client_sequence bigint,
  p_operation_type text,
  p_object_id text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'private'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_status text;
  v_next bigint;
  v_revision bigint;
  v_existing public.strat_meet_operations_v2;
  v_payload_bytes integer;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if p_op_id is null or p_client_id is null or p_client_sequence is null or p_client_sequence < 1 then
    raise exception 'invalid_operation_identity';
  end if;
  if p_operation_type not in ('create','update','move','resize','rotate','delete','restore','reorder','group','ungroup','lock','unlock') then
    raise exception 'invalid_operation_type';
  end if;
  if p_object_id is null or char_length(p_object_id) not between 1 and 120 then
    raise exception 'invalid_object_id';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_operation_payload';
  end if;
  v_payload_bytes := octet_length(p_payload::text);
  if v_payload_bytes > 65536 then raise exception 'operation_payload_too_large'; end if;

  select team_id, status into v_team_id, v_status
  from public.strat_meet_sessions_v2 where id = p_session_id;
  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if v_status <> 'active' then raise exception 'meeting_ended'; end if;
  if not exists (
    select 1 from public.strat_meet_participants_v2 p
    where p.session_id = p_session_id
      and p.user_id = v_user_id
      and p.left_at is null
  ) then
    raise exception 'meeting_join_required';
  end if;

  select * into v_existing from public.strat_meet_operations_v2
  where session_id = p_session_id and op_id = p_op_id;
  if found then
    if v_existing.actor_id <> v_user_id then raise exception 'operation_id_conflict'; end if;
    return jsonb_build_object('accepted', true, 'duplicate', true,
      'operation_sequence', v_existing.operation_sequence,
      'object_revision', v_existing.object_revision, 'op_id', v_existing.op_id);
  end if;

  select next_sequence into v_next from public.strat_meet_board_state_v2
  where session_id = p_session_id for update;
  if not found then raise exception 'board_state_missing'; end if;

  select coalesce(max(object_revision), 0) + 1 into v_revision
  from public.strat_meet_operations_v2
  where session_id = p_session_id and object_id = p_object_id;

  insert into public.strat_meet_operations_v2(
    session_id, operation_sequence, op_id, actor_id, client_id, client_sequence,
    operation_type, object_id, object_revision, payload
  ) values (
    p_session_id, v_next, p_op_id, v_user_id, p_client_id, p_client_sequence,
    p_operation_type, p_object_id, v_revision, p_payload
  );

  update public.strat_meet_board_state_v2
  set next_sequence = v_next + 1, updated_at = now()
  where session_id = p_session_id;

  return jsonb_build_object('accepted', true, 'duplicate', false,
    'operation_sequence', v_next, 'object_revision', v_revision,
    'op_id', p_op_id, 'accepted_at', now());
end;
$function$;
