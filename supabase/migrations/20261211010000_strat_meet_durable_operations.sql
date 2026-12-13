-- Durable, idempotent operation journal for the existing Strat Meet shared board.
-- Legacy snapshot_sequence and camera_sequence remain independent and unchanged.
alter table public.strat_meet_live_state
  add column if not exists operation_sequence_number bigint not null default 0 check (operation_sequence_number >= 0),
  add column if not exists checkpoint_operation_sequence bigint not null default 0 check (checkpoint_operation_sequence >= 0),
  add column if not exists board_generation bigint not null default 1 check (board_generation >= 1);

create table if not exists public.strat_meet_operations (
  session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
  operation_sequence bigint not null check (operation_sequence > 0),
  op_id uuid not null,
  actor_id uuid not null references auth.users(id),
  client_id uuid not null,
  client_sequence bigint not null check (client_sequence > 0),
  board_generation bigint not null check (board_generation >= 1),
  schema_version integer not null default 1 check (schema_version = 1),
  operation_type text not null check (operation_type in (
    'create','update','move','resize','rotate','delete','restore',
    'reorder','group','ungroup','lock','unlock'
  )),
  object_id text not null check (length(object_id) between 1 and 100),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  accepted_at timestamptz not null default now(),
  primary key (session_id, operation_sequence),
  unique (session_id, op_id),
  unique (session_id, actor_id, client_id, client_sequence),
  check (pg_column_size(payload) <= 500000)
);

create index if not exists strat_meet_operations_object_idx
  on public.strat_meet_operations(session_id, object_id, operation_sequence desc);
create index if not exists strat_meet_operations_actor_idx
  on public.strat_meet_operations(session_id, actor_id, accepted_at desc);

alter table public.strat_meet_operations enable row level security;
revoke all on public.strat_meet_operations from public, anon, authenticated;
grant select on public.strat_meet_operations to authenticated;

drop policy if exists strat_meet_operations_member_read on public.strat_meet_operations;
create policy strat_meet_operations_member_read on public.strat_meet_operations
for select to authenticated using (
  exists (
    select 1 from public.strat_meet_sessions s
    where s.id = strat_meet_operations.session_id
      and s.status = 'active'
      and (
        exists(select 1 from public.team_members tm
          where tm.team_id = s.team_id and tm.user_id = (select auth.uid()) and tm.status = 'active')
        or exists(select 1 from public.teams t
          where t.id = s.team_id and t.owner_id = (select auth.uid()))
      )
  )
);

create or replace function public.strat_meet_can_edit_board(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.strat_meet_sessions s
    where s.id = p_session_id
      and s.status = 'active'
      and s.expires_at > now()
      and (
        exists(select 1 from public.teams t where t.id = s.team_id and t.owner_id = auth.uid())
        or (
          s.assigned_igl_id = auth.uid()
          and exists(select 1 from public.team_members tm
            where tm.team_id = s.team_id and tm.user_id = auth.uid() and tm.status = 'active')
        )
        or (
          s.current_presenter_id = auth.uid()
          and s.presenter_lease_expires_at > now()
          and exists(select 1 from public.team_members tm
            where tm.team_id = s.team_id and tm.user_id = auth.uid() and tm.status = 'active')
        )
      )
  );
$$;

create or replace function public.strat_meet_append_operation(
  p_session_id uuid,
  p_op_id uuid,
  p_client_id uuid,
  p_client_sequence bigint,
  p_board_generation bigint,
  p_operation_type text,
  p_object_id text,
  p_payload jsonb
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
  v_existing public.strat_meet_operations;
  v_next_sequence bigint;
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_op_id is null or p_client_id is null or p_client_sequence is null or p_client_sequence < 1
     or p_board_generation is null or p_board_generation < 1
     or p_operation_type not in ('create','update','move','resize','rotate','delete','restore','reorder','group','ungroup','lock','unlock')
     or p_object_id is null or length(p_object_id) not between 1 and 100
     or p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or pg_column_size(p_payload) > 500000 then
    raise exception 'board_operation_invalid' using errcode='22023';
  end if;

  select * into v_session from public.strat_meet_sessions
    where id=p_session_id for update;
  if v_session.id is null or v_session.status <> 'active' or v_session.expires_at <= now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;
  if not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  select * into v_state from public.strat_meet_live_state
    where session_id=p_session_id for update;
  if v_state.session_id is null then raise exception 'board_state_missing' using errcode='P0002'; end if;
  if p_board_generation <> v_state.board_generation then
    raise exception 'board_generation_conflict' using errcode='40001';
  end if;

  select * into v_existing from public.strat_meet_operations
    where session_id=p_session_id and op_id=p_op_id;
  if v_existing.op_id is not null then
    if v_existing.actor_id <> v_actor or v_existing.client_id <> p_client_id
       or v_existing.client_sequence <> p_client_sequence then
      raise exception 'operation_id_reuse' using errcode='22023';
    end if;
    return jsonb_build_object(
      'accepted', true, 'duplicate', true,
      'operation_sequence', v_existing.operation_sequence,
      'board_generation', v_existing.board_generation,
      'op_id', v_existing.op_id
    );
  end if;

  if exists(select 1 from public.strat_meet_operations
    where session_id=p_session_id and actor_id=v_actor
      and client_id=p_client_id and client_sequence=p_client_sequence) then
    raise exception 'client_sequence_reuse' using errcode='23505';
  end if;

  if p_operation_type in ('create','restore') then
    if coalesce(p_payload->>'id','') <> p_object_id
       or coalesce(p_payload->>'kind','') not in ('pin','player','text','route','draw','shape','zone','marker','image')
       or jsonb_typeof(p_payload->'x') <> 'number'
       or jsonb_typeof(p_payload->'y') <> 'number'
       or (p_payload->>'x')::numeric not between 0 and 1
       or (p_payload->>'y')::numeric not between 0 and 1
       or coalesce(jsonb_typeof(p_payload->'label'),'string') <> 'string'
       or length(coalesce(p_payload->>'label','')) > 180
       or (p_payload ? 'points' and (
         jsonb_typeof(p_payload->'points') <> 'array'
         or jsonb_array_length(p_payload->'points') > 100
       ))
       or (p_payload ? 'points' and jsonb_typeof(p_payload->'points')='array' and exists(
          select 1 from jsonb_array_elements(p_payload->'points') as point(value)
          where coalesce(jsonb_typeof(point.value),'')<>'object'
            or jsonb_typeof(point.value->'x')<>'number'
            or jsonb_typeof(point.value->'y')<>'number'
            or (point.value->>'x')::numeric not between 0 and 1
            or (point.value->>'y')::numeric not between 0 and 1
        ))
        or (p_payload ? 'locked' and jsonb_typeof(p_payload->'locked')<>'boolean')
        or (p_payload ? 'opacity' and (jsonb_typeof(p_payload->'opacity')<>'number' or (p_payload->>'opacity')::numeric not between 0 and 1))
        or (p_payload ? 'width' and (jsonb_typeof(p_payload->'width')<>'number' or (p_payload->>'width')::numeric<=0 or (p_payload->>'width')::numeric>40))
        or (p_payload ? 'rotation' and (jsonb_typeof(p_payload->'rotation')<>'number' or (p_payload->>'rotation')::numeric not between -360 and 360))
        or (p_payload ? 'size' and (jsonb_typeof(p_payload->'size')<>'number' or (p_payload->>'size')::numeric<=0 or (p_payload->>'size')::numeric>4))
        or (p_payload ? 'fontSize' and (jsonb_typeof(p_payload->'fontSize')<>'number' or (p_payload->>'fontSize')::numeric not between 4 and 120))
        or (p_payload ? 'layerOrder' and (jsonb_typeof(p_payload->'layerOrder')<>'number' or (p_payload->>'layerOrder')::numeric<>trunc((p_payload->>'layerOrder')::numeric)))
        or (p_payload->>'kind'='image' and not ((p_payload ? 'imageData' and jsonb_typeof(p_payload->'imageData')='string') or (p_payload ? 'asset_path' and jsonb_typeof(p_payload->'asset_path')='string')))
       or (p_payload ? 'color' and (jsonb_typeof(p_payload->'color')<>'string' or length(p_payload->>'color')>64))
        or (p_payload ? 'fill' and (jsonb_typeof(p_payload->'fill')<>'string' or length(p_payload->>'fill')>64))
        or (p_payload ? 'variant' and (jsonb_typeof(p_payload->'variant')<>'string' or length(p_payload->>'variant')>40))
        or (p_payload ? 'shape' and (jsonb_typeof(p_payload->'shape')<>'string' or length(p_payload->>'shape')>40))
        or (p_payload ? 'dash' and (jsonb_typeof(p_payload->'dash')<>'string' or length(p_payload->>'dash')>40))
        or (p_payload ? 'layer' and (jsonb_typeof(p_payload->'layer')<>'string' or length(p_payload->>'layer')>40))
        or (p_payload ? 'groupId' and (jsonb_typeof(p_payload->'groupId') not in ('string','null') or length(coalesce(p_payload->>'groupId',''))>100))
        or (p_payload ? 'playerId' and (jsonb_typeof(p_payload->'playerId') not in ('string','null') or length(coalesce(p_payload->>'playerId',''))>128))
        or (p_payload ? 'pinType' and p_payload->>'pinType' not in ('PLAN','HOLD','DANGER'))
        or (p_payload ? 'color' and (jsonb_typeof(p_payload->'color')<>'string' or length(p_payload->>'color')>64))
        or (p_payload ? 'fill' and (jsonb_typeof(p_payload->'fill')<>'string' or length(p_payload->>'fill')>64))
        or (p_payload ? 'variant' and (jsonb_typeof(p_payload->'variant')<>'string' or length(p_payload->>'variant')>40))
        or (p_payload ? 'shape' and (jsonb_typeof(p_payload->'shape')<>'string' or length(p_payload->>'shape')>40))
        or (p_payload ? 'dash' and (jsonb_typeof(p_payload->'dash')<>'string' or length(p_payload->>'dash')>40))
        or (p_payload ? 'layer' and (jsonb_typeof(p_payload->'layer')<>'string' or length(p_payload->>'layer')>40))
        or (p_payload ? 'groupId' and (jsonb_typeof(p_payload->'groupId') not in ('string','null') or length(coalesce(p_payload->>'groupId',''))>100))
        or (p_payload ? 'playerId' and (jsonb_typeof(p_payload->'playerId') not in ('string','null') or length(coalesce(p_payload->>'playerId',''))>128))
        or (p_payload ? 'pinType' and p_payload->>'pinType' not in ('PLAN','HOLD','DANGER'))
        or (p_payload ? 'imageData' and (jsonb_typeof(p_payload->'imageData') not in ('string','null') or (jsonb_typeof(p_payload->'imageData')='string' and length(p_payload->>'imageData') > 480000)))
       or (p_payload ? 'imageAlt' and (jsonb_typeof(p_payload->'imageAlt') not in ('string','null') or (jsonb_typeof(p_payload->'imageAlt')='string' and length(p_payload->>'imageAlt') > 100)))
       or (p_payload ? 'asset_path' and (jsonb_typeof(p_payload->'asset_path')<>'string' or length(p_payload->>'asset_path')>200 or p_payload->>'asset_path' not like 'strat-meet/'||p_session_id::text||'/'||auth.uid()::text||'/%'))
       or (p_payload ? 'arrowhead' and jsonb_typeof(p_payload->'arrowhead')<>'boolean')
        or (p_payload ? 'flipX' and jsonb_typeof(p_payload->'flipX')<>'boolean')
        or (p_payload ? 'flipY' and jsonb_typeof(p_payload->'flipY')<>'boolean')
        or (p_payload ? 'aspectRatioLocked' and jsonb_typeof(p_payload->'aspectRatioLocked')<>'boolean')
        or (p_payload ? 'cropZoom' and (jsonb_typeof(p_payload->'cropZoom')<>'number' or (p_payload->>'cropZoom')::numeric not between 1 and 3))
        or (p_payload ? 'cropX' and (jsonb_typeof(p_payload->'cropX')<>'number' or (p_payload->>'cropX')::numeric not between 0 and 1))
        or (p_payload ? 'cropY' and (jsonb_typeof(p_payload->'cropY')<>'number' or (p_payload->>'cropY')::numeric not between 0 and 1))
        or (p_payload ? 'imageWidth' and (jsonb_typeof(p_payload->'imageWidth')<>'number' or (p_payload->>'imageWidth')::numeric not between 0.25 and 2.5))
        or (p_payload ? 'imageHeight' and (jsonb_typeof(p_payload->'imageHeight')<>'number' or (p_payload->>'imageHeight')::numeric not between 0.25 and 2.5))
        or (p_payload ? 'visible' and jsonb_typeof(p_payload->'visible') <> 'boolean')
 then
      raise exception 'board_operation_payload_invalid' using errcode='22023';
    end if;
  elsif p_operation_type in ('update','move','resize','rotate','reorder','group','ungroup','lock','unlock') then
    if exists(select 1 from jsonb_object_keys(p_payload) k
      where k not in ('x','y','label','points','color','fill','opacity','width','variant','shape','dash',
        'arrowhead','layer','groupId','rotation','size','fontSize','pinType','layerOrder','locked','imageData','imageAlt','asset_path','playerId','visible','index','__unset','flipX','flipY','cropZoom','cropX','cropY','imageWidth','imageHeight','aspectRatioLocked')) then
      raise exception 'board_operation_patch_invalid' using errcode='22023';
    end if;
    if (p_payload ? 'x' and (jsonb_typeof(p_payload->'x') <> 'number' or (p_payload->>'x')::numeric not between 0 and 1))
       or (p_payload ? 'y' and (jsonb_typeof(p_payload->'y') <> 'number' or (p_payload->>'y')::numeric not between 0 and 1))
       or (p_payload ? 'points' and (jsonb_typeof(p_payload->'points') not in ('array','null') or (jsonb_typeof(p_payload->'points')='array' and jsonb_array_length(p_payload->'points') > 100)))
       or (p_payload ? 'points' and jsonb_typeof(p_payload->'points')='array' and exists(
          select 1 from jsonb_array_elements(p_payload->'points') as point(value)
          where coalesce(jsonb_typeof(point.value),'')<>'object'
            or jsonb_typeof(point.value->'x')<>'number'
            or jsonb_typeof(point.value->'y')<>'number'
            or (point.value->>'x')::numeric not between 0 and 1
            or (point.value->>'y')::numeric not between 0 and 1
        ))
        or (p_payload ? 'locked' and jsonb_typeof(p_payload->'locked')<>'boolean')
        or (p_payload ? 'visible' and jsonb_typeof(p_payload->'visible')<>'boolean')
        or (p_payload ? 'opacity' and (jsonb_typeof(p_payload->'opacity')<>'number' or (p_payload->>'opacity')::numeric not between 0 and 1))
        or (p_payload ? 'width' and (jsonb_typeof(p_payload->'width')<>'number' or (p_payload->>'width')::numeric<=0 or (p_payload->>'width')::numeric>40))
        or (p_payload ? 'rotation' and (jsonb_typeof(p_payload->'rotation')<>'number' or (p_payload->>'rotation')::numeric not between -360 and 360))
        or (p_payload ? 'size' and (jsonb_typeof(p_payload->'size')<>'number' or (p_payload->>'size')::numeric<=0 or (p_payload->>'size')::numeric>4))
        or (p_payload ? 'fontSize' and (jsonb_typeof(p_payload->'fontSize')<>'number' or (p_payload->>'fontSize')::numeric not between 4 and 120))
        or (p_payload ? 'layerOrder' and (jsonb_typeof(p_payload->'layerOrder')<>'number' or (p_payload->>'layerOrder')::numeric<>trunc((p_payload->>'layerOrder')::numeric)))
        or (p_payload ? 'arrowhead' and jsonb_typeof(p_payload->'arrowhead')<>'boolean')
        or (p_payload ? 'flipX' and jsonb_typeof(p_payload->'flipX')<>'boolean')
        or (p_payload ? 'flipY' and jsonb_typeof(p_payload->'flipY')<>'boolean')
        or (p_payload ? 'aspectRatioLocked' and jsonb_typeof(p_payload->'aspectRatioLocked')<>'boolean')
        or (p_payload ? 'cropZoom' and (jsonb_typeof(p_payload->'cropZoom')<>'number' or (p_payload->>'cropZoom')::numeric not between 1 and 3))
        or (p_payload ? 'cropX' and (jsonb_typeof(p_payload->'cropX')<>'number' or (p_payload->>'cropX')::numeric not between 0 and 1))
        or (p_payload ? 'cropY' and (jsonb_typeof(p_payload->'cropY')<>'number' or (p_payload->>'cropY')::numeric not between 0 and 1))
        or (p_payload ? 'imageWidth' and (jsonb_typeof(p_payload->'imageWidth')<>'number' or (p_payload->>'imageWidth')::numeric not between 0.25 and 2.5))
        or (p_payload ? 'imageHeight' and (jsonb_typeof(p_payload->'imageHeight')<>'number' or (p_payload->>'imageHeight')::numeric not between 0.25 and 2.5))
        or (p_payload ? 'label' and (jsonb_typeof(p_payload->'label') not in ('string','null') or (jsonb_typeof(p_payload->'label')='string' and length(p_payload->>'label') > 180)))
       or (p_payload ? 'imageData' and (jsonb_typeof(p_payload->'imageData') <> 'string' or length(p_payload->>'imageData') > 480000))
       or (p_payload ? 'imageAlt' and (jsonb_typeof(p_payload->'imageAlt') <> 'string' or length(p_payload->>'imageAlt') > 100))
       or (p_payload ? 'asset_path' and (jsonb_typeof(p_payload->'asset_path') <> 'string' or length(p_payload->>'asset_path') > 200 or p_payload->>'asset_path' not like 'strat-meet/'||p_session_id::text||'/'||auth.uid()::text||'/%'))
       or (p_payload ? '__unset' and case
         when jsonb_typeof(p_payload->'__unset')<>'array' then true
         else jsonb_array_length(p_payload->'__unset')>30 or exists(
           select 1 from jsonb_array_elements(p_payload->'__unset') as unset_key(value)
           where jsonb_typeof(unset_key.value)<>'string'
             or unset_key.value #>> '{}' not in (
               'x','y','label','points','color','fill','opacity','width','variant','shape','dash',
               'arrowhead','layer','groupId','rotation','size','fontSize','pinType','layerOrder',
               'locked','imageData','imageAlt','asset_path','playerId','visible','flipX','flipY','cropZoom','cropX','cropY','imageWidth','imageHeight','aspectRatioLocked'
             )
         ) end)
       or (p_operation_type='reorder' and (not (p_payload ? 'index') or jsonb_typeof(p_payload->'index') <> 'number' or (p_payload->>'index')::numeric <> trunc((p_payload->>'index')::numeric) or (p_payload->>'index')::numeric not between 0 and 249))
       or (p_operation_type<>'reorder' and p_payload ? 'index') then
      raise exception 'board_operation_patch_invalid' using errcode='22023';
    end if;
  elsif p_operation_type = 'delete' then
    if p_payload <> '{}'::jsonb then
      raise exception 'board_operation_payload_invalid' using errcode='22023';
    end if;
  end if;

  v_next_sequence := v_state.operation_sequence_number + 1;
  insert into public.strat_meet_operations(
    session_id, operation_sequence, op_id, actor_id, client_id, client_sequence,
    board_generation, operation_type, object_id, payload
  ) values (
    p_session_id, v_next_sequence, p_op_id, v_actor, p_client_id, p_client_sequence,
    v_state.board_generation, p_operation_type, p_object_id, p_payload
  );

  update public.strat_meet_live_state
    set operation_sequence_number = v_next_sequence, updated_by = v_actor, updated_at = now()
    where session_id = p_session_id;

  update public.strat_meet_sessions
    set last_activity_at = now(), expires_at = now() + interval '2 hours'
    where id = p_session_id;

  return jsonb_build_object(
    'accepted', true, 'duplicate', false,
    'operation_sequence', v_next_sequence,
    'board_generation', v_state.board_generation,
    'op_id', p_op_id
  );
end;
$$;

revoke all on function public.strat_meet_can_edit_board(uuid) from public, anon;
revoke all on function public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb) from public, anon;
grant execute on function public.strat_meet_can_edit_board(uuid) to authenticated;
-- Direct legacy appends are intentionally not exposed; authenticated clients must use the revision-checked v2 RPC.

-- Board-operation publishers are Owner, the currently assigned active IGL,
-- or the currently leased Presenter. Existing Presenter/camera authority remains intact.
drop policy if exists strat_meet_private_presenter_send on realtime.messages;
create policy strat_meet_private_presenter_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (
      (realtime.messages.payload->>'event' = 'board_operation'
        and public.strat_meet_can_edit_board(split_part(realtime.topic(),':',2)::uuid))
      or (coalesce(realtime.messages.payload->>'event','') <> 'board_operation'
        and public.strat_meet_can_broadcast(split_part(realtime.topic(),':',2)::uuid))
    )
    else false end
);
