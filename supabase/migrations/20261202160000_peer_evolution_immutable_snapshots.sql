-- Task 2: database-enforced immutability for peer Daily Evolution history.
-- Apply after the Part 1, reports/coaching and versioned IGL rubric migrations.
-- This migration is additive and does not modify legacy Daily Evolution data.

-- Day snapshots already reject UPDATE. Prevent direct deletion of days,
-- assignments and report snapshots as well.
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

-- Submitted evaluations are final. Drafts remain editable and can be
-- submitted through the existing validated RPC, but submitted rows cannot
-- subsequently be changed or deleted (including their IGL overlay).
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

-- Rubric identity and historical version rows must not be deleted after
-- creation because day snapshots and reports retain their identifiers.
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
