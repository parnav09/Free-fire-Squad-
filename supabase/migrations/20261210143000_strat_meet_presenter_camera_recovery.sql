-- Strat Meet complete QA follow-up: selected presenter, lease failover and shared camera state.
alter table public.strat_meet_live_state
  add column if not exists camera jsonb not null default '{"zoom":1,"x":0,"y":0}'::jsonb,
  add column if not exists camera_sequence_number bigint not null default 0 check (camera_sequence_number >= 0);

create or replace function public.strat_meet_create_session_selected(
  p_team_id uuid,
  p_map_id text,
  p_presenter_id uuid
)
returns public.strat_meet_sessions
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_igl uuid;
  v_presenter uuid;
  v_session public.strat_meet_sessions;
begin
  if v_user is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_map_id is null or p_map_id not in ('alpine','bermuda','bermuda-remastered','kalahari','nexterra','purgatory','solara') then
    raise exception 'map_not_supported' using errcode='22023';
  end if;

  select t.owner_id into v_owner from public.teams t where t.id=p_team_id;
  if v_owner is null then raise exception 'team_not_found' using errcode='P0002'; end if;
  select tm.user_id into v_igl
  from public.team_settings s
  join public.team_members tm on tm.team_id=s.team_id
    and tm.user_id::text=nullif(trim(s.setting_value #>> '{}'),'')
  where s.team_id=p_team_id and s.setting_key='igl_user_id' and tm.status='active'
  limit 1;

  if v_user is distinct from v_owner and v_user is distinct from v_igl then
    raise exception 'presenter_not_authorized' using errcode='42501';
  end if;

  v_presenter := coalesce(p_presenter_id, v_user);
  if v_presenter is distinct from v_owner and v_presenter is distinct from v_igl then
    raise exception 'selected_presenter_not_eligible' using errcode='42501';
  end if;
  if v_presenter is distinct from v_owner and not exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=v_presenter and tm.status='active'
  ) then raise exception 'presenter_membership_required' using errcode='42501'; end if;

  update public.strat_meet_sessions set status='ended',ended_at=now()
  where team_id=p_team_id and status='active' and expires_at<=now();

  insert into public.strat_meet_sessions(team_id,map_id,owner_id,assigned_igl_id,current_presenter_id)
  values(p_team_id,p_map_id,v_owner,v_igl,v_presenter)
  returning * into v_session;

  insert into public.strat_meet_live_state(session_id) values(v_session.id);
  return v_session;
exception when unique_violation then
  raise exception 'meeting_already_active' using errcode='23505';
end;
$$;

create or replace function public.strat_meet_failover_to_self(p_session_id uuid)
returns public.strat_meet_sessions
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_owner uuid;
  v_igl uuid;
begin
  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id
  for update;

  if v_session.id is null or v_session.status<>'active' then
    raise exception 'meeting_not_active' using errcode='P0002';
  end if;
  if v_session.presenter_lease_expires_at>now() then
    raise exception 'presenter_still_connected' using errcode='55000';
  end if;

  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  select tm.user_id into v_igl
  from public.team_settings ts
  join public.team_members tm on tm.team_id=ts.team_id
    and tm.user_id::text=ts.setting_value #>> '{}'
  where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id' and tm.status='active'
  limit 1;

  if auth.uid() is distinct from v_owner and auth.uid() is distinct from v_igl then
    raise exception 'failover_not_authorized' using errcode='42501';
  end if;
  if auth.uid() is not distinct from v_session.current_presenter_id then
    raise exception 'current_presenter_cannot_failover_to_self' using errcode='55000';
  end if;

  update public.strat_meet_sessions
  set current_presenter_id=auth.uid(),
      presenter_lease_expires_at=now()+interval '60 seconds',
      last_activity_at=now(),
      expires_at=now()+interval '2 hours'
  where id=p_session_id
  returning * into v_session;

  update public.strat_meet_handover_requests
  set status='cancelled',responded_at=now(),responded_by=auth.uid()
  where session_id=p_session_id and status='pending';

  return v_session;
end;
$$;

create or replace function public.strat_meet_commit_camera(
  p_session_id uuid,
  p_camera jsonb,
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
  v_zoom numeric;
  v_x numeric;
  v_y numeric;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if jsonb_typeof(p_camera)<>'object'
    or jsonb_typeof(p_camera->'zoom')<>'number'
    or jsonb_typeof(p_camera->'x')<>'number'
    or jsonb_typeof(p_camera->'y')<>'number' then
    raise exception 'camera_state_invalid' using errcode='22023';
  end if;
  v_zoom := (p_camera->>'zoom')::numeric;
  v_x := (p_camera->>'x')::numeric;
  v_y := (p_camera->>'y')::numeric;
  if v_zoom not between 1 and 4 or v_x not between -10000 and 10000 or v_y not between -10000 and 10000 then
    raise exception 'camera_state_out_of_range' using errcode='22023';
  end if;

  select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active'
    or v_session.current_presenter_id<>auth.uid()
    or v_session.presenter_lease_expires_at<now()
    or (not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
      and not exists(select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
        where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
          and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active')) then
    raise exception 'presenter_lease_not_owned' using errcode='42501';
  end if;

  select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
  if p_sequence<=v_state.camera_sequence_number then return v_state; end if;
  if p_sequence<>v_state.camera_sequence_number+1 then
    raise exception 'camera_sequence_conflict' using errcode='40001';
  end if;

  update public.strat_meet_live_state
  set camera=p_camera,camera_sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
  where session_id=p_session_id returning * into v_state;

  update public.strat_meet_sessions
  set presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),expires_at=now()+interval '2 hours'
  where id=p_session_id;

  return v_state;
end;
$$;

revoke all on function public.strat_meet_create_session_selected(uuid,text,uuid) from public,anon;
revoke all on function public.strat_meet_failover_to_self(uuid) from public,anon;
revoke all on function public.strat_meet_commit_camera(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_create_session_selected(uuid,text,uuid) to authenticated;
grant execute on function public.strat_meet_failover_to_self(uuid) to authenticated;
grant execute on function public.strat_meet_commit_camera(uuid,jsonb,bigint) to authenticated;

-- Keep an unended meeting recoverable after both hosts go offline. The presenter
-- lease, not the advisory session expiry, controls who may write; ending a
-- meeting remains an explicit Owner/IGL action.
create or replace function public.strat_meet_can_broadcast(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active'
      and s.current_presenter_id=auth.uid()
      and s.presenter_lease_expires_at>now()
      and (
        exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
        or exists(
          select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
          where ts.team_id=s.team_id and ts.setting_key='igl_user_id'
            and ts.setting_value #>> '{}'=auth.uid()::text
            and tm.user_id=auth.uid() and tm.status='active'
        )
      )
  );
$$;

drop policy if exists strat_meet_private_member_receive on realtime.messages;
create policy strat_meet_private_member_receive on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast','presence')
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then exists(select 1 from public.strat_meet_sessions s
      where s.id=split_part(realtime.topic(),':',2)::uuid and s.status='active'
      and (exists(select 1 from public.team_members tm where tm.team_id=s.team_id
        and tm.user_id=auth.uid() and tm.status='active')
        or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())))
    else false end
);

drop policy if exists strat_meet_private_member_presence on realtime.messages;
create policy strat_meet_private_member_presence on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension='presence'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then exists(select 1 from public.strat_meet_sessions s
      where s.id=split_part(realtime.topic(),':',2)::uuid and s.status='active'
      and (exists(select 1 from public.team_members tm where tm.team_id=s.team_id
        and tm.user_id=auth.uid() and tm.status='active')
        or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())))
    else false end
);
