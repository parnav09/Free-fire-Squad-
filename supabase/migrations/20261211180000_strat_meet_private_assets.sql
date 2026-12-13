-- Private per-meeting tactical assets. Board objects retain only the scoped asset path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('strat-meet-assets','strat-meet-assets',false,4194304,array['image/png','image/jpeg','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists strat_meet_asset_insert on storage.objects;
create policy strat_meet_asset_insert on storage.objects
for insert to authenticated
with check(
 bucket_id='strat-meet-assets'
 and name ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'
 and split_part(name,'/',3)=auth.uid()::text
 and exists(
  select 1 from public.strat_meet_sessions s
  where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
   and s.status='active' and s.expires_at>now()
   and public.strat_meet_can_edit_board(s.id)
 )
);

drop policy if exists strat_meet_asset_select on storage.objects;
create policy strat_meet_asset_select on storage.objects
for select to authenticated
using(
 bucket_id='strat-meet-assets'
 and name ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'
 and exists(
  select 1 from public.strat_meet_sessions s
  where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
   and s.status='active' and s.expires_at>now()
   and (exists(select 1 from public.teams t where t.id=s.team_id and t.owner_id=auth.uid()) or exists(
    select 1 from public.team_members tm where tm.team_id=s.team_id and tm.user_id=auth.uid() and tm.status='active'
   ))
 )
);

drop policy if exists strat_meet_asset_delete on storage.objects;
create policy strat_meet_asset_delete on storage.objects
for delete to authenticated
using(
 bucket_id='strat-meet-assets'
 and name ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'
 and split_part(name,'/',3)=auth.uid()::text
 and exists(
  select 1 from public.strat_meet_sessions s
  where s.id=case when name ~* '^strat-meet/[0-9a-f-]{36}/' then split_part(name,'/',2)::uuid else null end
   and public.strat_meet_can_edit_board(s.id)
 )
);
