-- Strat Meet v2: team-member collaboration backend.
-- Additive rebuild after the legacy Strat Meet schema retirement.
-- Every active team member has equal meeting and board-edit authority.

create schema if not exists private;

create or replace function private.strat_meet_is_team_member(p_team_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = p_user_id
      and tm.status = 'active'
  );
$$;

revoke all on function private.strat_meet_is_team_member(uuid, uuid) from public, anon;
grant execute on function private.strat_meet_is_team_member(uuid, uuid) to authenticated;

create table public.strat_meet_sessions_v2 (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  map_id text not null check (char_length(map_id) between 1 and 80),
  status text not null default 'active' check (status in ('active', 'ended')),
  started_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  ended_by uuid references auth.users(id),
  ended_at timestamptz,
  unique (id, team_id),
  check ((status = 'active' and ended_at is null and ended_by is null)
      or (status = 'ended' and ended_at is not null and ended_by is not null))
);

create unique index strat_meet_v2_one_active_map_per_team
  on public.strat_meet_sessions_v2(team_id, map_id)
  where status = 'active';
create index strat_meet_v2_sessions_team_recent
  on public.strat_meet_sessions_v2(team_id, created_at desc);

create table public.strat_meet_board_state_v2 (
  session_id uuid primary key references public.strat_meet_sessions_v2(id) on delete cascade,
  next_sequence bigint not null default 1 check (next_sequence >= 1),
  board_generation bigint not null default 0 check (board_generation >= 0),
  updated_at timestamptz not null default now()
);

create table public.strat_meet_operations_v2 (
  session_id uuid not null references public.strat_meet_sessions_v2(id) on delete cascade,
  operation_sequence bigint not null check (operation_sequence >= 1),
  op_id uuid not null,
  actor_id uuid not null references auth.users(id),
  client_id uuid not null,
  client_sequence bigint not null check (client_sequence >= 1),
  operation_type text not null check (operation_type in ('create','update','move','resize','rotate','delete','restore','reorder','group','ungroup','lock','unlock')),
  object_id text not null check (char_length(object_id) between 1 and 120),
  object_revision bigint not null check (object_revision >= 1),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  accepted_at timestamptz not null default now(),
  primary key (session_id, operation_sequence),
  unique (session_id, op_id),
  unique (session_id, actor_id, client_id, client_sequence)
);
create index strat_meet_v2_operations_object
  on public.strat_meet_operations_v2(session_id, object_id, operation_sequence desc);

create table public.strat_meet_object_leases_v2 (
  session_id uuid not null references public.strat_meet_sessions_v2(id) on delete cascade,
  object_id text not null check (char_length(object_id) between 1 and 120),
  user_id uuid not null references auth.users(id) on delete cascade,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (session_id, object_id)
);
create index strat_meet_v2_object_leases_expiry
  on public.strat_meet_object_leases_v2(expires_at);

alter table public.strat_meet_sessions_v2 enable row level security;
alter table public.strat_meet_board_state_v2 enable row level security;
alter table public.strat_meet_operations_v2 enable row level security;
alter table public.strat_meet_object_leases_v2 enable row level security;

create policy "strat meet v2 members read sessions"
  on public.strat_meet_sessions_v2 for select to authenticated
  using (private.strat_meet_is_team_member(team_id));
create policy "strat meet v2 members read board state"
  on public.strat_meet_board_state_v2 for select to authenticated
  using (exists (
    select 1 from public.strat_meet_sessions_v2 s
    where s.id = session_id and private.strat_meet_is_team_member(s.team_id)
  ));
create policy "strat meet v2 members read operations"
  on public.strat_meet_operations_v2 for select to authenticated
  using (exists (
    select 1 from public.strat_meet_sessions_v2 s
    where s.id = session_id and private.strat_meet_is_team_member(s.team_id)
  ));
create policy "strat meet v2 members read leases"
  on public.strat_meet_object_leases_v2 for select to authenticated
  using (exists (
    select 1 from public.strat_meet_sessions_v2 s
    where s.id = session_id and private.strat_meet_is_team_member(s.team_id)
  ));

revoke all on public.strat_meet_sessions_v2, public.strat_meet_board_state_v2,
  public.strat_meet_operations_v2, public.strat_meet_object_leases_v2 from anon, authenticated;
grant select on public.strat_meet_sessions_v2, public.strat_meet_board_state_v2,
  public.strat_meet_operations_v2, public.strat_meet_object_leases_v2 to authenticated;

create or replace function private.strat_meet_start_v2(p_team_id uuid, p_map_id text)
returns public.strat_meet_sessions_v2
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.strat_meet_sessions_v2;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not private.strat_meet_is_team_member(p_team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if p_map_id is null or char_length(p_map_id) not between 1 and 80 then
    raise exception 'invalid_map_id';
  end if;

  insert into public.strat_meet_sessions_v2(team_id, map_id, started_by)
  values (p_team_id, p_map_id, v_user_id)
  on conflict (team_id, map_id) where status = 'active' do nothing;

  select * into v_session
  from public.strat_meet_sessions_v2
  where team_id = p_team_id and map_id = p_map_id and status = 'active'
  for update;

  insert into public.strat_meet_board_state_v2(session_id)
  values (v_session.id)
  on conflict (session_id) do nothing;

  return v_session;
end;
$$;

create or replace function private.strat_meet_end_v2(p_session_id uuid)
returns public.strat_meet_sessions_v2
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.strat_meet_sessions_v2;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  select * into v_session from public.strat_meet_sessions_v2
  where id = p_session_id for update;
  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_session.team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if v_session.status = 'active' then
    update public.strat_meet_sessions_v2
    set status = 'ended', ended_by = v_user_id, ended_at = now()
    where id = p_session_id returning * into v_session;
    delete from public.strat_meet_object_leases_v2 where session_id = p_session_id;
  end if;
  return v_session;
end;
$$;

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
set search_path = pg_catalog, public, auth, private
as $$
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
$$;

create or replace function private.strat_meet_claim_object_v2(
  p_session_id uuid, p_object_id text, p_release boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_status text;
  v_lease public.strat_meet_object_leases_v2;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if p_object_id is null or char_length(p_object_id) not between 1 and 120 then
    raise exception 'invalid_object_id';
  end if;
  select team_id, status into v_team_id, v_status
  from public.strat_meet_sessions_v2 where id = p_session_id;
  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if v_status <> 'active' then raise exception 'meeting_ended'; end if;

  if p_release then
    delete from public.strat_meet_object_leases_v2
    where session_id = p_session_id and object_id = p_object_id and user_id = v_user_id;
    return jsonb_build_object('claimed', false, 'released', true);
  end if;

  delete from public.strat_meet_object_leases_v2
  where session_id = p_session_id and object_id = p_object_id and expires_at <= now();

  insert into public.strat_meet_object_leases_v2(session_id, object_id, user_id, expires_at)
  values (p_session_id, p_object_id, v_user_id, now() + interval '15 seconds')
  on conflict (session_id, object_id) do update
    set user_id = excluded.user_id, acquired_at = now(), expires_at = excluded.expires_at
    where public.strat_meet_object_leases_v2.user_id = v_user_id
       or public.strat_meet_object_leases_v2.expires_at <= now()
  returning * into v_lease;

  if not found then
    select * into v_lease from public.strat_meet_object_leases_v2
    where session_id = p_session_id and object_id = p_object_id;
    return jsonb_build_object('claimed', false, 'held_by', v_lease.user_id, 'expires_at', v_lease.expires_at);
  end if;
  return jsonb_build_object('claimed', true, 'held_by', v_user_id, 'expires_at', v_lease.expires_at);
end;
$$;

revoke all on function private.strat_meet_start_v2(uuid, text) from public, anon, authenticated;
revoke all on function private.strat_meet_end_v2(uuid) from public, anon, authenticated;
revoke all on function private.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb) from public, anon, authenticated;
revoke all on function private.strat_meet_claim_object_v2(uuid, text, boolean) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.strat_meet_start_v2(uuid, text) to authenticated;
grant execute on function private.strat_meet_end_v2(uuid) to authenticated;
grant execute on function private.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb) to authenticated;
grant execute on function private.strat_meet_claim_object_v2(uuid, text, boolean) to authenticated;

-- Public RPC wrappers keep the callable API explicit while all privileged
-- implementation functions stay in the non-exposed private schema.
create or replace function public.strat_meet_start_v2(p_team_id uuid, p_map_id text)
returns public.strat_meet_sessions_v2
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.strat_meet_start_v2(p_team_id, p_map_id); $$;

create or replace function public.strat_meet_end_v2(p_session_id uuid)
returns public.strat_meet_sessions_v2
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.strat_meet_end_v2(p_session_id); $$;

create or replace function public.strat_meet_append_operation_v2(
  p_session_id uuid, p_op_id uuid, p_client_id uuid, p_client_sequence bigint,
  p_operation_type text, p_object_id text, p_payload jsonb
)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.strat_meet_append_operation_v2(
  p_session_id, p_op_id, p_client_id, p_client_sequence,
  p_operation_type, p_object_id, p_payload
); $$;

create or replace function public.strat_meet_claim_object_v2(
  p_session_id uuid, p_object_id text, p_release boolean default false
)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.strat_meet_claim_object_v2(p_session_id, p_object_id, p_release); $$;

revoke all on function public.strat_meet_start_v2(uuid, text) from public, anon;
revoke all on function public.strat_meet_end_v2(uuid) from public, anon;
revoke all on function public.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb) from public, anon;
revoke all on function public.strat_meet_claim_object_v2(uuid, text, boolean) from public, anon;
grant execute on function public.strat_meet_start_v2(uuid, text) to authenticated;
grant execute on function public.strat_meet_end_v2(uuid) to authenticated;
grant execute on function public.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb) to authenticated;
grant execute on function public.strat_meet_claim_object_v2(uuid, text, boolean) to authenticated;

-- Realtime publishes committed operations. The client renders local optimistic
-- edits immediately and replaces the provisional sequence with this ACK/event.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.strat_meet_sessions_v2;
    alter publication supabase_realtime add table public.strat_meet_board_state_v2;
    alter publication supabase_realtime add table public.strat_meet_operations_v2;
    alter publication supabase_realtime add table public.strat_meet_object_leases_v2;
  end if;
exception when duplicate_object then
  null;
end;
$$;

comment on table public.strat_meet_operations_v2 is
  'Append-only, ordered Strat Meet v2 operation journal. Each accepted edit is broadcast independently; clients never reload the page.';
comment on table public.strat_meet_object_leases_v2 is
  'Short object-scoped editing leases used only to notify teammates about concurrent edits; unrelated objects remain editable.';
