-- Daily Evolution workspace — additive, immutable completed evaluations.
-- Rubric Studio and the legacy daily_scores flow remain separate.

create table if not exists public.daily_evolution_evaluations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_member_id uuid not null references public.team_members(id) on delete restrict,
  player_user_id uuid not null references auth.users(id) on delete restrict,
  evaluation_date date not null,
  rubric_version_id uuid not null references public.rubric_editor_versions(id) on delete restrict,
  weight_set_id uuid not null references public.rubric_editor_role_weight_sets(id) on delete restrict,
  role_snapshot jsonb not null,
  rubric_snapshot jsonb not null,
  summary_notes jsonb not null default '{}'::jsonb,
  igl_ratings jsonb not null default '{}'::jsonb,
  igl_score numeric(5,2),
  score_weighted numeric(5,2),
  score_average numeric(5,2),
  completion_percent numeric(5,2) not null default 0 check(completion_percent between 0 and 100),
  status text not null default 'draft' check(status in ('draft','completed')),
  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(team_id,player_user_id,evaluation_date),
  unique(id,team_id)
);

create table if not exists public.daily_evolution_ratings (
  id uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  dimension_key text not null references public.rubric_editor_dimensions(dimension_key),
  rating smallint not null check(rating between 0 and 10),
  evidence_notes text not null default '' check(length(evidence_notes)<=1200),
  created_at timestamptz not null default now(),
  unique(evaluation_id,dimension_key),
  foreign key(evaluation_id,team_id) references public.daily_evolution_evaluations(id,team_id) on delete cascade
);

create table if not exists public.daily_evolution_reviews (
  id uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  reviewer_role text not null check(reviewer_role in ('owner','coach','igl')),
  decision text not null check(decision in ('reviewed','needs_follow_up')),
  notes text not null default '' check(length(notes)<=1600),
  created_at timestamptz not null default now(),
  foreign key(evaluation_id,team_id) references public.daily_evolution_evaluations(id,team_id) on delete cascade
);

create index if not exists daily_evolution_team_date_idx on public.daily_evolution_evaluations(team_id,evaluation_date desc);
create index if not exists daily_evolution_player_history_idx on public.daily_evolution_evaluations(team_id,player_user_id,evaluation_date desc);
create index if not exists daily_evolution_ratings_eval_idx on public.daily_evolution_ratings(evaluation_id);
create index if not exists daily_evolution_reviews_eval_idx on public.daily_evolution_reviews(evaluation_id,created_at desc);

create or replace function public.daily_evolution_can_review(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
      and tm.membership_role in ('owner','coach')
  ) or exists(
    select 1 from public.team_player_role_assignments ra
    join public.team_members tm on tm.id=ra.team_member_id
    where ra.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
      and ra.igl_assignment in ('primary','secondary')
  );
$$;

create or replace function public.daily_evolution_can_view(p_team_id uuid,p_player_user_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
      and (
        tm.user_id=p_player_user_id
        or tm.membership_role in ('owner','coach')
        or exists(
          select 1 from public.team_player_role_assignments ra
          where ra.team_id=p_team_id and ra.team_member_id=tm.id
            and ra.igl_assignment in ('primary','secondary')
        )
      )
  );
$$;

revoke all on function public.daily_evolution_can_review(uuid) from public,anon;
revoke all on function public.daily_evolution_can_view(uuid,uuid) from public,anon;
grant execute on function public.daily_evolution_can_review(uuid) to authenticated;
grant execute on function public.daily_evolution_can_view(uuid,uuid) to authenticated;

alter table public.daily_evolution_evaluations enable row level security;
alter table public.daily_evolution_ratings enable row level security;
alter table public.daily_evolution_reviews enable row level security;

drop policy if exists daily_evolution_evaluations_read on public.daily_evolution_evaluations;
create policy daily_evolution_evaluations_read on public.daily_evolution_evaluations
for select to authenticated using(public.daily_evolution_can_view(team_id,player_user_id));

drop policy if exists daily_evolution_ratings_read on public.daily_evolution_ratings;
create policy daily_evolution_ratings_read on public.daily_evolution_ratings
for select to authenticated using(exists(
  select 1 from public.daily_evolution_evaluations e
  where e.id=daily_evolution_ratings.evaluation_id
    and public.daily_evolution_can_view(e.team_id,e.player_user_id)
));

drop policy if exists daily_evolution_reviews_read on public.daily_evolution_reviews;
create policy daily_evolution_reviews_read on public.daily_evolution_reviews
for select to authenticated using(exists(
  select 1 from public.daily_evolution_evaluations e
  where e.id=daily_evolution_reviews.evaluation_id
    and public.daily_evolution_can_view(e.team_id,e.player_user_id)
));

revoke all on public.daily_evolution_evaluations,public.daily_evolution_ratings,public.daily_evolution_reviews from anon,authenticated;
grant select on public.daily_evolution_evaluations,public.daily_evolution_ratings,public.daily_evolution_reviews to authenticated;

create or replace function public.save_daily_evolution_evaluation(
  p_team_id uuid,
  p_player_member_id uuid,
  p_evaluation_date date,
  p_ratings jsonb,
  p_igl_ratings jsonb default '{}'::jsonb,
  p_summary_notes jsonb default '{}'::jsonb,
  p_status text default 'draft'
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_player public.team_members;
  v_assignment public.team_player_role_assignments;
  v_role_key text;
  v_igl text := 'none';
  v_existing public.daily_evolution_evaluations;
  v_eval_id uuid;
  v_rubric_version_id uuid;
  v_weight_set_id uuid;
  v_rubric_snapshot jsonb;
  v_role_snapshot jsonb;
  v_criteria_count integer;
  v_weight_total integer;
  v_rating_count integer;
  v_completion numeric(5,2);
  v_average numeric(5,2);
  v_weighted numeric(5,2);
  v_igl_score numeric(5,2);
  v_criteria_keys text[];
  v_eval_at timestamptz;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_status not in ('draft','completed') then raise exception 'evaluation_status_invalid' using errcode='22023'; end if;
  if jsonb_typeof(coalesce(p_ratings,'[]'::jsonb))<>'array'
     or jsonb_typeof(coalesce(p_igl_ratings,'{}'::jsonb))<>'object'
     or jsonb_typeof(coalesce(p_summary_notes,'{}'::jsonb))<>'object' then
    raise exception 'evaluation_payload_invalid' using errcode='22023';
  end if;
  if length(coalesce(p_summary_notes->>'strengths',''))>1200
     or length(coalesce(p_summary_notes->>'improvement',''))>1200
     or length(coalesce(p_summary_notes->>'next_action',''))>500 then
    raise exception 'evaluation_notes_too_long' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_team_id::text||':'||p_player_member_id::text||':'||p_evaluation_date::text,0));
  select least(now(),((p_evaluation_date+1)::timestamp at time zone coalesce(t.timezone,'Asia/Kolkata'))-interval '1 microsecond') into v_eval_at from public.teams t where t.id=p_team_id;
  if v_eval_at is null then raise exception 'team_not_found' using errcode='P0002'; end if;

  select * into v_player from public.team_members tm
  where tm.id=p_player_member_id and tm.team_id=p_team_id and tm.status='active';
  if not found then raise exception 'active_player_not_found' using errcode='P0002'; end if;
  if not public.daily_evolution_can_review(p_team_id) then
    raise exception 'owner_coach_or_igl_required' using errcode='42501';
  end if;

  select * into v_existing from public.daily_evolution_evaluations e
  where e.team_id=p_team_id and e.player_user_id=v_player.user_id and e.evaluation_date=p_evaluation_date
  for update;

  if found then
    if v_existing.status='completed' then raise exception 'evaluation_already_completed' using errcode='55000'; end if;
    if v_existing.created_by<>auth.uid() then raise exception 'draft_owned_by_another_evaluator' using errcode='42501'; end if;
    v_eval_id:=v_existing.id;
    v_rubric_version_id:=v_existing.rubric_version_id;
    v_weight_set_id:=v_existing.weight_set_id;
    v_rubric_snapshot:=v_existing.rubric_snapshot;
    v_role_snapshot:=v_existing.role_snapshot;
  else
    select * into v_assignment from public.team_player_role_assignments ra
    where ra.team_member_id=v_player.id and ra.team_id=p_team_id;
    if found then
      v_role_key:=case when v_assignment.base_role_key='sniper' then 'sniper_igl' else v_assignment.base_role_key end;
      v_igl:=v_assignment.igl_assignment;
      v_role_snapshot:=jsonb_build_object(
        'team_member_id',v_player.id,'player_user_id',v_player.user_id,
        'base_role_key',v_assignment.base_role_key,'rubric_role_key',v_role_key,
        'igl_assignment',v_igl,'assignment_id',v_assignment.id,
        'assignment_confirmed_at',v_assignment.confirmed_at
      );
    else
      v_role_key:=case lower(coalesce(v_player.assigned_role,'')) when 'primary rusher' then 'primary_rusher' when 'secondary rusher' then 'secondary_rusher' when 'third rusher' then 'third_rusher_flanker' when 'third rusher / flanker' then 'third_rusher_flanker' when 'sniper' then 'sniper_igl' when 'sniper + igl' then 'sniper_igl' when 'substitute' then 'substitute_flex' when 'substitute / flex' then 'substitute_flex' else 'other' end;
      if lower(coalesce(v_player.assigned_role,''))='sniper + igl' then v_igl:='primary'; end if;
      v_role_snapshot:=jsonb_build_object('team_member_id',v_player.id,'player_user_id',v_player.user_id,'base_role_key',v_player.assigned_role,'rubric_role_key',v_role_key,'igl_assignment',v_igl,'assignment_id',null);
    end if;

    select v.id into v_rubric_version_id
    from public.rubric_editor_versions v
    join public.rubric_editor_rubrics r on r.id=v.rubric_id and r.team_id=v.team_id
    where v.team_id=p_team_id and v.lifecycle_status='active'
      and (v.effective_from is null or v.effective_from <= v_eval_at)
    order by v.version_number desc limit 1;
    if v_rubric_version_id is null then raise exception 'active_rubric_version_required' using errcode='55000'; end if;

    select ws.id into v_weight_set_id
    from public.rubric_editor_role_weight_sets ws
    where ws.team_id=p_team_id and ws.rubric_version_id=v_rubric_version_id
      and ws.role_key=v_role_key and ws.lifecycle_status='active'
      and (ws.effective_from is null or ws.effective_from<=v_eval_at)
    order by ws.version_number desc limit 1;
    if v_weight_set_id is null then raise exception 'active_role_weight_set_required' using errcode='55000'; end if;

    select jsonb_build_object(
      'rubric_version_id',v_rubric_version_id,
      'criteria',jsonb_agg(jsonb_build_object(
        'dimension_key',c.dimension_key,'label',d.label,'definition_version',c.dimension_definition_version,
        'guidance',c.criteria_guidance,'anchors',c.rating_anchors,
        'role_guidance',coalesce(c.role_guidance->>v_role_key,''),
        'weight_basis_points',w.weight_basis_points
      ) order by c.sort_order)
    ),count(*),coalesce(sum(w.weight_basis_points),0)
    into v_rubric_snapshot,v_criteria_count,v_weight_total
    from public.rubric_editor_criteria c
    join public.rubric_editor_dimensions d on d.dimension_key=c.dimension_key and d.active
    join public.rubric_editor_role_weights w on w.dimension_key=c.dimension_key
      and w.team_id=c.team_id and w.dimension_definition_version=c.dimension_definition_version
    where c.team_id=p_team_id and c.rubric_version_id=v_rubric_version_id and w.weight_set_id=v_weight_set_id;
    if v_criteria_count<>8 or v_weight_total<>10000 then
      raise exception 'published_rubric_or_weights_incomplete' using errcode='55000';
    end if;
    v_role_snapshot:=v_role_snapshot||jsonb_build_object('captured_at',now(),'role_weight_set_id',v_weight_set_id);
  end if;

  select array_agg(x->>'dimension_key') into v_criteria_keys
  from jsonb_array_elements(v_rubric_snapshot->'criteria') x;
  if exists(
    select 1 from jsonb_array_elements(coalesce(p_ratings,'[]'::jsonb)) x
    where coalesce(x->>'dimension_key','')='' or not ((x->>'dimension_key')=any(v_criteria_keys))
      or coalesce(x->>'rating','') !~ '^(10|[0-9])$'
      or length(coalesce(x->>'evidence_notes',''))>1200
  ) then raise exception 'dimension_rating_invalid' using errcode='22023'; end if;
  if (select count(*) from jsonb_array_elements(p_ratings)) <>
     (select count(distinct x->>'dimension_key') from jsonb_array_elements(p_ratings) x) then
    raise exception 'duplicate_dimension_rating' using errcode='22023';
  end if;
  v_rating_count:=jsonb_array_length(p_ratings);
  if p_status='completed' and v_rating_count<>8 then
    raise exception 'all_eight_dimensions_required' using errcode='22023';
  end if;

  if coalesce(v_role_snapshot->>'igl_assignment','none') in ('primary','secondary') then
    if exists(select 1 from unnest(array['call_quality','tactical_direction','accountability']) k
      where coalesce(p_igl_ratings->>k,'') !~ '^(10|[0-9])$') and p_status='completed' then
      raise exception 'igl_overlay_ratings_required' using errcode='22023';
    end if;
    if p_igl_ratings ?| array['call_quality','tactical_direction','accountability'] then
      if exists(select 1 from unnest(array['call_quality','tactical_direction','accountability']) k
        where p_igl_ratings ? k and coalesce(p_igl_ratings->>k,'') !~ '^(10|[0-9])$') then
        raise exception 'igl_overlay_rating_invalid' using errcode='22023';
      end if;
    end if;
    if p_status='completed' then
      v_igl_score:=round(((p_igl_ratings->>'call_quality')::numeric+(p_igl_ratings->>'tactical_direction')::numeric+(p_igl_ratings->>'accountability')::numeric)/3,2);
    end if;
  elsif p_igl_ratings <> '{}'::jsonb then
    raise exception 'igl_overlay_not_applicable' using errcode='22023';
  end if;

  select round(avg((r->>'rating')::numeric),2),
    round(sum((r->>'rating')::numeric*(c->>'weight_basis_points')::numeric)/nullif(sum((c->>'weight_basis_points')::numeric),0),2)
  into v_average,v_weighted
  from jsonb_array_elements(p_ratings) r
  join jsonb_array_elements(v_rubric_snapshot->'criteria') c
    on c->>'dimension_key'=r->>'dimension_key';

  v_completion:=round((v_rating_count::numeric/8)*100,2);

  if v_eval_id is null then
    insert into public.daily_evolution_evaluations(
      team_id,player_member_id,player_user_id,evaluation_date,rubric_version_id,weight_set_id,
      role_snapshot,rubric_snapshot,summary_notes,igl_ratings,igl_score,score_weighted,score_average,
      completion_percent,status,created_by,updated_by,completed_at
    ) values(
      p_team_id,v_player.id,v_player.user_id,p_evaluation_date,v_rubric_version_id,v_weight_set_id,
      v_role_snapshot,v_rubric_snapshot,coalesce(p_summary_notes,'{}'::jsonb),coalesce(p_igl_ratings,'{}'::jsonb),
      v_igl_score,v_weighted,v_average,v_completion,'draft',auth.uid(),auth.uid(),
      null
    ) returning id into v_eval_id;
  else
    update public.daily_evolution_evaluations set
      summary_notes=coalesce(p_summary_notes,'{}'::jsonb),igl_ratings=coalesce(p_igl_ratings,'{}'::jsonb),
      igl_score=v_igl_score,score_weighted=v_weighted,score_average=v_average,
      completion_percent=v_completion,status='draft',updated_by=auth.uid(),updated_at=now(),
      completed_at=null
    where id=v_eval_id;
  end if;

  delete from public.daily_evolution_ratings where evaluation_id=v_eval_id;
  insert into public.daily_evolution_ratings(evaluation_id,team_id,dimension_key,rating,evidence_notes)
  select v_eval_id,p_team_id,x->>'dimension_key',(x->>'rating')::smallint,coalesce(x->>'evidence_notes','')
  from jsonb_array_elements(p_ratings) x;

  update public.daily_evolution_evaluations set status=p_status,updated_at=now(),
    completed_at=case when p_status='completed' then now() else null end
  where id=v_eval_id;

  return jsonb_build_object('id',v_eval_id,'status',p_status,'score_weighted',v_weighted,
    'score_average',v_average,'completion_percent',v_completion,'igl_score',v_igl_score);
end;
$$;

create or replace function public.review_daily_evolution_evaluation(
  p_evaluation_id uuid,
  p_decision text,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_eval public.daily_evolution_evaluations;
  v_reviewer_role text;
  v_review_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_decision not in ('reviewed','needs_follow_up') or length(coalesce(p_notes,''))>1600 then
    raise exception 'review_arguments_invalid' using errcode='22023';
  end if;
  select * into v_eval from public.daily_evolution_evaluations where id=p_evaluation_id for update;
  if not found then raise exception 'evaluation_not_found' using errcode='P0002'; end if;
  if v_eval.status<>'completed' then raise exception 'completed_evaluation_required' using errcode='55000'; end if;
  if not public.daily_evolution_can_review(v_eval.team_id) then raise exception 'owner_coach_or_igl_required' using errcode='42501'; end if;

  select tm.membership_role into v_reviewer_role from public.team_members tm
  where tm.team_id=v_eval.team_id and tm.user_id=auth.uid() and tm.status='active';
  if v_reviewer_role not in ('owner','coach') then v_reviewer_role:='igl'; end if;

  insert into public.daily_evolution_reviews(evaluation_id,team_id,reviewer_id,reviewer_role,decision,notes)
  values(v_eval.id,v_eval.team_id,auth.uid(),v_reviewer_role,p_decision,coalesce(p_notes,''))
  returning id into v_review_id;
  return v_review_id;
end;
$$;

revoke all on function public.save_daily_evolution_evaluation(uuid,uuid,date,jsonb,jsonb,jsonb,text) from public,anon;
revoke all on function public.review_daily_evolution_evaluation(uuid,text,text) from public,anon;
grant execute on function public.save_daily_evolution_evaluation(uuid,uuid,date,jsonb,jsonb,jsonb,text) to authenticated;
grant execute on function public.review_daily_evolution_evaluation(uuid,text,text) to authenticated;

create or replace function public.daily_evolution_guard_completed()
returns trigger language plpgsql set search_path=''
as $$
begin
  if tg_op='DELETE' then
    if old.status='completed' then raise exception 'completed_daily_evolution_is_immutable'; end if;
    return old;
  end if;
  if old.status='completed' then raise exception 'completed_daily_evolution_is_immutable'; end if;
  return new;
end;
$$;

drop trigger if exists daily_evolution_immutable_guard on public.daily_evolution_evaluations;
create trigger daily_evolution_immutable_guard before update or delete on public.daily_evolution_evaluations
for each row execute function public.daily_evolution_guard_completed();

create or replace function public.daily_evolution_guard_rating_mutation()
returns trigger language plpgsql set search_path=''
as $$
declare v_status text; v_id uuid;
begin
  v_id:=case when tg_op='DELETE' then old.evaluation_id else new.evaluation_id end;
  select status into v_status from public.daily_evolution_evaluations where id=v_id;
  if v_status='completed' then raise exception 'completed_daily_evolution_ratings_are_immutable'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists daily_evolution_ratings_guard on public.daily_evolution_ratings;
create trigger daily_evolution_ratings_guard before insert or update or delete on public.daily_evolution_ratings
for each row execute function public.daily_evolution_guard_rating_mutation();

create or replace function public.daily_evolution_reviews_immutable()
returns trigger language plpgsql set search_path=''
as $$
begin
  raise exception 'daily_evolution_reviews_are_append_only';
end;
$$;

drop trigger if exists daily_evolution_reviews_immutable on public.daily_evolution_reviews;
create trigger daily_evolution_reviews_immutable before update or delete on public.daily_evolution_reviews
for each row execute function public.daily_evolution_reviews_immutable();

revoke all on function public.daily_evolution_guard_completed() from public,anon,authenticated;
revoke all on function public.daily_evolution_guard_rating_mutation() from public,anon,authenticated;
revoke all on function public.daily_evolution_reviews_immutable() from public,anon,authenticated;
