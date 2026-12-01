import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync("supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql", "utf8");
const legacy = readFileSync("supabase/migrations/20261201152641_daily_evolution_workspace.sql", "utf8");
const retirement = readFileSync("supabase/migrations/20261202130000_retire_legacy_daily_evolution.sql", "utf8");
const databaseAcceptance = readFileSync("scripts/verify-peer-evolution-part-one-db.sh", "utf8");
const ui = readFileSync("src/components/PeerDailyEvaluationWorkspace.tsx", "utf8");
const css = readFileSync("src/components/PeerDailyEvaluationWorkspace.css", "utf8");
const activityMigration = readFileSync("supabase/migrations/20261202120000_peer_daily_evolution_reminders_activity.sql", "utf8");
const activityUi = readFileSync("src/components/PeerDailyEvaluationOperations.tsx", "utf8");
const activityCss = readFileSync("src/components/PeerDailyEvaluationOperations.css", "utf8");


test("Activity Board RPC derives every evaluator status and aggregate from stored submissions", () => {
  const rpcStart = activityMigration.indexOf("create or replace function public.peer_evolution_get_activity_at");
  const rpcEnd = activityMigration.indexOf("create or replace function public.peer_evolution_get_activity(p_team_id uuid)", rpcStart);
  assert.ok(rpcStart >= 0 && rpcEnd > rpcStart);
  const core = activityMigration.slice(rpcStart, rpcEnd);
  assert.match(core, /jsonb_array_elements\(d\.roster_snapshot\)/);
  assert.match(core, /greatest\(0,r\.evaluator_count-1\)::integer as expected/);
  assert.match(core, /peer_evolution_activity_status\(/);
  assert.match(core, /count\(\*\) filter\(where evaluator_status='Not Completed Today'\)::integer as not_completed_evaluators/);
  assert.match(core, /'not_completed_evaluators',totals\.not_completed_evaluators/);
  const aggregate = core.slice(core.indexOf("with roster_members"));
  assert.doesNotMatch(aggregate, /'not_completed_evaluators',0/);
  assert.match(core, /left join public\.peer_evolution_submissions s on s\.assignment_id=a\.id/);
  assert.match(activityMigration, /select public\.peer_evolution_get_activity_at\(p_team_id,now\(\)\)/);
  assert.match(activityMigration, /revoke all on function public\.peer_evolution_get_activity_at\(uuid,timestamptz\) from public,anon,authenticated/);
  assert.match(activityMigration, /grant execute on function public\.peer_evolution_get_activity\(uuid\) to authenticated/);
});

test("Activity Board midnight acceptance exercises the aggregate RPC core against real day, assignment and submission rows", () => {
  assert.match(databaseAcceptance, /peer_evolution_get_activity_at\(old_day\.team_id,midnight-interval '1 second'\)/);
  assert.match(databaseAcceptance, /peer_evolution_get_activity_at\(old_day\.team_id,midnight\)/);
  assert.match(databaseAcceptance, /expected_not_completed_evaluators=0 or expected_completed_evaluators=0/);
  assert.match(databaseAcceptance, /expected_not_completed_evaluators/);
  assert.match(databaseAcceptance, /expected_completed_ratings/);
  assert.match(databaseAcceptance, /expected_ratings-expected_completed_ratings/);
  assert.match(databaseAcceptance, /next-day Activity Board must switch to fresh stored cohort totals/);
  assert.match(databaseAcceptance, /not_started_evaluators'<>'4'/);
});

test("Activity Board has exactly four named status cards and no literal newline artifact", () => {
  const gridStart = activityUi.indexOf('<div className="peer-operations-aggregate-grid">');
  const gridEnd = activityUi.indexOf("</div>" + String.fromCharCode(10) + "    </div>}", gridStart);
  assert.ok(gridStart >= 0 && gridEnd > gridStart, "status-card grid markup must be present");
  const gridMarkup = activityUi.slice(gridStart, gridEnd);
  const cards = gridMarkup.split(String.fromCharCode(10)).filter(line => line.includes("<div><b>{activity."));
  assert.equal(cards.length, 4, "Activity Board must have exactly four explicit status-card grid children");
  const labels = [...gridMarkup.matchAll(/<span>([^<]+)<\/span>/g)].map(match => match[1]);
  assert.deepEqual(labels, ["Completed", "In Progress", "Not Started", "Not Completed"]);
  assert.equal(activityUi.includes("\\n"), false, "JSX must not contain a literal backslash-n text node");
  assert.match(activityCss, /peer-operations-aggregate-grid\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  const mobileRule = "@media(max-width:640px){.peer-operations-aggregate-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}";
  assert.ok(activityCss.lastIndexOf(mobileRule) > activityCss.lastIndexOf("grid-template-columns:repeat(4,minmax(0,1fr))"), "mobile two-column rule must override desktop four-column rule");
});
test("Activity Board UI renders the Not Completed Today aggregate without exposing individual relationships", () => {
  assert.match(activityUi, /activity\.not_completed_evaluators/);
  assert.match(activityUi, /Not completed/i);
  assert.match(activityUi, /peer_evolution_get_activity/);
  assert.match(activityCss, /aggregate-grid/);
  assert.match(activityCss, /repeat\(4,minmax\(0,1fr\)\)/);
  assert.ok(activityCss.lastIndexOf("@media(max-width:640px)")>activityCss.lastIndexOf(".peer-operations-aggregate-grid{display:grid"),"mobile two-column override must follow the desktop four-column rule");
  assert.doesNotMatch(activityUi, /evaluator_user_id|target_user_id|evaluator_name|player_number/);
});

test("legacy retirement is guarded, non-cascading and preserves unrelated feature data", () => {
  assert.ok(retirement.includes("if exists(select 1 from public.daily_evolution_evaluations)"));
  assert.ok(retirement.includes("legacy_daily_evolution_contains_data_retirement_aborted"));
  const executableRetirement = retirement.split(String.fromCharCode(10)).filter(line => !line.trim().startsWith("--")).join(" ");
  assert.ok(!executableRetirement.toLowerCase().includes("cascade"));
  const droppedTables = retirement.split(String.fromCharCode(10)).filter(line => line.trim().toLowerCase().startsWith("drop table"));
  assert.ok(droppedTables.every(line => !/rubric_editor_|daily_scores|daily_score_feedback|character|pet|tournament|teams/i.test(line)));
  assert.ok(databaseAcceptance.includes("legacy retirement migration accepted non-empty Daily Evolution data"));
  assert.ok(databaseAcceptance.includes("legacy retirement migration aborts on non-empty Daily Evolution data"));
  assert.ok(databaseAcceptance.includes("select count(*) from public.daily_scores)<>6"));
  assert.ok(databaseAcceptance.includes("Rubric, peer Daily Evolution or unrelated legacy object missing after retirement"));
});

test("peer model uses one isolated namespace and does not create duplicates", () => {
  for (const table of ["peer_evolution_days","peer_evolution_assignments","peer_evolution_submissions"]) {
    assert.equal((migration.match(new RegExp("create table public\\."+table+"\\s*\\(", "gi")) || []).length, 1);
  }
  assert.doesNotMatch(migration, /create table if not exists/i);
});

test("the canonical eight rubric dimension identifiers are enforced", () => {
  for (const key of ["communication","coordination_trade_support","decision_making","positioning","map_awareness_rotation","role_execution","adaptability_response","team_discipline_review"]) {
    assert.ok(migration.includes("'" + key + "'"));
  }
  assert.match(migration, /peer_evolution_active_eight_dimension_rubric_required/);
  assert.match(migration, /peer_evolution_validate_submission/);
  assert.match(migration, /peer_evolution_submitted_rating_must_have_exactly_eight_dimensions/);
  assert.match(migration, /peer_evolution_submission_assignment_mismatch/);
  assert.match(migration, /rubric_editor_rubrics r/);
  assert.match(migration, /team_performance/);
  assert.match(migration, /rv\.effective_from is null or rv\.effective_from <= now\(\)/);
  assert.match(migration, /case when ra\.confirmed_at is not null then ra\.base_role_key else null end/);
  assert.match(migration, /case when ra\.confirmed_at is not null then coalesce\(ra\.igl_assignment, 'none'\) else 'none' end/);
});

test("daily cohort snapshots support 4 through 10 active player slots", () => {
  assert.match(migration, /jsonb_array_length\(roster_snapshot\) between 4 and 10/i);
  assert.match(migration, /v_member_count < 4 or v_member_count > 10/i);
  assert.match(migration, /jsonb_array_elements\(d\.roster_snapshot\)/i);
  assert.match(migration, /on conflict \(day_id, evaluator_member_id, target_member_id\) do nothing/i);
});

test("Rubric Studio role-weight versions are snapshotted read-only without changing /80 scoring", () => {
  assert.match(migration,/weight_config_snapshot jsonb not null/i);
  assert.match(migration,/rubric_editor_role_weight_sets/);
  assert.match(migration,/rubric_editor_role_weights/);
  assert.match(migration,/lifecycle_status/);
  assert.match(migration,/weight_basis_points/);
  assert.match(migration,/metadata only: the canonical peer \/80 score remains unweighted/i);
});

test("self-rating and duplicate evaluator-target submissions are blocked at the database boundary", () => {
  assert.match(migration, /check \(evaluator_member_id <> target_member_id\)/i);
  assert.match(migration, /check \(evaluator_user_id <> target_user_id\)/i);
  assert.match(migration, /assignment_id uuid not null unique/i);
  assert.match(migration, /for update/i);
});

test("submissions are evaluator-owned, date-locked, editable without duplicate rows", () => {
  assert.match(migration, /v_assignment\.evaluator_user_id <> auth\.uid\(\)/i);
  assert.match(migration, /evaluation_day_is_closed/i);
  assert.match(migration, /on conflict \(assignment_id\) do update/i);
  assert.match(migration, /submitted_peer_rating_cannot_be_reverted_to_draft/i);
});

test("raw submission and roster tables are not directly readable by app roles", () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on public\.peer_evolution_days, public\.peer_evolution_assignments, public\.peer_evolution_submissions from public, anon, authenticated/i);
  assert.match(migration, /peer_evolution_get_my_assignments/i);
});

test("roster and assignment snapshots are immutable", () => {
  assert.match(migration, /peer_evolution_guard_snapshot_update/i);
  assert.match(migration, /before update on public\.peer_evolution_days/i);
  assert.match(migration, /before update on public\.peer_evolution_assignments/i);
});

test("the new migration does not rewrite legacy Daily Scores or Rubric source tables", () => {
  assert.doesNotMatch(migration, /update public\.daily_scores|delete from public\.daily_scores|truncate[^;]*daily_scores/i);
  assert.doesNotMatch(migration, /drop table[^;]*(rubric_editor_|daily_scores)/i);
  assert.match(legacy, /create table if not exists public\.daily_evolution_evaluations/i);
});

test("peer rating experience uses private RPCs and never reads raw submission tables", () => {
  assert.match(ui, /peer_evolution_get_my_assignments/);
  assert.match(ui, /peer_evolution_save_submission/);
  assert.doesNotMatch(ui, /from\(["']peer_evolution_(days|assignments|submissions)["']\)/);
  assert.match(ui, /Your individual ratings and feedback are private/);
});

test("peer form presents the eight canonical dimensions and a read-only IST date", () => {
  for (const key of ["communication","coordination_trade_support","decision_making","positioning","map_awareness_rotation","role_execution","adaptability_response","team_discipline_review"]) {
    assert.ok(ui.includes(key));
  }
  assert.match(ui, /timeZone:"Asia\/Kolkata"/);
  assert.doesNotMatch(ui, /type=["']date["']/);
});

test("peer evaluation UI remains responsive and touch-friendly", () => {
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:420px\)/);
  assert.match(css, /min-height:44px/);
  assert.match(css, /min-width:0/);
});
