#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must point to a disposable PostgreSQL database}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create extension if not exists pgcrypto;
create schema if not exists auth;
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
end $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.teams(id uuid primary key);
create table public.team_members(
  team_id uuid not null references public.teams(id),
  user_id uuid not null references auth.users(id),
  status text not null,
  membership_role text not null
);
insert into auth.users(id) values
('10000000-0000-4000-8000-000000000001'),
('10000000-0000-4000-8000-000000000002');
insert into public.teams(id) values ('20000000-0000-4000-8000-000000000001');
insert into public.team_members(team_id,user_id,status,membership_role) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active','owner'),
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','active','player');
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201090000_standalone_rubric_role_weight_editor.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if has_function_privilege('anon','public.rubric_editor_is_member(uuid)','EXECUTE')
     or has_function_privilege('anon','public.rubric_editor_can_manage(uuid)','EXECUTE') then
    raise exception 'Anonymous role must not execute rubric editor SECURITY DEFINER helpers';
  end if;
  if not has_function_privilege('authenticated','public.rubric_editor_is_member(uuid)','EXECUTE')
     or not has_function_privilege('authenticated','public.rubric_editor_can_manage(uuid)','EXECUTE') then
    raise exception 'Authenticated role must retain rubric editor helper execution';
  end if;
end $$;
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.rubric_editor_rubrics(team_id,rubric_key,created_by)
values('20000000-0000-4000-8000-000000000001','team_performance',auth.uid());
insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,description,lifecycle_status,created_by)
select id,team_id,1,'CI Rubric','Disposable database integration test','draft',auth.uid()
from public.rubric_editor_rubrics where team_id='20000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_criteria(
 rubric_version_id,team_id,dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order,created_by
)
select v.id,v.team_id,d.dimension_key,d.definition_version,'CI verified criteria',
 (select jsonb_object_agg(n::text,'Anchor '||n) from generate_series(0,10) n),
 '{}'::jsonb,d.sort_order,auth.uid()
from public.rubric_editor_versions v cross join public.rubric_editor_dimensions d
where v.team_id='20000000-0000-4000-8000-000000000001';
update public.rubric_editor_versions set lifecycle_status='active',effective_from=now()
where team_id='20000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key,version_number,lifecycle_status,created_by)
select team_id,id,'primary_rusher',1,'draft',auth.uid()
from public.rubric_editor_versions where team_id='20000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_role_weights(weight_set_id,team_id,dimension_key,dimension_definition_version,weight_basis_points,created_by)
select s.id,s.team_id,d.dimension_key,d.definition_version,
 case d.sort_order when 1 then 2000 when 2 then 2000 else 1500 end,auth.uid()
from public.rubric_editor_role_weight_sets s cross join public.rubric_editor_dimensions d
where s.team_id='20000000-0000-4000-8000-000000000001';
update public.rubric_editor_role_weight_sets set lifecycle_status='active',effective_from=now()
where team_id='20000000-0000-4000-8000-000000000001';
do $$
declare affected integer;
begin
  update public.rubric_editor_criteria set criteria_guidance='tampered'
  where team_id='20000000-0000-4000-8000-000000000001';
  get diagnostics affected = row_count;
  if affected > 0 then raise exception 'Published rubric criteria unexpectedly mutable'; end if;

  update public.rubric_editor_role_weights set weight_basis_points=1
  where team_id='20000000-0000-4000-8000-000000000001';
  get diagnostics affected = row_count;
  if affected > 0 then raise exception 'Published role weights unexpectedly mutable'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$
begin
  begin
    insert into public.rubric_editor_rubrics(team_id,rubric_key,created_by)
    values('20000000-0000-4000-8000-000000000001','unauthorized_attempt',auth.uid());
    raise exception 'Non-editor team member unexpectedly created a rubric';
  exception when insufficient_privilege then
    null;
  end;
end $$;
do $$
begin
  if (select count(*) from public.rubric_editor_versions where team_id='20000000-0000-4000-8000-000000000001' and lifecycle_status='active')<>1 then
    raise exception 'Published rubric was not visible to a team member';
  end if;
end $$;
reset role;
SQL
echo "Standalone rubric and role-weight schema integration checks passed."
