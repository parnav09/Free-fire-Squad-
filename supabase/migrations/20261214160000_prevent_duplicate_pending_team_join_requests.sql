-- Make pending team join requests idempotent and report repeat submissions.
-- The existing (team_id, user_id) unique constraint remains the final row-level guard.
create or replace function public.request_join_team(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  t uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select id into t
  from public.teams
  where invite_code = upper(trim(p_code));

  if t is null then
    raise exception 'Invalid join code';
  end if;

  if exists (
    select 1
    from public.team_members
    where team_id = t
      and user_id = auth.uid()
      and status = 'active'
  ) then
    raise exception 'Already a team member';
  end if;

  -- Serialize concurrent submits from the same account for the same team.
  perform pg_advisory_xact_lock(
    hashtextextended(t::text || ':' || auth.uid()::text, 0)
  );

  if exists (
    select 1
    from public.team_join_requests
    where team_id = t
      and user_id = auth.uid()
      and status = 'pending'
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'JOIN_REQUEST_ALREADY_PENDING';
  end if;

  -- A previously rejected request may be submitted again, but a pending
  -- request is never silently refreshed or treated as a new submission.
  insert into public.team_join_requests(team_id, user_id, status, requested_at)
  values (t, auth.uid(), 'pending', now())
  on conflict (team_id, user_id) do update
    set status = 'pending',
        requested_at = now(),
        reviewed_by = null,
        reviewed_at = null
    where public.team_join_requests.status <> 'pending';

  return t;
end;
$$;

grant execute on function public.request_join_team(text) to authenticated;
