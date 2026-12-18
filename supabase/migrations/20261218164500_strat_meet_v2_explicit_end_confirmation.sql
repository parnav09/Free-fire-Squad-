create or replace function private.strat_meet_propose_end_v2(p_session_id uuid)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,private as $$
declare v_user uuid:=auth.uid(); v_team uuid; v_status text; v_count integer; v_proposal public.strat_meet_end_proposals_v2;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 select team_id,status into v_team,v_status from public.strat_meet_sessions_v2 where id=p_session_id for update;
 if not found then raise exception 'meeting_not_found'; end if;
 if v_status<>'active' then raise exception 'meeting_ended'; end if;
 if not private.strat_meet_is_team_member(v_team,v_user) then raise exception 'team_membership_required'; end if;
 update public.strat_meet_participants_v2 set last_seen_at=now()
 where session_id=p_session_id and user_id=v_user and left_at is null;
 select count(*) into v_count from public.strat_meet_participants_v2
 where session_id=p_session_id and left_at is null and last_seen_at>now()-interval '45 seconds';
 if v_count<1 then raise exception 'no_active_participants'; end if;
 select * into v_proposal from public.strat_meet_end_proposals_v2
 where session_id=p_session_id and status='pending' for update;
 if found then
   return jsonb_build_object('proposal_id',v_proposal.id,'status',v_proposal.status,'yes_votes',v_proposal.yes_votes,'required_votes',floor(v_proposal.electorate_size/2.0)+1,'electorate_size',v_proposal.electorate_size);
 end if;
 insert into public.strat_meet_end_proposals_v2(session_id,proposed_by,electorate_size,yes_votes)
 values(p_session_id,v_user,v_count,0) returning * into v_proposal;
 return jsonb_build_object('proposal_id',v_proposal.id,'status','pending','yes_votes',0,'required_votes',floor(v_count/2.0)+1,'electorate_size',v_count);
end $$;
