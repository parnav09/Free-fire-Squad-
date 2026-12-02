-- Task 2: database-enforced immutability for peer Daily Evolution snapshots.
-- Apply after the Part 1 and versioned IGL rubric migrations.
-- This migration does not touch the legacy Daily Evolution workflow.

-- The core migration already blocks UPDATE on day snapshots and assignments.
-- Add the missing DELETE guards so historical roster/role/rubric snapshots cannot
-- be removed through a privileged application path.
drop trigger if exists peer_evolution_days_no_delete on public.peer_evolution_days;
create trigger peer_evolution_days_no_delete
before delete on public.peer_evolution_days
for each row execute function public.peer_evolution_guard_snapshot_update();

drop trigger if exists peer_evolution_assignments_no_delete on public.peer_evolution_assignments;
create trigger peer_evolution_assignments_no_delete
before delete on public.peer_evolution_assignments
for each row execute function public.peer_evolution_guard_snapshot_update();

drop trigger if exists peer_evolution_report_snapshots_no_delete on public.peer_evolution_report_snapshots;
create trigger peer_evolution_report_snapshots_no_delete
before delete on public.peer_evolution_report_snapshots
for each row execute function public.peer_evolution_guard_snapshot_update();

-- Submitted evaluations are final. Drafts remain editable and can be submitted
-- through the existing validated RPC, but submitted rows cannot be changed or
-- deleted (including their separately stored IGL overlay).
create or replace function public.peer_evolution_guard_submitted_submission()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if old.status='submitted' then
    raise exception 'peer_evolution_submitted_record_is_immutable'
      using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists peer_evolution_submitted_record_immutable on public.peer_evolution_submissions;
create trigger peer_evolution_submitted_record_immutable
before update or delete on public.peer_evolution_submissions
for each row execute function public.peer_evolution_guard_submitted_submission();

-- Rubric identity rows are immutable. Versions already have a draft-only
-- update guard and are protected against deletion below. Published criteria
-- already have a trigger preventing edits/deletes after publication.
create or replace function public.peer_evolution_igl_guard_rubric_identity()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  raise exception 'peer_evolution_igl_rubric_identity_is_immutable'
    using errcode='55000';
end;
$$;

drop trigger if exists peer_evolution_igl_rubric_identity_immutable on public.peer_evolution_igl_rubrics;
create trigger peer_evolution_igl_rubric_identity_immutable
before update or delete on public.peer_evolution_igl_rubrics
for each row execute function public.peer_evolution_igl_guard_rubric_identity();

create or replace function public.peer_evolution_igl_guard_rubric_delete()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  raise exception 'peer_evolution_igl_rubric_history_is_immutable'
    using errcode='55000';
end;
$$;

drop trigger if exists peer_evolution_igl_rubric_version_no_delete on public.peer_evolution_igl_rubric_versions;
create trigger peer_evolution_igl_rubric_version_no_delete
before delete on public.peer_evolution_igl_rubric_versions
for each row execute function public.peer_evolution_igl_guard_rubric_delete();

revoke all on function public.peer_evolution_guard_submitted_submission() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_guard_rubric_identity() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_guard_rubric_delete() from public,anon,authenticated;

comment on function public.peer_evolution_guard_submitted_submission() is
  'Prevents edits or deletion after a peer Daily Evolution submission is submitted; drafts remain editable.';
comment on function public.peer_evolution_igl_guard_rubric_identity() is
  'Prevents mutation of the IGL rubric identity referenced by immutable daily snapshots.';
comment on function public.peer_evolution_igl_guard_rubric_delete() is
  'Prevents deletion of historical IGL rubric versions referenced by immutable daily snapshots.';
