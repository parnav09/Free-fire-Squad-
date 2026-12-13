-- Explicitly cancel abandoned or user-discarded export handoffs.
create or replace function public.strat_meet_cancel_export_handoff(p_session_id uuid,p_export_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_session public.strat_meet_sessions;v_owner uuid;v_export public.strat_meet_export_handoffs;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_session_id is null or p_export_id is null then raise exception 'export_cancel_request_invalid' using errcode='22023'; end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id and status='active' for update;
 if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
 select owner_id into v_owner from public.teams where id=v_session.team_id;
 if v_owner is null or auth.uid()<>v_owner then raise exception 'board_owner_required' using errcode='42501'; end if;
 select * into v_export from public.strat_meet_export_handoffs where export_id=p_export_id and session_id=p_session_id for update;
 if v_export.export_id is null or v_export.created_by<>auth.uid() then
  raise exception 'export_handoff_not_found' using errcode='P0002';
 end if;
 if v_export.state='cancelled' then return jsonb_build_object('export_id',p_export_id,'state','cancelled','duplicate',true); end if;
 if v_export.state<>'handoff_started' then
  raise exception 'export_handoff_not_cancellable' using errcode='55000';
 end if;
 update public.strat_meet_export_handoffs set state='cancelled' where export_id=p_export_id;
 return jsonb_build_object('export_id',p_export_id,'state','cancelled','duplicate',false);
end;
$$;
revoke all on function public.strat_meet_cancel_export_handoff(uuid,uuid) from public,anon;
grant execute on function public.strat_meet_cancel_export_handoff(uuid,uuid) to authenticated;
