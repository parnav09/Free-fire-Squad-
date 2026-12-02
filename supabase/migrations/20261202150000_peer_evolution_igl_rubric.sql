-- Independent, versioned IGL criteria for the peer-evaluation system.
-- No legacy Owner/Coach/IGL rubric tables or RPCs are read or written.

create table public.peer_evolution_igl_rubrics (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(id,team_id)
);

create table public.peer_evolution_igl_rubric_versions (
  id uuid primary key default gen_random_uuid(),
  rubric_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  version_number integer not null check(version_number>0),
  title text not null default 'IGL Performance Criteria' check(char_length(title) between 1 and 120),
  description text not null default '' check(char_length(description)<=2000),
  lifecycle_status text not null default 'draft' check(lifecycle_status in ('draft','active','retired')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  effective_from timestamptz,
  unique(team_id,version_number),
  unique(id,team_id),
  foreign key(rubric_id,team_id) references public.peer_evolution_igl_rubrics(id,team_id) on delete cascade
);

create unique index peer_evolution_one_active_igl_rubric_per_team
  on public.peer_evolution_igl_rubric_versions(team_id)
  where lifecycle_status='active';

create table public.peer_evolution_igl_criteria (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null,
  team_id uuid not null,
  criterion_key text not null check(criterion_key in ('call_quality','tactical_direction','accountability_review')),
  title text not null check(char_length(title) between 1 and 120),
  description text not null check(char_length(description) between 1 and 2000),
  rating_anchors jsonb not null check(jsonb_typeof(rating_anchors)='object'),
  sort_order smallint not null check(sort_order between 1 and 3),
  created_at timestamptz not null default now(),
  unique(version_id,criterion_key),
  foreign key(version_id,team_id) references public.peer_evolution_igl_rubric_versions(id,team_id) on delete cascade
);

create or replace function public.peer_evolution_igl_is_editor(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid()
      and tm.status='active' and tm.membership_role in ('owner','coach')
  );
$$;

create or replace function public.peer_evolution_igl_is_member(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
  );
$$;

alter table public.peer_evolution_igl_rubrics enable row level security;
alter table public.peer_evolution_igl_rubric_versions enable row level security;
alter table public.peer_evolution_igl_criteria enable row level security;

create policy peer_evolution_igl_rubric_read on public.peer_evolution_igl_rubrics
for select to authenticated using(public.peer_evolution_igl_is_member(team_id));
create policy peer_evolution_igl_rubric_manage on public.peer_evolution_igl_rubrics
for all to authenticated using(public.peer_evolution_igl_is_editor(team_id))
with check(public.peer_evolution_igl_is_editor(team_id));

create policy peer_evolution_igl_version_read on public.peer_evolution_igl_rubric_versions
for select to authenticated using(public.peer_evolution_igl_is_member(team_id));
create policy peer_evolution_igl_version_manage on public.peer_evolution_igl_rubric_versions
for all to authenticated using(public.peer_evolution_igl_is_editor(team_id))
with check(public.peer_evolution_igl_is_editor(team_id));

create policy peer_evolution_igl_criteria_read on public.peer_evolution_igl_criteria
for select to authenticated using(public.peer_evolution_igl_is_member(team_id));
create policy peer_evolution_igl_criteria_manage on public.peer_evolution_igl_criteria
for all to authenticated using(public.peer_evolution_igl_is_editor(team_id))
with check(public.peer_evolution_igl_is_editor(team_id));

create or replace function public.peer_evolution_igl_guard_criteria()
returns trigger language plpgsql set search_path=''
as $$
declare v_status text; v_version_id uuid; v_team_id uuid;
begin
  if tg_op='DELETE' then
    v_version_id:=old.version_id; v_team_id:=old.team_id;
  else
    v_version_id:=new.version_id; v_team_id:=new.team_id;
  end if;
  select lifecycle_status into v_status
  from public.peer_evolution_igl_rubric_versions
  where id=v_version_id and team_id=v_team_id;
  if v_status is distinct from 'draft' then
    raise exception 'peer_evolution_igl_published_criteria_are_immutable' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger peer_evolution_igl_criteria_draft_only
before insert or update or delete on public.peer_evolution_igl_criteria
for each row execute function public.peer_evolution_igl_guard_criteria();

create or replace function public.peer_evolution_igl_guard_new_version()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.lifecycle_status<>'draft' then
    raise exception 'new_igl_rubric_versions_must_start_as_draft' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger peer_evolution_igl_new_version_draft_only
before insert on public.peer_evolution_igl_rubric_versions
for each row execute function public.peer_evolution_igl_guard_new_version();

create or replace function public.peer_evolution_igl_guard_version()
returns trigger language plpgsql set search_path=''
as $$
begin
  if old.lifecycle_status not in ('draft','active') then
    raise exception 'peer_evolution_igl_published_version_is_immutable' using errcode='55000';
  end if;
  if new.lifecycle_status is distinct from old.lifecycle_status
     and current_setting('app.peer_evolution_igl_publish',true) is distinct from 'on' then
    raise exception 'igl_version_lifecycle_must_use_publish_rpc' using errcode='42501';
  end if;
  if old.lifecycle_status='active' and new.lifecycle_status='retired'
     and (to_jsonb(new)-'lifecycle_status')=(to_jsonb(old)-'lifecycle_status') then
    return new;
  end if;
  if old.lifecycle_status<>'draft' then
    raise exception 'peer_evolution_igl_published_version_is_immutable' using errcode='55000';
  end if;
  if new.id<>old.id or new.team_id<>old.team_id or new.rubric_id<>old.rubric_id
     or new.version_number<>old.version_number or new.created_by<>old.created_by
     or new.created_at<>old.created_at then
    raise exception 'peer_evolution_igl_version_identity_is_immutable' using errcode='55000';
  end if;
  return new;
end;
$$;
create trigger peer_evolution_igl_version_draft_only
before update on public.peer_evolution_igl_rubric_versions
for each row execute function public.peer_evolution_igl_guard_version();

create or replace function public.peer_evolution_igl_publish_version(p_team_id uuid,p_version_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_version public.peer_evolution_igl_rubric_versions; v_count integer;
begin
  if auth.uid() is null or not public.peer_evolution_igl_is_editor(p_team_id) then
    raise exception 'active_owner_or_coach_required' using errcode='42501';
  end if;
  select * into v_version from public.peer_evolution_igl_rubric_versions
  where id=p_version_id and team_id=p_team_id for update;
  if not found or v_version.lifecycle_status<>'draft' then
    raise exception 'igl_rubric_draft_not_found' using errcode='55000';
  end if;
  select count(*) into v_count from public.peer_evolution_igl_criteria
  where version_id=p_version_id and team_id=p_team_id;
  if v_count<>3 or exists(
    select 1 from public.peer_evolution_igl_criteria c
    where c.version_id=p_version_id and c.team_id=p_team_id
      and ((select count(*) from jsonb_object_keys(c.rating_anchors))<>11 or
        (select count(*) from jsonb_each_text(c.rating_anchors) a
         where a.key in ('0','1','2','3','4','5','6','7','8','9','10') and length(trim(a.value))>0)<>11)
  ) then
    raise exception 'igl_rubric_requires_three_criteria_and_eleven_anchors_each' using errcode='22023';
  end if;
  perform set_config('app.peer_evolution_igl_publish','on',true);
  update public.peer_evolution_igl_rubric_versions
  set lifecycle_status='retired'
  where team_id=p_team_id and lifecycle_status='active';
  update public.peer_evolution_igl_rubric_versions
  set lifecycle_status='active',effective_from=now()
  where id=p_version_id and team_id=p_team_id
  returning * into v_version;
  return jsonb_build_object('version_id',v_version.id,'version_number',v_version.version_number,'status',v_version.lifecycle_status);
end;
$$;

-- Capture the active IGL rubric and role eligibility when a peer evaluation day is created.
create or replace function public.peer_evolution_igl_ensure_default_rubric(p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_owner uuid; v_rubric uuid; v_version uuid; v_number integer;
begin
  select owner_id into v_owner from public.teams where id=p_team_id;
  if not found or v_owner is null then
    raise exception 'team_owner_required_for_default_igl_rubric' using errcode='55000';
  end if;
  insert into public.peer_evolution_igl_rubrics(team_id,created_by)
  values(p_team_id,v_owner) on conflict(team_id) do nothing;
  select id into v_rubric from public.peer_evolution_igl_rubrics
  where team_id=p_team_id for update;
  if exists(select 1 from public.peer_evolution_igl_rubric_versions
    where team_id=p_team_id and lifecycle_status='active') then
    return;
  end if;
  select coalesce(max(version_number),0)+1 into v_number
  from public.peer_evolution_igl_rubric_versions where team_id=p_team_id;
  insert into public.peer_evolution_igl_rubric_versions(
    rubric_id,team_id,version_number,title,description,created_by
  ) values(
    v_rubric,p_team_id,v_number,'IGL Performance Criteria',
    'Default peer IGL criteria. Create a new version in Rubric Studio to customize these standards.',v_owner
  ) returning id into v_version;
  insert into public.peer_evolution_igl_criteria(
    version_id,team_id,criterion_key,title,description,rating_anchors,sort_order
  )
  select v_version,p_team_id,k.criterion_key,k.title,k.description,
    (select jsonb_object_agg(n::text,case
      when n=0 then 'No observable evidence of the expected behaviour.'
      when n<=2 then 'Rarely demonstrates the expected behaviour; major gaps remain.'
      when n<=4 then 'Inconsistent performance; important information or follow-through is often missing.'
      when n<=6 then 'Meets a basic standard in routine situations; difficult situations reveal gaps.'
      when n<=8 then 'Usually effective, clear and dependable, including under pressure.'
      when n=9 then 'Excellent performance; precise, timely and adaptable in difficult situations.'
      else 'Exceptional performance; consistently sets the team standard and creates positive impact.'
    end) from generate_series(0,10) n),k.sort_order
  from (values
    ('call_quality','Call Quality','Clarity, timing, brevity and usefulness of calls; communicates information teammates can act on.',1),
    ('tactical_direction','Tactical Direction','Quality of rotation, positioning, engagement and disengagement direction; adapts to zone, resources and opponent pressure.',2),
    ('accountability_review','Accountability & Review','Owns decisions and outcomes, reviews calls honestly, accepts feedback and converts lessons into next-match adjustments.',3)
  ) k(criterion_key,title,description,sort_order);
  perform set_config('app.peer_evolution_igl_publish','on',true);
  update public.peer_evolution_igl_rubric_versions
  set lifecycle_status='active',effective_from=now()
  where id=v_version and team_id=p_team_id;
end;
$$;

create or replace function public.peer_evolution_igl_attach_day_snapshot()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_has_igl boolean; v_snapshot jsonb;
begin
  select exists(
    select 1 from jsonb_array_elements(new.roster_snapshot) p(value)
    where coalesce(p.value->>'igl_assignment','none') in ('primary','secondary')
  ) into v_has_igl;
  select jsonb_build_object(
    'rubric_version_id',v.id,'version_number',v.version_number,'title',v.title,
    'description',v.description,
    'criteria',coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterion_key',c.criterion_key,'title',c.title,'description',c.description,
        'rating_anchors',c.rating_anchors,'sort_order',c.sort_order
      ) order by c.sort_order)
      from public.peer_evolution_igl_criteria c
      where c.version_id=v.id and c.team_id=v.team_id
    ),'[]'::jsonb)
  ) into v_snapshot
  from public.peer_evolution_igl_rubric_versions v
  where v.team_id=new.team_id and v.lifecycle_status='active'
    and (v.effective_from is null or v.effective_from<=now())
  order by v.version_number desc limit 1;
  if v_has_igl and v_snapshot is null then
    perform public.peer_evolution_igl_ensure_default_rubric(new.team_id);
    select jsonb_build_object(
      'rubric_version_id',v.id,'version_number',v.version_number,'title',v.title,
      'description',v.description,
      'criteria',coalesce((
        select jsonb_agg(jsonb_build_object(
          'criterion_key',c.criterion_key,'title',c.title,'description',c.description,
          'rating_anchors',c.rating_anchors,'sort_order',c.sort_order
        ) order by c.sort_order)
        from public.peer_evolution_igl_criteria c where c.version_id=v.id and c.team_id=v.team_id
      ),'[]'::jsonb)
    ) into v_snapshot
    from public.peer_evolution_igl_rubric_versions v
    where v.team_id=new.team_id and v.lifecycle_status='active'
    order by v.version_number desc limit 1;
    if v_snapshot is null then
      raise exception 'active_igl_rubric_required_for_confirmed_igl_players' using errcode='55000';
    end if;
  end if;
  new.rubric_snapshot:=new.rubric_snapshot||jsonb_build_object(
    'igl_rubric_snapshot',coalesce(v_snapshot,'{}'::jsonb)
  );
  return new;
end;
$$;
create trigger peer_evolution_igl_day_snapshot
before insert on public.peer_evolution_days
for each row execute function public.peer_evolution_igl_attach_day_snapshot();

alter table public.peer_evolution_submissions
  add column igl_ratings jsonb not null default '{}'::jsonb
  check(jsonb_typeof(igl_ratings)='object');

create or replace function public.peer_evolution_igl_validate_submission()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_day public.peer_evolution_days; v_assignment public.peer_evolution_assignments;
  v_igl text; v_key text; v_existing_igl jsonb; v_expected text[]:=array['call_quality','tactical_direction','accountability_review'];
begin
  -- The existing core save RPC uses INSERT .. ON CONFLICT. Preserve the separately
  -- saved IGL draft ratings on its BEFORE INSERT candidate row.
  if tg_op='INSERT' and coalesce(new.igl_ratings,'{}'::jsonb)='{}'::jsonb then
    select s.igl_ratings into v_existing_igl
    from public.peer_evolution_submissions s
    where s.assignment_id=new.assignment_id and s.evaluator_user_id=new.evaluator_user_id;
    if found then new.igl_ratings:=coalesce(v_existing_igl,'{}'::jsonb); end if;
  end if;
  select * into v_assignment from public.peer_evolution_assignments a where a.id=new.assignment_id;
  select * into v_day from public.peer_evolution_days d where d.id=v_assignment.day_id;
  select coalesce(p.value->>'igl_assignment','none') into v_igl
  from jsonb_array_elements(v_day.roster_snapshot) p(value)
  where p.value->>'user_id'=v_assignment.target_user_id::text limit 1;
  if v_igl in ('primary','secondary') then
    if new.status='submitted'
       and (not (new.igl_ratings ?& v_expected) or (new.igl_ratings-v_expected)<>'{}'::jsonb) then
      raise exception 'all_three_igl_criteria_required_for_igl_player' using errcode='22023';
    end if;
    if (new.igl_ratings-v_expected)<>'{}'::jsonb then
      raise exception 'invalid_igl_rating_keys' using errcode='22023';
    end if;
    foreach v_key in array v_expected loop
      if new.igl_ratings ? v_key then
        if jsonb_typeof(new.igl_ratings->v_key)<>'number'
           or (new.igl_ratings->>v_key)::numeric<0 or (new.igl_ratings->>v_key)::numeric>10
           or trunc((new.igl_ratings->>v_key)::numeric)<>(new.igl_ratings->>v_key)::numeric then
          raise exception 'igl_rating_must_be_integer_0_to_10' using errcode='22023';
        end if;
      end if;
    end loop;
  elsif coalesce(new.igl_ratings,'{}'::jsonb)<>'{}'::jsonb then
    raise exception 'igl_ratings_only_apply_to_confirmed_igl_players' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger peer_evolution_igl_submission_validate
before insert or update on public.peer_evolution_submissions
for each row execute function public.peer_evolution_igl_validate_submission();

create or replace function public.peer_evolution_is_my_igl_target(p_assignment_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_result boolean;
begin
  select exists(
    select 1
    from public.peer_evolution_assignments a
    join public.peer_evolution_days d on d.id=a.day_id
    cross join lateral jsonb_array_elements(d.roster_snapshot) p(value)
    where a.id=p_assignment_id and a.evaluator_user_id=auth.uid()
      and p.value->>'user_id'=a.target_user_id::text
      and coalesce(p.value->>'igl_assignment','none') in ('primary','secondary')
  ) into v_result;
  return coalesce(v_result,false);
end;
$$;

create or replace function public.peer_evolution_get_my_igl_ratings(p_assignment_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
  select s.igl_ratings into v_result
  from public.peer_evolution_submissions s
  join public.peer_evolution_assignments a on a.id=s.assignment_id
  where a.id=p_assignment_id and a.evaluator_user_id=auth.uid();
  if not found then return '{}'::jsonb; end if;
  return coalesce(v_result,'{}'::jsonb);
end;
$$;

create or replace function public.peer_evolution_save_igl_ratings(p_assignment_id uuid,p_igl_ratings jsonb)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_assignment public.peer_evolution_assignments; v_day public.peer_evolution_days; v_igl text;
  v_expected text[]:=array['call_quality','tactical_direction','accountability_review']; v_key text;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if jsonb_typeof(coalesce(p_igl_ratings,'{}'::jsonb))<>'object'
     or exists(select 1 from jsonb_object_keys(coalesce(p_igl_ratings,'{}'::jsonb)) k where not (k=any(v_expected))) then
    raise exception 'invalid_igl_rating_keys' using errcode='22023';
  end if;
  foreach v_key in array v_expected loop
    if jsonb_typeof(p_igl_ratings->v_key)<>'number'
       or (p_igl_ratings->>v_key)::numeric<0 or (p_igl_ratings->>v_key)::numeric>10
       or trunc((p_igl_ratings->>v_key)::numeric)<>(p_igl_ratings->>v_key)::numeric then
      raise exception 'igl_rating_must_be_integer_0_to_10' using errcode='22023';
    end if;
  end loop;
  select * into v_assignment from public.peer_evolution_assignments
  where id=p_assignment_id and evaluator_user_id=auth.uid() for update;
  if not found then raise exception 'assignment_not_owned_by_evaluator' using errcode='42501'; end if;
  select * into v_day from public.peer_evolution_days where id=v_assignment.day_id;
  select coalesce(p.value->>'igl_assignment','none') into v_igl
  from jsonb_array_elements(v_day.roster_snapshot) p(value)
  where p.value->>'user_id'=v_assignment.target_user_id::text limit 1;
  if v_igl not in ('primary','secondary') then
    raise exception 'target_is_not_a_confirmed_igl' using errcode='22023';
  end if;
  if v_day.evaluation_date<>(now() at time zone 'Asia/Kolkata')::date then
    raise exception 'evaluation_day_is_closed' using errcode='22023';
  end if;
  if not exists(select 1 from public.team_members tm
    where tm.team_id=v_assignment.team_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'active_team_membership_required' using errcode='42501';
  end if;
  update public.peer_evolution_submissions
  set igl_ratings=p_igl_ratings,updated_at=now()
  where assignment_id=p_assignment_id and evaluator_user_id=auth.uid();
  if not found then raise exception 'save_core_draft_before_igl_ratings' using errcode='55000'; end if;
  return true;
end;
$$;

revoke all on function public.peer_evolution_igl_is_editor(uuid) from public,anon;
revoke all on function public.peer_evolution_igl_is_member(uuid) from public,anon;
revoke all on function public.peer_evolution_igl_guard_criteria() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_guard_new_version() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_guard_version() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_attach_day_snapshot() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_ensure_default_rubric(uuid) from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_validate_submission() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_publish_version(uuid,uuid) from public,anon;
revoke all on function public.peer_evolution_save_igl_ratings(uuid,jsonb) from public,anon;
revoke all on function public.peer_evolution_get_my_igl_ratings(uuid) from public,anon;
revoke all on function public.peer_evolution_is_my_igl_target(uuid) from public,anon;
grant execute on function public.peer_evolution_igl_is_editor(uuid) to authenticated;
grant execute on function public.peer_evolution_igl_is_member(uuid) to authenticated;
grant execute on function public.peer_evolution_igl_publish_version(uuid,uuid) to authenticated;
grant execute on function public.peer_evolution_save_igl_ratings(uuid,jsonb) to authenticated;
grant execute on function public.peer_evolution_get_my_igl_ratings(uuid) to authenticated;
grant execute on function public.peer_evolution_is_my_igl_target(uuid) to authenticated;

comment on table public.peer_evolution_igl_rubric_versions is 'Independent versioned IGL criteria for the peer-evaluation system; separate from legacy Owner/Coach/IGL data.';
comment on column public.peer_evolution_days.rubric_snapshot is 'Immutable core rubric snapshot with an independently versioned igl_rubric_snapshot overlay.';

-- Clients can never delete a rubric identity or a historical version.
revoke all on public.peer_evolution_igl_rubrics,public.peer_evolution_igl_rubric_versions,public.peer_evolution_igl_criteria from anon,authenticated;
grant select,insert on public.peer_evolution_igl_rubrics to authenticated;
grant select,insert,update on public.peer_evolution_igl_rubric_versions to authenticated;
grant select,insert,update on public.peer_evolution_igl_criteria to authenticated;
