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

-- Preserve the established same-day correction flow while rejecting direct writes.
create or replace function public.peer_evolution_save_submission(
  p_assignment_id uuid,
  p_ratings jsonb,
  p_evidence jsonb default '{}'::jsonb,
  p_teammate_feedback text default '',
  p_status text default 'draft'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment public.peer_evolution_assignments;
  v_day public.peer_evolution_days;
  v_existing public.peer_evolution_submissions;
  v_expected text[] := array[
    'communication','coordination_trade_support','decision_making','positioning',
    'map_awareness_rotation','role_execution','adaptability_response','team_discipline_review'
  ];
  v_key text;
  v_count integer;
  v_submission_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if p_status not in ('draft','submitted') then
    raise exception 'invalid_submission_status' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_ratings, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_evidence, '{}'::jsonb)) <> 'object' then
    raise exception 'ratings_and_evidence_must_be_objects' using errcode = '22023';
  end if;
  if char_length(coalesce(p_teammate_feedback,'')) > 1200 then
    raise exception 'teammate_feedback_too_long' using errcode = '22023';
  end if;

  select * into v_assignment
  from public.peer_evolution_assignments a
  where a.id = p_assignment_id
  for update;
  if not found or v_assignment.evaluator_user_id <> auth.uid() then
    raise exception 'assignment_not_owned_by_evaluator' using errcode = '42501';
  end if;

  select * into v_existing
  from public.peer_evolution_submissions s
  where s.assignment_id = v_assignment.id;
  if found and v_existing.status = 'submitted' and p_status = 'draft' then
    raise exception 'submitted_peer_rating_cannot_be_reverted_to_draft' using errcode = '55000';
  end if;

  select * into v_day
  from public.peer_evolution_days d
  where d.id = v_assignment.day_id and d.team_id = v_assignment.team_id;
  if not found or v_day.evaluation_date <> (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'evaluation_day_is_closed' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.team_members tm
    where tm.team_id = v_assignment.team_id
      and tm.user_id = auth.uid() and tm.status = 'active'
  ) then
    raise exception 'active_team_membership_required' using errcode = '42501';
  end if;

  for v_key in select jsonb_object_keys(coalesce(p_ratings, '{}'::jsonb))
  loop
    if not (v_key = any(v_expected)) then
      raise exception 'unknown_rating_dimension' using errcode = '22023';
    end if;
    if jsonb_typeof(p_ratings->v_key) <> 'number'
       or (p_ratings->>v_key)::numeric < 0 or (p_ratings->>v_key)::numeric > 10
       or trunc((p_ratings->>v_key)::numeric) <> (p_ratings->>v_key)::numeric then
      raise exception 'rating_must_be_integer_0_to_10' using errcode = '22023';
    end if;
  end loop;

  if p_status = 'submitted' and (
    (select count(*) from jsonb_object_keys(coalesce(p_ratings, '{}'::jsonb))) <> 8
    or exists (select 1 from unnest(v_expected) as expected_keys(key) where not (coalesce(p_ratings, '{}'::jsonb) ? expected_keys.key))
  ) then
    raise exception 'all_eight_dimensions_required_to_submit' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_object_keys(coalesce(p_evidence, '{}'::jsonb)) as evidence_keys(key)
    where not (evidence_keys.key = any(v_expected))
  ) or exists (
    select 1 from jsonb_each(coalesce(p_evidence, '{}'::jsonb)) as evidence_values(key,value)
    where jsonb_typeof(evidence_values.value) <> 'string'
       or char_length(evidence_values.value #>> '{}') > 1200
  ) then
    raise exception 'unknown_evidence_dimension' using errcode = '22023';
  end if;

  -- Only this ownership-checked RPC may revise an already-submitted evaluation.
  perform set_config('peer_evolution.validated_submission_write','on',true);

  insert into public.peer_evolution_submissions(
    assignment_id, day_id, team_id, evaluator_user_id, target_user_id,
    ratings, evidence, teammate_feedback, status, submitted_at
  ) values (
    v_assignment.id, v_assignment.day_id, v_assignment.team_id,
    auth.uid(), v_assignment.target_user_id,
    coalesce(p_ratings, '{}'::jsonb), coalesce(p_evidence, '{}'::jsonb),
    coalesce(p_teammate_feedback,''), p_status,
    case when p_status='submitted' then now() else null end
  )
  on conflict (assignment_id) do update set
    ratings = excluded.ratings,
    evidence = excluded.evidence,
    teammate_feedback = excluded.teammate_feedback,
    status = excluded.status,
    submitted_at = case when excluded.status='submitted' then now() else null end,
    updated_at = now()
  where public.peer_evolution_submissions.evaluator_user_id = auth.uid()
  returning id into v_submission_id;

  if v_submission_id is null then
    raise exception 'submission_not_owned_by_evaluator' using errcode = '42501';
  end if;

  perform set_config('peer_evolution.validated_submission_write','off',true);

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'status', p_status,
    'evaluation_date', v_day.evaluation_date
  );
end;
$$;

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


-- Edge Function reads these values only through a service-role-only RPC.
-- Secrets themselves remain in Supabase Vault, never in source or Edge Function env.
create or replace function public.peer_evolution_get_push_runtime_config()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $push_config$
declare
  v_config jsonb;
begin
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  into v_config
  from vault.decrypted_secrets
  where name in (
    'peer_evolution_push_function_url',
    'peer_evolution_push_cron_secret',
    'peer_evolution_vapid_public_key',
    'peer_evolution_vapid_private_key',
    'peer_evolution_vapid_subject'
  );

  return v_config;
end;
$push_config$;

revoke all on function public.peer_evolution_get_push_runtime_config() from public, anon, authenticated;
grant execute on function public.peer_evolution_get_push_runtime_config() to service_role;

comment on function public.peer_evolution_get_push_runtime_config() is
  'Returns Web Push runtime credentials from Vault to service_role only; never exposed to app roles.';
