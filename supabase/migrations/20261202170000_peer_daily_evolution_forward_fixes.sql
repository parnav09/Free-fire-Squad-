-- Forward-only corrections to already-merged peer Daily Evolution migrations.
-- Historical migration files remain unchanged. Apply after 20261202160000.

-- Scope notification reads to one active team and remove the unscoped overload.
drop function if exists public.peer_evolution_get_my_notifications(integer);

create or replace function public.peer_evolution_get_my_notifications(
  p_team_id uuid,
  p_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  ) then
    raise exception 'active_team_membership_required' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id, 'title', n.title, 'message', n.message,
      'action_key', n.action_key, 'created_at', n.created_at, 'read_at', n.read_at
    ) order by n.created_at desc), '[]'::jsonb)
    from (
      select n.* from public.peer_evolution_in_app_notifications n
      where n.user_id = auth.uid() and n.team_id = p_team_id
      order by n.created_at desc
      limit greatest(1, least(coalesce(p_limit, 20), 50))
    ) n
  );
end;
$$;

revoke all on function public.peer_evolution_get_my_notifications(uuid, integer) from public, anon;
grant execute on function public.peer_evolution_get_my_notifications(uuid, integer) to authenticated;

create or replace function public.peer_evolution_claim_push_deliveries(p_limit integer default 25)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
  -- Schedule edits and slot cancellations must invalidate queued, not-yet-sent pushes.
  -- This is checked again at claim time so an already queued delivery cannot outlive
  -- the owner's latest saved settings.
  update public.peer_evolution_reminder_deliveries rd
  set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null
  where (rd.push_status in ('pending','retry')
       or (rd.push_status='sending' and rd.push_claimed_at<now()-interval '5 minutes'))
    and not exists(
      select 1
      from public.peer_evolution_reminder_settings rs
      where rs.team_id=rd.team_id
        and case rd.slot_key
          when 'slot_1' then rs.slot_1_enabled and rs.slot_1_time=rd.scheduled_local_time
          when 'slot_2' then rs.slot_2_enabled and rs.slot_2_time=rd.scheduled_local_time
          when 'slot_3' then rs.slot_3_enabled and rs.slot_3_time=rd.scheduled_local_time
          else false
        end
    );

  -- A completed evaluator must never receive a delayed retry from an earlier slot.
  update public.peer_evolution_reminder_deliveries rd
  set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null
  where rd.push_status in ('pending','retry','sending')
    and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
      and (select count(*) from public.peer_evolution_assignments a
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          = jsonb_array_length(d.roster_snapshot)-1
      and (select count(*) from public.peer_evolution_assignments a
           join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          >= jsonb_array_length(d.roster_snapshot)-1);

  with candidates as (
    select rd.id
    from public.peer_evolution_reminder_deliveries rd
    join peer_private.peer_evolution_push_subscriptions ps
      on ps.team_id=rd.team_id and ps.user_id=rd.evaluator_user_id
      and (ps.expiration_time is null or ps.expiration_time>now())
    where ((rd.push_status in ('pending','retry') and coalesce(rd.push_next_attempt_at,rd.created_at)<=now())
       or (rd.push_status='sending' and rd.push_claimed_at<now()-interval '5 minutes'))
      and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
        and (select count(*) from public.peer_evolution_assignments a
             where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
            = jsonb_array_length(d.roster_snapshot)-1
        and (select count(*) from public.peer_evolution_assignments a
             join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
             where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
            < jsonb_array_length(d.roster_snapshot)-1)
    order by rd.created_at
    for update of rd skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ), claimed as (
    update public.peer_evolution_reminder_deliveries rd
    set push_status='sending',
        push_attempts=rd.push_attempts+1,
        push_claimed_at=now(),
        push_next_attempt_at=null
    from candidates c
    where rd.id=c.id
    returning rd.id,rd.team_id,rd.evaluator_user_id,rd.day_id,rd.push_attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'delivery_id',c.id,
    'team_id',c.team_id,
    'user_id',c.evaluator_user_id,
    'endpoint',ps.endpoint,
    'p256dh',ps.p256dh,
    'auth_key',ps.auth_key,
    'attempt',c.push_attempts,
    'title','Daily Evaluation reminder',
    'body','You still have teammate ratings to complete today.',
    'tag','peer-evolution-'||c.id::text
  )),'[]'::jsonb)
  into v_result
  from claimed c
  join peer_private.peer_evolution_push_subscriptions ps
    on ps.team_id=c.team_id and ps.user_id=c.evaluator_user_id
    and (ps.expiration_time is null or ps.expiration_time>now());

  return v_result;
end;
$$;

comment on function public.peer_evolution_claim_push_deliveries(integer) is
  'Claims only valid reminder deliveries; cancels queued rows for disabled or changed slots before sending.';
