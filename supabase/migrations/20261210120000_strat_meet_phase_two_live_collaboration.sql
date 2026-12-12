-- Strat Meet Phase 2: temporary collaboration state and server-authoritative Presenter control.
create table if not exists public.strat_meet_sessions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  map_id text not null check (map_id in ('alpine','bermuda','bermuda-remastered','kalahari','nexterra','purgatory','solara')),
  owner_id uuid not null references auth.users(id),
  assigned_igl_id uuid references auth.users(id),
  current_presenter_id uuid not null references auth.users(id),
  status text not null default 'active' check (status in ('active','ended')),
  presenter_lease_expires_at timestamptz not null default (now() + interval '60 seconds'),
  last_activity_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '2 hours'),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists strat_meet_sessions_team_active_idx
  on public.strat_meet_sessions(team_id,status,last_activity_at desc);
create unique index if not exists strat_meet_one_active_session_per_team
  on public.strat_meet_sessions(team_id) where status='active';

create table if not exists public.strat_meet_live_state (
  session_id uuid primary key references public.strat_meet_sessions(id) on delete cascade,
  snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(snapshot)='array'),
  sequence_number bigint not null default 0 check (sequence_number >= 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.strat_meet_handover_requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_presenter_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 seconds'),
  responded_at timestamptz,
  responded_by uuid references auth.users(id),
  check (requester_id <> target_presenter_id)
);
create unique index if not exists strat_meet_one_pending_handover_per_session
  on public.strat_meet_handover_requests(session_id) where status='pending';

alter table public.strat_meet_sessions enable row level security;
alter table public.strat_meet_live_state enable row level security;
alter table public.strat_meet_handover_requests enable row level security;

drop policy if exists strat_meet_sessions_member_read on public.strat_meet_sessions;
create policy strat_meet_sessions_member_read on public.strat_meet_sessions
for select to authenticated using (
  exists(select 1 from public.team_members tm where tm.team_id=strat_meet_sessions.team_id
    and tm.user_id=(select auth.uid()) and tm.status='active')
  or exists(select 1 from public.teams t where t.id=strat_meet_sessions.team_id and t.owner_id=(select auth.uid()))
);
drop policy if exists strat_meet_live_state_member_read on public.strat_meet_live_state;
create policy strat_meet_live_state_member_read on public.strat_meet_live_state
for select to authenticated using (
  exists(select 1 from public.strat_meet_sessions s where s.id=strat_meet_live_state.session_id
    and s.status='active'
    and (exists(select 1 from public.team_members tm where tm.team_id=s.team_id
      and tm.user_id=(select auth.uid()) and tm.status='active')
      or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=(select auth.uid()))))
);
drop policy if exists strat_meet_handover_participant_read on public.strat_meet_handover_requests;
create policy strat_meet_handover_participant_read on public.strat_meet_handover_requests
for select to authenticated using (
  requester_id=(select auth.uid()) or target_presenter_id=(select auth.uid())
  or exists(select 1 from public.strat_meet_sessions s where s.id=session_id
    and s.current_presenter_id=(select auth.uid()))
);

revoke all on public.strat_meet_sessions,public.strat_meet_live_state,public.strat_meet_handover_requests from anon,authenticated;
grant select on public.strat_meet_sessions,public.strat_meet_live_state,public.strat_meet_handover_requests to authenticated;

create or replace function public.strat_meet_create_session(p_team_id uuid,p_map_id text)
returns public.strat_meet_sessions language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_owner uuid; v_igl uuid; v_session public.strat_meet_sessions;
begin
 if v_user is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_map_id is null or p_map_id not in ('alpine','bermuda','bermuda-remastered','kalahari','nexterra','purgatory','solara') then
   raise exception 'map_not_supported' using errcode='22023';
 end if;
 update public.strat_meet_sessions set status='ended',ended_at=now()
 where team_id=p_team_id and status='active' and expires_at<=now();
 select t.owner_id into v_owner from public.teams t where t.id=p_team_id;
 if v_owner is null then raise exception 'team_not_found' using errcode='P0002'; end if;
 select tm.user_id into v_igl
 from public.team_settings s join public.team_members tm
   on tm.team_id=s.team_id and tm.user_id::text=nullif(trim(s.setting_value #>> '{}'),'')
 where s.team_id=p_team_id and s.setting_key='igl_user_id' and tm.status='active' limit 1;
 if v_user<>v_owner and v_user is distinct from v_igl then
   raise exception 'presenter_not_authorized' using errcode='42501';
 end if;
 if v_user<>v_owner and not exists(select 1 from public.team_members tm
   where tm.team_id=p_team_id and tm.user_id=v_user and tm.status='active') then
   raise exception 'team_membership_required' using errcode='42501';
 end if;
 insert into public.strat_meet_sessions(team_id,map_id,owner_id,assigned_igl_id,current_presenter_id)
 values(p_team_id,left(trim(p_map_id),80),v_owner,v_igl,v_user) returning * into v_session;
 insert into public.strat_meet_live_state(session_id) values(v_session.id);
 return v_session;
exception when unique_violation then
 raise exception 'meeting_already_active' using errcode='23505';
end $$;

create or replace function public.strat_meet_heartbeat(p_session_id uuid)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_expires timestamptz;
begin
 update public.strat_meet_sessions s set presenter_lease_expires_at=now()+interval '60 seconds',
   last_activity_at=now(),expires_at=now()+interval '2 hours'
 where s.id=p_session_id and s.status='active' and s.current_presenter_id=auth.uid()
 and (exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid()) or exists(
   select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
   where ts.team_id=s.team_id and ts.setting_key='igl_user_id'
     and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active'))
 returning s.presenter_lease_expires_at into v_expires;
 if v_expires is null then raise exception 'presenter_lease_not_owned' using errcode='42501'; end if;
 return v_expires;
end $$;

create or replace function public.strat_meet_commit_board(p_session_id uuid,p_snapshot jsonb,p_sequence bigint)
returns public.strat_meet_live_state language plpgsql security definer set search_path='' as $$
declare v_session public.strat_meet_sessions; v_state public.strat_meet_live_state;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array' or jsonb_array_length(p_snapshot)>250
   or pg_column_size(p_snapshot)>500000 or exists(
     select 1 from jsonb_array_elements(p_snapshot) as entry(value)
     where coalesce(jsonb_typeof(entry.value),'')<>'object'
       or coalesce(jsonb_typeof(entry.value->'id'),'')<>'string'
       or length(coalesce(entry.value->>'id','')) not between 1 and 100
       or coalesce(jsonb_typeof(entry.value->'kind'),'')<>'string'
       or coalesce(entry.value->>'kind','') not in ('pin','player','text')
       or coalesce(jsonb_typeof(entry.value->'label'),'')<>'string'
       or length(coalesce(entry.value->>'label',''))>48
       or case when jsonb_typeof(entry.value->'x')='number' then (entry.value->>'x')::numeric not between 0 and 1 else true end
       or case when jsonb_typeof(entry.value->'y')='number' then (entry.value->>'y')::numeric not between 0 and 1 else true end
       or (entry.value->>'kind'='pin' and coalesce(entry.value->>'pinType','') not in ('PLAN','HOLD','DANGER'))
       or (entry.value->>'kind'='player' and coalesce(jsonb_typeof(entry.value->'playerId'),'')<>'string')
   ) then
   raise exception 'board_snapshot_invalid' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null or v_session.status<>'active'
   or v_session.current_presenter_id<>auth.uid() or v_session.presenter_lease_expires_at<now()
   or (not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid()) and not exists(
     select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
     where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
       and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active')) then
   raise exception 'presenter_lease_not_owned' using errcode='42501';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if p_sequence<=v_state.sequence_number then return v_state; end if;
 if p_sequence<>v_state.sequence_number+1 then raise exception 'sequence_conflict' using errcode='40001'; end if;
 update public.strat_meet_live_state set snapshot=p_snapshot,sequence_number=p_sequence,
   updated_by=auth.uid(),updated_at=now() where session_id=p_session_id returning * into v_state;
 update public.strat_meet_sessions set presenter_lease_expires_at=now()+interval '60 seconds',
   last_activity_at=now(),expires_at=now()+interval '2 hours' where id=p_session_id;
 return v_state;
end $$;

create or replace function public.strat_meet_takeover(p_session_id uuid)
returns public.strat_meet_sessions language plpgsql security definer set search_path='' as $$
declare v_session public.strat_meet_sessions;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null or v_session.status<>'active' then raise exception 'meeting_not_active'; end if;
 if not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid()) then
   raise exception 'owner_only_takeover' using errcode='42501';
 end if;
 update public.strat_meet_sessions set owner_id=(select t.owner_id from public.teams t where t.id=v_session.team_id),
   assigned_igl_id=(select tm.user_id from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
     where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
       and tm.user_id::text=ts.setting_value #>> '{}' and tm.status='active' limit 1),
   current_presenter_id=auth.uid(),presenter_lease_expires_at=now()+interval '60 seconds',
   last_activity_at=now(),expires_at=now()+interval '2 hours'
 where id=p_session_id returning * into v_session;
 update public.strat_meet_handover_requests set status='cancelled',responded_at=now(),responded_by=auth.uid()
 where session_id=p_session_id and status='pending';
 return v_session;
end $$;

create or replace function public.strat_meet_request_handover(p_session_id uuid)
returns public.strat_meet_handover_requests language plpgsql security definer set search_path='' as $$
declare v_session public.strat_meet_sessions; v_request public.strat_meet_handover_requests;
begin
 select * into v_session from public.strat_meet_sessions where id=p_session_id and status='active' for update;
 if v_session.id is null or v_session.current_presenter_id=auth.uid() then raise exception 'handover_not_available'; end if;
 if not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
   and not exists(select 1 from public.team_members tm join public.team_settings ts on ts.team_id=tm.team_id
     where tm.team_id=v_session.team_id and tm.user_id=auth.uid() and tm.status='active'
       and ts.setting_key='igl_user_id' and ts.setting_value #>> '{}'=auth.uid()::text) then
   raise exception 'handover_request_not_authorized' using errcode='42501';
 end if;
 if not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=v_session.current_presenter_id)
   and not exists(select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
     where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
       and ts.setting_value #>> '{}'=v_session.current_presenter_id::text
       and tm.user_id=v_session.current_presenter_id and tm.status='active') then
   raise exception 'current_presenter_invalid';
 end if;
 update public.strat_meet_handover_requests set status='expired',responded_at=now()
 where session_id=p_session_id and status='pending' and expires_at<=now();
 insert into public.strat_meet_handover_requests(session_id,requester_id,target_presenter_id)
 values(p_session_id,auth.uid(),v_session.current_presenter_id) returning * into v_request;
 return v_request;
end $$;

create or replace function public.strat_meet_respond_handover(p_request_id uuid,p_accept boolean)
returns public.strat_meet_sessions language plpgsql security definer set search_path='' as $$
declare v_request public.strat_meet_handover_requests; v_session public.strat_meet_sessions;
begin
 select * into v_request from public.strat_meet_handover_requests where id=p_request_id for update;
 if v_request.id is null or v_request.status<>'pending' or v_request.expires_at<=now() or v_request.target_presenter_id<>auth.uid() then
   raise exception 'handover_request_not_available' using errcode='42501';
 end if;
 select * into v_session from public.strat_meet_sessions where id=v_request.session_id for update;
 if v_session.id is null or v_session.status<>'active' or v_session.current_presenter_id<>auth.uid() then
   raise exception 'presenter_changed';
 end if;
 if p_accept and not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=v_request.requester_id)
   and not exists(select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
   where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
     and ts.setting_value #>> '{}'=v_request.requester_id::text
     and tm.user_id=v_request.requester_id and tm.status='active') then
   raise exception 'handover_requester_no_longer_eligible' using errcode='42501';
 end if;
 update public.strat_meet_handover_requests set status=case when p_accept then 'accepted' else 'declined' end,
   responded_at=now(),responded_by=auth.uid() where id=p_request_id;
 if p_accept then
   update public.strat_meet_sessions set current_presenter_id=v_request.requester_id,
     presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),
     expires_at=now()+interval '2 hours'
   where id=v_session.id returning * into v_session;
 end if;
 return v_session;
end $$;

create or replace function public.strat_meet_end_session(p_session_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.strat_meet_sessions s set status='ended',ended_at=now(),presenter_lease_expires_at=now()
 where s.id=p_session_id and s.status='active'
 and (exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid()) or exists(
   select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
   where ts.team_id=s.team_id and ts.setting_key='igl_user_id'
     and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active'));
 if not found then raise exception 'meeting_end_not_authorized' using errcode='42501'; end if;
 update public.strat_meet_handover_requests set status='cancelled',responded_at=now(),responded_by=auth.uid()
 where session_id=p_session_id and status='pending';
end $$;

create or replace function public.strat_meet_can_broadcast(p_session_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active' and s.expires_at>now()
      and s.current_presenter_id=auth.uid() and s.presenter_lease_expires_at>now()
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

revoke all on function public.strat_meet_create_session(uuid,text) from public,anon;
revoke all on function public.strat_meet_heartbeat(uuid) from public,anon;
revoke all on function public.strat_meet_commit_board(uuid,jsonb,bigint) from public,anon;
revoke all on function public.strat_meet_takeover(uuid) from public,anon;
revoke all on function public.strat_meet_request_handover(uuid) from public,anon;
revoke all on function public.strat_meet_respond_handover(uuid,boolean) from public,anon;
revoke all on function public.strat_meet_end_session(uuid) from public,anon;
revoke all on function public.strat_meet_can_broadcast(uuid) from public,anon;
grant execute on function public.strat_meet_create_session(uuid,text) to authenticated;
grant execute on function public.strat_meet_heartbeat(uuid) to authenticated;
grant execute on function public.strat_meet_commit_board(uuid,jsonb,bigint) to authenticated;
grant execute on function public.strat_meet_takeover(uuid) to authenticated;
grant execute on function public.strat_meet_request_handover(uuid) to authenticated;
grant execute on function public.strat_meet_respond_handover(uuid,boolean) to authenticated;
grant execute on function public.strat_meet_end_session(uuid) to authenticated;
grant execute on function public.strat_meet_can_broadcast(uuid) to authenticated;

-- Realtime topic format: strat-meet:<session UUID>. Realtime authorization
-- requires private channels and extension-specific read/write policies.
drop policy if exists strat_meet_private_member_receive on realtime.messages;
create policy strat_meet_private_member_receive on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast','presence')
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then exists(select 1 from public.strat_meet_sessions s
      where s.id=split_part(realtime.topic(),':',2)::uuid and s.status='active' and s.expires_at>now()
      and (exists(select 1 from public.team_members tm where tm.team_id=s.team_id
        and tm.user_id=auth.uid() and tm.status='active')
        or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())))
    else false end
);
drop policy if exists strat_meet_private_presenter_send on realtime.messages;
create policy strat_meet_private_presenter_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension='broadcast'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then public.strat_meet_can_broadcast(split_part(realtime.topic(),':',2)::uuid)
    else false end
);
drop policy if exists strat_meet_private_member_presence on realtime.messages;
create policy strat_meet_private_member_presence on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension='presence'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then exists(select 1 from public.strat_meet_sessions s
      where s.id=split_part(realtime.topic(),':',2)::uuid and s.status='active' and s.expires_at>now()
      and (exists(select 1 from public.team_members tm where tm.team_id=s.team_id
        and tm.user_id=auth.uid() and tm.status='active')
        or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())))
    else false end
);
