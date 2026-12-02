import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [migration,core,igl]=await Promise.all([
  readFile(new URL("../supabase/migrations/20261202160000_peer_evolution_immutable_snapshots.sql",import.meta.url),"utf8"),
  readFile(new URL("../supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql",import.meta.url),"utf8"),
  readFile(new URL("../supabase/migrations/20261202150000_peer_evolution_igl_rubric.sql",import.meta.url),"utf8")
]);

test("day roster, role and rubric snapshots cannot be updated or deleted",()=>{
  assert.match(core,/create trigger peer_evolution_days_immutable\s+before update on public\.peer_evolution_days/i);
  assert.match(core,/create trigger peer_evolution_assignments_immutable\s+before update on public\.peer_evolution_assignments/i);
  assert.match(migration,/create trigger peer_evolution_days_no_delete\s+before delete on public\.peer_evolution_days/i);
  assert.match(migration,/create trigger peer_evolution_assignments_no_delete\s+before delete on public\.peer_evolution_assignments/i);
  assert.match(igl,/new\.rubric_snapshot:=new\.rubric_snapshot\|\|jsonb_build_object\(\s*'igl_rubric_snapshot'/);
});

test("submitted evaluations cannot be edited, reopened or deleted; drafts remain editable",()=>{
  assert.match(migration,/old\.status='submitted'/);
  assert.match(migration,/before update or delete on public\.peer_evolution_submissions/i);
  assert.match(migration,/peer_evolution_submitted_record_is_immutable/);
});

test("IGL rubric identity and historical versions cannot be deleted",()=>{
  assert.match(migration,/before delete on public\.peer_evolution_igl_rubrics/i);
  assert.match(migration,/before delete on public\.peer_evolution_igl_rubric_versions/i);
  assert.match(migration,/peer_evolution_igl_rubric_history_is_immutable/);
});

test("the migration is isolated from legacy Owner/Coach/IGL and Daily Scores storage",()=>{
  assert.doesNotMatch(migration,/daily_evolution_(?:evaluations|reviews|ratings|rubrics)/i);
  assert.doesNotMatch(migration,/daily_scores/i);
});
