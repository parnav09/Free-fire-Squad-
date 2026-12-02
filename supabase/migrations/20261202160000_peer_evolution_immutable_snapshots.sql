-- Task 2: database-enforced immutability for peer Daily Evolution snapshots.
-- Safe to apply after the Part 1 and versioned IGL rubric migrations.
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

-- Submitted evaluations become immutable records. Drafts remain editable.
-- This includes core ratings, evidence, feedback, IGL ratings, assignment links,
-- status and timestamps; an evaluator must not be able to reopen or rewrite a
-- submitted evaluation by calling an RPC repeatedly.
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
  if tg_op='DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists peer_evolution_submitted_record_immutable on public.peer_evolution_submissions;
create trigger peer_evolution_submitted_record_immutable
before update or delete on public.peer_evolution_submissions
for each row execute function public.peer_evolution_guard_submitted_submission();

-- Rubric identity and historical versions are referenced by immutable snapshots.
-- Draft versions may still be edited through the existing guarded workflow, but
-- version rows and rubric identities themselves cannot be deleted once created.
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

drop trigger if exists peer_evolution_igl_rubric_identity_no_delete on public.peer_evolution_igl_rubrics;
create trigger peer_evolution_igl_rubric_identity_no_delete
before delete on public.peer_evolution_igl_rubrics
for each row execute function public.peer_evolution_igl_guard_rubric_delete();

drop trigger if exists peer_evolution_igl_rubric_version_no_delete on public.peer_evolution_igl_rubric_versions;
create trigger peer_evolution_igl_rubric_version_no_delete
before delete on public.peer_evolution_igl_rubric_versions
for each row execute function public.peer_evolution_igl_guard_rubric_delete();

revoke all on function public.peer_evolution_guard_submitted_submission() from public,anon,authenticated;
revoke all on function public.peer_evolution_igl_guard_rubric_delete() from public,anon,authenticated;

comment on function public.peer_evolution_guard_submitted_submission() is
  'Prevents edits or deletion after a peer Daily Evolution submission is submitted; drafts remain editable.';
comment on function public.peer_evolution_igl_guard_rubric_delete() is
  'Prevents deletion of IGL rubric identities and historical versions referenced by immutable daily snapshots.';
