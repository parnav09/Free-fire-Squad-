#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:=127.0.0.1}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGPASSWORD:=postgres}"
: "${PGDATABASE:=postgres}"
export PGPASSWORD
psql -v ON_ERROR_STOP=1 <<'SQL'
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create schema realtime;
create or replace function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')
$$;
create table realtime.messages(id bigserial primary key, extension text not null);
alter table realtime.messages enable row level security;
create table public.teams(id uuid primary key, owner_id uuid not null references auth.users(id));
create table public.team_members(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_role text not null default 'player',
  status text not null default 'pending',
  unique(team_id,user_id)
);
create or replace function public.is_team_member(t uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.team_members where team_id=t and user_id=auth.uid() and status='active')
$$;
create or replace function public.is_team_owner(t uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.team_members where team_id=t and user_id=auth.uid() and status='active' and membership_role='owner')
$$;
insert into auth.users values
 ('00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-000000000003');
insert into public.teams values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001');
insert into public.team_members(team_id,user_id,membership_role,status) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','owner','active'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','player','pending');
grant usage on schema public,auth,realtime to authenticated;
grant execute on function auth.uid(),realtime.topic(),public.is_team_member(uuid),public.is_team_owner(uuid) to authenticated;
grant select,insert,update,delete on realtime.messages to authenticated;
SQL

psql -v ON_ERROR_STOP=1 -f supabase/migrations/20270102090000_strat_room_authorization.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.strat_room_rooms(id,team_id,map_id,owner_user_id,status,ended_at)
values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','bermuda','00000000-0000-0000-0000-000000000001','active'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','purgatory','00000000-0000-0000-0000-000000000001','ended',now());

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select set_config('realtime.topic','strat-room:20000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
 if (select count(*) from public.strat_room_rooms) <> 1 then raise exception 'active member room visibility failed'; end if;
 if not public.strat_room_upsert_object('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','pen','{"points":[[1,2]]}','{}',1,false) then raise exception 'member object insert failed'; end if;
 if public.strat_room_upsert_object('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','pen','{"points":[[1,2]]}','{}',1,false) then raise exception 'equal version should not overwrite'; end if;
end $$;
insert into realtime.messages(extension) values ('broadcast');
select set_config('realtime.topic','strat-room:20000000-0000-0000-0000-000000000002',false);
do $ begin
 if (select count(*) from public.strat_room_rooms where id='20000000-0000-0000-0000-000000000002') <> 0 then raise exception 'ended room must not be visible'; end if;
 begin
  insert into realtime.messages(extension) values ('broadcast');
  raise exception 'ended room realtime insert unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $;
select set_config('realtime.topic','strat-room:20000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
 if (select count(*) from public.strat_room_rooms) <> 0 then raise exception 'pending member must not see room'; end if;
 begin
  perform public.strat_room_upsert_object('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','pen','{}','{}',1,false);
  raise exception 'pending member RPC unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
 begin
  insert into realtime.messages(extension) values ('broadcast');
  raise exception 'pending member realtime insert unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
 if (select count(*) from public.strat_room_rooms) <> 0 then raise exception 'non-member must not see room'; end if;
 begin
  insert into realtime.messages(extension) values ('presence');
  raise exception 'non-member realtime insert unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
SQL
