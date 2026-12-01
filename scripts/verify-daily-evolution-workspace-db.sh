#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create extension if not exists pgcrypto;
create schema if not exists auth;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.teams(id uuid primary key,timezone text not null default 'Asia/Kolkata');
create table public.team_members(
 id uuid primary key default gen_random_uuid(),team_id uuid not null references public.teams(id) on delete cascade,
 user_id uuid not null references auth.users(id),player_number smallint,assigned_role text,
 membership_role text not null default 'member',status text not null default 'active',display_name text
);
create table public.team_settings(id uuid primary key default gen_random_uuid(),team_id uuid not null references public.teams(id) on delete cascade,setting_key text not null,setting_value jsonb not null,updated_at timestamptz,unique(team_id,setting_key));
insert into public.teams(id) values('10000000-0000-4000-8000-000000000001');
insert into auth.users(id) values
 ('20000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002'),
 ('20000000-0000-4000-8000-000000000003'),
 ('20000000-0000-4000-8000-000000000004');
insert into public.team_members(id,team_id,user_id,player_number,assigned_role,membership_role,status,display_name) values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',1,'Primary Rusher','owner','active','Owner'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',2,'Sniper','member','active','IGL'),
 ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003',3,'Secondary Rusher','coach','active','Coach'),
 ('30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004',4,'Third Rusher','member','active','Player');
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201090000_standalone_rubric_role_weight_editor.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201110000_guided_rubric_studio_dimensions.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201120000_role_intelligence_igl_overlay.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
select public.save_team_player_role_assignment(
 '30000000-0000-4000-8000-000000000002','sniper','primary','{"source":"daily-evolution-db-test"}'::jsonb
);
insert into public.rubric_editor_rubrics(team_id,rubric_key,created_by)
values('10000000-0000-4000-8000-000000000001','team_performance',auth.uid());
insert into public.rubric_editor_versions(rubric_id,team_id,version_number,title,description,lifecycle_status,created_by)
select id,team_id,1,'CI Daily Evolution Rubric','Disposable integration fixture','draft',auth.uid()
from public.rubric_editor_rubrics where team_id='10000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_criteria(
 rubric_version_id,team_id,dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order,created_by
)
select v.id,v.team_id,d.dimension_key,d.definition_version,'Verified criteria for '||d.label,
 (select jsonb_object_agg(n::text,'Anchor '||n) from generate_series(0,10) n),
 '{}'::jsonb,d.sort_order,auth.uid()
from public.rubric_editor_versions v cross join public.rubric_editor_dimensions d
where v.team_id='10000000-0000-4000-8000-000000000001';
update public.rubric_editor_versions set lifecycle_status='active',effective_from=now()
where team_id='10000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_role_weight_sets(team_id,rubric_version_id,role_key,version_number,lifecycle_status,created_by)
select team_id,id,'sniper_igl',1,'draft',auth.uid()
from public.rubric_editor_versions where team_id='10000000-0000-4000-8000-000000000001';
insert into public.rubric_editor_role_weights(weight_set_id,team_id,dimension_key,dimension_definition_version,weight_basis_points,created_by)
select s.id,s.team_id,d.dimension_key,d.definition_version,
 (array[1700,1400,1600,1100,1700,900,700,900])[d.sort_order],auth.uid()
from public.rubric_editor_role_weight_sets s cross join public.rubric_editor_dimensions d
where s.team_id='10000000-0000-4000-8000-000000000001';
update public.rubric_editor_role_weight_sets set lifecycle_status='active',effective_from=now()
where team_id='10000000-0000-4000-8000-000000000001';
reset role;
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201150000_daily_evolution_workspace.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201150000_daily_evolution_workspace.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201170000_rubric_weight_set_delete_guards.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201170000_rubric_weight_set_delete_guards.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
select public.save_daily_evolution_evaluation(
 '10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',(now() at time zone 'Asia/Kolkata')::date,
 '[{"dimension_key":"communication","rating":8,"evidence_notes":"Clear calls"},{"dimension_key":"coordination_trade_support","rating":7,"evidence_notes":"Good spacing"},{"dimension_key":"decision_making","rating":8,"evidence_notes":"Timely reset"},{"dimension_key":"positioning","rating":6,"evidence_notes":"Held cover"},{"dimension_key":"map_awareness_rotation","rating":7,"evidence_notes":"Called zone"},{"dimension_key":"role_execution","rating":8,"evidence_notes":"Kept sniper role"},{"dimension_key":"adaptability_response","rating":7,"evidence_notes":"Adjusted plan"},{"dimension_key":"team_discipline_review","rating":8,"evidence_notes":"Accepted review"}]'::jsonb,
 '{"call_quality":8,"tactical_direction":7,"accountability":9}'::jsonb,
 '{"strengths":"Clear calls","improvement":"Earlier rotations","next_action":"Review rotations"}'::jsonb,
 'completed'
);
do $$ declare e public.daily_evolution_evaluations; begin
 select * into e from public.daily_evolution_evaluations where player_user_id='20000000-0000-4000-8000-000000000002';
 if e.status<>'completed' or e.completion_percent<>100 then raise exception 'completed status or coverage incorrect'; end if;
 if e.score_weighted is null or e.score_average is null then raise exception 'both score methods must be stored'; end if;
 if e.igl_score<>8 then raise exception 'IGL overlay score mismatch'; end if;
 if e.role_snapshot->>'igl_assignment'<>'primary' then raise exception 'historical IGL assignment snapshot missing'; end if;
 if jsonb_array_length(e.rubric_snapshot->'criteria')<>8 then raise exception 'eight-dimension rubric snapshot missing'; end if;
end $$;
do $$ begin
 begin
  update public.daily_evolution_evaluations set summary_notes='{}'::jsonb where player_user_id='20000000-0000-4000-8000-000000000002';
  raise exception 'completed evaluation update unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
select public.review_daily_evolution_evaluation((select id from public.daily_evolution_evaluations limit 1),'reviewed','IGL review');
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
select public.review_daily_evolution_evaluation((select id from public.daily_evolution_evaluations limit 1),'needs_follow_up','Coach follow-up');
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
select public.review_daily_evolution_evaluation((select id from public.daily_evolution_evaluations limit 1),'reviewed','Owner review');
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',false);
do $$ begin
 begin
  perform public.review_daily_evolution_evaluation((select id from public.daily_evolution_evaluations limit 1),'reviewed','Should be denied');
  raise exception 'ordinary player unexpectedly reviewed an evaluation';
 exception when insufficient_privilege or no_data_found then null;
 end;
end $$;
reset role;
do $$ declare blocked boolean:=false; begin
 begin
  update public.daily_evolution_evaluations set summary_notes='{"trigger_probe":true}'::jsonb
  where player_user_id='20000000-0000-4000-8000-000000000002';
 exception when sqlstate 'P0001' then
  if sqlerrm='completed_daily_evolution_is_immutable' then blocked:=true; else raise; end if;
 end;
 if not blocked then raise exception 'completed evaluation trigger did not reject privileged update'; end if;
end $$;
do $$ begin
 if (select count(*) from public.daily_evolution_reviews)<>3 then raise exception 'authorized review history count mismatch'; end if;
 if has_table_privilege('authenticated','public.daily_evolution_reviews','UPDATE')
    or has_table_privilege('authenticated','public.daily_evolution_reviews','DELETE') then
   raise exception 'review ledger must not grant direct mutation';
 end if;
end $$;
do $$ declare
 e public.daily_evolution_evaluations;
 v_draft_set_id uuid;
 v_child_count integer;
 v_fk_count integer;
begin
 select * into e from public.daily_evolution_evaluations
 where player_user_id='20000000-0000-4000-8000-000000000002';
 if not found then raise exception 'completed evaluation history unexpectedly missing'; end if;
 if jsonb_array_length(e.rubric_snapshot->'criteria')<>8 then
  raise exception 'historical rubric snapshot changed';
 end if;

 -- Published/non-draft role weights cannot be edited.
 begin
  update public.rubric_editor_role_weights
     set weight_basis_points=weight_basis_points
   where weight_set_id=e.weight_set_id;
  raise exception 'editing weights of a non-draft set unexpectedly succeeded';
 exception when sqlstate 'P0001' then
  if sqlerrm<>'Role weights can only change while the parent set is draft.' then raise; end if;
 end;

 -- Published/non-draft parent sets cannot be deleted.
 begin
  delete from public.rubric_editor_role_weight_sets where id=e.weight_set_id;
  raise exception 'deleting a non-draft weight set unexpectedly succeeded';
 exception when sqlstate 'P0001' then
  if sqlerrm<>'Only draft role-weight sets can be deleted.' then raise; end if;
 end;

 -- A draft parent deletion must cascade to its child weights.
 insert into public.rubric_editor_role_weight_sets(
   team_id,rubric_version_id,role_key,version_number,lifecycle_status,created_by
 ) values (
   e.team_id,e.rubric_version_id,'other',999,'draft',e.created_by
 ) returning id into v_draft_set_id;

 insert into public.rubric_editor_role_weights(
   weight_set_id,team_id,dimension_key,dimension_definition_version,weight_basis_points,created_by
 )
 select v_draft_set_id,e.team_id,d.dimension_key,d.definition_version,1000,e.created_by
 from public.rubric_editor_dimensions d
 order by d.sort_order
 limit 1;

 delete from public.rubric_editor_role_weight_sets where id=v_draft_set_id;
 select count(*) into v_child_count
 from public.rubric_editor_role_weights where weight_set_id=v_draft_set_id;
 if v_child_count<>0 then raise exception 'draft weight-set deletion did not cascade to role weights'; end if;

 -- Evaluation snapshot identifiers intentionally have no cascading FK.
 select count(*) into v_fk_count
 from pg_constraint c
 join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
 where c.contype='f'
   and c.conrelid='public.daily_evolution_evaluations'::regclass
   and a.attname in ('rubric_version_id','weight_set_id');
 if v_fk_count<>0 then raise exception 'historical evaluation snapshot identifiers must not have foreign keys'; end if;

 -- The completed evaluation and its immutable snapshots remain intact.
 select * into e from public.daily_evolution_evaluations
 where player_user_id='20000000-0000-4000-8000-000000000002';
 if not found or e.status<>'completed' then raise exception 'completed evaluation was not preserved'; end if;
 if jsonb_array_length(e.rubric_snapshot->'criteria')<>8 then
  raise exception 'historical rubric snapshot changed after draft weight-set deletion';
 end if;
end $$;
SQL

echo "PASS Daily Evolution: migration replay, eight-dimension snapshots, dual scoring, IGL overlay, immutable completion, owner/coach/IGL review authorization."
