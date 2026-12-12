-- Legacy snapshot commits remain Presenter-scoped for compatibility, but a Presenter
-- must also hold current board-edit authority. This closes the stale-snapshot path
-- when an additional Tool Access grant is revoked during an active meeting.
create or replace function public.strat_meet_commit_board(
  p_session_id uuid,
  p_snapshot jsonb,
  p_sequence bigint
)
returns public.strat_meet_live_state
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session public.strat_meet_sessions;
  v_state public.strat_meet_live_state;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;

  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'array'
    or jsonb_array_length(p_snapshot)>250
    or pg_column_size(p_snapshot)>500000
    or exists(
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
    ) then
    raise exception 'board_snapshot_invalid' using errcode='22023';
  end if;

  select * into v_session
  from public.strat_meet_sessions
  where id=p_session_id
  for update;

  if v_session.id is null
    or v_session.status<>'active'
    or v_session.expires_at<=now()
    or v_session.current_presenter_id<>auth.uid()
    or v_session.presenter_lease_expires_at<now()
    or not public.strat_meet_can_edit_board(p_session_id) then
    raise exception 'board_edit_not_authorized' using errcode='42501';
  end if;

  select * into v_state
  from public.strat_meet_live_state
  where session_id=p_session_id
  for update;

  if p_sequence<=v_state.sequence_number then return v_state; end if;
  if p_sequence<>v_state.sequence_number+1 then
    raise exception 'sequence_conflict' using errcode='40001';
  end if;

  update public.strat_meet_live_state
  set snapshot=p_snapshot,sequence_number=p_sequence,updated_by=auth.uid(),updated_at=now()
  where session_id=p_session_id
  returning * into v_state;

  update public.strat_meet_sessions
  set presenter_lease_expires_at=now()+interval '60 seconds',
      last_activity_at=now(),expires_at=now()+interval '2 hours'
  where id=p_session_id;

  return v_state;
end
$$;

revoke all on function public.strat_meet_commit_board(uuid,jsonb,bigint) from public,anon;
grant execute on function public.strat_meet_commit_board(uuid,jsonb,bigint) to authenticated;

-- Keep the active meeting's assigned IGL aligned with the team's authoritative
-- igl_user_id setting. Presenter/focus ownership remains a separate concern.
create or replace function public.strat_meet_sync_active_session_igl()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_team_id uuid;
  v_igl_id uuid;
  v_setting_key text;
  v_setting_value jsonb;
begin
  if TG_OP='DELETE' then
    v_team_id:=OLD.team_id;
    v_setting_key:=OLD.setting_key;
    v_setting_value:=null;
  else
    v_team_id:=NEW.team_id;
    v_setting_key:=NEW.setting_key;
    v_setting_value:=NEW.setting_value;
  end if;

  if v_setting_key<>'igl_user_id' then
    if TG_OP='DELETE' then return OLD; else return NEW; end if;
  end if;

  if v_setting_value is not null then
    v_igl_id:=nullif(trim(v_setting_value #>> '{}'),'')::uuid;
    if v_igl_id is not null and not exists(
      select 1 from public.team_members tm
      where tm.team_id=v_team_id and tm.user_id=v_igl_id and tm.status='active'
    ) then
      v_igl_id:=null;
    end if;
  end if;

  update public.strat_meet_sessions
  set assigned_igl_id=v_igl_id
  where team_id=v_team_id and status='active' and expires_at>now();

  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end
$$;

revoke all on function public.strat_meet_sync_active_session_igl() from public,anon,authenticated;
drop trigger if exists strat_meet_sync_active_session_igl on public.team_settings;
create trigger strat_meet_sync_active_session_igl
after insert or update of setting_value or delete on public.team_settings
for each row execute function public.strat_meet_sync_active_session_igl();

-- A grant is not a dormant entitlement: leaving or becoming inactive permanently
-- removes that user's grants for meetings belonging to the affected team.
create or replace function public.strat_meet_revoke_inactive_member_tool_access()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_team_id uuid;
  v_user_id uuid;
  v_status text;
begin
  if TG_OP='DELETE' then
    v_team_id:=OLD.team_id;
    v_user_id:=OLD.user_id;
    v_status:='inactive';
  else
    v_team_id:=NEW.team_id;
    v_user_id:=NEW.user_id;
    v_status:=NEW.status;
  end if;

  if v_status is distinct from 'active' then
    delete from public.strat_meet_tool_access a
    using public.strat_meet_sessions s
    where a.session_id=s.id and s.team_id=v_team_id and a.user_id=v_user_id;

    update public.strat_meet_sessions
    set assigned_igl_id=null
    where team_id=v_team_id and status='active' and assigned_igl_id=v_user_id;
  else
    -- If the same user is still the team's configured IGL, restore that
    -- authority only after their membership is active again.
    update public.strat_meet_sessions s
    set assigned_igl_id=v_user_id
    from public.team_settings ts
    where s.team_id=v_team_id and s.status='active' and s.expires_at>now()
      and ts.team_id=s.team_id and ts.setting_key='igl_user_id'
      and ts.setting_value #>> '{}'=v_user_id::text;
  end if;

  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end
$$;

revoke all on function public.strat_meet_revoke_inactive_member_tool_access() from public,anon,authenticated;
drop trigger if exists strat_meet_revoke_inactive_member_tool_access on public.team_members;
create trigger strat_meet_revoke_inactive_member_tool_access
after update of status or delete on public.team_members
for each row execute function public.strat_meet_revoke_inactive_member_tool_access();
