-- Strat Room Phase 4 schema and authorization foundation.
-- Additive only. This file is tested in disposable PostgreSQL CI; it is NOT applied to production.
-- Reuses the production helper public.is_team_member(uuid). No new membership semantics.

create table public.strat_room_rooms (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  map_id text not null check (char_length(map_id) between 1 and 80),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'active' check (status in ('active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint strat_room_rooms_end_state_check
    check ((status = 'active' and ended_at is null) or (status = 'ended' and ended_at is not null))
);

create unique index strat_room_one_active_per_team_uidx
  on public.strat_room_rooms(team_id) where status = 'active';
create index strat_room_rooms_team_created_idx
  on public.strat_room_rooms(team_id, created_at desc);

create table public.strat_room_objects (
  id uuid primary key,
  room_id uuid not null references public.strat_room_rooms(id) on delete cascade,
  object_type text not null check (char_length(object_type) between 1 and 32),
  geometry jsonb not null default '{}'::jsonb check (jsonb_typeof(geometry) = 'object'),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object'),
  version bigint not null check (version > 0),
  deleted boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, id)
);
create index strat_room_objects_room_updated_idx
  on public.strat_room_objects(room_id, updated_at);

alter table public.strat_room_rooms enable row level security;
alter table public.strat_room_objects enable row level security;

-- A room is visible only to active members of its owning team.
create policy strat_room_rooms_member_select
  on public.strat_room_rooms for select to authenticated
  using (status = 'active' and (select public.is_team_member(team_id)));

-- A member can start a room only as themselves. The partial unique index enforces one active room/team.
create policy strat_room_rooms_member_insert
  on public.strat_room_rooms for insert to authenticated
  with check (
    owner_user_id = (select auth.uid())
    and (select public.is_team_member(team_id))
    and status = 'active' and ended_at is null
  );

-- Only the room starter can end their room; membership is rechecked on every database operation.
create policy strat_room_rooms_owner_update
  on public.strat_room_rooms for update to authenticated
  using (status = 'active' and owner_user_id = (select auth.uid()) and (select public.is_team_member(team_id)))
  with check (owner_user_id = (select auth.uid()) and (select public.is_team_member(team_id)));

-- Board reads require an active room and an active team membership.
create policy strat_room_objects_active_member_select
  on public.strat_room_objects for select to authenticated
  using (
    exists (
      select 1 from public.strat_room_rooms r
      where r.id = room_id and r.status = 'active'
        and (select public.is_team_member(r.team_id))
    )
  );

grant select, insert, update on public.strat_room_rooms to authenticated;
grant select on public.strat_room_objects to authenticated;

-- All board writes go through this validated RPC; no direct INSERT/UPDATE/DELETE policy is granted.
create or replace function public.strat_room_upsert_object(
  p_room_id uuid,
  p_object_id uuid,
  p_object_type text,
  p_geometry jsonb,
  p_style jsonb,
  p_version bigint,
  p_deleted boolean default false
) returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user uuid := auth.uid();
  v_rows integer;
begin
  if v_user is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if p_room_id is null or p_object_id is null or p_version is null or p_version < 1 then
    raise exception 'invalid_object_identity_or_version' using errcode = '22023';
  end if;
  if p_object_type is null or char_length(p_object_type) not between 1 and 32 then
    raise exception 'invalid_object_type' using errcode = '22023';
  end if;
  if p_geometry is null or jsonb_typeof(p_geometry) <> 'object'
     or p_style is null or jsonb_typeof(p_style) <> 'object'
     or octet_length(p_geometry::text) > 32768 or octet_length(p_style::text) > 16384 then
    raise exception 'invalid_object_payload' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.strat_room_rooms r
    where r.id = p_room_id and r.status = 'active'
      and public.is_team_member(r.team_id)
  ) then
    raise exception 'active_team_room_membership_required' using errcode = '42501';
  end if;

  insert into public.strat_room_objects
    (id, room_id, object_type, geometry, style, version, deleted, created_by, updated_by)
  values
    (p_object_id, p_room_id, p_object_type, p_geometry, p_style, p_version, p_deleted, v_user, v_user)
  on conflict (room_id, id) do update
    set object_type = excluded.object_type,
        geometry = excluded.geometry,
        style = excluded.style,
        version = excluded.version,
        deleted = excluded.deleted,
        updated_by = v_user,
        updated_at = now()
    where public.strat_room_objects.version < excluded.version;

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$function$;

revoke all on function public.strat_room_upsert_object(uuid,uuid,text,jsonb,jsonb,bigint,boolean) from public;
grant execute on function public.strat_room_upsert_object(uuid,uuid,text,jsonb,jsonb,bigint,boolean) to authenticated;

-- Private Realtime Broadcast + Presence authorization.
-- Topic must exactly equal strat-room:<room UUID>; room must be active and caller an active team member.
-- No heartbeat, last_seen, expiry, or time-window predicate is used.
create policy strat_room_realtime_member_active_select
  on realtime.messages for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and exists (
      select 1 from public.strat_room_rooms r
      where realtime.topic() = 'strat-room:' || r.id::text
        and r.status = 'active'
        and (select public.is_team_member(r.team_id))
    )
  );

create policy strat_room_realtime_member_active_insert
  on realtime.messages for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and exists (
      select 1 from public.strat_room_rooms r
      where realtime.topic() = 'strat-room:' || r.id::text
        and r.status = 'active'
        and (select public.is_team_member(r.team_id))
    )
  );
