-- Explicit host-controlled Presenter assignment. Only Owner/assigned IGL can grant or revoke edit access.
create or replace function public.strat_meet_assign_presenter(p_session_id uuid,p_target_presenter_id uuid)
returns public.strat_meet_sessions
language plpgsql security definer set search_path='' as $$
declare v_session public.strat_meet_sessions;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null or v_session.status<>'active' then raise exception 'meeting_not_active' using errcode='P0002'; end if;
 if not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
   and not exists(select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
     where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
       and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active') then
   raise exception 'meeting_controller_required' using errcode='42501';
 end if;
 if p_target_presenter_id is null or (
   p_target_presenter_id<>v_session.owner_id and p_target_presenter_id is distinct from v_session.assigned_igl_id
   and not exists(select 1 from public.team_members tm where tm.team_id=v_session.team_id
     and tm.user_id=p_target_presenter_id and tm.status='active')
 ) then raise exception 'presenter_must_be_active_team_member' using errcode='42501'; end if;
 update public.strat_meet_sessions set current_presenter_id=p_target_presenter_id,
   presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),expires_at=now()+interval '2 hours'
 where id=p_session_id returning * into v_session;
 update public.strat_meet_handover_requests set status='cancelled',responded_at=now(),responded_by=auth.uid()
 where session_id=p_session_id and status='pending';
 return v_session;
end $$;
revoke all on function public.strat_meet_assign_presenter(uuid,uuid) from public,anon;
grant execute on function public.strat_meet_assign_presenter(uuid,uuid) to authenticated;
