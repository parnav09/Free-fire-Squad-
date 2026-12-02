-- Database-level immutability for peer Daily Evolution history.
-- Apply after 20261202150000_peer_evolution_igl_rubric.sql.
-- Day snapshots contain the complete roster/role assignment, core rubric,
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
create trigger peer_evolution_days_no_delete
before delete on public.peer_evolution_days
for each row execute function public.peer_evolution_guard_historical_delete();

create trigger peer_evolution_assignments_no_delete
before delete on public.peer_evolution_assignments
for each row execute function public.peer_evolution_guard_historical_delete();

-- A submitted evaluation is a final record. Drafts remain editable; a draft
-- may transition to submitted through the existing validated save RPC.
create or replace function public.peer_evolution_guard_submitted_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'submitted' then
      raise exception 'peer_evolution_submitted_record_is_immutable'
        using errcode = '55000';
    end if;
    return old;
  end if;

  if old.status = 'submitted' then
    raise exception 'peer_evolution_submitted_record_is_immutable'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

create trigger peer_evolution_submissions_final_immutable
before update or delete on public.peer_evolution_submissions
for each row execute function public.peer_evolution_guard_submitted_immutability();

-- Report snapshots are derived historical outputs and must not be rewritten
-- or removed independently of their source evaluation day.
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
  'Prevents updates or deletion after a peer evaluation has been submitted; drafts remain editable.';
