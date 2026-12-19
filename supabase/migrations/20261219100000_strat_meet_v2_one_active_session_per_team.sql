-- Keep one active Strat Meet session per team, even when two members
-- try to start different maps at nearly the same time. Existing active sessions
-- are returned instead of creating a competing board.
create or replace function private.strat_meet_start_v2(p_team_id uuid, p_map_id text)
returns public.strat_meet_sessions_v2
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.strat_meet_sessions_v2;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not private.strat_meet_is_team_member(p_team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if p_map_id is null or char_length(p_map_id) not between 1 and 80 then
    raise exception 'invalid_map_id';
  end if;

  -- Serialize start attempts for this team across all maps.
  perform pg_advisory_xact_lock(hashtextextended(p_team_id::text, 0));

  select * into v_session
  from public.strat_meet_sessions_v2
  where team_id = p_team_id and status = 'active'
  order by created_at desc
  limit 1
  for update;

  if found then
    insert into public.strat_meet_board_state_v2(session_id)
    values (v_session.id)
    on conflict (session_id) do nothing;
    return v_session;
  end if;

  insert into public.strat_meet_sessions_v2(team_id, map_id, started_by)
  values (p_team_id, p_map_id, v_user_id)
  on conflict (team_id, map_id) where status = 'active' do nothing;

  select * into v_session
  from public.strat_meet_sessions_v2
  where team_id = p_team_id and map_id = p_map_id and status = 'active'
  for update;

  insert into public.strat_meet_board_state_v2(session_id)
  values (v_session.id)
  on conflict (session_id) do nothing;

  return v_session;
end;
$$;
