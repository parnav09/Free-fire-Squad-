import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync("supabase/migrations/20261202110000_peer_daily_evolution_reports_coaching.sql", "utf8");
const partOne = readFileSync("supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql", "utf8");
const dashboard = readFileSync("src/components/PeerMyEvolutionDashboard.tsx", "utf8");
const dashboardCss = readFileSync("src/components/PeerMyEvolutionDashboard.css", "utf8");
const reminders = readFileSync("supabase/migrations/20261202120000_peer_daily_evolution_reminders_activity.sql", "utf8");
const operations = readFileSync("src/components/PeerDailyEvaluationOperations.tsx", "utf8");
const operationsCss = readFileSync("src/components/PeerDailyEvaluationOperations.css", "utf8");
const databaseAcceptance = readFileSync("scripts/verify-peer-evolution-part-one-db.sh", "utf8");
const app = readFileSync("src/App.tsx", "utf8");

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
  assert.match(migration,/select round\(sum\(x\.dimension_average\),2\) into v_score/i);
  assert.match(migration,/group by k\.dimension_key/i);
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
  assert.match(migration,/where \(select count\(\*\) from comments c/i);
  assert.match(migration,/\) >= 2/i);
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
  assert.match(dashboard,/Today's report is not ready yet/);
  assert.match(dashboard,/Individual ratings and evaluator identities are never shown/);
  assert.match(dashboard,/SHARED TEAM FEEDBACK/);
  assert.match(dashboard,/AUTOMATIC COACHING/);
  assert.doesNotMatch(dashboard,/peer_evolution_submissions|peer_evolution_assignments/);
  assert.doesNotMatch(dashboard,/<(?:input|textarea|select)(?:\s|>)/i);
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

test("Part 10 uses the fixed three-slot IST reminder policy and owner-only schedule writes", () => {
  assert.ok(reminders.includes("timezone text not null default 'Asia/Kolkata'"));
  assert.match(reminders,/slot_1_time time not null default time '12:00'/);
  assert.match(reminders,/slot_2_time time not null default time '15:00'/);
  assert.match(reminders,/slot_3_time time not null default time '21:00'/);
  assert.match(reminders,/slot_1_enabled boolean not null default true/);
  assert.match(reminders,/slot_2_enabled boolean not null default true/);
  assert.match(reminders,/slot_3_enabled boolean not null default true/);
  assert.match(reminders,/where t.id=p_team_id and t.owner_id=auth.uid\(\)/);
  assert.match(reminders,/unique\(day_id,evaluator_user_id,slot_key\)/);
  assert.match(reminders,/delivery_id uuid not null unique/);
  assert.match(reminders,/v_completed>=v_expected/);
  assert.match(reminders,/peer-evolution-reminders/);
  assert.match(reminders,/peer-evolution-daily-seed/);
});

test("Part 10 activity and in-app reminders do not include evaluation content", () => {
  assert.match(reminders,/peer_evolution_get_activity/);
  assert.match(reminders,/peer_evolution_get_my_notifications/);
  assert.match(reminders,/peer_evolution_mark_notification_read/);
  assert.match(operations,/DAILY EVALUATION ACTIVITY/);
  assert.match(operations,/Privacy protection: only team-wide totals are shown/);
  assert.match(operations,/peer_evolution_get_activity/);
  assert.match(operations,/peer_evolution_get_my_notifications/);
  assert.match(operations,/Web Push is available when configured; private in-app reminders are the fallback/);
  assert.match(operations,/peer-evolution-push/);
  assert.match(operations,/pushManager.subscribe/);
  assert.match(operations,/pushManager.getSubscription/);
  assert.match(operations,/Only the Team Owner can change reminder times/);
  assert.match(operationsCss,/@media\(max-width:640px\)/);
  assert.match(databaseAcceptance,/partial submissions must still trigger one idempotent reminder/);
  assert.match(databaseAcceptance,/fully completed N-1 evaluator must not receive later reminders/);
  assert.match(databaseAcceptance,/5-player and 10-player evaluators with partial submissions must both receive reminders/);
  assert.match(databaseAcceptance,/5-player evaluator must complete exactly 4\/4/);
  assert.match(databaseAcceptance,/10-player evaluator must complete exactly 9\/9/);
  assert.match(databaseAcceptance,/team aggregate must count a fully completed N-1 evaluator/);
});

test("Activity Board RPC and UI expose aggregate-only privacy-safe data", () => {
  const activityStart = reminders.indexOf("create or replace function public.peer_evolution_get_activity_at(");
  const activityEnd = reminders.indexOf("create or replace function public.peer_evolution_get_activity(p_team_id uuid)",activityStart);
  const activityFunction = activityStart>=0&&activityEnd>activityStart?reminders.slice(activityStart,activityEnd):"";
  assert.ok(activityFunction.length > 0, "activity RPC definition must be present");
  for (const forbidden of ["evaluator_name","evaluator_user_id","display_name","target_name","target_user_id","player_number","pairs","ratings","feedback","overall_score","submitted_at"]) {
    assert.doesNotMatch(activityFunction,new RegExp("\\x27"+forbidden+"\\x27","i"),"activity RPC must not expose "+forbidden);
  }
  for (const allowed of ["total_evaluators","completed_evaluators","in_progress_evaluators","not_started_evaluators","not_completed_evaluators","total_required_ratings","completed_ratings","pending_ratings"]) {
    assert.ok(activityFunction.includes("'" + allowed + "'"),"aggregate field missing: "+allowed);
  }
  assert.match(activityFunction,/peer_evolution_activity_status/);
  assert.ok(reminders.includes("select public.peer_evolution_get_activity_at(p_team_id,now());"));
  assert.match(operations,/anonymous team progress/);
  assert.match(operations,/only team-wide totals are shown/i);
  assert.doesNotMatch(operations,/evaluator_name|evaluator_user_id|target_name|target_player_number|player_number|\.pairs|participants\.map/i);
  assert.match(databaseAcceptance,/activity RPC exposed a private identity or response-level field/);
  assert.match(databaseAcceptance,/partial activity RPC leaked evaluator\/target identity or private content/);
  assert.match(databaseAcceptance,/activity RPC exposed identity, pairs, ratings or feedback/);
});

test("Not Completed Today is gated by the end of the Asia/Kolkata day, not the final reminder", () => {
  assert.ok(reminders.includes("p_as_of >= ((p_evaluation_date + 1)::timestamp at time zone 'Asia/Kolkata')"));
  assert.match(databaseAcceptance,/before first reminder, incomplete work must remain Not Started Today/);
  assert.match(databaseAcceptance,/between reminders, partial work must remain In Progress/);
  assert.match(databaseAcceptance,/passing the final reminder must not mark work Not Completed Today/);
  assert.match(databaseAcceptance,/before IST midnight, partial work must remain In Progress/);
  assert.match(databaseAcceptance,/only after the IST evaluation day ends/);
  assert.match(databaseAcceptance,/next IST day must start a fresh Not Started Today cycle/);
});

test("My Evolution is a separate navigation destination with a read-only report detail page", () => {
  assert.match(app,/"My Evolution"/);
  assert.match(app,/section==="My Evolution"/);
  assert.match(app,/PeerMyEvolutionDashboard/);
  assert.match(dashboard,/Back to My Evolution/);
  assert.match(dashboard,/PREVIOUS COMPARABLE REPORT/);
  assert.match(dashboard,/ROLE & RUBRIC SNAPSHOT/);
  assert.match(dashboard,/Role guidance/);
  assert.match(dashboard,/CONTINUED FOCUS FROM PREVIOUS COMPATIBLE REPORT/);
  assert.match(dashboard,/PRACTICE DRILL|Suggested drill/);
  assert.match(dashboard,/DIMENSION TRENDS/);
  assert.match(dashboard,/Sustained improvement/);
  assert.match(dashboard,/Insufficient history/);
  assert.doesNotMatch(dashboard,/at least three teammates/);
  assert.doesNotMatch(dashboard,/evaluator_user_id|peer_evolution_submissions|peer_evolution_assignments/);
});
