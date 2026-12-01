import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync("supabase/migrations/20261202110000_peer_daily_evolution_reports_coaching.sql", "utf8");
const partOne = readFileSync("supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql", "utf8");
const dashboard = readFileSync("src/components/PeerMyEvolutionDashboard.tsx", "utf8");
const dashboardCss = readFileSync("src/components/PeerMyEvolutionDashboard.css", "utf8");

const seedMatch = migration.match(/jsonb_to_recordset\(\$seed\$([\s\S]*?)\$seed\$::jsonb\)/);
assert.ok(seedMatch, "coaching seed payload must be present");
const entries = JSON.parse(seedMatch[1]);

test("coaching library contains exactly 88 curated entries with four required fields", () => {
  assert.equal(entries.length, 88);
  const dimensions = new Set(entries.map(entry=>entry.dimension_key));
  assert.equal(dimensions.size, 8);
  for (const dimension of dimensions) {
    const rows = entries.filter(entry=>entry.dimension_key===dimension);
    assert.deepEqual(rows.map(row=>row.rating_anchor).sort((a,b)=>a-b),Array.from({length:11},(_,i)=>i));
    for (const row of rows) {
      for (const field of ["what_to_improve","why_it_matters","next_match_action","practice_drill"]) {
        assert.ok(typeof row[field]==="string" && row[field].trim().length>=12,dimension+" "+row.rating_anchor+" "+field);
      }
    }
  }
  for (const row of entries.filter(entry=>entry.rating_anchor===10)) {
    assert.match(row.what_to_improve,/maintain|model/i);
    assert.match(row.practice_drill,/maintain|demonstrate|model/i);
  }
});

test("recipient reports unlock only after three valid submitted peer ratings", () => {
  assert.match(migration,/v_submission_count < 3 then return null/i);
  assert.match(migration,/status='submitted'/i);
  assert.match(migration,/unique\(day_id,target_member_id,report_version\)/i);
});

test("peer /80 report is the sum of eight unweighted dimension means", () => {
  assert.match(migration,/avg\(\(s\.ratings->>k\.dimension_key\)::numeric\)/i);
  assert.match(migration,/sum\(\(value #>> '\{\}'\)::numeric\)/i);
  assert.match(migration,/overall_score numeric\(6,2\) not null check \(overall_score between 0 and 80\)/i);
});

test("reports retain immutable rubric, role, feedback-theme and coaching snapshots", () => {
  for (const field of ["role_snapshot","rubric_snapshot","feedback_summary","recommendations"]) assert.ok(migration.includes(field));
  assert.match(migration,/peer_evolution_report_snapshot_is_immutable/);
  assert.match(migration,/before update on public\.peer_evolution_report_snapshots/i);
  assert.match(migration,/peer_evolution_coaching_library/);
});

test("anonymous report output contains themes only and never raw peer comments", () => {
  assert.match(migration,/peer_evolution_feedback_theme_summary/);
  assert.match(migration,/having count\(\*\) >= 2/i);
  assert.doesNotMatch(migration,/jsonb_build_object\('comment',|jsonb_build_object\('feedback',/i);
  assert.match(migration,/peer_evolution_get_my_evolution/);
  assert.match(migration,/r\.target_user_id=auth\.uid\(\)/);
});

test("trends use only 7- or 30-day windows and require compatible rubric/role history", () => {
  assert.match(migration,/p_window_days not in \(7,30\)/i);
  assert.match(migration,/rubric_snapshot->>'rubric_version_id'=v_reference_rubric/);
  assert.match(migration,/role_snapshot->>'base_role_key' is not distinct from v_reference_role/);
  assert.match(migration,/role_snapshot->>'igl_assignment' is not distinct from v_reference_igl/);
  assert.match(migration,/insufficient_history/);
});

test("report and coaching data are not directly exposed to app roles", () => {
  assert.match(migration,/alter table public\.peer_evolution_report_snapshots enable row level security/i);
  assert.match(migration,/revoke all on public\.peer_evolution_report_snapshots,public\.peer_evolution_coaching_library from public,anon,authenticated/i);
  assert.match(migration,/grant execute on function public\.peer_evolution_get_my_evolution\(uuid\) to authenticated/i);
  assert.match(partOne,/revoke all on public\.peer_evolution_days, public\.peer_evolution_assignments, public\.peer_evolution_submissions from public, anon, authenticated/i);
});

test("My Evolution is recipient-scoped, read-only and displays only pooled reports", () => {
  assert.match(dashboard,/peer_evolution_get_my_evolution/);
  assert.match(dashboard,/peer_evolution_get_my_trends/);
  assert.match(dashboard,/No eligible report yet/);
  assert.match(dashboard,/Individual ratings and evaluator identities are never shown/);
  assert.match(dashboard,/SHARED FEEDBACK THEMES/);
  assert.match(dashboard,/AUTOMATIC COACHING/);
  assert.doesNotMatch(dashboard,/peer_evolution_submissions|peer_evolution_assignments/);
  assert.doesNotMatch(dashboard,/<input|<textarea|<select/);
});

test("My Evolution exposes 7-day and 30-day compatible trend windows and read-only goals", () => {
  assert.match(dashboard,/setWindowDays\(7\)/);
  assert.match(dashboard,/setWindowDays\(30\)/);
  assert.match(dashboard,/Insufficient History/);
  assert.match(dashboard,/CURRENT DEVELOPMENT GOAL/);
  assert.match(dashboard,/Read-only/);
  assert.match(dashboardCss,/@media\(max-width:760px\)/);
  assert.match(dashboardCss,/@media\(max-width:480px\)/);
});
