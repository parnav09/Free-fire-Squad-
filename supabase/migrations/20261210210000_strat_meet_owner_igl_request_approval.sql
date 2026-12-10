-- Owner and assigned IGL are equal approval authorities for player Presenter requests.
-- Keep one pending request per meeting; RLS exposes it to both authorized controllers.
drop policy if exists strat_meet_handover_participant_read on public.strat_meet_handover_requests;
create policy strat_meet_handover_participant_read on public.strat_meet_handover_requests
for select to authenticated using (
  requester_id=(select auth.uid())
  or target_presenter_id=(select auth.uid())
  or exists(select 1 from public.strat_meet_sessions s where s.id=session_id
    and s.current_presenter_id=(select auth.uid()))
  or exists(select 1 from public.strat_meet_sessions s join public.teams t on t.id=s.team_id
    where s.id=session_id and t.owner_id=(select auth.uid()))
  or exists(select 1 from public.strat_meet_sessions s
    join public.team_settings ts on ts.team_id=s.team_id and ts.setting_key='igl_user_id'
    join public.team_members tm on tm.team_id=s.team_id and tm.user_id=(select auth.uid()) and tm.status='active'
    where s.id=session_id and ts.setting_value #>> '{}'=(select auth.uid())::text)
);

create or replace function public.strat_meet_resolve_presenter_request(p_request_id uuid,p_grant boolean)
returns public.strat_meet_sessions
language plpgsql security definer set search_path='' as $$
declare v_request public.strat_meet_handover_requests; v_session public.strat_meet_sessions;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 select * into v_request from public.strat_meet_handover_requests where id=p_request_id and status='pending' for update;
 if v_request.id is null or v_request.expires_at<=now() then
   raise exception 'presenter_request_not_available' using errcode='42501';
 end if;
 select * into v_session from public.strat_meet_sessions where id=v_request.session_id and status='active' for update;
 if v_session.id is null then raise exception 'meeting_not_active'; end if;
 if not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
   and not exists(select 1 from public.team_settings ts join public.team_members tm on tm.team_id=ts.team_id
     where ts.team_id=v_session.team_id and ts.setting_key='igl_user_id'
       and ts.setting_value #>> '{}'=auth.uid()::text and tm.user_id=auth.uid() and tm.status='active') then
   raise exception 'meeting_controller_required' using errcode='42501';
 end if;
 if p_grant and not exists(select 1 from public.team_members tm where tm.team_id=v_session.team_id
   and tm.user_id=v_request.requester_id and tm.status='active') then
   raise exception 'requester_no_longer_active' using errcode='42501';
 end if;
 update public.strat_meet_handover_requests set status=case when p_grant then 'accepted' else 'declined' end,
   responded_at=now(),responded_by=auth.uid() where id=p_request_id;
 if p_grant then
   update public.strat_meet_sessions set current_presenter_id=v_request.requester_id,
     presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),expires_at=now()+interval '2 hours'
   where id=v_session.id returning * into v_session;
   update public.strat_meet_handover_requests set status='cancelled',responded_at=now(),responded_by=auth.uid()
   where session_id=v_session.id and status='pending';
 end if;
 return v_session;
end $$;
revoke all on function public.strat_meet_resolve_presenter_request(uuid,boolean) from public,anon;
grant execute on function public.strat_meet_resolve_presenter_request(uuid,boolean) to authenticated;
