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
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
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
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202140000_peer_daily_evolution_web_push.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202150000_peer_evolution_igl_rubric.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261202160000_peer_evolution_immutable_snapshots.sql"

# Seed and publish an isolated IGL rubric for each fixture team before daily snapshots are created.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
insert into public.peer_evolution_igl_rubrics(team_id,created_by)
select id,owner_id from public.teams where id<>'10000000-0000-4000-8000-000000000003';
insert into public.peer_evolution_igl_rubric_versions(rubric_id,team_id,version_number,title,description,lifecycle_status,created_by)
select r.id,r.team_id,1,'Peer IGL v1','Independent peer IGL criteria','draft',t.owner_id
from public.peer_evolution_igl_rubrics r join public.teams t on t.id=r.team_id;
insert into public.peer_evolution_igl_criteria(version_id,team_id,criterion_key,title,description,rating_anchors,sort_order)
select v.id,v.team_id,k.key,k.title,k.description,
  (select jsonb_object_agg(n::text,k.title||' anchor '||n) from generate_series(0,10) n),k.sort_order
from public.peer_evolution_igl_rubric_versions v
cross join (values
 ('call_quality','Call Quality','Clear, timely and actionable calls.',1),
 ('tactical_direction','Tactical Direction','Useful rotation, engagement and disengagement direction.',2),
 ('accountability_review','Accountability & Review','Owns decisions and turns outcomes into learning.',3)
) k(key,title,description,sort_order);
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $publish_seed$
declare r record;
begin
 for r in select id,team_id from public.peer_evolution_igl_rubric_versions loop
   perform public.peer_evolution_igl_publish_version(r.team_id,r.id);
 end loop;
end;
$publish_seed$;
reset role;
set role postgres;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $test$
begin
  if (select count(*) from cron.job where jobname like 'peer-evolution-%')<>3 then
    raise exception 'exactly three Daily Evaluation cron jobs must be registered';
  end if;
  if not exists(select 1 from cron.job where jobname='peer-evolution-daily-seed'
      and schedule='30 18 * * *'
      and command='select public.peer_evolution_seed_daily_days();'
      and active) then
    raise exception 'daily seed job must be active at 00:00 IST';
  end if;
  if not exists(select 1 from cron.job where jobname='peer-evolution-push-delivery' and schedule='* * * * *' and command='select public.peer_evolution_invoke_push_worker();' and active) then
    raise exception 'minute Web Push job must invoke the protected Edge Function worker';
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
do $igl_snapshot_check$
declare d public.peer_evolution_days; v2 uuid; rubric uuid; owner uuid;
begin
  select * into d from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
    and evaluation_date=(now() at time zone 'Asia/Kolkata')::date;
  if d.rubric_snapshot->'igl_rubric_snapshot'->>'version_number'<>'1'
     or jsonb_array_length(d.rubric_snapshot->'igl_rubric_snapshot'->'criteria')<>3
     then
    raise exception 'daily peer evaluation must snapshot active IGL criteria and confirmed IGL role assignment';
  end if;
  begin
    update public.peer_evolution_igl_criteria set title='tampered'
    where version_id=(d.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid;
    raise exception 'published IGL criteria unexpectedly mutable';
  exception when sqlstate '55000' then null;
  end;
  select id into rubric from public.peer_evolution_igl_rubrics
  where team_id='10000000-0000-4000-8000-000000000001';
  select owner_id into owner from public.teams where id='10000000-0000-4000-8000-000000000001';
  insert into public.peer_evolution_igl_rubric_versions(rubric_id,team_id,version_number,title,description,lifecycle_status,created_by)
  values(rubric,'10000000-0000-4000-8000-000000000001',2,'Peer IGL v2','Revised criteria','draft',owner)
  returning id into v2;
  insert into public.peer_evolution_igl_criteria(version_id,team_id,criterion_key,title,description,rating_anchors,sort_order)
  select v2,team_id,criterion_key,title,description,rating_anchors,sort_order
  from public.peer_evolution_igl_criteria
  where version_id=(d.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid;
  update public.peer_evolution_igl_criteria set description='New version only'
  where version_id=v2 and criterion_key='call_quality';
  perform set_config('test.peer_igl_v2',v2::text,false);
end;
$igl_snapshot_check$;
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
select public.peer_evolution_igl_publish_version(
 '10000000-0000-4000-8000-000000000001',current_setting('test.peer_igl_v2')::uuid
);
reset role;
set role postgres;
begin;
do $igl_version_history_check$
declare d public.peer_evolution_days; v2 uuid;
begin
  select * into d from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
    and evaluation_date=(now() at time zone 'Asia/Kolkata')::date;
  v2:=current_setting('test.peer_igl_v2')::uuid;
  if (select lifecycle_status from public.peer_evolution_igl_rubric_versions
      where id=(d.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid)<>'retired'
     or (select lifecycle_status from public.peer_evolution_igl_rubric_versions where id=v2)<>'active' then
    raise exception 'new IGL version must become active while old version retires';
  end if;
  if (select rubric_snapshot->'igl_rubric_snapshot'->>'version_number'
      from public.peer_evolution_days where id=d.id)<>'1' then
    raise exception 'publishing a new IGL rubric version changed an existing daily snapshot';
  end if;
  insert into public.peer_evolution_days(
    team_id,evaluation_date,timezone,roster_snapshot,rubric_version_id,rubric_snapshot,weight_config_snapshot,created_by
  ) values(d.team_id,d.evaluation_date+1,d.timezone,d.roster_snapshot,d.rubric_version_id,d.rubric_snapshot-'igl_rubric_snapshot',
    d.weight_config_snapshot,d.created_by);
  if (select rubric_snapshot->'igl_rubric_snapshot'->>'version_number'
      from public.peer_evolution_days where team_id=d.team_id and evaluation_date=d.evaluation_date+1)<>'2' then
    raise exception 'new evaluation day did not use the newly active IGL rubric version';
  end if;
end;
$igl_version_history_check$;
rollback;
do $daily_seed_check$
begin
  if (select count(*) from public.peer_evolution_days where evaluation_date=(now() at time zone 'Asia/Kolkata')::date)<>3 then
    raise exception 'daily seed worker must create one IST evaluation day for every eligible team';
  end if;
  if not exists(
    select 1 from public.peer_evolution_days d
    join public.peer_evolution_igl_rubric_versions v on v.id=(d.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid
    where d.team_id='10000000-0000-4000-8000-000000000003'
      and d.evaluation_date=(now() at time zone 'Asia/Kolkata')::date
      and v.lifecycle_status='active' and v.version_number=1
      and jsonb_array_length(d.rubric_snapshot->'igl_rubric_snapshot'->'criteria')=3
  ) then
    raise exception 'teams without a configured IGL rubric must receive an active versioned default before day creation';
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
  if activity->>'total_evaluators'<>'4'
     or activity->>'total_required_ratings'<>'12'
     or activity->>'completed_ratings'<>'0'
     or activity->>'pending_ratings'<>'12'
     or activity->>'status'<>'Not Started Today' then
    raise exception 'new evaluation day must expose aggregate Not Started Today progress only';
  end if;
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'activity RPC exposed a private identity or response-level field';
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
set role postgres;
select set_config('test.peer_activity_expected_total',(
  select count(*)::text from public.peer_evolution_assignments
  where team_id='10000000-0000-4000-8000-000000000001'
),false);
select set_config('test.peer_activity_completed_total',(
  select count(*)::text from public.peer_evolution_submissions s
  join public.peer_evolution_assignments a on a.id=s.assignment_id
  where a.team_id='10000000-0000-4000-8000-000000000001' and s.status='submitted'
),false);
with progress as (
  select a.evaluator_user_id,count(*)::integer as expected,
    count(*) filter(where s.status='submitted')::integer as completed
  from public.peer_evolution_assignments a
  left join public.peer_evolution_submissions s on s.assignment_id=a.id
  where a.team_id='10000000-0000-4000-8000-000000000001'
  group by a.evaluator_user_id
)
select set_config('test.peer_activity_completed_evaluators',count(*) filter(where completed=expected and expected>0)::text,false),
       set_config('test.peer_activity_in_progress_evaluators',count(*) filter(where completed>0 and completed<expected)::text,false),
       set_config('test.peer_activity_not_started_evaluators',count(*) filter(where completed=0)::text,false)
from progress;
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $partial_activity$
declare activity jsonb;
  expected_total integer;
  completed_total integer;
  completed_evaluators integer;
  in_progress_evaluators integer;
  not_started_evaluators integer;
  expected_status text;
begin
  activity:=public.peer_evolution_get_activity('10000000-0000-4000-8000-000000000001');
  expected_total:=current_setting('test.peer_activity_expected_total')::integer;
  completed_total:=current_setting('test.peer_activity_completed_total')::integer;
  completed_evaluators:=current_setting('test.peer_activity_completed_evaluators')::integer;
  in_progress_evaluators:=current_setting('test.peer_activity_in_progress_evaluators')::integer;
  not_started_evaluators:=current_setting('test.peer_activity_not_started_evaluators')::integer;
  expected_status:=case when completed_total=0 then 'Not Started Today'
    when completed_total=expected_total then 'Completed Today' else 'In Progress' end;
  if activity->>'total_evaluators'<>'4'
     or activity->>'total_required_ratings'<>expected_total::text
     or activity->>'completed_ratings'<>completed_total::text
     or activity->>'pending_ratings'<>(expected_total-completed_total)::text
     or activity->>'completed_evaluators'<>completed_evaluators::text
     or activity->>'in_progress_evaluators'<>in_progress_evaluators::text
     or activity->>'not_started_evaluators'<>not_started_evaluators::text
     or activity->>'status'<>expected_status then
    raise exception 'partial activity aggregates must match authoritative database totals without exposing identities';
  end if;
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'partial activity RPC leaked evaluator/target identity or private content';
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
  if activity ?| array['participants','evaluator_name','evaluator_user_id','display_name','pairs','target_name','target_user_id','player_number','ratings','feedback','overall_score'] then
    raise exception 'completed activity RPC exposed evaluator/target identity or private content';
  end if;
  if (activity->>'completed_evaluators')::integer<1 then
    raise exception 'team aggregate must count a fully completed N-1 evaluator';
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

-- Exercise the same aggregate core used by the public Activity Board RPC with
-- real roster/assignment/submission rows on both sides of IST midnight.
set role postgres;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
do $activity_midnight_rpc$
declare
  old_day public.peer_evolution_days;
  new_day_id uuid;
  activity jsonb;
  midnight timestamptz;
  expected_evaluators integer;
  expected_completed_evaluators integer;
  expected_in_progress_evaluators integer;
  expected_not_started_evaluators integer;
  expected_not_completed_evaluators integer;
  expected_ratings integer;
  expected_completed_ratings integer;
begin
  select * into old_day from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
  order by evaluation_date desc limit 1;
  midnight:=((old_day.evaluation_date+1)::timestamp at time zone 'Asia/Kolkata');

  activity:=public.peer_evolution_get_activity_at(old_day.team_id,midnight-interval '1 second');
  if activity->>'evaluation_date'<>old_day.evaluation_date::text
     or activity->>'not_completed_evaluators'<>'0'
     or activity->>'status'='Not Completed Today' then
    raise exception 'actual Activity Board aggregate must remain open immediately before IST midnight: %',activity;
  end if;

  with progress as (
    select a.evaluator_user_id,count(*)::integer as expected,
      count(*) filter(where s.status='submitted')::integer as completed
    from public.peer_evolution_assignments a
    left join public.peer_evolution_submissions s on s.assignment_id=a.id
    where a.day_id=old_day.id group by a.evaluator_user_id
  ), classified as (
    select *,public.peer_evolution_activity_status(completed,expected,old_day.evaluation_date,midnight) as status
    from progress
  )
  select count(*)::integer,
    count(*) filter(where status='Completed Today')::integer,
    count(*) filter(where status='In Progress')::integer,
    count(*) filter(where status='Not Started Today')::integer,
    count(*) filter(where status='Not Completed Today')::integer,
    coalesce(sum(expected),0)::integer,
    coalesce(sum(completed),0)::integer
  into expected_evaluators,expected_completed_evaluators,expected_in_progress_evaluators,
    expected_not_started_evaluators,expected_not_completed_evaluators,expected_ratings,expected_completed_ratings
  from classified;

  if expected_not_completed_evaluators=0 or expected_completed_evaluators=0 then
    raise exception 'midnight fixture must include both completed and unfinished evaluators';
  end if;

  activity:=public.peer_evolution_get_activity_at(old_day.team_id,midnight);
  if activity->>'evaluation_date'<>old_day.evaluation_date::text
     or (activity->>'total_evaluators')::integer<>expected_evaluators
     or (activity->>'completed_evaluators')::integer<>expected_completed_evaluators
     or (activity->>'in_progress_evaluators')::integer<>expected_in_progress_evaluators
     or (activity->>'not_started_evaluators')::integer<>expected_not_started_evaluators
     or (activity->>'not_completed_evaluators')::integer<>expected_not_completed_evaluators
     or (activity->>'total_required_ratings')::integer<>expected_ratings
     or (activity->>'completed_ratings')::integer<>expected_completed_ratings
     or (activity->>'pending_ratings')::integer<>(expected_ratings-expected_completed_ratings)
     or activity->>'status'<>'Not Completed Today' then
    raise exception 'actual Activity Board midnight counts must equal stored evaluator/assignment/submission state: %',activity;
  end if;

  insert into public.peer_evolution_days(
    team_id,evaluation_date,timezone,roster_snapshot,rubric_version_id,
    rubric_snapshot,weight_config_snapshot,created_by
  ) values(
    old_day.team_id,old_day.evaluation_date+1,old_day.timezone,old_day.roster_snapshot,
    old_day.rubric_version_id,old_day.rubric_snapshot,old_day.weight_config_snapshot,
    old_day.created_by
  ) returning id into new_day_id;

  insert into public.peer_evolution_assignments(
    day_id,team_id,evaluator_member_id,evaluator_user_id,target_member_id,target_user_id
  )
  select new_day_id,a.team_id,a.evaluator_member_id,a.evaluator_user_id,a.target_member_id,a.target_user_id
  from public.peer_evolution_assignments a where a.day_id=old_day.id;

  activity:=public.peer_evolution_get_activity_at(old_day.team_id,midnight);
  if activity->>'evaluation_date'<>(old_day.evaluation_date+1)::text
     or activity->>'total_evaluators'<>'4'
     or activity->>'not_completed_evaluators'<>'0'
     or activity->>'not_started_evaluators'<>'4'
     or activity->>'total_required_ratings'<>'12'
     or activity->>'completed_ratings'<>'0'
     or activity->>'pending_ratings'<>'12'
     or activity->>'status'<>'Not Started Today' then
    raise exception 'next-day Activity Board must switch to fresh stored cohort totals: %',activity;
  end if;
end;
$activity_midnight_rpc$;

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
SQL

# Run the actual retirement migration against non-empty legacy data in its own disposable transaction.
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
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v ROOT="$ROOT" <<'SQL'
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


# Web Push acceptance: endpoint ownership, private storage, idempotent queue,
# transient retry, success, and exhausted-retry in-app fallback.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',false);
do $push_register$
declare
  local_now time := date_trunc('minute',now() at time zone 'Asia/Kolkata')::time;
begin
  if not public.peer_evolution_register_push_subscription(
    '10000000-0000-4000-8000-000000000001',
    'https://push.example.test/user-four',
    repeat('A',88),repeat('B',24),null
  ) then raise exception 'user four subscription registration failed'; end if;

  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
  if not public.peer_evolution_register_push_subscription(
    '10000000-0000-4000-8000-000000000001',
    'https://push.example.test/user-three',
    repeat('C',88),repeat('D',24),null
  ) then raise exception 'user three subscription registration failed'; end if;

  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
  begin
    perform public.peer_evolution_register_push_subscription(
      '10000000-0000-4000-8000-000000000001',
      'https://push.example.test/user-four',
      repeat('E',88),repeat('F',24),null
    );
    raise exception 'another user unexpectedly took ownership of a push endpoint';
  exception when insufficient_privilege then null;
  end;
  if public.peer_evolution_unregister_push_subscription(
    '10000000-0000-4000-8000-000000000001',
    'https://push.example.test/user-four'
  ) then raise exception 'a different user unexpectedly unsubscribed another user endpoint'; end if;

  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
  perform public.peer_evolution_update_reminder_settings(
    '10000000-0000-4000-8000-000000000001',
    local_now,true,(local_now+interval '1 minute')::time,true,
    (local_now+interval '2 minutes')::time,true
  );
end;
$push_register$;
reset role;
set role postgres;

select public.peer_evolution_run_reminders(
  (date_trunc('minute',now() at time zone 'Asia/Kolkata')::time+interval '2 minutes')::time
);

do $push_queue$
begin
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id='10000000-0000-4000-8000-000000000001'
        and slot_key='slot_3'
        and evaluator_user_id in ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004')
        and push_status='pending')<>2 then
    raise exception 'subscribed incomplete evaluators must be queued for Web Push';
  end if;
  if exists(
    select 1 from public.peer_evolution_in_app_notifications n
    join public.peer_evolution_reminder_deliveries d on d.id=n.delivery_id
    where d.team_id='10000000-0000-4000-8000-000000000001'
      and d.slot_key='slot_3'
      and d.evaluator_user_id in ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004')
  ) then raise exception 'successful push subscription must not also create an immediate in-app duplicate'; end if;
  if has_table_privilege('authenticated','peer_private.peer_evolution_push_subscriptions','SELECT')
     or has_table_privilege('service_role','peer_private.peer_evolution_push_subscriptions','SELECT')
     or has_schema_privilege('service_role','peer_private','USAGE') then
    raise exception 'authenticated role must not read private push subscription keys';
  end if;
end;
$push_queue$;

-- Force one endpoint into the exhausted-attempt branch so the in-app fallback is verified.
update public.peer_evolution_reminder_deliveries
set push_attempts=4
where team_id='10000000-0000-4000-8000-000000000001'
  and evaluator_user_id='20000000-0000-4000-8000-000000000003'
  and slot_key='slot_3';

set role service_role;
do $push_claim$
declare
  claimed jsonb;
  item jsonb;
begin
  claimed:=public.peer_evolution_claim_push_deliveries(20);
  if jsonb_array_length(claimed)<>2 then
    raise exception 'push worker must claim exactly the two due subscribed reminders: %',claimed;
  end if;
  for item in select value from jsonb_array_elements(claimed)
  loop
    if item->>'user_id'='20000000-0000-4000-8000-000000000003' then
      perform public.peer_evolution_record_push_result((item->>'delivery_id')::uuid,false,'simulated exhausted retry',false);
    elsif item->>'user_id'='20000000-0000-4000-8000-000000000004' then
      perform public.peer_evolution_record_push_result((item->>'delivery_id')::uuid,false,'simulated transient provider failure',false);
    else
      raise exception 'push queue returned a user outside the expected team roster';
    end if;
  end loop;
end;
$push_claim$;
reset role;
set role postgres;

do $push_retry_check$
begin
  if (select push_status from public.peer_evolution_reminder_deliveries
      where evaluator_user_id='20000000-0000-4000-8000-000000000003'
        and team_id='10000000-0000-4000-8000-000000000001' and slot_key='slot_3')<>'fallback' then
    raise exception 'exhausted push delivery must transition to in-app fallback';
  end if;
  if (select count(*) from public.peer_evolution_in_app_notifications n
      join public.peer_evolution_reminder_deliveries d on d.id=n.delivery_id
      where d.evaluator_user_id='20000000-0000-4000-8000-000000000003'
        and d.team_id='10000000-0000-4000-8000-000000000001' and d.slot_key='slot_3')<>1 then
    raise exception 'exhausted push delivery must create exactly one in-app fallback';
  end if;
  if (select push_status from public.peer_evolution_reminder_deliveries
      where evaluator_user_id='20000000-0000-4000-8000-000000000004'
        and team_id='10000000-0000-4000-8000-000000000001' and slot_key='slot_3')<>'retry' then
    raise exception 'transient push failure must be scheduled for retry';
  end if;
end;
$push_retry_check$;

update public.peer_evolution_reminder_deliveries
set push_next_attempt_at=now()
where evaluator_user_id='20000000-0000-4000-8000-000000000004'
  and team_id='10000000-0000-4000-8000-000000000001' and slot_key='slot_3';

set role service_role;
do $push_retry_success$
declare claimed jsonb;
begin
  claimed:=public.peer_evolution_claim_push_deliveries(20);
  if jsonb_array_length(claimed)<>1 then
    raise exception 'only the transiently failed reminder should be claimed for retry: %',claimed;
  end if;
  perform public.peer_evolution_record_push_result(
    ((claimed->0)->>'delivery_id')::uuid,true,null,false
  );
end;
$push_retry_success$;
reset role;
set role postgres;

do $push_final$
begin
  if (select push_status from public.peer_evolution_reminder_deliveries
      where evaluator_user_id='20000000-0000-4000-8000-000000000004'
        and team_id='10000000-0000-4000-8000-000000000001' and slot_key='slot_3')<>'sent' then
    raise exception 'successful retry must transition the delivery to sent';
  end if;
  if (select count(*) from public.peer_evolution_reminder_deliveries
      where team_id='10000000-0000-4000-8000-000000000001'
        and slot_key='slot_3'
        and evaluator_user_id in ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004'))<>2 then
    raise exception 'one unique delivery per evaluator and reminder slot must be preserved';
  end if;
end;
$push_final$;
-- If the transport/Vault scheduler is absent, pending Web Push reminders must
-- immediately fall back to one private in-app notification rather than remain stuck.
insert into public.peer_evolution_reminder_deliveries(
  day_id,team_id,evaluator_user_id,slot_key,scheduled_local_time,push_status
)
select d.id,d.team_id,'20000000-0000-4000-8000-000000000004','slot_1',time '12:00','pending'
from public.peer_evolution_days d
where d.team_id='10000000-0000-4000-8000-000000000001'
order by d.evaluation_date desc
limit 1
on conflict(day_id,evaluator_user_id,slot_key) do update set push_status='pending';

select public.peer_evolution_fallback_unconfigured_push('simulated_scheduler_not_configured');

do $push_unconfigured_fallback$
begin
  if (select push_status from public.peer_evolution_reminder_deliveries
      where team_id='10000000-0000-4000-8000-000000000001'
        and evaluator_user_id='20000000-0000-4000-8000-000000000004'
        and day_id=(select id from public.peer_evolution_days where team_id='10000000-0000-4000-8000-000000000001' order by evaluation_date desc limit 1)
        and slot_key='slot_1')<>'fallback' then
    raise exception 'unconfigured push scheduler must transition pending reminder to fallback';
  end if;
  if (select count(*) from public.peer_evolution_in_app_notifications n
      join public.peer_evolution_reminder_deliveries d on d.id=n.delivery_id
      where d.team_id='10000000-0000-4000-8000-000000000001'
        and d.evaluator_user_id='20000000-0000-4000-8000-000000000004'
        and d.day_id=(select id from public.peer_evolution_days where team_id='10000000-0000-4000-8000-000000000001' order by evaluation_date desc limit 1)
        and d.slot_key='slot_1')<>1 then
    raise exception 'unconfigured scheduler must create exactly one in-app fallback';
  end if;
end;
$push_unconfigured_fallback$;

set role postgres;
set role postgres;
select set_config('test.peer_igl_assignment',(
  select id::text from public.peer_evolution_assignments
  where team_id='10000000-0000-4000-8000-000000000001'
    and day_id=(select id from public.peer_evolution_days where team_id='10000000-0000-4000-8000-000000000001' and evaluation_date=(now() at time zone 'Asia/Kolkata')::date)
    and evaluator_user_id='20000000-0000-4000-8000-000000000002'
    and target_user_id='20000000-0000-4000-8000-000000000001'
),false);
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
do $igl_target_role_check$
begin
  if not public.peer_evolution_is_my_igl_target(current_setting('test.peer_igl_assignment')::uuid) then
    raise exception 'peer evaluator should see IGL criteria only for a confirmed Primary/Secondary IGL target';
  end if;
end;
$igl_target_role_check$;
do $igl_missing_required_check$
begin
  begin
    perform public.peer_evolution_save_submission(
      current_setting('test.peer_igl_assignment')::uuid,
      '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
      '{}'::jsonb,'','submitted'
    );
    raise exception 'IGL target submitted without all three IGL ratings';
  exception when sqlstate '22023' then null;
  end;
end;
$igl_missing_required_check$;
select public.peer_evolution_save_submission(current_setting('test.peer_igl_assignment')::uuid,'{}'::jsonb,'{}'::jsonb,'','draft');
select public.peer_evolution_save_igl_ratings(current_setting('test.peer_igl_assignment')::uuid,'{"call_quality":7,"tactical_direction":8,"accountability_review":7}'::jsonb);
select public.peer_evolution_save_submission(current_setting('test.peer_igl_assignment')::uuid,
  '{"communication":7,"coordination_trade_support":7,"decision_making":7,"positioning":7,"map_awareness_rotation":7,"role_execution":7,"adaptability_response":7,"team_discipline_review":7}'::jsonb,
  '{}'::jsonb,'','submitted');
reset role;
set role postgres;
do $igl_submission_check$
declare a public.peer_evolution_assignments;
begin
  select * into a from public.peer_evolution_assignments
  where team_id='10000000-0000-4000-8000-000000000001'
    and day_id=(select id from public.peer_evolution_days where team_id='10000000-0000-4000-8000-000000000001' and evaluation_date=(now() at time zone 'Asia/Kolkata')::date)
    and evaluator_user_id='20000000-0000-4000-8000-000000000002'
    and target_user_id='20000000-0000-4000-8000-000000000001';
  if (select igl_ratings->>'tactical_direction' from public.peer_evolution_submissions where assignment_id=a.id)<>'8' then
    raise exception 'peer IGL ratings were not stored separately from the core /80 ratings';
  end if;
end;
$igl_submission_check$;

SQL


-- Task 2: prove the database rejects snapshot tampering and submitted-record mutation.
set role postgres;
do $immutable_snapshot_checks$
declare
  v_day public.peer_evolution_days;
  v_assignment public.peer_evolution_assignments;
begin
  select * into v_day from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
    and evaluation_date=(now() at time zone 'Asia/Kolkata')::date;
  select * into v_assignment from public.peer_evolution_assignments
  where day_id=v_day.id
  order by created_at limit 1;
  if v_day.id is null or v_assignment.id is null then
    raise exception 'immutable snapshot test fixtures were not created';
  end if;

  begin
    update public.peer_evolution_days
    set roster_snapshot='[]'::jsonb
    where id=v_day.id;
    raise exception 'day roster/role/rubric snapshot update unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;

  begin
    delete from public.peer_evolution_days where id=v_day.id;
    raise exception 'day snapshot delete unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;

  begin
    update public.peer_evolution_assignments
    set target_user_id='20000000-0000-4000-8000-000000000003'
    where id=v_assignment.id;
    raise exception 'assignment snapshot update unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;

  begin
    delete from public.peer_evolution_assignments where id=v_assignment.id;
    raise exception 'assignment snapshot delete unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;

  begin
    delete from public.peer_evolution_igl_rubric_versions
    where id=(v_day.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid;
    raise exception 'historical IGL rubric version delete unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;
end;
$immutable_snapshot_checks$;


# Database-level immutable history acceptance.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $immutable_history_acceptance$
declare
  v_day_id uuid;
  v_assignment_id uuid;
  v_submission_id uuid;
  v_igl_version_id uuid;
  v_igl_rubric_id uuid;
  v_report_id uuid;
begin
  select id into v_day_id
  from public.peer_evolution_days
  where team_id='10000000-0000-4000-8000-000000000001'
    and evaluation_date=(now() at time zone 'Asia/Kolkata')::date;
  if v_day_id is null then raise exception 'expected current peer evaluation day fixture'; end if;

  begin
    update public.peer_evolution_days set roster_snapshot=roster_snapshot where id=v_day_id;
    raise exception 'day snapshot unexpectedly accepted UPDATE';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.peer_evolution_days where id=v_day_id;
    raise exception 'day snapshot unexpectedly accepted DELETE';
  exception when sqlstate '55000' then null;
  end;

  select id into v_assignment_id from public.peer_evolution_assignments
  where day_id=v_day_id order by id limit 1;
  begin
    update public.peer_evolution_assignments set evaluator_user_id=evaluator_user_id where id=v_assignment_id;
    raise exception 'assignment snapshot unexpectedly accepted UPDATE';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.peer_evolution_assignments where id=v_assignment_id;
    raise exception 'assignment snapshot unexpectedly accepted DELETE';
  exception when sqlstate '55000' then null;
  end;

  update public.team_player_role_assignments
  set igl_assignment='none'
  where team_id='10000000-0000-4000-8000-000000000001'
    and team_member_id='30000000-0000-4000-8000-000000000101';
  if not exists(
    select 1 from public.peer_evolution_days d
    cross join lateral jsonb_array_elements(d.roster_snapshot) p(value)
    where d.id=v_day_id
      and p.value->>'user_id'='20000000-0000-4000-8000-000000000001'
      and p.value->>'igl_assignment'='primary'
  ) then
    raise exception 'live role assignment edit changed the historical role snapshot';
  end if;

  select s.id into v_submission_id
  from public.peer_evolution_submissions s
  join public.peer_evolution_assignments a on a.id=s.assignment_id
  where a.day_id=v_day_id
    and a.evaluator_user_id='20000000-0000-4000-8000-000000000002'
    and a.target_user_id='20000000-0000-4000-8000-000000000001'
    and s.status='submitted';
  if v_submission_id is null then raise exception 'submitted IGL fixture missing'; end if;
  begin
    update public.peer_evolution_submissions set teammate_feedback='tampered' where id=v_submission_id;
    raise exception 'submitted evaluation unexpectedly accepted UPDATE';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.peer_evolution_submissions where id=v_submission_id;
    raise exception 'submitted evaluation unexpectedly accepted DELETE';
  exception when sqlstate '55000' then null;
  end;

  select (d.rubric_snapshot->'igl_rubric_snapshot'->>'rubric_version_id')::uuid
    into v_igl_version_id from public.peer_evolution_days d where d.id=v_day_id;
  select rubric_id into v_igl_rubric_id
    from public.peer_evolution_igl_rubric_versions where id=v_igl_version_id;
  begin
    delete from public.peer_evolution_igl_rubric_versions where id=v_igl_version_id;
    raise exception 'IGL rubric version unexpectedly accepted DELETE';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.peer_evolution_igl_rubrics where id=v_igl_rubric_id;
    raise exception 'IGL rubric identity unexpectedly accepted DELETE';
  exception when sqlstate '55000' then null;
  end;

  select id into v_report_id from public.peer_evolution_report_snapshots
  where day_id=v_day_id limit 1;
  if v_report_id is not null then
    begin
      delete from public.peer_evolution_report_snapshots where id=v_report_id;
      raise exception 'report snapshot unexpectedly accepted DELETE';
    exception when sqlstate '55000' then null;
    end;
  end if;

  if (select status from public.peer_evolution_submissions where id=v_submission_id)<>'submitted' then
    raise exception 'submitted evaluation state changed after blocked mutations';
  end if;
end;
$immutable_history_acceptance$;
SQL

echo "PASS peer Daily Evolution: historical day/role/rubric/report snapshots and submitted evaluations reject database mutation."
