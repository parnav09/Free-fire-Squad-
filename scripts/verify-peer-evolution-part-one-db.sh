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
insert into public.teams(id,owner_id) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001');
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
SQL

# Exercise the actual Rubric Studio schema, constraints and publication guards.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261130232457_standalone_rubric_role_weight_editor.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261130233134_rubric_editor_helper_function_acl.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201004117_guided_rubric_studio_dimensions.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
insert into public.rubric_editor_rubrics(team_id,rubric_key,created_by)
select id,'team_performance',owner_id from public.teams;

insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,lifecycle_status,effective_from,created_by)
select r.id,r.team_id,1,'Peer CI rubric','draft',now()-interval '1 day',t.owner_id
from public.rubric_editor_rubrics r join public.teams t on t.id=r.team_id;

insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,lifecycle_status,effective_from,created_by)
select r.id,r.team_id,2,'Future Peer CI rubric','draft',now()+interval '1 day',t.owner_id
from public.rubric_editor_rubrics r join public.teams t on t.id=r.team_id
where r.team_id='10000000-0000-4000-8000-000000000001';

insert into public.rubric_editor_criteria(
 rubric_version_id,team_id,dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order,created_by
)
select v.id,v.team_id,d.dimension_key,d.definition_version,'CI criteria for '||d.dimension_key,
       (select jsonb_object_agg(n::text,'Anchor '||n) from generate_series(0,10) n),
       '{}'::jsonb,d.sort_order,t.owner_id
from public.rubric_editor_versions v
join public.teams t on t.id=v.team_id
cross join public.rubric_editor_dimensions d
where d.active;

update public.rubric_editor_versions set lifecycle_status='active' where version_number=1;

do $rubric_uniqueness$
begin
  begin
    update public.rubric_editor_versions
    set lifecycle_status='active'
    where team_id='10000000-0000-4000-8000-000000000001' and version_number=2;
    raise exception 'Rubric Studio allowed two active versions for one rubric';
  exception when unique_violation then
    null;
  end;
end;
$rubric_uniqueness$;

insert into public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key,version_number,lifecycle_status,created_by)
select v.team_id,v.id,'primary_rusher',1,'draft',t.owner_id
from public.rubric_editor_versions v join public.teams t on t.id=v.team_id;

insert into public.rubric_editor_role_weights(weight_set_id,team_id,dimension_key,dimension_definition_version,weight_basis_points,created_by)
select ws.id,ws.team_id,d.dimension_key,d.definition_version,1250,t.owner_id
from public.rubric_editor_role_weight_sets ws
join public.teams t on t.id=ws.team_id
cross join public.rubric_editor_dimensions d
where d.active;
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
    raise exception 'Rubric Studio unique active version must be the selected source';
  end if;
end;
$daily_seed_check$;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $initial_activity$
declare activity jsonb;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000001');
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'completed activity RPC exposed evaluator/target identity or private content';
  end if;
  if (activity->>'completed_evaluators')::integer<1 then
    raise exception 'team aggregate must count a fully completed N-1 evaluator';
  end if;
end $$;

-- Part 10: prove dynamic reminder completionend $$;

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
  if five_activity->>'total_evaluators'<>'5'
     or five_activity->>'total_required_ratings'<>'20'
     or five_activity->>'completed_ratings'<>(select count(*)::text from public.peer_evolution_submissions s join public.peer_evolution_assignments a on a.id=s.assignment_id where a.team_id='10000000-0000-4000-8000-000000000002' and s.status='submitted')
     or five_activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception '5-player activity must expose only correct aggregate completion totals';
  end if;
  if ten_activity->>'total_evaluators'<>'10'
     or ten_activity->>'total_required_ratings'<>'90'
     or ten_activity->>'completed_ratings'<>(select count(*)::text from public.peer_evolution_submissions s join public.peer_evolution_assignments a on a.id=s.assignment_id where a.team_id='10000000-0000-4000-8000-000000000003' and s.status='submitted')
     or ten_activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception '10-player activity must expose only correct aggregate completion totals';
  end if;
  if (select count(*) from public.peer_evolution_assignments where team_id='10000000-0000-4000-8000-000000000002' and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>4
     or (select count(*) from public.peer_evolution_submissions s join public.peer_evolution_assignments a on a.id=s.assignment_id where a.team_id='10000000-0000-4000-8000-000000000002' and a.evaluator_user_id='20000000-0000-4000-8000-000000000001' and s.status='submitted')<>4 then
    raise exception '5-player evaluator must complete exactly 4/4';
  end if;
  if (select count(*) from public.peer_evolution_assignments where team_id='10000000-0000-4000-8000-000000000003' and evaluator_user_id='20000000-0000-4000-8000-000000000001')<>9
     or (select count(*) from public.peer_evolution_submissions s join public.peer_evolution_assignments a on a.id=s.assignment_id where a.team_id='10000000-0000-4000-8000-000000000003' and a.evaluator_user_id='20000000-0000-4000-8000-000000000001' and s.status='submitted')<>9 then
    raise exception '10-player evaluator must complete exactly 9/9';
  end if;
end $$;

-- Reminder time is not the end of the evaluation day. Incomplete work stays pending until IST midnight.
set role postgres;
do $ist_boundaries$
declare evaluation_day date := date '2026-12-02';
begin
  if public.peer_evolution_activity_status(0,4,evaluation_day,'2026-12-02 11:59:00+05:30')<>'Not Started Today' then
    raise exception 'before first reminder, incomplete work must remain Not Started Today';
  end if;
  if public.peer_evolution_activity_status(1,4,evaluation_day,'2026-12-02 14:00:00+05:30')<>'In Progress' then
    raise exception 'between reminders, partial work must remain In Progress';
  end if;
  if public.peer_evolution_activity_status(0,4,evaluation_day,'2026-12-02 21:01:00+05:30')<>'Not Started Today' then
    raise exception 'passing the final reminder must not mark work Not Completed Today';
  end if;
  if public.peer_evolution_activity_status(1,4,evaluation_day,'2026-12-02 23:59:59+05:30')<>'In Progress' then
    raise exception 'before IST midnight, partial work must remain In Progress';
  end if;
  if public.peer_evolution_activity_status(0,4,evaluation_day,'2026-12-03 00:00:00+05:30')<>'Not Completed Today' then
    raise exception 'Not Completed Today must begin only after the IST evaluation day ends';
  end if;
  if public.peer_evolution_activity_status(1,4,evaluation_day,'2026-12-03 00:00:00+05:30')<>'Not Completed Today' then
    raise exception 'partially completed work must be closed as Not Completed Today after IST midnight';
  end if;
  if public.peer_evolution_activity_status(0,4,date '2026-12-03','2026-12-03 00:00:00+05:30')<>'Not Started Today' then
    raise exception 'next IST day must start a fresh Not Started Today cycle';
  end if;
end;
$ist_boundaries$;

set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $not_completed$
declare activity jsonb;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000003');
  if activity->>'status'='Not Completed Today' then
    raise exception 'activity for the current IST day must not be closed by the 9 PM reminder';
  end if;
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'current-day activity RPC exposed identity, pairs, ratings or feedback';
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
  if activity->>'total_evaluators'<>'5' or activity->>'total_required_ratings'<>'20' then
    raise exception 'active coach must view anonymous five-player team aggregates';
  end if;
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'coach activity response exposed private evaluation relationships';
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
# The real retirement migration must abort when legacy evaluation data exists.
# Run it inside a disposable transaction: the expected exception rolls back the sentinel row.
guard_log="$(mktemp)"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v ROOT="$ROOT" >"$guard_log" 2>&1 <<'SQL'
begin;
insert into public.daily_evolution_evaluations(
  team_id,player_member_id,player_user_id,evaluation_date,rubric_version_id,weight_set_id,
  role_snapshot,rubric_snapshot,created_by,updated_by
) values(
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000101',
  '20000000-0000-4000-8000-000000000001',
  (now() at time zone 'Asia/Kolkata')::date,
  gen_random_uuid(),gen_random_uuid(),'{}'::jsonb,'{}'::jsonb,
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001'
);
\i :ROOT/supabase/migrations/20261202130000_retire_legacy_daily_evolution.sql
rollback;
SQL
then
  cat "$guard_log" >&2
  rm -f "$guard_log"
  echo "FAIL: legacy retirement migration accepted non-empty Daily Evolution data" >&2
  exit 1
fi
if ! grep -q "legacy_daily_evolution_contains_data_retirement_aborted" "$guard_log"; then
  cat "$guard_log" >&2
  rm -f "$guard_log"
  echo "FAIL: retirement migration failed for an unexpected reason" >&2
  exit 1
fi
rm -f "$guard_log"
echo "PASS: legacy retirement migration aborts on non-empty Daily Evolution data"

# The expected-abort transaction rolled back its sentinel row; empty retirement must now succeed.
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
