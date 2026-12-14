-- The active team IGL assignment is authoritative for controller rights.
-- A former IGL must not retain controller/toolbox rights through a stale
-- assigned_igl_id copied onto an already-running meeting session.
create or replace function public.strat_meet_can_edit_board(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1
    from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active' and s.expires_at>now()
      and (
        exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
        or exists(
          select 1 from public.team_members tm
          where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'
            and (
              exists(
                select 1 from public.team_settings ts
                where ts.team_id=s.team_id and ts.setting_key='igl_user_id'
                  and nullif(trim(ts.setting_value #>> '{}'),'')=auth.uid()::text
              )
              or (
                s.assigned_igl_id=auth.uid()
                and not exists(select 1 from public.team_settings ts
                  where ts.team_id=s.team_id and ts.setting_key='igl_user_id')
              )
            )
        )
        or exists(
          select 1 from public.strat_meet_tool_access a
          join public.team_members tm on tm.team_id=s.team_id and tm.user_id=a.user_id and tm.status='active'
          where a.session_id=s.id and a.user_id=auth.uid()
        )
      )
  );
$$;
revoke all on function public.strat_meet_can_edit_board(uuid) from public,anon;
grant execute on function public.strat_meet_can_edit_board(uuid) to authenticated;

create or replace function public.strat_meet_list_tool_access(p_session_id uuid)
returns table(user_id uuid,granted_by uuid,granted_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_actor uuid:=auth.uid();
  v_owner uuid;
  v_is_igl boolean;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  select * into v_session from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now();
  if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  select exists(
    select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
      and (
        exists(select 1 from public.team_settings ts
          where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
            and nullif(trim(ts.setting_value #>> '{}'),'')=v_actor::text)
        or (v_session.assigned_igl_id=v_actor and not exists(
          select 1 from public.team_settings ts
          where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'))
      )
  ) into v_is_igl;
  if v_actor is distinct from v_owner and not v_is_igl then
    raise exception 'meeting_controller_required' using errcode='42501';
  end if;
  return query
    select a.user_id,a.granted_by,a.granted_at
    from public.strat_meet_tool_access a
    join public.team_members tm on tm.team_id=v_session.team_id and tm.user_id=a.user_id and tm.status='active'
    where a.session_id=p_session_id
    order by a.granted_at,a.user_id;
end
$$;
revoke all on function public.strat_meet_list_tool_access(uuid) from public,anon;
grant execute on function public.strat_meet_list_tool_access(uuid) to authenticated;

create or replace function public.strat_meet_set_tool_access(
  p_session_id uuid,p_user_id uuid,p_grant boolean
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_actor uuid:=auth.uid();
  v_owner uuid;
  v_is_igl boolean;
  v_current_igl_text text;
  v_has_igl_setting boolean;
  v_team_id uuid;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_user_id is null or p_grant is null then raise exception 'tool_access_invalid' using errcode='22023'; end if;

  select s.team_id into v_team_id from public.strat_meet_sessions s where s.id=p_session_id;
  if v_team_id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;

  -- Lock member rows in a stable order before locking the meeting row.
  perform 1 from public.team_members tm
  where tm.team_id=v_team_id and tm.user_id in (p_user_id,v_actor)
  order by tm.user_id for update;

  select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;

  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  select exists(select 1 from public.team_settings ts
    where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id') into v_has_igl_setting;
  select nullif(trim(ts.setting_value #>> '{}'),'') into v_current_igl_text
  from public.team_settings ts
  where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
  limit 1;

  select exists(
    select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
      and (
        v_current_igl_text=v_actor::text
        or (not v_has_igl_setting and v_session.assigned_igl_id=v_actor)
      )
  ) into v_is_igl;
  if v_actor is distinct from v_owner and not v_is_igl then
    raise exception 'meeting_controller_required' using errcode='42501';
  end if;

  if p_user_id=v_owner or (v_current_igl_text is not null and p_user_id::text=v_current_igl_text)
    or (not v_has_igl_setting and p_user_id=v_session.assigned_igl_id) then
    raise exception 'controller_already_has_tool_access' using errcode='22023';
  end if;
  if not exists(select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=p_user_id and tm.status='active') then
    raise exception 'tool_access_target_not_active' using errcode='22023';
  end if;

  if p_grant then
    insert into public.strat_meet_tool_access(session_id,user_id,granted_by)
    values(p_session_id,p_user_id,v_actor) on conflict(session_id,user_id) do nothing;
  else
    delete from public.strat_meet_tool_access where session_id=p_session_id and user_id=p_user_id;
  end if;
  return jsonb_build_object('session_id',p_session_id,'user_id',p_user_id,'granted',p_grant);
end
$$;
revoke all on function public.strat_meet_set_tool_access(uuid,uuid,boolean) from public,anon;
grant execute on function public.strat_meet_set_tool_access(uuid,uuid,boolean) to authenticated;
