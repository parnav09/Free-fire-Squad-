import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=(path)=>readFile(new URL(path,import.meta.url),"utf8");

test("storage cleanup worker is secret-gated, scoped, idempotent and uses bounded database retries",async()=>{
 const worker=await read("../supabase/functions/strat-meet-storage-cleanup/index.ts");
 const sql=await read("../supabase/migrations/20261211170000_strat_meet_atomic_clear_outbox.sql");
 assert.match(worker,/x-strat-meet-cleanup-secret/);
 assert.match(worker,/strat-meet\/"\+item\.session_id\+"\//);
 assert.match(worker,/storage\.from\(item\.bucket_id\)\.remove\(\[item\.object_path\]\)/);
 assert.match(sql,/attempts<8/);
 assert.match(sql,/for update skip locked/);
 assert.match(sql,/service_role/);
});

test("private image storage is scoped to active meetings and cleanup uses exact board asset references",async()=>{
 const sql=await read("../scripts/verify-strat-meet-phase-two-db.sql");
 const migration=await read("../supabase/migrations/20261211180000_strat_meet_private_assets.sql");
 const clear=await read("../supabase/migrations/20261211170000_strat_meet_atomic_clear_outbox.sql");
 assert.match(migration,/strat_meet_asset_insert/);
 assert.match(migration,/strat_meet_asset_select/);
 assert.match(migration,/public\.teams t where t\.id=s\.team_id and t\.owner_id=auth\.uid\(\)/);
 assert.match(sql,/current team Owner cannot read assets when session owner identity differs/);
 assert.match(sql,/current team Owner could not clean its own scoped asset/);
 assert.match(migration,/strat_meet_asset_delete/);
 assert.match(sql,/viewer unexpectedly uploaded a shared asset/);
 assert.match(sql,/viewer unexpectedly deleted a shared asset/);
 assert.match(sql,/strat_meet_append_operation_v2/);
 assert.match(sql,/missed replaced\/deleted image assets held only in collaborative history/);
 assert.match(clear,/select h\.before_payload from public\.strat_meet_operation_history/);
 assert.match(clear,/select h\.after_payload from public\.strat_meet_operation_history/);
 assert.match(clear,/payload->>'asset_path'/);
});

test("ended shared boards expire after 24 hours and enqueue only session-owned assets",async()=>{
 const migration=await read("../supabase/migrations/20261212012000_strat_meet_expired_board_cleanup.sql");
 const worker=await read("../supabase/functions/strat-meet-storage-cleanup/index.ts");
 assert.match(migration,/status='ended'[\s\S]*ended_at<=now\(\)-interval '24 hours'[\s\S]*board_expired_at is null/);
 assert.match(migration,/for update skip locked/);
 assert.match(migration,/strat-meet-assets/);
 assert.ok(migration.includes("like 'strat-meet/'||v_session.id::text||'/%'"));
 assert.match(migration,/delete from public\.strat_meet_operation_history/);
 assert.match(migration,/delete from public\.strat_meet_operations/);
 assert.match(migration,/delete from public\.strat_meet_tool_access/);
 assert.match(migration,/delete from public\.strat_meet_handover_requests/);
 assert.match(migration,/board_expired_at=now\(\)/);
 assert.match(migration,/revoke all on function public\.strat_meet_expire_ended_boards\(integer\) from public,anon,authenticated/);
 assert.match(worker,/strat_meet_expire_ended_boards/);
 assert.match(worker,/expiryError/);
});

test("scheduled cleanup workflow calls the secret-gated worker every 15 minutes and validates its response",async()=>{
 const workflow=await read("../.github/workflows/strat-meet-storage-cleanup.yml");
 const docs=await read("../docs/strat-meet/storage-cleanup-scheduler.md");
 assert.match(workflow,/cron: ["']\*\/15 \* \* \* \*["']/);
 assert.match(workflow,/workflow_dispatch/);
 assert.match(workflow,/secrets\.SUPABASE_URL/);
 assert.match(workflow,/secrets\.STRAT_MEET_STORAGE_CLEANUP_SECRET/);
 assert.match(workflow,/x-strat-meet-cleanup-secret/);
 assert.match(workflow,/functions\/v1\/strat-meet-storage-cleanup/);
 assert.match(workflow,/\.ok == true/);
 assert.match(docs,/Scheduled runs begin only after the workflow is present on the repository's default branch/);
});
