-- Preserve the original grant metadata on repeated grants. The session row lock
-- serializes grant/revoke requests; the primary key plus DO NOTHING makes retries
-- state-idempotent without rewriting who first granted access or its timestamp.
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
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if p_user_id is null or p_grant is null then
    raise exception 'tool_access_invalid' using errcode='22023';
  end if;

  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id
  for update;

  if v_session.id is null or v_session.status<>'active' or v_session.expires_at<=now() then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;

  select t.owner_id into v_owner
  from public.teams t
  where t.id=v_session.team_id;

  if v_actor<>v_owner and not (
    v_actor=v_session.assigned_igl_id and exists(
      select 1 from public.team_members tm
      where tm.team_id=v_session.team_id and tm.user_id=v_actor and tm.status='active'
    )
  ) then
    raise exception 'meeting_controller_required' using errcode='42501';
  end if;

  if p_user_id=v_owner or p_user_id=v_session.assigned_igl_id then
    raise exception 'controller_already_has_tool_access' using errcode='22023';
  end if;

  if not exists(
    select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=p_user_id and tm.status='active'
  ) then
    raise exception 'tool_access_target_not_active' using errcode='22023';
  end if;

  if p_grant then
    insert into public.strat_meet_tool_access(session_id,user_id,granted_by)
    values(p_session_id,p_user_id,v_actor)
    on conflict(session_id,user_id) do nothing;
  else
    delete from public.strat_meet_tool_access
    where session_id=p_session_id and user_id=p_user_id;
  end if;

  return jsonb_build_object('session_id',p_session_id,'user_id',p_user_id,'granted',p_grant);
end
$$;

revoke all on function public.strat_meet_set_tool_access(uuid,uuid,boolean) from public,anon;
grant execute on function public.strat_meet_set_tool_access(uuid,uuid,boolean) to authenticated;
