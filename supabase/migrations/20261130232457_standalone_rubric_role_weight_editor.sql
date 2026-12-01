-- Standalone Rubric & Role Weight Editor.
-- Deliberately independent from Evolution Phase Three PR #149 tables and migrations.

create table if not exists public.rubric_editor_dimensions (
  dimension_key text primary key,
  label text not null,
  description text not null,
  applicable_roles text[] not null,
  definition_version integer not null default 1 check (definition_version > 0),
  active boolean not null default true,
  sort_order integer not null
);

insert into public.rubric_editor_dimensions
(dimension_key,label,description,applicable_roles,definition_version,active,sort_order)
values
('communication','Communication','Clear, timely, accurate calls, confirmations and information sharing.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,1),
('coordination_trade_support','Coordination & Trade Support','Team timing, spacing, crossfires, trade readiness and support actions.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,2),
('decision_making','Decision Making','Fight selection, reset timing, regrouping and tactical choices.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,3),
('positioning','Positioning','Cover use, angles, spacing, height and safe positioning.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,4),
('map_awareness_rotation','Map Awareness & Rotation','Zone reads, enemy information, route selection and rotation timing.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,5),
('role_execution','Role Execution','Delivery of assigned role responsibilities and role-specific decisions.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,6)
on conflict (dimension_key) do nothing;

create table if not exists public.rubric_editor_rubrics (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  rubric_key text not null default 'team_performance',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(team_id,rubric_key),
  unique(id,team_id)
);

create table if not exists public.rubric_editor_versions (
  id uuid primary key default gen_random_uuid(),
  rubric_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  version_number integer not null check(version_number > 0),
  title text not null check(length(trim(title)) between 1 and 120),
  description text not null default '',
  lifecycle_status text not null default 'draft' check(lifecycle_status in ('draft','active','retired')),
  effective_from timestamptz,
  created_by uuid not null references auth.users(id),
  published_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(rubric_id,version_number),
  unique(id,team_id),
  foreign key(rubric_id,team_id) references public.rubric_editor_rubrics(id,team_id) on delete cascade
);

create table if not exists public.rubric_editor_criteria (
  id uuid primary key default gen_random_uuid(),
  rubric_version_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  dimension_key text not null references public.rubric_editor_dimensions(dimension_key),
  dimension_definition_version integer not null check(dimension_definition_version > 0),
  criteria_guidance text not null check(length(trim(criteria_guidance)) between 1 and 2000),
  rating_anchors jsonb not null,
  role_guidance jsonb not null default '{}'::jsonb,
  sort_order integer not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(rubric_version_id,dimension_key),
  foreign key(rubric_version_id,team_id) references public.rubric_editor_versions(id,team_id) on delete cascade,
  check(jsonb_typeof(rating_anchors)='object'),
  check(jsonb_typeof(role_guidance)='object')
);

create table if not exists public.rubric_editor_role_weight_sets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  rubric_version_id uuid not null,
  role_key text not null check(role_key in ('primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other')),
  version_number integer not null check(version_number > 0),
  lifecycle_status text not null default 'draft' check(lifecycle_status in ('draft','active','retired')),
  effective_from timestamptz,
  created_by uuid not null references auth.users(id),
  published_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(team_id,rubric_version_id,role_key,version_number),
  unique(id,team_id),
  foreign key(rubric_version_id,team_id) references public.rubric_editor_versions(id,team_id) on delete restrict
);

create table if not exists public.rubric_editor_role_weights (
  id uuid primary key default gen_random_uuid(),
  weight_set_id uuid not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  dimension_key text not null references public.rubric_editor_dimensions(dimension_key),
  dimension_definition_version integer not null check(dimension_definition_version > 0),
  weight_basis_points integer not null check(weight_basis_points between 0 and 10000),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(weight_set_id,dimension_key),
  foreign key(weight_set_id,team_id) references public.rubric_editor_role_weight_sets(id,team_id) on delete cascade
);

create index if not exists rubric_editor_versions_team_idx on public.rubric_editor_versions(team_id,rubric_id,version_number desc);
create index if not exists rubric_editor_weight_sets_team_idx on public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key,version_number desc);
create unique index if not exists rubric_editor_one_active_version_per_rubric on public.rubric_editor_versions(rubric_id) where lifecycle_status='active';
create unique index if not exists rubric_editor_one_active_weight_set_per_role on public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key) where lifecycle_status='active';

create or replace function public.rubric_editor_is_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active')
$$;

create or replace function public.rubric_editor_can_manage(p_team_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
      and tm.membership_role in ('owner','coach'))
$$;

revoke all on function public.rubric_editor_is_member(uuid) from public, anon;
revoke all on function public.rubric_editor_can_manage(uuid) from public, anon;
grant execute on function public.rubric_editor_is_member(uuid) to authenticated;
grant execute on function public.rubric_editor_can_manage(uuid) to authenticated;

alter table public.rubric_editor_dimensions enable row level security;
alter table public.rubric_editor_rubrics enable row level security;
alter table public.rubric_editor_versions enable row level security;
alter table public.rubric_editor_criteria enable row level security;
alter table public.rubric_editor_role_weight_sets enable row level security;
alter table public.rubric_editor_role_weights enable row level security;

create policy rubric_editor_dimensions_read on public.rubric_editor_dimensions for select to authenticated using(active);
create policy rubric_editor_rubrics_read on public.rubric_editor_rubrics for select to authenticated using(public.rubric_editor_is_member(team_id));
create policy rubric_editor_rubrics_insert on public.rubric_editor_rubrics for insert to authenticated with check(public.rubric_editor_can_manage(team_id) and created_by=auth.uid());
create policy rubric_editor_versions_read on public.rubric_editor_versions for select to authenticated using(public.rubric_editor_is_member(team_id));
create policy rubric_editor_versions_insert on public.rubric_editor_versions for insert to authenticated with check(public.rubric_editor_can_manage(team_id) and created_by=auth.uid());
create policy rubric_editor_versions_update on public.rubric_editor_versions for update to authenticated using(public.rubric_editor_can_manage(team_id)) with check(public.rubric_editor_can_manage(team_id));
create policy rubric_editor_criteria_read on public.rubric_editor_criteria for select to authenticated using(public.rubric_editor_is_member(team_id));
create policy rubric_editor_criteria_insert on public.rubric_editor_criteria for insert to authenticated with check(public.rubric_editor_can_manage(team_id) and created_by=auth.uid() and exists(select 1 from public.rubric_editor_versions v where v.id=rubric_version_id and v.team_id=rubric_editor_criteria.team_id and v.lifecycle_status='draft'));
create policy rubric_editor_criteria_update on public.rubric_editor_criteria for update to authenticated using(public.rubric_editor_can_manage(team_id) and exists(select 1 from public.rubric_editor_versions v where v.id=rubric_version_id and v.team_id=team_id and v.lifecycle_status='draft')) with check(public.rubric_editor_can_manage(team_id));
create policy rubric_editor_criteria_delete on public.rubric_editor_criteria for delete to authenticated using(public.rubric_editor_can_manage(team_id) and exists(select 1 from public.rubric_editor_versions v where v.id=rubric_version_id and v.team_id=team_id and v.lifecycle_status='draft'));
create policy rubric_editor_weight_sets_read on public.rubric_editor_role_weight_sets for select to authenticated using(public.rubric_editor_is_member(team_id));
create policy rubric_editor_weight_sets_insert on public.rubric_editor_role_weight_sets for insert to authenticated with check(public.rubric_editor_can_manage(team_id) and created_by=auth.uid() and exists(select 1 from public.rubric_editor_versions v where v.id=rubric_version_id and v.team_id=team_id and v.lifecycle_status='active'));
create policy rubric_editor_weight_sets_update on public.rubric_editor_role_weight_sets for update to authenticated using(public.rubric_editor_can_manage(team_id)) with check(public.rubric_editor_can_manage(team_id));
create policy rubric_editor_weights_read on public.rubric_editor_role_weights for select to authenticated using(public.rubric_editor_is_member(team_id));
create policy rubric_editor_weights_insert on public.rubric_editor_role_weights for insert to authenticated with check(public.rubric_editor_can_manage(team_id) and created_by=auth.uid() and exists(select 1 from public.rubric_editor_role_weight_sets s where s.id=weight_set_id and s.team_id=rubric_editor_role_weights.team_id and s.lifecycle_status='draft'));
create policy rubric_editor_weights_update on public.rubric_editor_role_weights for update to authenticated using(public.rubric_editor_can_manage(team_id) and exists(select 1 from public.rubric_editor_role_weight_sets s where s.id=weight_set_id and s.team_id=team_id and s.lifecycle_status='draft')) with check(public.rubric_editor_can_manage(team_id));
create policy rubric_editor_weights_delete on public.rubric_editor_role_weights for delete to authenticated using(public.rubric_editor_can_manage(team_id) and exists(select 1 from public.rubric_editor_role_weight_sets s where s.id=weight_set_id and s.team_id=team_id and s.lifecycle_status='draft'));

create or replace function public.rubric_editor_guard_version()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.id<>old.id or new.team_id<>old.team_id or new.rubric_id<>old.rubric_id or new.version_number<>old.version_number or new.created_by<>old.created_by then
    raise exception 'Rubric version identity fields are immutable.';
  end if;
  if old.lifecycle_status <> 'draft' then
    if old.lifecycle_status='active' and new.lifecycle_status='retired'
       and (to_jsonb(new)-'lifecycle_status')=(to_jsonb(old)-'lifecycle_status') then return new; end if;
    raise exception 'Published or retired rubric versions are immutable; create a new draft.';
  end if;
  if new.lifecycle_status not in ('draft','active') then raise exception 'Invalid rubric lifecycle transition.'; end if;
  if new.lifecycle_status='active' then
    if (select count(*) from public.rubric_editor_dimensions d where d.active) <>
       (select count(*) from public.rubric_editor_criteria c where c.rubric_version_id=old.id) then
      raise exception 'Every active dimension requires exactly one rubric criterion.';
    end if;
    if exists(select 1 from public.rubric_editor_dimensions d where d.active and not exists(
      select 1 from public.rubric_editor_criteria c where c.rubric_version_id=old.id and c.dimension_key=d.dimension_key
      and c.dimension_definition_version=d.definition_version
      and length(trim(c.criteria_guidance))>0
      and (select count(*) from jsonb_object_keys(c.rating_anchors))=11
      and not exists(select 1 from generate_series(0,10) as rating(n) where coalesce(c.rating_anchors->>n::text,'')=''))) then
      raise exception 'Each criterion requires guidance and all rating anchors from 0 through 10.';
    end if;
    new.effective_from=coalesce(new.effective_from,now());
    new.published_by=auth.uid();
  end if;
  return new;
end $$;

create or replace function public.rubric_editor_guard_weight_set()
returns trigger language plpgsql set search_path=public as $$
declare expected_count integer; actual_count integer; total_weight integer;
begin
  if new.id<>old.id or new.team_id<>old.team_id or new.rubric_version_id<>old.rubric_version_id or new.role_key<>old.role_key or new.version_number<>old.version_number or new.created_by<>old.created_by then
    raise exception 'Role-weight set identity fields are immutable.';
  end if;
  if old.lifecycle_status <> 'draft' then
    if old.lifecycle_status='active' and new.lifecycle_status='retired'
       and (to_jsonb(new)-'lifecycle_status')=(to_jsonb(old)-'lifecycle_status') then return new; end if;
    raise exception 'Published or retired role-weight sets are immutable; create a new draft.';
  end if;
  if new.lifecycle_status not in ('draft','active') then raise exception 'Invalid role-weight lifecycle transition.'; end if;
  if new.lifecycle_status='active' then
    select count(*) into expected_count from public.rubric_editor_dimensions d
      join public.rubric_editor_criteria c on c.dimension_key=d.dimension_key and c.rubric_version_id=new.rubric_version_id
      where d.active and new.role_key=any(d.applicable_roles);
    select count(*),coalesce(sum(w.weight_basis_points),0) into actual_count,total_weight
      from public.rubric_editor_role_weights w where w.weight_set_id=old.id;
    if actual_count<>expected_count or total_weight<>10000 then
      raise exception 'Role weights must cover every applicable rubric dimension and total exactly 10000 basis points.';
    end if;
    if exists(select 1 from public.rubric_editor_role_weights w
      join public.rubric_editor_dimensions d on d.dimension_key=w.dimension_key
      where w.weight_set_id=old.id and (not d.active or not(new.role_key=any(d.applicable_roles)) or w.dimension_definition_version<>d.definition_version)) then
      raise exception 'Role-weight set contains a non-applicable dimension.';
    end if;
    new.effective_from=coalesce(new.effective_from,now());
    new.published_by=auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists rubric_editor_version_guard on public.rubric_editor_versions;
create trigger rubric_editor_version_guard before update on public.rubric_editor_versions for each row execute function public.rubric_editor_guard_version();
drop trigger if exists rubric_editor_weight_set_guard on public.rubric_editor_role_weight_sets;
create trigger rubric_editor_weight_set_guard before update on public.rubric_editor_role_weight_sets for each row execute function public.rubric_editor_guard_weight_set();

create or replace function public.rubric_editor_guard_child_mutation()
returns trigger language plpgsql set search_path=public as $$
declare parent_id uuid; parent_status text;
begin
  parent_id=case when tg_op='DELETE' then old.rubric_version_id else new.rubric_version_id end;
  select lifecycle_status into parent_status from public.rubric_editor_versions where id=parent_id;
  if parent_status is distinct from 'draft' then raise exception 'Rubric criteria can only change while the parent version is draft.'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists rubric_editor_criteria_guard on public.rubric_editor_criteria;
create trigger rubric_editor_criteria_guard before insert or update or delete on public.rubric_editor_criteria for each row execute function public.rubric_editor_guard_child_mutation();

create or replace function public.rubric_editor_guard_weight_mutation()
returns trigger language plpgsql set search_path=public as $$
declare parent_id uuid; parent_status text;
begin
  parent_id=case when tg_op='DELETE' then old.weight_set_id else new.weight_set_id end;
  select lifecycle_status into parent_status from public.rubric_editor_role_weight_sets where id=parent_id;
  if parent_status is distinct from 'draft' then raise exception 'Role weights can only change while the parent set is draft.'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists rubric_editor_weight_guard on public.rubric_editor_role_weights;
create trigger rubric_editor_weight_guard before insert or update or delete on public.rubric_editor_role_weights for each row execute function public.rubric_editor_guard_weight_mutation();

grant select on public.rubric_editor_dimensions,public.rubric_editor_rubrics,public.rubric_editor_versions,public.rubric_editor_criteria,public.rubric_editor_role_weight_sets,public.rubric_editor_role_weights to authenticated;
grant insert,update on public.rubric_editor_rubrics,public.rubric_editor_versions,public.rubric_editor_criteria,public.rubric_editor_role_weight_sets,public.rubric_editor_role_weights to authenticated;
grant delete on public.rubric_editor_criteria,public.rubric_editor_role_weights to authenticated;
