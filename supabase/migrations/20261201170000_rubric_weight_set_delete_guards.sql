-- Protect published role-weight sets while allowing draft-set cleanup cascades.
-- Additive: replaces the child mutation guard and adds a parent DELETE guard.

create or replace function public.rubric_editor_guard_weight_mutation()
returns trigger
language plpgsql
set search_path=public
as $$
declare
  parent_id uuid;
  parent_status text;
begin
  parent_id := case when tg_op='DELETE' then old.weight_set_id else new.weight_set_id end;

  select lifecycle_status
    into parent_status
    from public.rubric_editor_role_weight_sets
   where id=parent_id;

  -- A draft parent is being deleted: its FK ON DELETE CASCADE has already
  -- removed the parent row before child DELETE triggers run. Permit only this
  -- nested cascade case; direct child mutations still require a draft parent.
  if tg_op='DELETE'
     and parent_status is null
     and pg_trigger_depth()>1 then
    return old;
  end if;

  if parent_status is distinct from 'draft' then
    raise exception 'Role weights can only change while the parent set is draft.';
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.rubric_editor_guard_weight_set_delete()
returns trigger
language plpgsql
set search_path=public
as $$
begin
  if old.lifecycle_status <> 'draft' then
    raise exception 'Only draft role-weight sets can be deleted.';
  end if;
  return old;
end;
$$;

drop trigger if exists rubric_editor_weight_set_delete_guard
  on public.rubric_editor_role_weight_sets;
create trigger rubric_editor_weight_set_delete_guard
before delete on public.rubric_editor_role_weight_sets
for each row execute function public.rubric_editor_guard_weight_set_delete();

revoke all on function public.rubric_editor_guard_weight_set_delete()
  from public, anon, authenticated;
