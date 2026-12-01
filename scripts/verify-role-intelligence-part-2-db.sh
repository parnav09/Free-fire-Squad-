#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create extension if not exists pgcrypto;
create schema if not exists auth;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.teams(id uuid primary key);
create table public.team_members(
 id uuid primary key default gen_random_uuid(),team_id uuid not null references public.teams(id) on delete cascade,
 user_id uuid not null references auth.users(id),player_number smallint,assigned_role text,membership_role text not null default 'member',
 status text not null default 'active',display_name text
);
create table public.team_settings(id uuid primary key default gen_random_uuid(),team_id uuid not null references public.teams(id) on delete cascade,setting_key text not null,setting_value jsonb not null,updated_at timestamptz,unique(team_id,setting_key));
insert into public.teams(id) values('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into auth.users(id) values('20000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002'),('20000000-0000-0000-0000-000000000003'),('20000000-0000-0000-0000-000000000004');
insert into public.team_members(id,team_id,user_id,assigned_role,membership_role,status,display_name) values
('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Primary Rusher','owner','active','Entry'),
('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','Sniper','member','active','Scope'),
('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','Sniper + IGL','member','active','Legacy IGL');
insert into public.team_settings(team_id,setting_key,setting_value) values('10000000-0000-0000-0000-000000000001','igl_user_id',to_jsonb('20000000-0000-0000-0000-000000000002'::text));
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261201120000_role_intelligence_igl_overlay.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from public.team_player_role_assignments)<>3 then raise exception 'legacy role backfill row count mismatch'; end if;
 if not exists(select 1 from public.team_player_role_assignments where team_member_id='30000000-0000-0000-0000-000000000001' and base_role_key='primary_rusher' and igl_assignment='none') then raise exception 'primary role mapping failed'; end if;
 if not exists(select 1 from public.team_player_role_assignments where team_member_id='30000000-0000-0000-0000-000000000002' and base_role_key='sniper' and igl_assignment='primary') then raise exception 'team_settings IGL overlay backfill failed'; end if;
 if not exists(select 1 from public.team_player_role_assignments where team_member_id='30000000-0000-0000-0000-000000000003' and base_role_key='sniper' and igl_assignment='primary') then raise exception 'legacy Sniper + IGL label backfill failed'; end if;
 if not exists(select 1 from pg_proc where proname='save_team_player_role_assignment') then raise exception 'assignment RPC missing'; end if;
 if not exists(select 1 from pg_indexes where indexname='team_role_one_primary_igl_per_team') then raise exception 'primary IGL uniqueness index missing'; end if;
end $$;
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
insert into public.team_members(team_id,user_id,assigned_role,membership_role,status,display_name)
values('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000004','Sniper + IGL','owner','active','New legacy IGL');
do $body$ begin
 if not exists(select 1 from public.team_player_role_assignments a join public.team_members m on m.id=a.team_member_id where m.user_id='20000000-0000-0000-0000-000000000004' and a.base_role_key='sniper' and a.igl_assignment='primary') then raise exception 'new legacy Sniper + IGL trigger mapping failed'; end if;
end $body$;
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $body$ declare n integer; begin
 perform set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
 perform public.save_team_player_role_assignment(
  '30000000-0000-0000-0000-000000000001','secondary_rusher','primary','{"test":"owner-authorized"}'::jsonb
 );
 if not exists(select 1 from public.team_player_role_assignments where team_member_id='30000000-0000-0000-0000-000000000001' and base_role_key='secondary_rusher' and igl_assignment='primary') then
  raise exception 'owner RPC assignment did not persist';
 end if;
 if not exists(select 1 from public.team_settings where setting_key='igl_user_id' and setting_value=to_jsonb('20000000-0000-0000-0000-000000000001'::text)) then
  raise exception 'primary IGL compatibility setting did not sync';
 end if;
 perform public.save_team_player_role_assignment(
  '30000000-0000-0000-0000-000000000002','sniper','primary','{"test":"primary-transfer"}'::jsonb
 );
 select count(*) into n from public.team_player_role_assignments where team_id='10000000-0000-0000-0000-000000000001' and igl_assignment='primary';
 if n<>1 then raise exception 'primary IGL uniqueness was not preserved by RPC'; end if;
 if not exists(select 1 from public.team_player_role_assignments where team_member_id='30000000-0000-0000-0000-000000000001' and igl_assignment='none') then
  raise exception 'previous primary IGL was not demoted';
 end if;
 perform set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
 begin
  perform public.save_team_player_role_assignment(
   '30000000-0000-0000-0000-000000000001','primary_rusher','none','{}'::jsonb
  );
  raise exception 'member unexpectedly changed role assignment';
 exception when insufficient_privilege then null;
 end;
end $body$;
SQL
echo "PASS Role Intelligence Part 2 RPC authorization, primary IGL transfer and compatibility sync"
echo "PASS Role Intelligence Part 2 migration replay and legacy backfill"
