-- Daily Evolution peer model, Part 1.
-- This is a new namespace. It deliberately does not alter the legacy Daily Evolution,
-- Daily Scores, or Rubric Studio objects. Do not apply to production from this PR.

create table public.peer_evolution_days (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  evaluation_date date not null,
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  roster_snapshot jsonb not null check (jsonb_typeof(roster_snapshot) = 'array'),
  rubric_version_id uuid not null,
  rubric_snapshot jsonb not null check (jsonb_typeof(rubric_snapshot) = 'object'),
  weight_config_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(weight_config_snapshot) = 'array'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (team_id, evaluation_date),
  unique (id, team_id),
  check (jsonb_array_length(roster_snapshot) between 4 and 10)
);

create table public.peer_evolution_assignments (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null,
  team_id uuid not null,
  evaluator_member_id uuid not null,
  evaluator_user_id uuid not null,
  target_member_id uuid not null,
  target_user_id uuid not null,
  created_at timestamptz not null default now(),
  check (evaluator_member_id <> target_member_id),
  check (evaluator_user_id <> target_user_id),
  unique (day_id, evaluator_member_id, target_member_id),
  unique (id, team_id),
  foreign key (day_id, team_id) references public.peer_evolution_days(id, team_id) on delete restrict
);

create table public.peer_evolution_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references public.peer_evolution_assignments(id) on delete restrict,
  day_id uuid not null,
  team_id uuid not null,
  evaluator_user_id uuid not null,
  target_user_id uuid not null,
  ratings jsonb not null default '{}'::jsonb check (jsonb_typeof(ratings) = 'object'),
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  teammate_feedback text not null default '' check (char_length(teammate_feedback) <= 1200),
  status text not null default 'draft' check (status in ('draft','submitted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  foreign key (day_id, team_id) references public.peer_evolution_days(id, team_id) on delete restrict,
  check (evaluator_user_id <> target_user_id),
  check ((status = 'draft' and submitted_at is null) or (status = 'submitted' and submitted_at is not null))
);

create or replace function public.peer_evolution_validate_submission()
returns trigger
language plpgsql
security definer
set search_path=''
as $validate$
declare
  v_assignment public.peer_evolution_assignments;
  v_expected text[] := array[
    'communication','coordination_trade_support','decision_making','positioning',
    'map_awareness_rotation','role_execution','adaptability_response','team_discipline_review'
  ];
  v_key text;
begin
  select * into v_assignment
  from public.peer_evolution_assignments a
  where a.id=new.assignment_id;
  if not found
     or new.day_id<>v_assignment.day_id
     or new.team_id<>v_assignment.team_id
     or new.evaluator_user_id<>v_assignment.evaluator_user_id
     or new.target_user_id<>v_assignment.target_user_id then
    raise exception 'peer_evolution_submission_assignment_mismatch' using errcode='23514';
  end if;

  if new.status='submitted' then
    if jsonb_typeof(new.ratings)<>'object'
       or not (new.ratings ?& v_expected)
       or (new.ratings-v_expected)<>'{}'::jsonb then
      raise exception 'peer_evolution_submitted_rating_must_have_exactly_eight_dimensions' using errcode='22023';
    end if;
    for v_key in select unnest(v_expected)
    loop
      if jsonb_typeof(new.ratings->v_key)<>'number'
         or (new.ratings->>v_key)::numeric<0
         or (new.ratings->>v_key)::numeric>10
         or trunc((new.ratings->>v_key)::numeric)<>(new.ratings->>v_key)::numeric then
        raise exception 'peer_evolution_submitted_rating_anchor_invalid' using errcode='22023';
      end if;
    end loop;
  end if;
  return new;
end;
$validate$;

create trigger peer_evolution_submission_validate
before insert or update on public.peer_evolution_submissions
for each row execute function public.peer_evolution_validate_submission();

revoke all on function public.peer_evolution_validate_submission() from public,anon,authenticated;

create index peer_evolution_days_team_date_idx on public.peer_evolution_days(team_id, evaluation_date desc);
create index peer_evolution_assignments_evaluator_idx on public.peer_evolution_assignments(day_id, evaluator_user_id);
create index peer_evolution_assignments_target_idx on public.peer_evolution_assignments(day_id, target_user_id);
create index peer_evolution_submissions_target_idx on public.peer_evolution_submissions(day_id, target_user_id, status);

alter table public.peer_evolution_days enable row level security;
alter table public.peer_evolution_assignments enable row level security;
alter table public.peer_evolution_submissions enable row level security;

-- Raw assignments and submission content are only available through narrowly scoped RPCs.
revoke all on public.peer_evolution_days, public.peer_evolution_assignments, public.peer_evolution_submissions from public, anon, authenticated;


create or replace function public.peer_evolution_guard_snapshot_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'peer_evolution_snapshot_is_immutable' using errcode = '55000';
end;
$$;

create trigger peer_evolution_days_immutable
before update on public.peer_evolution_days
for each row execute function public.peer_evolution_guard_snapshot_update();

create trigger peer_evolution_assignments_immutable
before update on public.peer_evolution_assignments
for each row execute function public.peer_evolution_guard_snapshot_update();

create or replace function public.peer_evolution_ensure_day(p_team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_member_id uuid;
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_roster jsonb;
  v_rubric jsonb;
  v_rubric_id uuid;
  v_weight_snapshot jsonb;
  v_criteria_count integer;
  v_day_id uuid;
  v_member_count integer;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  select tm.id into v_member_id
  from public.team_members tm
  where tm.team_id = p_team_id and tm.user_id = v_user_id and tm.status = 'active'
  limit 1;
  if v_member_id is null then
    raise exception 'active_team_membership_required' using errcode = '42501';
  end if;

  select count(*) into v_member_count
  from public.team_members tm
  where tm.team_id = p_team_id and tm.status = 'active' and tm.player_number is not null;
  if v_member_count < 4 or v_member_count > 10 then
    raise exception 'peer_evolution_requires_4_to_10_active_players' using errcode = '22023';
  end if;

  select rv.id,
         jsonb_build_object(
           'rubric_version_id', rv.id,
           'version_number', rv.version_number,
           'title', rv.title,
           'criteria', jsonb_agg(jsonb_build_object(
             'dimension_key', c.dimension_key,
             'dimension_definition_version', c.dimension_definition_version,
             'criteria_guidance', c.criteria_guidance,
             'rating_anchors', c.rating_anchors,
             'role_guidance', c.role_guidance,
             'sort_order', c.sort_order
           ) order by c.sort_order)
         ),
         count(c.dimension_key)
    into v_rubric_id, v_rubric, v_criteria_count
  from public.rubric_editor_versions rv
  join public.rubric_editor_rubrics r
    on r.id=rv.rubric_id and r.team_id=rv.team_id and r.rubric_key='team_performance'
  join public.rubric_editor_criteria c
    on c.rubric_version_id = rv.id and c.team_id = rv.team_id
  where rv.team_id = p_team_id and rv.lifecycle_status = 'active'
    and (rv.effective_from is null or rv.effective_from <= now())
  group by rv.id, rv.version_number, rv.title
  order by rv.version_number desc
  limit 1;

  if v_rubric_id is null or v_criteria_count <> 8 or not (
    v_rubric->'criteria' @> '[
      {"dimension_key":"communication"},
      {"dimension_key":"coordination_trade_support"},
      {"dimension_key":"decision_making"},
      {"dimension_key":"positioning"},
      {"dimension_key":"map_awareness_rotation"},
      {"dimension_key":"role_execution"},
      {"dimension_key":"adaptability_response"},
      {"dimension_key":"team_discipline_review"}
    ]'::jsonb
  ) then
    raise exception 'peer_evolution_active_eight_dimension_rubric_required' using errcode = '55000';
  end if;

  -- Snapshot all versioned role-weight sets for this rubric, including drafts.
  -- They are metadata only: the canonical peer /80 score remains unweighted.
  select coalesce(jsonb_agg(jsonb_build_object(
    'weight_set_id',ws.id,
    'role_key',ws.role_key,
    'version_number',ws.version_number,
    'lifecycle_status',ws.lifecycle_status,
    'effective_from',ws.effective_from,
    'weights',coalesce(weight_rows.rows,'[]'::jsonb)
  ) order by ws.role_key,ws.version_number),'[]'::jsonb)
  into v_weight_snapshot
  from public.rubric_editor_role_weight_sets ws
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'dimension_key',w.dimension_key,
      'dimension_definition_version',w.dimension_definition_version,
      'weight_basis_points',w.weight_basis_points
    ) order by w.dimension_key) as rows
    from public.rubric_editor_role_weights w
    where w.weight_set_id=ws.id and w.team_id=ws.team_id
  ) weight_rows on true
  where ws.team_id=p_team_id and ws.rubric_version_id=v_rubric_id;

  select jsonb_agg(jsonb_build_object(
    'member_id', tm.id,
    'user_id', tm.user_id,
    'display_name', coalesce(nullif(tm.display_name, ''), 'Teammate'),
    'player_number', tm.player_number,
    'membership_role', tm.membership_role,
    'assigned_role', case when ra.confirmed_at is not null then tm.assigned_role else null end,
    'base_role_key', case when ra.confirmed_at is not null then ra.base_role_key else null end,
    'igl_assignment', case when ra.confirmed_at is not null then coalesce(ra.igl_assignment, 'none') else 'none' end,
    'role_confirmed_at', ra.confirmed_at
  ) order by tm.player_number nulls last, tm.joined_at, tm.id)
  into v_roster
  from public.team_members tm
  left join public.team_player_role_assignments ra
    on ra.team_member_id = tm.id and ra.team_id = tm.team_id
  where tm.team_id = p_team_id and tm.status = 'active' and tm.player_number is not null;

  insert into public.peer_evolution_days(
    team_id, evaluation_date, timezone, roster_snapshot, rubric_version_id, rubric_snapshot, weight_config_snapshot, created_by
  ) values (
    p_team_id, v_day, 'Asia/Kolkata', v_roster, v_rubric_id, v_rubric, coalesce(v_weight_snapshot,'[]'::jsonb), v_user_id
  )
  on conflict (team_id, evaluation_date) do nothing;

  select d.id into v_day_id
  from public.peer_evolution_days d
  where d.team_id = p_team_id and d.evaluation_date = v_day;

  -- Assignment generation always uses the frozen roster snapshot, never today's live roster.
  insert into public.peer_evolution_assignments(
    day_id, team_id, evaluator_member_id, evaluator_user_id, target_member_id, target_user_id
  )
  select v_day_id, p_team_id,
         (e.value->>'member_id')::uuid, (e.value->>'user_id')::uuid,
         (t.value->>'member_id')::uuid, (t.value->>'user_id')::uuid
  from public.peer_evolution_days d
  cross join lateral jsonb_array_elements(d.roster_snapshot) e(value)
  cross join lateral jsonb_array_elements(d.roster_snapshot) t(value)
  where d.id = v_day_id
    and e.value->>'member_id' <> t.value->>'member_id'
  on conflict (day_id, evaluator_member_id, target_member_id) do nothing;

  return v_day_id;
end;
$$;

create or replace function public.peer_evolution_get_my_assignments(p_team_id uuid)
returns table (
  assignment_id uuid,
  target_member_id uuid,
  target_display_name text,
  target_player_number smallint,
  status text,
  ratings jsonb,
  evidence jsonb,
  teammate_feedback text,
  submitted_at timestamptz,
  rubric_snapshot jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day_id uuid;
  v_user_id uuid := auth.uid();
begin
  v_day_id := public.peer_evolution_ensure_day(p_team_id);
  return query
  select a.id,
         a.target_member_id,
         coalesce(r.value->>'display_name', 'Teammate'),
         nullif(r.value->>'player_number','')::smallint,
         coalesce(s.status, 'not_started'),
         coalesce(s.ratings, '{}'::jsonb),
         coalesce(s.evidence, '{}'::jsonb),
         coalesce(s.teammate_feedback, ''),
         s.submitted_at,
         d.rubric_snapshot
  from public.peer_evolution_assignments a
  join public.peer_evolution_days d on d.id = a.day_id
  left join lateral jsonb_array_elements(d.roster_snapshot) r(value)
    on r.value->>'member_id' = a.target_member_id::text
  left join public.peer_evolution_submissions s on s.assignment_id = a.id
  where a.day_id = v_day_id and a.evaluator_user_id = v_user_id
  order by nullif(r.value->>'player_number','')::integer nulls last, a.target_member_id;
end;
$$;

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

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'status', p_status,
    'evaluation_date', v_day.evaluation_date
  );
end;
$$;

revoke all on function public.peer_evolution_ensure_day(uuid) from public, anon;
revoke all on function public.peer_evolution_get_my_assignments(uuid) from public, anon;
revoke all on function public.peer_evolution_save_submission(uuid,jsonb,jsonb,text,text) from public, anon;
grant execute on function public.peer_evolution_ensure_day(uuid) to authenticated;
grant execute on function public.peer_evolution_get_my_assignments(uuid) to authenticated;
grant execute on function public.peer_evolution_save_submission(uuid,jsonb,jsonb,text,text) to authenticated;

comment on table public.peer_evolution_days is 'Immutable Daily Evolution roster and Rubric snapshot for one team and IST date.';
comment on table public.peer_evolution_assignments is 'Frozen directed evaluator-to-target assignments; one row per ordered pair.';
comment on table public.peer_evolution_submissions is 'Private evaluator-owned peer submission content; no direct client table access.';
