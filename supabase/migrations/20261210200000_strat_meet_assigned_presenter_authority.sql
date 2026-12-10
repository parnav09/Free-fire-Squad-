-- Assigned team members are legitimate Presenters; only meeting creation/end/grants stay host-controlled.
create or replace function public.strat_meet_heartbeat(p_session_id uuid)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_expires timestamptz;
begin
 update public.strat_meet_sessions s set presenter_lease_expires_at=now()+interval '60 seconds',
   last_activity_at=now(),expires_at=now()+interval '2 hours'
 where s.id=p_session_id and s.status='active' and s.current_presenter_id=auth.uid()
 and (exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
   or exists(select 1 from public.team_members tm where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'));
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
       or coalesce(entry.value->>'kind','') not in ('pin','player','text','route','draw','shape','zone','marker')
       or coalesce(jsonb_typeof(entry.value->'label'),'')<>'string'
       or length(coalesce(entry.value->>'label',''))>180
       or case when jsonb_typeof(entry.value->'x')='number' then (entry.value->>'x')::numeric not between 0 and 1 else true end
       or case when jsonb_typeof(entry.value->'y')='number' then (entry.value->>'y')::numeric not between 0 and 1 else true end
       or (entry.value->'points' is not null and (jsonb_typeof(entry.value->'points')<>'array' or jsonb_array_length(entry.value->'points')>100))
       or (entry.value->>'kind'='pin' and coalesce(entry.value->>'pinType','') not in ('PLAN','HOLD','DANGER'))
       or (entry.value->>'kind'='player' and coalesce(jsonb_typeof(entry.value->'playerId'),'')<>'string')
   ) then raise exception 'board_snapshot_invalid' using errcode='22023'; end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null or v_session.status<>'active'
   or v_session.current_presenter_id<>auth.uid() or v_session.presenter_lease_expires_at<now()
   or (not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
     and not exists(select 1 from public.team_members tm where tm.team_id=v_session.team_id and tm.user_id=auth.uid() and tm.status='active')) then
   raise exception 'presenter_lease_not_owned' using errcode='42501';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if p_sequence<=v_state.sequence_number then return v_state; end if;
 if p_sequence<>v_state.sequence_number+1 then raise exception 'sequence_conflict' using errcode='40001'; end if;
 update public.strat_meet_live_state set snapshot=p_snapshot,sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
 where session_id=p_session_id returning * into v_state;
 update public.strat_meet_sessions set presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),
   expires_at=now()+interval '2 hours' where id=p_session_id;
 return v_state;
end $$;

create or replace function public.strat_meet_can_broadcast(p_session_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.strat_meet_sessions s where s.id=p_session_id and s.status='active'
   and s.expires_at>now() and s.current_presenter_id=auth.uid() and s.presenter_lease_expires_at>now()
   and (exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
     or exists(select 1 from public.team_members tm where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active')));
$$;

revoke all on function public.strat_meet_heartbeat(uuid) from public,anon;
revoke all on function public.strat_meet_commit_board(uuid,jsonb,bigint) from public,anon;
revoke all on function public.strat_meet_can_broadcast(uuid) from public,anon;
grant execute on function public.strat_meet_heartbeat(uuid) to authenticated;
grant execute on function public.strat_meet_commit_board(uuid,jsonb,bigint) to authenticated;
grant execute on function public.strat_meet_can_broadcast(uuid) to authenticated;

create or replace function public.strat_meet_commit_camera(p_session_id uuid,p_camera jsonb,p_sequence bigint)
returns public.strat_meet_live_state language plpgsql security definer set search_path='' as $$
declare v_session public.strat_meet_sessions; v_state public.strat_meet_live_state; v_zoom numeric; v_x numeric; v_y numeric;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if jsonb_typeof(p_camera)<>'object' or jsonb_typeof(p_camera->'zoom')<>'number'
   or jsonb_typeof(p_camera->'x')<>'number' or jsonb_typeof(p_camera->'y')<>'number' then
   raise exception 'camera_state_invalid' using errcode='22023';
 end if;
 v_zoom:=(p_camera->>'zoom')::numeric;v_x:=(p_camera->>'x')::numeric;v_y:=(p_camera->>'y')::numeric;
 if v_zoom not between 1 and 4 or v_x not between -10000 and 10000 or v_y not between -10000 and 10000 then
   raise exception 'camera_state_out_of_range' using errcode='22023';
 end if;
 select * into v_session from public.strat_meet_sessions where id=p_session_id for update;
 if v_session.id is null or v_session.status<>'active' or v_session.current_presenter_id<>auth.uid()
   or v_session.presenter_lease_expires_at<now()
   or (not exists(select 1 from public.teams t where t.id=v_session.team_id and t.owner_id=auth.uid())
     and not exists(select 1 from public.team_members tm where tm.team_id=v_session.team_id and tm.user_id=auth.uid() and tm.status='active')) then
   raise exception 'presenter_lease_not_owned' using errcode='42501';
 end if;
 select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
 if p_sequence<=v_state.camera_sequence_number then return v_state; end if;
 if p_sequence<>v_state.camera_sequence_number+1 then raise exception 'camera_sequence_conflict' using errcode='40001'; end if;
 update public.strat_meet_live_state set camera=p_camera,camera_sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
 where session_id=p_session_id returning * into v_state;
 update public.strat_meet_sessions set presenter_lease_expires_at=now()+interval '60 seconds',last_activity_at=now(),
   expires_at=now()+interval '2 hours' where id=p_session_id;
 return v_state;
end $$;
revoke all on function public.strat_meet_commit_camera(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_camera(uuid,jsonb,bigint) to authenticated;
