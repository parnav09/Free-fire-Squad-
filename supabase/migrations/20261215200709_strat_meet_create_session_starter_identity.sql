-- Keep the legacy two-argument RPC compatible while routing session creation
-- through the starter-aware implementation so started_by is never left NULL.
create or replace function public.strat_meet_create_session(
  p_team_id uuid,
  p_map_id text
)
returns public.strat_meet_sessions
language plpgsql
security definer
set search_path=''
as $$
begin
  return public.strat_meet_create_session_selected(p_team_id,p_map_id,auth.uid());
end;
$$;
