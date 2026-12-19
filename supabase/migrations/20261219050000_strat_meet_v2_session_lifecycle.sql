-- Strat Meet V2 lifecycle: resumable empty sessions, automatic expiry,
-- and complete cleanup of session-scoped board data on End.
-- Personal map drafts are intentionally not session-scoped and are preserved.

alter table public.strat_meet_sessions_v2
  add column if not exists empty_since timestamptz;

create or replace function private.strat_meet_cleanup_session_v2(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
begin
  delete from public.strat_meet_object_leases_v2 where session_id = p_session_id;
  delete from public.strat_meet_live_sync_consents_v2 where session_id = p_session_id;
  delete from public.strat_meet_end_votes_v2 v
  using public.strat_meet_end_proposals_v2 p
  where v.proposal_id = p.id and p.session_id = p_session_id;
  delete from public.strat_meet_end_proposals_v2 where session_id = p_session_id;
  delete from public.strat_meet_operations_v2 where session_id = p_session_id;
  delete from public.strat_meet_board_state_v2 where session_id = p_session_id;
  delete from public.strat_meet_participants_v2 where session_id = p_session_id;
end;
$function$;

revoke all on function private.strat_meet_cleanup_session_v2(uuid) from public, anon, authenticated;

create or replace function private.strat_meet_join_v2(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'private'
as $function$
declare
  v_user uuid := auth.uid();
  v_team uuid;
  v_status text;
  v_empty_since timestamptz;
begin
  if v_user is null then raise exception 'authentication_required'; end if;

  select team_id, status, empty_since
    into v_team, v_status, v_empty_since
  from public.strat_meet_sessions_v2
  where id = p_session_id
  for update;

  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_team, v_user) then
    raise exception 'team_membership_required';
  end if;
  if v_status <> 'active' then
    return jsonb_build_object('joined', false, 'ended', true, 'session_id', p_session_id);
  end if;

  -- Do not let a join revive a session whose full grace period has elapsed.
  if v_empty_since is not null
     and v_empty_since <= now() - interval '60 seconds'
     and not exists (
       select 1 from public.strat_meet_participants_v2 p
       where p.session_id = p_session_id
         and p.left_at is null
         and p.last_seen_at > now() - interval '45 seconds'
     ) then
    update public.strat_meet_sessions_v2
      set status = 'ended', ended_at = now(), ended_by = null
      where id = p_session_id;
    perform private.strat_meet_cleanup_session_v2(p_session_id);
    return jsonb_build_object('joined', false, 'ended', true, 'session_id', p_session_id);
  end if;

  insert into public.strat_meet_participants_v2(session_id, user_id, joined_at, last_seen_at, left_at)
  values (p_session_id, v_user, now(), now(), null)
  on conflict (session_id, user_id)
  do update set last_seen_at = now(), left_at = null;

  update public.strat_meet_sessions_v2 set empty_since = null where id = p_session_id;
  return jsonb_build_object('joined', true, 'session_id', p_session_id);
end;
$function$;

create or replace function private.strat_meet_presence_v2(p_session_id uuid, p_leave boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'private'
as $function$
declare
  v_user uuid := auth.uid();
  v_team uuid;
  v_status text;
begin
  if v_user is null then raise exception 'authentication_required'; end if;

  select team_id, status into v_team, v_status
  from public.strat_meet_sessions_v2
  where id = p_session_id
  for update;

  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_team, v_user) then
    raise exception 'team_membership_required';
  end if;

  if p_leave then
    update public.strat_meet_participants_v2
      set left_at = now(), last_seen_at = now()
      where session_id = p_session_id and user_id = v_user and left_at is null;

    if v_status = 'active' and not exists (
      select 1 from public.strat_meet_participants_v2 p
      where p.session_id = p_session_id
        and p.left_at is null
        and p.last_seen_at > now() - interval '45 seconds'
    ) then
      update public.strat_meet_sessions_v2
        set empty_since = coalesce(empty_since, now())
        where id = p_session_id;
    end if;
  else
    if v_status <> 'active' then raise exception 'meeting_ended'; end if;

    insert into public.strat_meet_participants_v2(session_id, user_id, last_seen_at, left_at)
    values (p_session_id, v_user, now(), null)
    on conflict (session_id, user_id)
    do update set last_seen_at = now(), left_at = null;

    update public.strat_meet_sessions_v2 set empty_since = null where id = p_session_id;
  end if;

  return jsonb_build_object('present', not p_leave);
end;
$function$;

create or replace function private.strat_meet_end_v2(p_session_id uuid)
returns public.strat_meet_sessions_v2
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'private'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_session public.strat_meet_sessions_v2;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;

  select * into v_session
  from public.strat_meet_sessions_v2
  where id = p_session_id
  for update;

  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_session.team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;

  if v_session.status = 'active' then
    update public.strat_meet_sessions_v2
      set status = 'ended', ended_by = v_user_id, ended_at = now(), empty_since = null
      where id = p_session_id
      returning * into v_session;
  end if;

  perform private.strat_meet_cleanup_session_v2(p_session_id);
  return v_session;
end;
$function$;

create or replace function private.strat_meet_start_v2(p_team_id uuid, p_map_id text)
returns public.strat_meet_sessions_v2
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'private'
as $function$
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

  -- Serialize starts for one team/map so a just-expired session cannot be reused.
  perform pg_advisory_xact_lock(hashtextextended(p_team_id::text || ':' || p_map_id, 0));

  select * into v_session
  from public.strat_meet_sessions_v2
  where team_id = p_team_id and map_id = p_map_id and status = 'active'
  for update;

  if found then
    if v_session.empty_since is not null
       and v_session.empty_since <= now() - interval '60 seconds'
       and not exists (
         select 1 from public.strat_meet_participants_v2 p
         where p.session_id = v_session.id
           and p.left_at is null
           and p.last_seen_at > now() - interval '45 seconds'
       ) then
      update public.strat_meet_sessions_v2
        set status = 'ended', ended_at = now(), ended_by = null
        where id = v_session.id;
      perform private.strat_meet_cleanup_session_v2(v_session.id);
    else
      if exists (
        select 1 from public.strat_meet_participants_v2 p
        where p.session_id = v_session.id
          and p.left_at is null
          and p.last_seen_at > now() - interval '45 seconds'
      ) then
        update public.strat_meet_sessions_v2 set empty_since = null
          where id = v_session.id returning * into v_session;
      else
        update public.strat_meet_sessions_v2 set empty_since = coalesce(empty_since, now())
          where id = v_session.id returning * into v_session;
      end if;
      return v_session;
    end if;
  end if;

  insert into public.strat_meet_sessions_v2(team_id, map_id, started_by)
  values (p_team_id, p_map_id, v_user_id)
  on conflict (team_id, map_id) where status = 'active' do nothing;

  select * into v_session
  from public.strat_meet_sessions_v2
  where team_id = p_team_id and map_id = p_map_id and status = 'active'
  for update;

  if not found then raise exception 'meeting_start_failed'; end if;

  insert into public.strat_meet_board_state_v2(session_id)
  values (v_session.id)
  on conflict (session_id) do nothing;

  return v_session;
end;
$function$;

create or replace function private.strat_meet_sweep_empty_sessions_v2()
returns integer
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
declare
  v_session record;
  v_empty_since timestamptz;
  v_ended_count integer := 0;
begin
  for v_session in
    select id
    from public.strat_meet_sessions_v2
    where status = 'active'
    order by created_at
    for update skip locked
  loop
    if exists (
      select 1 from public.strat_meet_participants_v2 p
      where p.session_id = v_session.id
        and p.left_at is null
        and p.last_seen_at > now() - interval '45 seconds'
    ) then
      update public.strat_meet_sessions_v2 set empty_since = null
        where id = v_session.id and empty_since is not null;
    else
      update public.strat_meet_sessions_v2
        set empty_since = coalesce(empty_since, now())
        where id = v_session.id
        returning empty_since into v_empty_since;

      if v_empty_since <= now() - interval '60 seconds' then
        update public.strat_meet_sessions_v2
          set status = 'ended', ended_by = null, ended_at = now(), empty_since = null
          where id = v_session.id and status = 'active';
        if found then
          perform private.strat_meet_cleanup_session_v2(v_session.id);
          v_ended_count := v_ended_count + 1;
        end if;
      end if;
    end if;
  end loop;

  return v_ended_count;
end;
$function$;

revoke all on function private.strat_meet_sweep_empty_sessions_v2() from public, anon, authenticated;
grant execute on function public.strat_meet_start_v2(uuid, text) to authenticated;
grant execute on function public.strat_meet_join_v2(uuid) to authenticated;
grant execute on function public.strat_meet_presence_v2(uuid, boolean) to authenticated;
grant execute on function public.strat_meet_end_v2(uuid) to authenticated;

-- pg_cron updates must use its scheduling functions (not direct writes to cron.job).
do $schedule$
declare
  v_job_id bigint;
begin
  for v_job_id in select jobid from cron.job where jobname = 'strat-meet-v2-empty-session-sweep'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
  perform cron.schedule(
    'strat-meet-v2-empty-session-sweep',
    '* * * * *',
    'select private.strat_meet_sweep_empty_sessions_v2();'
  );
end;
$schedule$;

comment on column public.strat_meet_sessions_v2.empty_since is
  'When the last participant left or became stale; an empty active session expires after a 60-second grace period.';
