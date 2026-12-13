-- Keep assigned IGL board authority resilient to a stale or not-yet-backfilled
-- session column. The active team setting is authoritative while membership is active.
create or replace function public.strat_meet_can_edit_board(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.strat_meet_sessions s
    where s.id=p_session_id and s.status='active' and s.expires_at>now()
      and (
        exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid())
        or exists(
          select 1 from public.team_members tm
          where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'
            and (
              s.assigned_igl_id=auth.uid()
              or exists(
                select 1 from public.team_settings ts
                where ts.team_id=s.team_id and ts.setting_key='igl_user_id'
                  and nullif(trim(ts.setting_value #>> '{}'),'')=auth.uid()::text
              )
            )
        )
        or exists(
          select 1 from public.strat_meet_tool_access a
          join public.team_members tm on tm.team_id=s.team_id and tm.user_id=a.user_id and tm.status='active'
          where a.session_id=s.id and a.user_id=auth.uid()
        )
      )
  );
$$;
revoke all on function public.strat_meet_can_edit_board(uuid) from public,anon;
grant execute on function public.strat_meet_can_edit_board(uuid) to authenticated;
