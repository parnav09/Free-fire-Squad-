import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const app=readFileSync("src/App.tsx","utf8");
const ui=readFileSync("src/components/DailyEvolutionWorkspace.tsx","utf8");
const css=readFileSync("src/components/DailyEvolutionWorkspace.css","utf8");
const boundary=readFileSync("src/components/DailyEvolutionErrorBoundary.tsx","utf8");
const sql=readFileSync("supabase/migrations/20261201150000_daily_evolution_workspace.sql","utf8");
const weightDeleteGuards=readFileSync("supabase/migrations/20261201170000_rubric_weight_set_delete_guards.sql","utf8");
const rubric=readFileSync("src/lib/rubric-editor.ts","utf8");
const checks=[
 ["eight canonical dimensions",()=>assert.equal((rubric.match(/key: "(communication|coordination_trade_support|decision_making|positioning|map_awareness_rotation|role_execution|adaptability_response|team_discipline_review)"/g)||[]).length,8)],
 ["new peer Daily Evolution is active; legacy workspace is not routed",()=>{assert.match(app,/section==="Evolution"\?<DailyEvolutionErrorBoundary[\s\S]*?<PeerDailyEvaluationWorkspace/);assert.doesNotMatch(app,/import DailyEvolutionWorkspace/);assert.match(app,/section==="My Evolution"/);assert.ok(app.includes(">Daily Evolution</button>")&&app.includes(">Rubric Studio</button>"))}],
 ["Rubric Studio reachable from More",()=>assert.match(app,/\["Rubric Studio","Sessions","Evaluation"/)],
 ["legacy Evaluation no longer contains Rubric Studio",()=>{const i=app.indexOf('{section==="Evaluation"');assert.ok(i>0);assert.doesNotMatch(app.slice(i,i+3500),/<RubricRoleWeightEditor/)}],
 ["legacy daily_scores remain separate",()=>{assert.doesNotMatch(ui,/daily_scores/);assert.match(app,/from\("daily_scores"\)/)}],
 ["both scoring methods shown",()=>{assert.match(ui,/ROLE-WEIGHTED SCORE/);assert.match(ui,/SIMPLE AVERAGE/);assert.match(sql,/score_weighted/);assert.match(sql,/score_average/)}],
 ["player history loads without a current-date evaluation",()=>{assert.match(ui,/if\(!client\|\|!selectedMember\)/);assert.match(ui,/eq\("player_user_id",selectedMember\.user_id\)/)}],
 ["missing ratings stay unrated",()=>{assert.match(ui,/Not rated/);assert.match(ui,/rated dimensions only/)}],
 ["IGL overlay remains additional to 8 dimensions",()=>{assert.match(ui,/IGL LEADERSHIP OVERLAY/);assert.match(ui,/do not change the count of 8 core dimensions/)}],
 ["rubric and role snapshots stored",()=>{assert.match(sql,/rubric_snapshot jsonb not null/);assert.match(sql,/role_snapshot jsonb not null/)}],
 ["owner coach and assigned IGL can review",()=>{assert.match(sql,/membership_role in \('owner','coach'\)/);assert.match(sql,/igl_assignment in \('primary','secondary'\)/)}],
 ["review history append-only",()=>assert.match(sql,/daily_evolution_reviews_are_append_only/)],
 ["historical snapshots survive rubric and weight-set deletion",()=>{assert.ok(sql.includes("rubric_version_id uuid not null,"));assert.ok(sql.includes("weight_set_id uuid not null,"));assert.ok(!sql.includes("references public.rubric_editor_versions(id) on delete cascade"));assert.ok(!sql.includes("references public.rubric_editor_role_weight_sets(id) on delete cascade"))}],
 ["completed evaluation trigger rejects privileged mutation",()=>assert.match(readFileSync("scripts/verify-daily-evolution-workspace-db.sh","utf8"),/completed_daily_evolution_is_immutable/)],
 ["draft weight sets cascade; non-draft sets and weights remain immutable",()=>{assert.match(weightDeleteGuards,/before delete on public\.rubric_editor_role_weight_sets/);assert.match(weightDeleteGuards,/Only draft role-weight sets can be deleted/);assert.match(weightDeleteGuards,/pg_trigger_depth\(\)>1/);const db=readFileSync("scripts/verify-daily-evolution-workspace-db.sh","utf8");assert.match(db,/draft weight-set deletion did not cascade/);assert.match(db,/editing weights of a non-draft set unexpectedly succeeded/);assert.match(db,/deleting a non-draft weight set unexpectedly succeeded/);assert.doesNotMatch(db,/do \\$ declare|end \\$;/)}],
 ["writes use guarded RPCs",()=>{assert.match(sql,/revoke all on public\.daily_evolution_evaluations,public\.daily_evolution_ratings,public\.daily_evolution_reviews from anon,authenticated/);assert.match(sql,/review_daily_evolution_evaluation/)}],
 ["eight canonical dimensions remain visible without published team config",()=>{assert.match(ui,/createRecommendedRubricCriteria\(\)/);assert.match(ui,/criteria\.length\?criteria\.map/);assert.match(ui,/dew-retry/)}],
 ["malformed historical rubric snapshots cannot crash the dimensions list",()=>{assert.match(ui,/normalizeSnapshotCriteria/);assert.match(ui,/Array\.isArray\(criteria\)/);assert.match(ui,/selectedSnapshotCriteria\.length===8\?selectedSnapshotCriteria:fallbackCriteria/)}],
 ["Daily Evolution render failures are isolated from the whole app",()=>{assert.match(app,/<DailyEvolutionErrorBoundary key=/);assert.match(boundary,/Retry Daily Evolution/);assert.match(boundary,/Your saved evaluations and team records have not been changed/)}],
 ["responsive touch targets",()=>assert.match(css,/min-height:44px/)],
 ["legacy scores are not rewritten",()=>assert.doesNotMatch(sql,/update public\.daily_scores|delete from public\.daily_scores|truncate/i)]
];
for(const [name,run] of checks){run();console.log("PASS",name)}
console.log("Daily Evolution source-contract checks:",checks.length);
