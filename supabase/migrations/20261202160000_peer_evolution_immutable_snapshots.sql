-- Database-level immutability for peer Daily Evolution history.
-- Apply after 20261202150000_peer_evolution_igl_rubric.sql.
-- Day/role/rubric snapshots are frozen. They contain the complete roster/role assignment, core rubric,
-- role weights and the versioned IGL rubric overlay.

create or replace function public.peer_evolution_guard_historical_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'peer_evolution_historical_snapshot_cannot_be_deleted'
    using errcode = '55000';
end;
$$;

-- UPDATE is already rejected by the Part 1 day/assignment triggers.
-- These DELETE guards close the remaining direct database mutation path.
drop trigger if exists peer_evolution_days_no_delete on public.peer_evolution_days;
create trigger peer_evolution_days_no_delete
before delete on public.peer_evolution_days
for each row execute function public.peer_evolution_guard_historical_delete();

drop trigger if exists peer_evolution_assignments_no_delete on public.peer_evolution_assignments;
create trigger peer_evolution_assignments_no_delete
before delete on public.peer_evolution_assignments
for each row execute function public.peer_evolution_guard_historical_delete();

-- Submitted evaluations cannot be changed through direct SQL writes.
-- The validated, evaluator-owned save RPC may correct a same-day submission;
-- report snapshots preserve the resulting historical versions.
create or replace function public.peer_evolution_guard_submitted_immutability()
returns trigger
language plpgsql
set search_path = ''
as $submitted_guard$
begin
  if old.status = 'submitted' then
    if tg_op = 'DELETE'
       or current_setting('peer_evolution.validated_submission_write', true) is distinct from 'on' then
      raise exception 'peer_evolution_submitted_record_requires_validated_save'
        using errcode = '55000';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$submitted_guard$;

drop trigger if exists peer_evolution_submissions_final_immutable on public.peer_evolution_submissions;
create trigger peer_evolution_submissions_final_immutable
before update or delete on public.peer_evolution_submissions
for each row execute function public.peer_evolution_guard_submitted_immutability();

-- Report snapshots are derived historical outputs and must not be rewritten
-- or removed independently of their source evaluation day.
drop trigger if exists peer_evolution_report_snapshots_no_delete on public.peer_evolution_report_snapshots;
create trigger peer_evolution_report_snapshots_no_delete
before delete on public.peer_evolution_report_snapshots
for each row execute function public.peer_evolution_guard_historical_delete();

revoke all on function public.peer_evolution_guard_historical_delete()
  from public, anon, authenticated;
revoke all on function public.peer_evolution_guard_submitted_immutability()
  from public, anon, authenticated;

comment on function public.peer_evolution_guard_historical_delete() is
  'Rejects direct deletion of immutable peer-evolution day, assignment and report history.';
comment on function public.peer_evolution_guard_submitted_immutability() is
  'Blocks direct writes to submitted evaluations while permitting same-day corrections through the validated save RPC.';


-- Preserve the IGL rubric identity/version deletion guards from Task 1.
create or replace function public.peer_evolution_igl_guard_rubric_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'peer_evolution_igl_rubric_history_is_immutable'
    using errcode = '55000';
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

revoke all on function public.peer_evolution_igl_guard_rubric_delete() from public, anon, authenticated;
comment on function public.peer_evolution_igl_guard_rubric_delete() is
  'Prevents deletion of IGL rubric identities and historical versions referenced by immutable daily snapshots.';
