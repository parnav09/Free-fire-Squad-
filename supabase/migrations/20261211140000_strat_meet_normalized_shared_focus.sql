-- Store settled map-space focus independently from the legacy pixel camera sequence.
alter table public.strat_meet_live_state
  add column if not exists focus_state jsonb not null default '{}'::jsonb,
  add column if not exists focus_sequence_number bigint not null default 0;

create or replace function public.strat_meet_commit_focus(
  p_session_id uuid,
  p_focus jsonb,
  p_sequence bigint
)
returns public.strat_meet_live_state
language plpgsql security definer set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
  v_region jsonb;
  v_x numeric;v_y numeric;v_width numeric;v_height numeric;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if jsonb_typeof(p_focus)<>'object' or jsonb_typeof(p_focus->'region')<>'object'
    or jsonb_typeof(p_focus->'region'->'x')<>'number'
    or jsonb_typeof(p_focus->'region'->'y')<>'number'
    or jsonb_typeof(p_focus->'region'->'width')<>'number'
    or jsonb_typeof(p_focus->'region'->'height')<>'number'
    or p_focus->>'actor_id'<>auth.uid()::text then
    raise exception 'focus_state_invalid' using errcode='22023';
  end if;
  v_region:=p_focus->'region';
  v_x:=(v_region->>'x')::numeric;v_y:=(v_region->>'y')::numeric;
  v_width:=(v_region->>'width')::numeric;v_height:=(v_region->>'height')::numeric;
  if v_x<0 or v_y<0 or v_width<=0 or v_height<=0 or v_x+v_width>1.001 or v_y+v_height>1.001 then
    raise exception 'focus_region_out_of_range' using errcode='22023';
  end if;
  if p_sequence is null or p_sequence<1 then raise exception 'focus_sequence_invalid' using errcode='22023'; end if;

  select * into v_session from public.strat_meet_sessions
    where id=p_session_id and status='active' for update;
  if v_session.id is null then raise exception 'meeting_not_active' using errcode='55000'; end if;
  if auth.uid() is distinct from v_session.current_presenter_id
    and auth.uid() is distinct from v_session.owner_id
    and auth.uid() is distinct from v_session.assigned_igl_id then
    raise exception 'focus_publish_not_authorized' using errcode='42501';
  end if;
  if auth.uid() is distinct from v_session.owner_id and not exists(
    select 1 from public.team_members tm
    where tm.team_id=v_session.team_id and tm.user_id=auth.uid() and tm.status='active'
  ) then
    raise exception 'focus_active_membership_required' using errcode='42501';
  end if;
  select * into v_state from public.strat_meet_live_state where session_id=p_session_id for update;
  if p_sequence<=v_state.focus_sequence_number then return v_state; end if;
  if p_sequence<>v_state.focus_sequence_number+1 then
    raise exception 'focus_sequence_conflict' using errcode='40001',
      detail=jsonb_build_object('current',v_state.focus_sequence_number,'expected',v_state.focus_sequence_number+1)::text;
  end if;
  update public.strat_meet_live_state
    set focus_state=p_focus,focus_sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
    where session_id=p_session_id returning * into v_state;
  update public.strat_meet_sessions set last_activity_at=now(),expires_at=greatest(expires_at,now()+interval '2 hours')
    where id=p_session_id;
  return v_state;
end;
$$;

revoke all on function public.strat_meet_commit_focus(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_focus(uuid,jsonb,bigint) to authenticated;
