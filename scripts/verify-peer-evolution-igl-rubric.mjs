import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [migration,studio,workspace,reportMigration,immutableMigration,coreMigration]=await Promise.all([
 readFile(new URL("../supabase/migrations/20261202150000_peer_evolution_igl_rubric.sql",import.meta.url),"utf8"),
 readFile(new URL("../src/components/PeerIglRubricStudio.tsx",import.meta.url),"utf8"),
 readFile(new URL("../src/components/PeerDailyEvaluationWorkspace.tsx",import.meta.url),"utf8"),
 readFile(new URL("../supabase/migrations/20261202110000_peer_daily_evolution_reports_coaching.sql",import.meta.url),"utf8"),
 readFile(new URL("../supabase/migrations/20261202160000_peer_evolution_immutable_snapshots.sql",import.meta.url),"utf8"),
 readFile(new URL("../supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql",import.meta.url),"utf8")
]);

test("IGL criteria use isolated peer-evolution tables, not legacy Owner/Coach/IGL storage",()=>{
 for(const table of ["peer_evolution_igl_rubrics","peer_evolution_igl_rubric_versions","peer_evolution_igl_criteria"]) assert.match(migration,new RegExp("create table public\\."+table));
 assert.doesNotMatch(migration,/daily_evolution_(?:evaluations|rubrics|igl)/i);
 assert.match(migration,/Independent, versioned IGL criteria for the peer-evaluation system/);
});

test("rubric versions are draft-first, single-active and published criteria are immutable",()=>{
 assert.match(migration,/peer_evolution_one_active_igl_rubric_per_team/);
 assert.match(migration,/new_igl_rubric_versions_must_start_as_draft/);
 assert.match(migration,/peer_evolution_igl_published_criteria_are_immutable/);
 assert.match(migration,/peer_evolution_igl_published_version_is_immutable/);
 assert.match(migration,/peer_evolution_igl_publish_version/);
 assert.match(migration,/rating_anchors jsonb not null check\(jsonb_typeof\(rating_anchors\)='object'\)/);
});

test("evaluation day snapshots the active IGL rubric and frozen IGL role eligibility",()=>{
 assert.match(migration,/peer_evolution_igl_attach_day_snapshot/);
 assert.match(migration,/'igl_rubric_snapshot'/);
 assert.match(migration,/peer_evolution_is_my_igl_target/);
 assert.match(migration,/active_igl_rubric_required_for_confirmed_igl_players/);
 assert.match(workspace,/is_igl_target===true/);
 assert.match(workspace,/peer_evolution_get_my_igl_ratings/);
});

test("IGL ratings remain separate from core eight-dimension /80 ratings",()=>{
 assert.match(migration,/add column igl_ratings jsonb/);
 assert.match(migration,/all_three_igl_criteria_required_for_igl_player/);
 assert.match(migration,/peer_evolution_save_igl_ratings/);
 assert.match(workspace,/IGL PERFORMANCE OVERLAY/);
 assert.match(workspace,/p_igl_ratings:iglPayload/);
 assert.match(workspace,/CORE PERFORMANCE DIMENSIONS/);
});

test("Rubric Studio supports draft creation, version selection and active publication",()=>{
 assert.match(studio,/Create new version/);
 assert.match(studio,/Save draft/);
 assert.match(studio,/Publish \/ make active/);
 assert.match(studio,/peer_evolution_igl_publish_version/);
 assert.match(studio,/peer_evolution_igl_rubric_versions/);
});

test("historical report builder carries the day rubric snapshot and role snapshot",()=>{
 assert.match(reportMigration,/v_day\.rubric_snapshot/);
 assert.match(reportMigration,/v_role/);
});


test("database guards prevent deletion of historical days, assignments and reports",()=>{
 assert.match(coreMigration,/peer_evolution_days_immutable/);
 assert.match(coreMigration,/peer_evolution_assignments_immutable/);
 assert.match(immutableMigration,/peer_evolution_days_no_delete/);
 assert.match(immutableMigration,/peer_evolution_assignments_no_delete/);
 assert.match(immutableMigration,/peer_evolution_report_snapshots_no_delete/);
 assert.match(immutableMigration,/peer_evolution_historical_snapshot_cannot_be_deleted/);
});

test("submitted evaluations require the validated same-day save RPC for corrections",()=>{
 assert.match(immutableMigration,/peer_evolution_submissions_final_immutable/);
 assert.match(immutableMigration,/peer_evolution.validated_submission_write/);
 assert.match(immutableMigration,/peer_evolution_submitted_record_requires_validated_save/);
 assert.match(forwardFixMigration,/set_config\\('peer_evolution\\.validated_submission_write','on',true\\)/);
 assert.match(forwardFixMigration,/set_config\\('peer_evolution\\.validated_submission_write','off',true\\)/);
 assert.match(forwardFixMigration,/create or replace function public\\.peer_evolution_save_submission/);
});

test("IGL rubric and player roles are frozen inside the immutable day snapshot",()=>{
 assert.match(migration,/peer_evolution_igl_attach_day_snapshot/);
 assert.match(immutableMigration,/day\/role\/rubric snapshots/);
 assert.match(coreMigration,/peer_evolution_guard_snapshot_update/);
});


const forwardFixMigration = await readFile(new URL("../supabase/migrations/20261202170000_peer_daily_evolution_forward_fixes.sql", import.meta.url), "utf8");

test("forward migration scopes notifications and cancels stale push queue claims", () => {
 assert.match(forwardFixMigration, /drop function if exists public\\.peer_evolution_get_my_notifications\\(integer\\)/);
 assert.match(forwardFixMigration, /peer_evolution_get_my_notifications\\([\\s\\S]*p_team_id uuid[\\s\\S]*p_limit integer/);
 assert.match(forwardFixMigration, /n\\.team_id = p_team_id/);
 assert.match(forwardFixMigration, /rd\\.push_status in \\('pending','retry'\\)/);
 assert.match(forwardFixMigration, /rs\\.slot_1_enabled and rs\\.slot_1_time=rd\\.scheduled_local_time/);
});

test("final immutability migration preserves IGL history and submitted-record guards", () => {
 assert.match(immutableMigration, /peer_evolution_igl_guard_rubric_delete/);
 assert.match(immutableMigration, /peer_evolution_igl_rubric_identity_no_delete/);
 assert.match(immutableMigration, /peer_evolution_igl_rubric_version_no_delete/);
 assert.match(immutableMigration, /peer_evolution_submissions_final_immutable/);
 assert.doesNotMatch(immutableMigration, /peer_evolution_guard_submitted_immutability\\(\\)[\\s\\S]{0,120}security definer/i);
});
