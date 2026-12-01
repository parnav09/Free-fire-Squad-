#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must point to a disposable PostgreSQL database}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create extension if not exists pgcrypto;
create schema if not exists auth;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.teams(id uuid primary key);
create table public.team_members(
  id uuid primary key,
  team_id uuid not null references public.teams(id),
  user_id uuid not null references auth.users(id),
  player_number smallint,
  status text not null,
  membership_role text not null,
  display_name text,
  assigned_role text,
  joined_at timestamptz not null default now()
);
create table public.rubric_editor_versions(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id),
  version_number integer not null,
  title text not null,
  lifecycle_status text not null
);
create table public.rubric_editor_criteria(
  id uuid primary key default gen_random_uuid(),
  rubric_version_id uuid not null references public.rubric_editor_versions(id),
  team_id uuid not null references public.teams(id),
  dimension_key text not null,
  dimension_definition_version integer not null,
  criteria_guidance text not null,
  rating_anchors jsonb not null,
  role_guidance jsonb not null,
  sort_order integer not null
);
create table public.team_player_role_assignments(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id),
  team_member_id uuid not null references public.team_members(id),
  base_role_key text not null,
  igl_assignment text not null default 'none',
  confirmed_at timestamptz
);
insert into auth.users(id)
select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,10) n;
insert into public.teams(id) values
 ('10000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000003');
insert into public.team_members(id,team_id,user_id,player_number,status,membership_role,display_name,assigned_role)
select
 ('30000000-0000-4000-8000-'||lpad((t.n*100+m.n)::text,12,'0'))::uuid,
 ('10000000-0000-4000-8000-'||lpad(t.n::text,12,'0'))::uuid,
 ('20000000-0000-4000-8000-'||lpad(m.n::text,12,'0'))::uuid,
 m.n,'active',case when m.n=1 then 'owner' else 'player' end,
 'Player '||m.n,'primary_rusher'
from (values (1,4),(2,5),(3,10)) t(n,capacity)
cross join lateral generate_series(1,t.capacity) m(n);

insert into public.rubric_editor_versions(team_id,version_number,title,lifecycle_status)
select id,1,'Peer CI rubric','active' from public.teams;
insert into public.rubric_editor_criteria(rubric_version_id,team_id,dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order)
select v.id,v.team_id,d.key,1,'CI criteria for '||d.key,
       (select jsonb_object_agg(n::text,'Anchor '||n) from generate_series(0,10) n),
       '{}'::jsonb,d.sort_order
from public.rubric_editor_versions v
cross join (values
 ('communication',1),('coordination_trade_support',2),('decision_making',3),('positioning',4),
 ('map_awareness_rotation',5),('role_execution',6),('adaptability_response',7),('team_discipline_review',8)
) d(key,sort_order);
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
select public.peer_evolution_ensure_day('10000000-0000-4000-8000-000000000001');
select public.peer_evolution_ensure_day('10000000-0000-4000-8000-000000000002');
select public.peer_evolution_ensure_day('10000000-0000-4000-8000-000000000003');
reset role;

do $$
declare expected integer;
declare team uuid;
declare actual integer;
begin
  for team,expected in select * from (values
    ('10000000-0000-4000-8000-000000000001'::uuid,12),
    ('10000000-0000-4000-8000-000000000002'::uuid,20),
    ('10000000-0000-4000-8000-000000000003'::uuid,90)
  ) x(team,expected)
  loop
    select count(*) into actual
    from public.peer_evolution_assignments a
    join public.peer_evolution_days d on d.id=a.day_id
    where d.team_id=team;
    if actual<>expected then raise exception 'wrong N*(N-1) assignment count for %: % expected %',team,actual,expected; end if;
    if exists (
      select 1 from public.peer_evolution_assignments a
      join public.peer_evolution_days d on d.id=a.day_id
      where d.team_id=team and (a.evaluator_member_id=a.target_member_id or a.evaluator_user_id=a.target_user_id)
    ) then raise exception 'self assignment generated for %',team; end if;
    if exists (
      select 1 from public.peer_evolution_assignments a
      join public.peer_evolution_days d on d.id=a.day_id
      where d.team_id=team
      group by a.evaluator_member_id having count(*)<>(select count(*) from public.peer_evolution_days x cross join lateral jsonb_array_elements(x.roster_snapshot) r where x.team_id=team)
    ) then raise exception 'evaluator does not have N-1 assignments for %',team; end if;
  end loop;
end $$;

-- One evaluator can read only their own assignment list and save/edit only their own pair.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare assignment uuid;
declare result jsonb;
begin
  select a.id into assignment
  from public.peer_evolution_assignments a
  join public.peer_evolution_days d on d.id=a.day_id
  where d.team_id='10000000-0000-4000-8000-000000000001'
    and a.evaluator_user_id=auth.uid()
  order by a.target_member_id limit 1;
  if (select count(*) from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000001'))<>3 then
    raise exception 'four-player evaluator must have three target assignments';
  end if;
  result:=public.peer_evolution_save_submission(
    assignment,'{"communication":7}'::jsonb,'{"communication":"clear calls"}'::jsonb,'draft note','draft'
  );
  result:=public.peer_evolution_save_submission(
    assignment,
    '{"communication":7,"coordination_trade_support":8,"decision_making":7,"positioning":6,"map_awareness_rotation":8,"role_execution":7,"adaptability_response":8,"team_discipline_review":7}'::jsonb,
    '{"communication":"clear calls"}'::jsonb,'optional teammate feedback','submitted'
  );
  result:=public.peer_evolution_save_submission(
    assignment,
    '{"communication":8,"coordination_trade_support":8,"decision_making":7,"positioning":6,"map_awareness_rotation":8,"role_execution":7,"adaptability_response":8,"team_discipline_review":7}'::jsonb,
    '{"communication":"clear calls"}'::jsonb,'edited teammate feedback','submitted'
  );
  if (select count(*) from public.peer_evolution_submissions where assignment_id=assignment)<>1 then
    raise exception 'editing must not create a second evaluator-target submission';
  end if;
end $$;
reset role;

-- A different evaluator cannot submit against another player's assignment.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $$
declare assignment uuid;
begin
  select a.id into assignment
  from public.peer_evolution_assignments a
  join public.peer_evolution_days d on d.id=a.day_id
  where d.team_id='10000000-0000-4000-8000-000000000001'
    and a.evaluator_user_id='20000000-0000-4000-8000-000000000001'
  limit 1;
  begin
    perform public.peer_evolution_save_submission(assignment,'{}'::jsonb,'{}'::jsonb,'','draft');
    raise exception 'foreign evaluator unexpectedly wrote a submission';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
begin
  if has_table_privilege('authenticated','public.peer_evolution_submissions','SELECT')
     or has_table_privilege('authenticated','public.peer_evolution_assignments','SELECT')
     or has_table_privilege('authenticated','public.peer_evolution_days','SELECT') then
    raise exception 'raw peer-evaluation tables must not be directly readable';
  end if;
  if (select count(*) from public.peer_evolution_submissions)<>1 then
    raise exception 'expected exactly one stored submission';
  end if;
end $$;

-- Snapshot changes are rejected; later roster changes do not regenerate that day's cohort.
do $$
begin
  begin
    update public.peer_evolution_days set rubric_snapshot='{}'::jsonb;
    raise exception 'day snapshot unexpectedly mutable';
  exception when sqlstate '55000' then null;
  end;
end $$;


