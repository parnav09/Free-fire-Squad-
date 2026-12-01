create table if not exists public.team_role_catalog(role_key text primary key,role_name text not null,responsibilities text[] not null default '{}',strengths text[] not null default '{}',tradeoffs text[] not null default '{}',active boolean not null default true,sort_order smallint not null);
insert into public.team_role_catalog(role_key,role_name,responsibilities,strengths,tradeoffs,sort_order) values
('primary_rusher','Primary Rusher',array['Initiates entry','Creates first contact','Calls entry status'],array['Decisive execution','Controlled aggression'],array['Overcommitment','Poor trade timing'],1),
('secondary_rusher','Secondary Rusher',array['Trades primary entry','Maintains spacing','Supports first engagement'],array['Coordination','Trade timing'],array['Late follow-up','Duplicated entry'],2),
('third_rusher_flanker','Third Rusher / Flanker',array['Creates alternate angle','Tracks flank timing','Maintains squad connection'],array['Map awareness','Timing'],array['Splitting squad','Flanking without info'],3),
('sniper','Sniper',array['Long-range pressure','Provides information','Maintains sightlines'],array['Patience','Information quality'],array['Over-focusing damage','Losing team connection'],4),
('substitute_flex','Substitute / Flex',array['Fills roster need','Adapts to role brief'],array['Adaptability','Role learning'],array['Unclear assignment','Frequent role switching'],5),
('other','Other',array['Follows team-defined brief','Owns specialist responsibilities'],array['Specialist contribution'],array['Vague expectations'],6)
on conflict(role_key) do update set role_name=excluded.role_name,responsibilities=excluded.responsibilities,strengths=excluded.strengths,tradeoffs=excluded.tradeoffs,active=true,sort_order=excluded.sort_order;
create table if not exists public.team_player_role_assignments(
 id uuid primary key default gen_random_uuid(),team_id uuid not null references public.teams(id) on delete cascade,
 team_member_id uuid not null references public.team_members(id) on delete cascade,
 base_role_key text not null references public.team_role_catalog(role_key),
 igl_assignment text not null default 'none' check(igl_assignment in ('none','primary','secondary')),
 recommendation_snapshot jsonb not null default '{}'::jsonb,
 assignment_source text not null default 'manual' check(assignment_source in ('manual','recommendation','legacy_backfill')),
 confirmed_by uuid references auth.users(id) on delete set null,confirmed_at timestamptz,
 updated_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(team_member_id),unique(team_id,id)
);
create unique index if not exists team_role_one_primary_igl_per_team on public.team_player_role_assignments(team_id) where igl_assignment='primary';
create index if not exists team_role_assignments_team_idx on public.team_player_role_assignments(team_id);
alter table public.team_role_catalog enable row level security;
alter table public.team_player_role_assignments enable row level security;
drop policy if exists team_role_catalog_read on public.team_role_catalog;
create policy team_role_catalog_read on public.team_role_catalog for select to authenticated using(active);
drop policy if exists team_player_role_assignments_read on public.team_player_role_assignments;
create policy team_player_role_assignments_read on public.team_player_role_assignments for select to authenticated using(exists(select 1 from public.team_members tm where tm.team_id=team_player_role_assignments.team_id and tm.user_id=auth.uid() and tm.status='active'));
revoke all on public.team_role_catalog,public.team_player_role_assignments from anon,authenticated;
grant select on public.team_role_catalog,public.team_player_role_assignments to authenticated;
insert into public.team_player_role_assignments(team_id,team_member_id,base_role_key,igl_assignment,assignment_source)
select tm.team_id,tm.id,case lower(coalesce(tm.assigned_role,'')) when 'primary rusher' then 'primary_rusher' when 'secondary rusher' then 'secondary_rusher' when 'third rusher' then 'third_rusher_flanker' when 'third rusher / flanker' then 'third_rusher_flanker' when 'sniper' then 'sniper' when 'sniper + igl' then 'sniper' when 'substitute' then 'substitute_flex' when 'substitute / flex' then 'substitute_flex' else 'other' end,
'none','legacy_backfill'
from public.team_members tm where tm.status='active' on conflict(team_member_id) do nothing;
with candidates as(
 select tm.id,tm.team_id,0 as priority from public.team_settings s join public.team_members tm on tm.team_id=s.team_id and tm.user_id::text=nullif(trim(s.setting_value #>> '{}'),'') where s.setting_key='igl_user_id' and tm.status='active'
 union all
 select tm.id,tm.team_id,1 as priority from public.team_members tm where tm.status='active' and lower(trim(coalesce(tm.assigned_role,'')))='sniper + igl'
),target as(select distinct on(team_id) id,team_id from candidates order by team_id,priority)
update public.team_player_role_assignments a set igl_assignment='primary',assignment_source='legacy_backfill' from target t where a.team_member_id=t.id and not exists(select 1 from public.team_player_role_assignments x where x.team_id=t.team_id and x.igl_assignment='primary');
create or replace function public.sync_legacy_team_member_role_assignment() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;
begin
 k:=case lower(coalesce(new.assigned_role,'')) when 'primary rusher' then 'primary_rusher' when 'secondary rusher' then 'secondary_rusher' when 'third rusher' then 'third_rusher_flanker' when 'third rusher / flanker' then 'third_rusher_flanker' when 'sniper' then 'sniper' when 'sniper + igl' then 'sniper' when 'substitute' then 'substitute_flex' when 'substitute / flex' then 'substitute_flex' else 'other' end;
 insert into public.team_player_role_assignments(team_id,team_member_id,base_role_key,igl_assignment,assignment_source) values(new.team_id,new.id,k,case when lower(trim(coalesce(new.assigned_role,'')))='sniper + igl' and not exists(select 1 from public.team_player_role_assignments x where x.team_id=new.team_id and x.igl_assignment='primary') then 'primary' else 'none' end,'legacy_backfill')
 on conflict(team_member_id) do update set base_role_key=excluded.base_role_key,igl_assignment=case when lower(trim(coalesce(new.assigned_role,'')))='sniper + igl' and not exists(select 1 from public.team_player_role_assignments x where x.team_id=new.team_id and x.igl_assignment='primary' and x.team_member_id<>new.id) then 'primary' else team_player_role_assignments.igl_assignment end,updated_at=now();
 return new;
end $$;
revoke all on function public.sync_legacy_team_member_role_assignment() from public,anon,authenticated;
drop trigger if exists team_member_role_assignment_compat on public.team_members;
create trigger team_member_role_assignment_compat after insert or update of assigned_role,team_id,status on public.team_members for each row when(new.status='active') execute function public.sync_legacy_team_member_role_assignment();
create or replace function public.save_team_player_role_assignment(p_team_member_id uuid,p_base_role_key text,p_igl_assignment text,p_recommendation_snapshot jsonb default '{}'::jsonb)
returns public.team_player_role_assignments language plpgsql security definer set search_path='' as $$
declare m public.team_members;a public.team_player_role_assignments;label text;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000';end if;
 if p_igl_assignment not in ('none','primary','secondary') or p_recommendation_snapshot is null then raise exception 'role_assignment_arguments_invalid' using errcode='22023';end if;
 select * into m from public.team_members where id=p_team_member_id and status='active' for update;
 if not found then raise exception 'active_team_member_not_found' using errcode='P0002';end if;
 if not exists(select 1 from public.team_members x where x.team_id=m.team_id and x.user_id=auth.uid() and x.status='active' and x.membership_role in ('owner','coach')) then raise exception 'active_owner_or_coach_required' using errcode='42501';end if;
 if not exists(select 1 from public.team_role_catalog where role_key=p_base_role_key and active) then raise exception 'base_role_key_invalid' using errcode='22023';end if;
 if p_igl_assignment='primary' then update public.team_player_role_assignments set igl_assignment='none',updated_at=now() where team_id=m.team_id and igl_assignment='primary' and team_member_id<>m.id;end if;
 insert into public.team_player_role_assignments(team_id,team_member_id,base_role_key,igl_assignment,recommendation_snapshot,assignment_source,confirmed_by,confirmed_at,updated_by,updated_at)
 values(m.team_id,m.id,p_base_role_key,p_igl_assignment,p_recommendation_snapshot,'recommendation',auth.uid(),now(),auth.uid(),now())
 on conflict(team_member_id) do update set base_role_key=excluded.base_role_key,igl_assignment=excluded.igl_assignment,recommendation_snapshot=excluded.recommendation_snapshot,assignment_source='recommendation',confirmed_by=auth.uid(),confirmed_at=now(),updated_by=auth.uid(),updated_at=now() returning * into a;
 select role_name into label from public.team_role_catalog where role_key=p_base_role_key;
 update public.team_members set assigned_role=label where id=m.id;
 if p_igl_assignment='primary' then
  insert into public.team_settings(team_id,setting_key,setting_value,updated_at) values(m.team_id,'igl_user_id',to_jsonb(m.user_id::text),now()) on conflict(team_id,setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 elsif exists(select 1 from public.team_settings where team_id=m.team_id and setting_key='igl_user_id' and setting_value=to_jsonb(m.user_id::text)) then
  update public.team_settings set setting_value='""'::jsonb,updated_at=now() where team_id=m.team_id and setting_key='igl_user_id';
 end if;
 return a;
end $$;
revoke all on function public.save_team_player_role_assignment(uuid,text,text,jsonb) from public,anon;
grant execute on function public.save_team_player_role_assignment(uuid,text,text,jsonb) to authenticated;
