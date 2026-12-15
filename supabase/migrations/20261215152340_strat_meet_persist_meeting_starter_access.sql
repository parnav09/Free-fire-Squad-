-- Persist the actual authenticated meeting creator independently of the team owner.
-- Older sessions predate this field; their team owner is the safest available historical fallback.
alter table public.strat_meet_sessions
  add column if not exists started_by uuid references auth.users(id) on delete set null;

update public.strat_meet_sessions
set started_by = owner_id
where started_by is null;

alter table public.strat_meet_sessions
  alter column started_by set not null;

create index if not exists strat_meet_sessions_started_by_active_idx
  on public.strat_meet_sessions(started_by, team_id)
  where status = 'active';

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

  insert into public.strat_meet_sessions(team_id,map_id,owner_id,assigned_igl_id,current_presenter_id,started_by)
  values(p_team_id,p_map_id,v_owner,v_igl,v_presenter,v_user)
  returning * into v_session;

  insert into public.strat_meet_live_state(session_id) values(v_session.id);
  return v_session;
exception when unique_violation then
  raise exception 'meeting_already_active' using errcode='23505';
end;
$$;

create or replace function public.strat_meet_can_edit_board(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active' and s.expires_at>now()
      and (
        s.started_by=auth.uid()
        or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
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

-- A starter's permanent access is represented by started_by, never by a removable grant row.
create or replace function public.strat_meet_set_tool_access(
  p_session_id uuid,
  p_user_id uuid,
  p_grant boolean
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_actor uuid:=auth.uid();
  v_owner uuid;
  v_is_igl boolean;
  v_current_igl_text text;
  v_team_id uuid;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_user_id is null or p_grant is null then raise exception 'tool_access_invalid' using errcode='22023'; end if;
  select s.team_id into v_team_id from public.strat_meet_sessions s where s.id=p_session_id;
  if v_team_id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;

  perform 1 from public.team_members tm
  where tm.team_id=v_team_id and tm.user_id in (p_user_id,v_actor)
  order by tm.user_id for update;

  select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;

  select t.owner_id into v_owner from public.teams t where t.id=v_session.team_id;
  select nullif(trim(ts.setting_value #>> '{}'),'') into v_current_igl_text
  from public.team_settings ts
  where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
  limit 1;

  select exists(
    select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
      and v_current_igl_text=v_actor::text
  ) into v_is_igl;
  if v_actor is distinct from v_owner and not v_is_igl then
    raise exception 'meeting_controller_required' using errcode='42501';
  end if;

  if p_user_id=v_session.started_by then
    raise exception 'meeting_starter_access_is_permanent' using errcode='22023';
  end if;
  if p_user_id=v_owner or (v_current_igl_text is not null and p_user_id::text=v_current_igl_text) then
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

revoke all on function public.strat_meet_can_edit_board(uuid) from public,anon;
revoke all on function public.strat_meet_set_tool_access(uuid,uuid,boolean) from public,anon;
grant execute on function public.strat_meet_can_edit_board(uuid) to authenticated;
grant execute on function public.strat_meet_set_tool_access(uuid,uuid,boolean) to authenticated;
