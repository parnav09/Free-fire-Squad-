-- Durable, resumable tactical export artifacts for live Strat Meet sessions.
create table if not exists public.strat_meet_export_jobs (
  id uuid primary key,
  session_id uuid references public.strat_meet_sessions(id) on delete cascade,
  team_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  map_id text not null,
  format text not null check (format in ('pdf','png-pages','complete-image')),
  layout text not null check (layout in ('smart','overview','current')),
  status text not null default 'queued' check (status in ('queued','processing','complete','failed','cancelled')),
  progress integer not null default 0 check (progress between 0 and 100),
  stage text not null default 'Queued',
  snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(snapshot)='object' and pg_column_size(snapshot)<=10485760),
  file_name text not null,
  content_type text,
  artifact_path text,
  artifact_size bigint check (artifact_size is null or artifact_size>=0),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null default now()+interval '30 days'
);
create index if not exists strat_meet_export_jobs_session_created_idx
  on public.strat_meet_export_jobs(session_id,created_at desc);
create index if not exists strat_meet_export_jobs_actor_created_idx
  on public.strat_meet_export_jobs(actor_id,created_at desc);

alter table public.strat_meet_export_jobs enable row level security;
drop policy if exists strat_meet_export_jobs_select_editor on public.strat_meet_export_jobs;
create policy strat_meet_export_jobs_select_editor on public.strat_meet_export_jobs
  for select to authenticated using (actor_id=auth.uid());
drop policy if exists strat_meet_export_jobs_insert_editor on public.strat_meet_export_jobs;
create policy strat_meet_export_jobs_insert_editor on public.strat_meet_export_jobs
  for insert to authenticated with check (
    actor_id=auth.uid() and (session_id is null or public.strat_meet_can_edit_board(session_id))
    and status='queued' and progress=0 and artifact_path is null
  );
drop policy if exists strat_meet_export_jobs_update_editor on public.strat_meet_export_jobs;
create policy strat_meet_export_jobs_update_editor on public.strat_meet_export_jobs
  for update to authenticated using (actor_id=auth.uid())
  with check (actor_id=auth.uid());
drop policy if exists strat_meet_export_jobs_delete_own on public.strat_meet_export_jobs;
create policy strat_meet_export_jobs_delete_own on public.strat_meet_export_jobs
  for delete to authenticated using (actor_id=auth.uid());

revoke all on public.strat_meet_export_jobs from anon;
grant select,insert,update on public.strat_meet_export_jobs to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('strat-meet-exports','strat-meet-exports',false,104857600,
  array['application/pdf','application/zip','image/png'])
on conflict(id) do update set public=false,file_size_limit=104857600,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists strat_meet_export_artifacts_insert_own on storage.objects;
create policy strat_meet_export_artifacts_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id='strat-meet-exports' and (storage.foldername(name))[1]=auth.uid()::text
  );
drop policy if exists strat_meet_export_artifacts_select_own on storage.objects;
create policy strat_meet_export_artifacts_select_own on storage.objects
  for select to authenticated using (
    bucket_id='strat-meet-exports' and (storage.foldername(name))[1]=auth.uid()::text
  );
drop policy if exists strat_meet_export_artifacts_delete_own on storage.objects;
create policy strat_meet_export_artifacts_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id='strat-meet-exports' and (storage.foldername(name))[1]=auth.uid()::text
  );
