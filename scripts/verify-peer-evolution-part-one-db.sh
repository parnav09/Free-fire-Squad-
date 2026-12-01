#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL must point to a disposable PostgreSQL database}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create extension if not exists pgcrypto;
create schema cron;
create table cron.job(
  jobid bigserial primary key,
  jobname text not null unique,
  schedule text not null,
  command text not null,
  active boolean not null default true
);
create function cron.schedule(text,text,text) returns bigint
language plpgsql as $cron$
declare v_jobid bigint;
begin
  insert into cron.job(jobname,schedule,command) values($1,$2,$3)
  returning jobid into v_jobid;
  return v_jobid;
end;
$cron$;
create schema if not exists auth;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.teams(id uuid primary key,owner_id uuid references auth.users(id),deletion_scheduled_at timestamptz);
create table public.daily_scores(id uuid primary key,score integer not null);
insert into public.daily_scores(id,score)
select gen_random_uuid(),n from generate_series(1,6) n;
create table public.daily_score_feedback(id uuid primary key,feedback text not null);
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
create table public.rubric_editor_dimensions(dimension_key text primary key);
insert into public.rubric_editor_dimensions(dimension_key) values
 ('communication'),('coordination_trade_support'),('decision_making'),('positioning'),
 ('map_awareness_rotation'),('role_execution'),('adaptability_response'),('team_discipline_review');
create table public.rubric_editor_rubrics(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id),
  rubric_key text not null
);
create table public.rubric_editor_versions(
  id uuid primary key default gen_random_uuid(),
  rubric_id uuid not null references public.rubric_editor_rubrics(id),
  team_id uuid not null references public.teams(id),
  version_number integer not null,
  title text not null,
  lifecycle_status text not null,
  effective_from timestamptz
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
create table public.rubric_editor_role_weight_sets(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  rubric_version_id uuid not null,
  role_key text not null,
  version_number integer not null,
  lifecycle_status text not null,
  effective_from timestamptz
);
create table public.rubric_editor_role_weights(
  weight_set_id uuid not null,
  team_id uuid not null,
  dimension_key text not null,
  dimension_definition_version integer not null,
  weight_basis_points integer not null
);
insert into auth.users(id)
select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,10) n;
insert into public.teams(id,owner_id) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001');
insert into public.rubric_editor_rubrics(team_id,rubric_key)
select id,'team_performance' from public.teams;
insert into public.team_members(id,team_id,user_id,player_number,status,membership_role,display_name,assigned_role)
select
 ('30000000-0000-4000-8000-'||lpad((t.n*100+m.n)::text,12,'0'))::uuid,
 ('10000000-0000-4000-8000-'||lpad(t.n::text,12,'0'))::uuid,
 ('20000000-0000-4000-8000-'||lpad(m.n::text,12,'0'))::uuid,
 m.n,'active',case when m.n=1 then 'owner' else 'player' end,
 'Player '||m.n,'primary_rusher'
from (values (1,4),(2,5),(3,10)) t(n,capacity)
cross join lateral generate_series(1,t.capacity) m(n);
insert into public.team_members(id,team_id,user_id,player_number,status,membership_role,display_name,assigned_role)
values('30000000-0000-4000-8000-000000000999','10000000-0000-4000-8000-000000000002',
       '20000000-0000-4000-8000-000000000006',null,'active','coach','Coach',null);
insert into public.team_player_role_assignments(team_id,team_member_id,base_role_key,igl_assignment,confirmed_at)
select tm.team_id,tm.id,'primary_rusher',
       case when tm.player_number=1 then 'primary' else 'none' end,
       case when tm.player_number=1 then now() else null end
from public.team_members tm;

insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,lifecycle_status,effective_from)
select r.id,r.team_id,1,'Peer CI rubric','active',now()-interval '1 day' from public.rubric_editor_rubrics r;
insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,lifecycle_status,effective_from)
select r.id,r.team_id,2,'Future Peer CI rubric','active',now()+interval '1 day'
from public.rubric_editor_rubrics r where r.team_id='10000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_criteria(rubric_version_id,team_id,dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order)
select v.id,v.team_id,d.key,1,'CI criteria for '||d.key,
       (select jsonb_object_agg(n::text,'Anchor '||n) from generate_series(0,10) n),
       '{}'::jsonb,d.sort_order
from public.rubric_editor_versions v
cross join (values
 ('communication',1),('coordination_trade_support',2),('decision_making',3),('positioning',4),
 ('map_awareness_rotation',5),('role_execution',6),('adaptability_response',7),('team_discipline_review',8)
) d(key,sort_order);
insert into public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key,version_number,lifecycle_status)
select team_id,id,'primary_rusher',1,'draft' from public.rubric_editor_versions;
insert into public.rubric_editor_role_weights(weight_set_id,team_id,dimension_key,dimension_definition_version,weight_basis_points)
select ws.id,ws.team_id,d.key,1,1250
from public.rubric_editor_role_weight_sets ws
cross join (values
 ('communication'),('coordination_trade_support'),('decision_making'),('positioning'),
 ('map_awareness_rotation'),('role_execution'),('adaptability_response'),('team_discipline_review')
) d(key);
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201152641_daily_evolution_workspace.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202110000_peer_daily_evolution_reports_coaching.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202120000_peer_daily_evolution_reminders_activity.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $test$
begin
  if (select count(*) from cron.job where jobname like 'peer-evolution-%')<>2 then
    raise exception 'exactly two Daily Evaluation cron jobs must be registered';
  end if;
  if not exists(select 1 from cron.job where jobname='peer-evolution-daily-seed'
      and schedule='30 18 * * *'
      and command='select public.peer_evolution_seed_daily_days();'
      and active) then
    raise exception 'daily seed job must be active at 00:00 IST';
  end if;
  if not exists(select 1 from cron.job where jobname='peer-evolution-reminders'
      and schedule='* * * * *'
      and command='select public.peer_evolution_run_reminders();'
      and active) then
    raise exception 'minute reminder job must be active and call the server reminder worker';
  end if;
end $test$;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
-- Execute the same privileged worker the daily cron job invokes; it seeds each team as its actual owner.
select public.peer_evolution_seed_daily_days();
do $daily_seed_check$
begin
  if (select count(*) from public.peer_evolution_days where evaluation_date=(now() at time zone 'Asia/Kolkata')::date)<>3 then
    raise exception 'daily seed worker must create one IST evaluation day for every eligible team';
  end if;
  if (select rubric_version_id from public.peer_evolution_days where team_id='10000000-0000-4000-8000-000000000001')
     <> (select id from public.rubric_editor_versions where team_id='10000000-0000-4000-8000-000000000001' and version_number=1) then
    raise exception 'future-effective active Rubric version must not replace the currently effective version';
  end if;
end;
$daily_seed_check$;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $initial_activity$
declare activity jsonb;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000001');
  if not (activity->'participants') @? '$[*] ? (@.player_number == 1 && @.completed == 0 && @.expected == 3 && @.status == "Not Started Today")' then
    raise exception 'new evaluation day must show Not Started Today';
  end if;
end;
$initial_activity$;
reset role;
set role postgres;

do $$
declare expected integer;
  team uuid;
  actual integer;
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
    if not exists (
      select 1 from public.peer_evolution_days d
      where d.team_id=team
        and jsonb_array_length(d.weight_config_snapshot)=1
        and d.weight_config_snapshot->0->>'lifecycle_status'='draft'
        and jsonb_array_length(d.weight_config_snapshot->0->'weights')=8
    ) then raise exception 'versioned role-weight configuration snapshot missing for %',team; end if;
    if not exists (
      select 1 from public.peer_evolution_days d
      cross join lateral jsonb_array_elements(d.roster_snapshot) member
      where d.team_id=team and member->>'player_number'='1'
        and member->>'base_role_key'='primary_rusher'
        and member->>'igl_assignment'='primary'
        and member->>'role_confirmed_at' is not null
    ) then raise exception 'confirmed role/IGL assignment was not snapshotted for %',team; end if;
    if not exists (
      select 1 from public.peer_evolution_days d
      cross join lateral jsonb_array_elements(d.roster_snapshot) member
      where d.team_id=team and member->>'player_number'='2'
        and member->>'base_role_key' is null
        and member->>'assigned_role' is null
        and member->>'igl_assignment'='none'
        and member->>'role_confirmed_at' is null
    ) then raise exception 'unconfirmed legacy role leaked into confirmed role snapshot for %',team; end if;
    if exists (
      select 1 from public.peer_evolution_assignments a
      join public.peer_evolution_days d on d.id=a.day_id
      where d.team_id=team and (a.evaluator_member_id=a.target_member_id or a.evaluator_user_id=a.target_user_id)
    ) then raise exception 'self assignment generated for %',team; end if;
    if exists (
      select 1 from public.peer_evolution_assignments a
      join public.peer_evolution_days d on d.id=a.day_id
      where d.team_id=team
      group by a.evaluator_member_id having count(*)<>(select jsonb_array_length(x.roster_snapshot)-1 from public.peer_evolution_days x where x.team_id=team)
    ) then raise exception 'evaluator does not have N-1 assignments for %',team; end if;
  end loop;
end $$;

-- One evaluator can read only their own assignment list and save/edit only their own pair.
-- Direct database writes cannot smuggle partial ratings or change an assignment's recipient.
do $invalid_submission$
declare a public.peer_evolution_assignments;
begin
  select * into a from public.peer_evolution_assignments
  where team_id='10000000-0000-4000-8000-000000000002'
    and evaluator_user_id='20000000-0000-4000-8000-000000000002'
    and target_user_id='20000000-0000-4000-8000-000000000003';
  begin
    insert into public.peer_evolution_submissions(
      assignment_id,day_id,team_id,evaluator_user_id,target_user_id,ratings,status,submitted_at
    ) values(a.id,a.day_id,a.team_id,a.evaluator_user_id,a.target_user_id,'{"communication":7}'::jsonb,'submitted',now());
    raise exception 'partial submitted ratings unexpectedly passed the database guard';
  exception when sqlstate '22023' then null;
  end;
  begin
    insert into public.peer_evolution_submissions(
      assignment_id,day_id,team_id,evaluator_user_id,target_user_id,ratings,status,submitted_at
    ) values(a.id,a.day_id,a.team_id,a.evaluator_user_id,'20000000-0000-4000-8000-000000000004',
      '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
      'submitted',now());
    raise exception 'submission recipient mismatch unexpectedly passed the database guard';
  exception when check_violation then null;
  end;
  if exists(select 1 from public.peer_evolution_submissions where assignment_id=a.id) then
    raise exception 'invalid direct submissions must leave no stored row';
  end if;
end;
$invalid_submission$;

select set_config('test.owned_assignment_id',(
  select a.id::text from public.peer_evolution_assignments a
  join public.peer_evolution_days d on d.id=a.day_id
  where d.team_id='10000000-0000-4000-8000-000000000001'
    and a.evaluator_user_id='20000000-0000-4000-8000-000000000001'
  order by a.target_member_id limit 1
),false);
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare assignment uuid := current_setting('test.owned_assignment_id')::uuid;
  result jsonb;
begin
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
end $$;
reset role;
set role postgres;
do $$
begin
  if (select count(*) from public.peer_evolution_submissions)<>1 then
    raise exception 'editing must not create a second evaluator-target submission';
  end if;
end $$;

-- A different evaluator cannot submit against another player's assignment.
select set_config('test.foreign_assignment_id',(
  select a.id::text from public.peer_evolution_assignments a
  join public.peer_evolution_days d on d.id=a.day_id
  where d.team_id='10000000-0000-4000-8000-000000000001'
    and a.evaluator_user_id='20000000-0000-4000-8000-000000000001'
  limit 1
),false);
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $$
declare assignment uuid := current_setting('test.foreign_assignment_id')::uuid;
begin
  begin
    perform public.peer_evolution_save_submission(assignment,'{}'::jsonb,'{}'::jsonb,'','draft');
    raise exception 'foreign evaluator unexpectedly wrote a submission';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role postgres;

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
SQL





# Race two authenticated requests against one evaluator-target assignment.
concurrent_assignment="$(psql "$DATABASE_URL" -Atq -c "select id from public.peer_evolution_assignments where team_id='10000000-0000-4000-8000-000000000002' and evaluator_user_id='20000000-0000-4000-8000-000000000002' and target_user_id='20000000-0000-4000-8000-000000000003' limit 1")"
if [ -z "$concurrent_assignment" ]; then
  echo "FAIL concurrent submission test: assignment not found" >&2
  exit 1
fi
if [ "$(psql "$DATABASE_URL" -Atq -c "select count(*) from public.peer_evolution_submissions where assignment_id='$concurrent_assignment'")" != "0" ]; then
  echo "FAIL concurrent submission test: fixture assignment already has a submission" >&2
  exit 1
fi
concurrent_pids=()
for attempt in 1 2; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 >"/tmp/peer-evolution-concurrent-${attempt}.log" 2>&1 <<SQL &
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
select public.peer_evolution_save_submission(
  '${concurrent_assignment}'::uuid,
  '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
  '{}'::jsonb,'','submitted'
);
SQL
  concurrent_pids+=("$!")
done
for pid in "${concurrent_pids[@]}"; do wait "$pid"; done
if [ "$(psql "$DATABASE_URL" -Atq -c "select count(*) from public.peer_evolution_submissions where assignment_id='$concurrent_assignment'")" != "1" ]; then
  echo "FAIL concurrent submission test: expected one evaluator-target-day submission" >&2
  cat /tmp/peer-evolution-concurrent-1.log /tmp/peer-evolution-concurrent-2.log >&2
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
-- Three independent peer submissions unlock an anonymous report; two must not.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
do $$
declare assignment uuid;
begin
  select assignment_id into assignment
  from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000001')
  where target_display_name='Player 2';
  perform public.peer_evolution_save_submission(
    assignment,
    '{"communication":8,"coordination_trade_support":8,"decision_making":8,"positioning":8,"map_awareness_rotation":8,"role_execution":8,"adaptability_response":8,"team_discipline_review":8}'::jsonb,
    '{}'::jsonb,'good rotation and team support','submitted'
  );
end $$;
reset role;
set role postgres;

do $$
begin
  if (select count(*) from public.peer_evolution_report_snapshots where target_user_id='20000000-0000-4000-8000-000000000002')<>0 then
    raise exception 'two peer submissions must not unlock a recipient report';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',false);
do $$
declare assignment uuid;
begin
  select assignment_id into assignment
  from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000001')
  where target_display_name='Player 2';
  perform public.peer_evolution_save_submission(
    assignment,
    '{"communication":9,"coordination_trade_support":9,"decision_making":9,"positioning":9,"map_awareness_rotation":9,"role_execution":9,"adaptability_response":9,"team_discipline_review":9}'::jsonb,
    '{}'::jsonb,'clear rotation and support','submitted'
  );
end $$;
reset role;
set role postgres;

do $$
declare report public.peer_evolution_report_snapshots;
begin
  select * into report from public.peer_evolution_report_snapshots
  where target_user_id='20000000-0000-4000-8000-000000000002' and report_version=1;
  if not found then raise exception 'three peer submissions did not create an eligible report'; end if;
  if abs(report.overall_score-65.00)>0.001 then raise exception 'peer /80 score mismatch: %',report.overall_score; end if;
  if (select count(*) from jsonb_object_keys(report.dimension_averages))<>8 then raise exception 'report must contain eight dimension averages'; end if;
  if jsonb_array_length(report.recommendations)<>8 then raise exception 'report must contain eight dimension coaching recommendations'; end if;
  if (select count(*) from public.peer_evolution_coaching_library)<>88 then raise exception 'coaching library must contain exactly 88 entries'; end if;
  if not (report.feedback_summary->'themes' @> '[{"theme":"Map Awareness & Rotation"}]'::jsonb) then
    raise exception 'common anonymous feedback theme was not pooled';
  end if;
  if report.feedback_summary::text like '%edited teammate feedback%' or report.feedback_summary::text like '%good rotation%' then
    raise exception 'raw teammate feedback must not be exposed in report snapshots';
  end if;
end $$;

-- Recipient-only report access and trend gaps: one valid report is insufficient history, not a zero trend.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $$
declare result jsonb;
  trends jsonb;
begin
  result:=public.peer_evolution_get_my_evolution('10000000-0000-4000-8000-000000000001');
  raise notice 'recipient-scoped evolution RPC result: %',result;
  if coalesce((result->'history'->0->>'overall_score')::numeric,-1)<>65 then raise exception 'recipient report RPC did not return the eligible report: %',result; end if;
  if result::text like '%evaluator_user_id%' or result::text like '%user_id%' or result::text like '%member_id%' or result::text like '%edited teammate feedback%' then
    raise exception 'recipient report RPC exposed evaluator identity or raw feedback';
  end if;
  trends:=public.peer_evolution_get_my_trends('10000000-0000-4000-8000-000000000001',7);
  if trends->>'status'<>'insufficient_history' then raise exception 'one report must produce Insufficient History'; end if;
end $$;
reset role;
set role postgres;
SQL

# Seed two immutable compatible historical snapshots: one inside 7 days and one inside 30 days only.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $trend_seed$
declare
  current_day public.peer_evolution_days;
  target_member uuid;
  historical_day uuid;
  target_role jsonb;
  offset_days integer;
  score numeric;
  average numeric;
begin
  select * into current_day from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
    and evaluation_date=(now() at time zone 'Asia/Kolkata')::date;
  select (member->>'member_id')::uuid,
    jsonb_build_object(
      'assigned_role',member->>'assigned_role',
      'base_role_key',member->>'base_role_key',
      'igl_assignment',coalesce(member->>'igl_assignment','none'),
      'role_confirmed_at',member->>'role_confirmed_at'
    )
    into target_member,target_role
  from jsonb_array_elements(current_day.roster_snapshot) member
  where member->>'user_id'='20000000-0000-4000-8000-000000000002';

  for offset_days,score,average in
    select * from (values (10,40.00::numeric,5.00::numeric),(1,48.00::numeric,6.00::numeric)) history(offset_days,score,average)
  loop
    insert into public.peer_evolution_days(
      team_id,evaluation_date,timezone,roster_snapshot,rubric_version_id,
      rubric_snapshot,weight_config_snapshot,created_by
    ) values(
      current_day.team_id,current_day.evaluation_date-offset_days,current_day.timezone,
      current_day.roster_snapshot,current_day.rubric_version_id,
      current_day.rubric_snapshot,current_day.weight_config_snapshot,current_day.created_by
    ) returning id into historical_day;

    insert into public.peer_evolution_report_snapshots(
      day_id,team_id,target_member_id,target_user_id,report_version,
      dimension_averages,overall_score,role_snapshot,rubric_snapshot,
      weight_config_snapshot,feedback_summary,recommendations
    ) values(
      historical_day,current_day.team_id,target_member,'20000000-0000-4000-8000-000000000002',1,
      jsonb_build_object(
        'communication',average,'coordination_trade_support',average,
        'decision_making',average,'positioning',average,
        'map_awareness_rotation',average,'role_execution',average,
        'adaptability_response',average,'team_discipline_review',average
      ),
      score,target_role,current_day.rubric_snapshot,current_day.weight_config_snapshot,
      '{"themes":[]}'::jsonb,'[]'::jsonb
    );
  end loop;
end;
$trend_seed$;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $trend_check$
declare
  seven_day jsonb;
  thirty_day jsonb;
begin
  seven_day:=public.peer_evolution_get_my_trends('10000000-0000-4000-8000-000000000001',7);
  if seven_day->>'status'<>'available'
     or jsonb_array_length(seven_day->'reports')<>2 then
    raise exception '7-day trend must include only the two compatible reports inside its calendar boundary';
  end if;
  if seven_day->'insights'->>'sustained_change'<>'insufficient_history'
     or seven_day->'insights'->>'most_improved_dimension' is null
     or seven_day->'insights'->>'repeated_weakness' is null
     or seven_day->'insights'->>'stable_area' is null then
    raise exception 'two reports must provide comparison insights but not claim sustained change';
  end if;
  thirty_day:=public.peer_evolution_get_my_trends('10000000-0000-4000-8000-000000000001',30);
  if thirty_day->>'status'<>'available'
     or jsonb_array_length(thirty_day->'reports')<>3 then
    raise exception '30-day trend must include all three compatible reports';
  end if;
  if thirty_day->'insights'->>'sustained_change'<>'sustained_improvement'
     or (thirty_day->'insights'->>'overall_change')::numeric<>25 then
    raise exception 'three rising reports must produce the correct sustained improvement result';
  end if;
end;
$trend_check$;
reset role;
set role postgres;

-- A legitimate same-day edit by an evaluator who already submitted creates a new immutable report version.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
do $$
declare assignment uuid;
begin
  select assignment_id into assignment
  from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000001')
  where target_display_name='Player 2';
  perform public.peer_evolution_save_submission(
    assignment,
    '{"communication":7,"coordination_trade_support":8,"decision_making":7,"positioning":6,"map_awareness_rotation":8,"role_execution":7,"adaptability_response":8,"team_discipline_review":7}'::jsonb,
    '{"communication":"clear calls"}'::jsonb,'edited teammate feedback','submitted'
  );
end $$;
reset role;
set role postgres;

do $peer_final$
begin
  if (select count(*) from public.peer_evolution_report_snapshots
      where target_user_id='20000000-0000-4000-8000-000000000002'
        and day_id=(select id from public.peer_evolution_days
          where team_id='10000000-0000-4000-8000-000000000001'
            and evaluation_date=(now() at time zone 'Asia/Kolkata')::date))<>2 then
    raise exception 'editing a submitted rating must append a new immutable report version for the current day';
  end if;
  if (select overall_score from public.peer_evolution_report_snapshots
      where target_user_id='20000000-0000-4000-8000-000000000002'
        and day_id=(select id from public.peer_evolution_days
          where team_id='10000000-0000-4000-8000-000000000001'
            and evaluation_date=(now() at time zone 'Asia/Kolkata')::date)
        and report_version=1)<>65.00 then
    raise exception 'prior report snapshot was overwritten';
  end if;
  if has_table_privilege('authenticated','public.peer_evolution_report_snapshots','SELECT') then
    raise exception 'recipient reports must only be accessible through recipient-scoped RPCs';
  end if;
  begin
    update public.peer_evolution_report_snapshots set overall_score=0
    where target_user_id='20000000-0000-4000-8000-000000000002';
    raise exception 'report snapshot unexpectedly mutable';
  exception when sqlstate '55000' then null;
  end;
end $peer_final$;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v ROOT="$ROOT" <<'SQL'
-- Part 10: default IST slots, owner-only schedule control, partial reminders, completion stop and idempotency.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare
  settings jsonb;
  now_ist time := date_trunc('minute',now() at time zone 'Asia/Kolkata')::time;
begin
  settings:=public.peer_evolution_get_reminder_settings('10000000-0000-4000-8000-000000000001');
  if settings->>'timezone'<>'Asia/Kolkata' or settings->>'can_edit'<>'true' then
    raise exception 'owner reminder settings must expose IST and owner edit permission';
  end if;
  if settings->'slots'->0->>'time'<>'12:00' or settings->'slots'->1->>'time'<>'15:00' or settings->'slots'->2->>'time'<>'21:00'
     or not (settings->'slots'->0->>'enabled')::boolean
     or not (settings->'slots'->1->>'enabled')::boolean
     or not (settings->'slots'->2->>'enabled')::boolean then
    raise exception 'all three default IST reminder slots must be enabled at 12:00, 15:00 and 21:00';
  end if;
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000001',
    now_ist,true,(now_ist+interval '1 minute')::time,true,(now_ist+interval '2 minutes')::time,true
  );
end $$;
reset role;
set role postgres;

-- The evaluator has completed only 1/3 targets at this point. A reminder must still be created.
select public.peer_evolution_run_reminders(date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
select public.peer_evolution_run_reminders(date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
do $$
begin
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id='10000000-0000-4000-8000-000000000001'
        and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>1 then
    raise exception 'partial submissions must still trigger one idempotent reminder';
  end if;
  if (select count(*) from public.peer_evolution_in_app_notifications
      where user_id='20000000-0000-4000-8000-000000000001')<>1 then
    raise exception 'reminder must create exactly one private in-app notification';
  end if;
  if exists(select 1 from public.peer_evolution_in_app_notifications
      where message ilike '%score%' or message ilike '%feedback%' or message ~ '[0-9]+([.][0-9]+)?/80') then
    raise exception 'reminder notification must not contain rating content';
  end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $partial_activity$
declare activity jsonb;
  pending_count integer;
  submitted_count integer;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000001');
  if not (activity->'participants') @? '$[*] ? (@.player_number == 1 && @.completed == 1 && @.expected == 3 && @.status == "In Progress")' then
    raise exception 'partial evaluator must show In Progress';
  end if;
  select count(*) filter(where pair->>'status'='Pending'),
         count(*) filter(where pair->>'status'='Submitted')
  into pending_count,submitted_count
  from jsonb_array_elements(activity->'participants') participant
  cross join lateral jsonb_array_elements(participant->'pairs') pair
  where participant->>'player_number'='1';
  if pending_count<>2 or submitted_count<>1 then
    raise exception 'activity board must show exactly one submitted and two pending evaluator-target pairs';
  end if;
end;
$partial_activity$;
reset role;
set role postgres;

-- Complete every remaining N-1 target; later enabled slots must not create another reminder.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare assignment uuid;
begin
  for assignment in
    select assignment_id from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000001')
    where target_display_name<>'Player 2'
  loop
    perform public.peer_evolution_save_submission(
      assignment,
      '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
      '{}'::jsonb,'','submitted'
    );
  end loop;
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000001',
    (date_trunc('minute',now() at time zone 'Asia/Kolkata')::time-interval '1 minute')::time,true,
    date_trunc('minute',now() at time zone 'Asia/Kolkata')::time,true,
    (date_trunc('minute',now() at time zone 'Asia/Kolkata')::time+interval '1 minute')::time,true
  );
end $$;
reset role;
set role postgres;
select public.peer_evolution_run_reminders(date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
do $$
declare activity jsonb;
begin
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id='10000000-0000-4000-8000-000000000001'
        and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>1 then
    raise exception 'fully completed N-1 evaluator must not receive later reminders';
  end if;
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000001');
  if activity::text like '%ratings%' or activity::text like '%feedback%' or activity::text like '%overall_score%' or activity::text like '%evaluator_user_id%' then
    raise exception 'completion activity must never expose rating content or evaluator IDs';
  end if;
  if not (activity->'participants') @? '$[*] ? (@.status == "Completed Today" && @.completed == 3 && @.expected == 3)' then
    raise exception 'completion activity must show the full N-1 completion state';
  end if;
end $$;

-- Part 10: prove dynamic reminder completion at the blueprint's 5-player (4/4) and 10-player (9/9) sizes.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare assignment uuid;
  local_now time := date_trunc('minute',now() at time zone 'Asia/Kolkata')::time;
begin
  select assignment_id into assignment from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000002')
  order by target_player_number limit 1;
  perform public.peer_evolution_save_submission(assignment,
    '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
    '{}'::jsonb,'','submitted');
  select assignment_id into assignment from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000003')
  order by target_player_number limit 1;
  perform public.peer_evolution_save_submission(assignment,
    '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
    '{}'::jsonb,'','submitted');
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000002',local_now,true,(local_now+interval '1 minute')::time,true,(local_now+interval '2 minutes')::time,true
  );
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000003',local_now,true,(local_now+interval '1 minute')::time,true,(local_now+interval '2 minutes')::time,true
  );
end $$;
reset role;
set role postgres;
select public.peer_evolution_run_reminders(date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
do $$
begin
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id in ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003')
        and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>2 then
    raise exception '5-player and 10-player evaluators with partial submissions must both receive reminders';
  end if;
end $$;

-- Complete the remaining three and eight teammate ratings respectively.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $$
declare assignment uuid;
  local_now time := date_trunc('minute',now() at time zone 'Asia/Kolkata')::time;
begin
  for assignment in
    select assignment_id from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000002')
    where status<>'submitted'
    union all
    select assignment_id from public.peer_evolution_get_my_assignments('10000000-0000-4000-8000-000000000003')
    where status<>'submitted'
  loop
    perform public.peer_evolution_save_submission(
      assignment,
      '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
      '{}'::jsonb,'','submitted'
    );
  end loop;
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000002',(local_now-interval '1 minute')::time,true,local_now,true,(local_now+interval '1 minute')::time,true
  );
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000003',(local_now-interval '1 minute')::time,true,local_now,true,(local_now+interval '1 minute')::time,true
  );
end $$;
reset role;
set role postgres;
select public.peer_evolution_run_reminders(date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
do $$
declare five_activity jsonb;
  ten_activity jsonb;
begin
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id in ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003')
        and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>2 then
    raise exception 'completed 4/4 and 9/9 evaluators must not receive later reminders';
  end if;
  five_activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000002');
  ten_activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000003');
  if not (five_activity->'participants') @? '$[*] ? (@.completed == 4 && @.expected == 4)' then
    raise exception '5-player evaluator must complete exactly 4/4';
  end if;
  if not (ten_activity->'participants') @? '$[*] ? (@.completed == 9 && @.expected == 9)' then
    raise exception '10-player evaluator must complete exactly 9/9';
  end if;
end $$;

-- After the final configured slot, only incomplete evaluators show Not Completed Today.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $final_slot$
declare local_now time := date_trunc('minute',now() at time zone 'Asia/Kolkata')::time;
begin
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000003',
    (local_now-interval '3 minutes')::time,true,
    (local_now-interval '2 minutes')::time,true,
    (local_now-interval '1 minute')::time,true
  );
end;
$final_slot$;
reset role;
set role postgres;
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $not_completed$
declare activity jsonb;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000003');
  if not (activity->'participants') @? '$[*] ? (@.player_number == 2 && @.completed == 0 && @.expected == 9 && @.status == "Not Completed Today")' then
    raise exception 'incomplete evaluator after final slot must show Not Completed Today';
  end if;
end;
$not_completed$;
reset role;
set role postgres;

-- A coach outside the roster may view participation, but cannot edit owner settings.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000006',false);
do $coach_access$
declare activity jsonb;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000002');
  if jsonb_array_length(activity->'participants')<>5 then
    raise exception 'active coach must view the five-player completion board';
  end if;
  if (public.peer_evolution_get_reminder_settings('10000000-0000-4000-8000-000000000002')->>'can_edit')<>'false' then
    raise exception 'coach must not receive owner reminder edit permission';
  end if;
end;
$coach_access$;
reset role;
set role postgres;

-- Ownership transfer updates reminder authority to the new owner.
update public.teams set owner_id='20000000-0000-4000-8000-000000000002'
where id='10000000-0000-4000-8000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $owner_transfer$
begin
  if (public.peer_evolution_get_reminder_settings('10000000-0000-4000-8000-000000000001')->>'can_edit')<>'true' then
    raise exception 'new owner must receive reminder edit permission after transfer';
  end if;
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000001','12:00',true,'15:00',true,'21:00',true
  );
end;
$owner_transfer$;
reset role;
set role postgres;
update public.teams set owner_id='20000000-0000-4000-8000-000000000001'
where id='10000000-0000-4000-8000-000000000001';

-- A non-owner may view settings/activity but cannot alter the reminder schedule.
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $$
begin
  if (public.peer_evolution_get_reminder_settings('10000000-0000-4000-8000-000000000001')->>'can_edit')<>'false' then
    raise exception 'non-owner must not receive schedule edit permission';
  end if;
  begin
    perform public.peer_evolution_update_reminder_settings(
      '10000000-0000-4000-8000-000000000001','12:00',true,'15:00',true,'21:00',true
    );
    raise exception 'non-owner unexpectedly changed reminder settings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role postgres;
\i :ROOT/supabase/migrations/20261202130000_retire_legacy_daily_evolution.sql

do $$
begin
  if to_regclass('public.daily_evolution_evaluations') is not null
     or to_regclass('public.daily_evolution_ratings') is not null
     or to_regclass('public.daily_evolution_reviews') is not null then
    raise exception 'legacy Daily Evolution tables remain after retirement';
  end if;
  if to_regprocedure('public.save_daily_evolution_evaluation(uuid,uuid,date,jsonb,jsonb,jsonb,text)') is not null
     or to_regprocedure('public.review_daily_evolution_evaluation(uuid,text,text)') is not null
     or to_regprocedure('public.daily_evolution_can_view(uuid,uuid)') is not null
     or to_regprocedure('public.daily_evolution_can_review(uuid)') is not null then
    raise exception 'legacy Daily Evolution RPCs remain after retirement';
  end if;
  if (select count(*) from public.daily_scores)<>6 then
    raise exception 'legacy Daily Scores rows were not preserved';
  end if;
  if to_regclass('public.daily_score_feedback') is null
     or to_regclass('public.rubric_editor_versions') is null
     or to_regclass('public.rubric_editor_role_weight_sets') is null
     or to_regclass('public.peer_evolution_days') is null
     or to_regclass('public.peer_evolution_report_snapshots') is null then
    raise exception 'Rubric, peer Daily Evolution or unrelated legacy object missing after retirement';
  end if;
end $$;
SQL

echo "PASS peer Daily Evolution: dynamic 4/5/10 rosters, independent ownership, N-1 assignments, three-peer threshold, /80 aggregation, anonymous feedback themes, 88 coaching entries and immutable report versions."
