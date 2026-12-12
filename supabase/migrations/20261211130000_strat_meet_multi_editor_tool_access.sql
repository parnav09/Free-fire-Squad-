-- Separate board-editor grants from the legacy single Presenter lease.
create table if not exists public.strat_meet_tool_access (
  session_id uuid not null references public.strat_meet_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  primary key(session_id,user_id)
);
create index if not exists strat_meet_tool_access_user_idx
  on public.strat_meet_tool_access(user_id,session_id);
alter table public.strat_meet_tool_access enable row level security;
revoke all on public.strat_meet_tool_access from public,anon,authenticated;

create or replace function public.strat_meet_can_edit_board(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active' and s.expires_at>now()
      and (
        exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
        or exists(
          select 1 from public.team_members tm
          where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'
            and s.assigned_igl_id=auth.uid()
        )
        or exists(
          select 1 from public.strat_meet_tool_access a
          join public.team_members tm on tm.team_id=s.team_id and tm.user_id=a.user_id and tm.status='active'
          where a.session_id=s.id and a.user_id=auth.uid()
        )
      )
  );
$$;

create or replace function public.strat_meet_set_tool_access(
  p_session_id uuid,
  p_user_id uuid,
  p_grant boolean
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_actor uuid:=auth.uid();
  v_owner uuid;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_user_id is null or p_grant is null then raise exception 'tool_access_invalid' using errcode='22023'; end if;
  select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;
  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  if v_actor<>v_owner and not (
    v_actor=v_session.assigned_igl_id and exists(
      select 1 from public.team_members tm where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
    )
  ) then raise exception 'meeting_controller_required' using errcode='42501'; end if;
  if p_user_id=v_owner or p_user_id=v_session.assigned_igl_id then
    raise exception 'controller_already_has_tool_access' using errcode='22023';
  end if;
  if not exists(select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=p_user_id and tm.status='active') then
    raise exception 'tool_access_target_not_active' using errcode='22023';
  end if;
  if p_grant then
    insert into public.strat_meet_tool_access(session_id,user_id,granted_by)
    values(p_session_id,p_user_id,v_actor)
    on conflict(session_id,user_id) do update set granted_by=excluded.granted_by,granted_at=now();
  else
    delete from public.strat_meet_tool_access where session_id=p_session_id and user_id=p_user_id;
  end if;
  return jsonb_build_object('session_id',p_session_id,'user_id',p_user_id,'granted',p_grant);
end;
$$;

create or replace function public.strat_meet_list_tool_access(p_session_id uuid)
returns table(user_id uuid,granted_by uuid,granted_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_actor uuid:=auth.uid();
  v_owner uuid;
begin
  select * into v_session from public.strat_meet_sessions where id=p_session_id and status='active' and expires_at>now();
  if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  if v_actor<>v_owner and not (
    v_actor=v_session.assigned_igl_id and exists(
      select 1 from public.team_members tm where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
    )
  ) then raise exception 'meeting_controller_required' using errcode='42501'; end if;
  return query
    select a.user_id,a.granted_by,a.granted_at
    from public.strat_meet_tool_access a
    join public.team_members tm on tm.team_id=v_session.team_id and tm.user_id=a.user_id and tm.status='active'
    where a.session_id=p_session_id
    order by a.granted_at,a.user_id;
end;
$$;

create or replace function public.strat_meet_can_broadcast(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active'
      and (
        exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
        or exists(select 1 from public.team_members tm
          where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'
            and s.assigned_igl_id=auth.uid())
        or (s.current_presenter_id=auth.uid() and s.presenter_lease_expires_at>now()
          and exists(select 1 from public.team_members tm
            where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'))
      )
  );
$$;

revoke all on function public.strat_meet_can_edit_board(uuid) from public,anon;
revoke all on function public.strat_meet_set_tool_access(uuid,uuid,boolean) from public,anon;
revoke all on function public.strat_meet_list_tool_access(uuid) from public,anon;
grant execute on function public.strat_meet_can_edit_board(uuid) to authenticated;
grant execute on function public.strat_meet_set_tool_access(uuid,uuid,boolean) to authenticated;
grant execute on function public.strat_meet_list_tool_access(uuid) to authenticated;

-- Editors may publish durable operations and ephemeral collaboration signals.
drop policy if exists strat_meet_private_presenter_send on realtime.messages;
create policy strat_meet_private_presenter_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension='broadcast'
  and case when realtime.topic() ~ '^strat-meet:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (
      (realtime.messages.payload->>'event' in ('board_operation','board_cursor','board_focus','board_preview')
        and public.strat_meet_can_edit_board(split_part(realtime.topic(),':',2)::uuid))
      or (coalesce(realtime.messages.payload->>'event','') not in ('board_operation','board_cursor','board_focus','board_preview')
        and public.strat_meet_can_broadcast(split_part(realtime.topic(),':',2)::uuid))
    )
    else false end
);
