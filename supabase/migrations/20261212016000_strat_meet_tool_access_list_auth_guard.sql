-- Fail closed for authenticated sessions that do not carry a valid user identity.
-- Tool Access roster reads are controller-only just like grant/revoke operations.
create or replace function public.strat_meet_list_tool_access(p_session_id uuid)
returns table(user_id uuid,granted_by uuid,granted_at timestamptz)
language plpgsql
stable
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

  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id and status='active' and expires_at>now();

  if v_session.id is null then
    raise exception 'meeting_not_active' using errcode='55000';
  end if;

  select t.owner_id into v_owner
  from public.teams t
  where t.id=v_session.team_id;

  if v_actor is distinct from v_owner and not (
    v_actor=v_session.assigned_igl_id and exists(
      select 1 from public.team_members tm
      where tm.team_id=v_session.team_id
        and tm.user_id=v_actor
        and tm.status='active'
    )
  ) then
    raise exception 'meeting_controller_required' using errcode='42501';
  end if;

  return query
    select a.user_id,a.granted_by,a.granted_at
    from public.strat_meet_tool_access a
    join public.team_members tm
      on tm.team_id=v_session.team_id
      and tm.user_id=a.user_id
      and tm.status='active'
    where a.session_id=p_session_id
    order by a.granted_at,a.user_id;
end
$$;

revoke all on function public.strat_meet_list_tool_access(uuid) from public,anon;
grant execute on function public.strat_meet_list_tool_access(uuid) to authenticated;
