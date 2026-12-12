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
  assert.match(worker,/strat_meet_expire_ended_boards/,"Worker must expire eligible ended boards before claiming assets.");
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
 assert.doesNotMatch(workflow,/expiry/);
 assert.match(docs,/Scheduled runs begin only after the workflow is present on the repository's default branch/);
  assert.match(docs,/24-hour export grace period/);
  assert.match(docs,/atomically clears board content/);
});


test("replaced and deleted image assets enter cleanup only after no board or undo history reference remains",async()=>{
 const migration=await read("../supabase/migrations/20261212013000_strat_meet_image_asset_lifecycle.sql");
 assert.match(migration,/create trigger strat_meet_queue_replaced_image_asset/);
 assert.match(migration,/new\.before_payload->>'asset_path'/);
 assert.match(migration,/strat_meet_storage_cleanup_outbox/);
 assert.match(migration,/operation_checkpoint_snapshot/);
 assert.match(migration,/checkpoint_operation_sequence/);
 assert.match(migration,/history_state in \('applied','undone'\)/);
 assert.match(migration,/for update skip locked/);
 assert.match(migration,/strat_meet_append_operation_legacy/);
 assert.match(migration,/strat_meet_register_asset_cleanup_candidate/);
 assert.match(migration,/grace_seconds',86400/);
 assert.match(migration,/now\(\)\+interval '24 hours'/);
 for(const field of ["cropX","cropY","cropZoom","flipX","flipY","imageWidth","imageHeight","aspectRatioLocked"])assert.ok(migration.includes(field),"Missing persisted image field "+field);
});


test("image metadata wrapper separates only extension fields from ordinary board patches",async()=>{
 const migration=await read("../supabase/migrations/20261212013000_strat_meet_image_asset_lifecycle.sql");
 assert.match(migration,/v_clean_payload:=p_payload-array\[/);
 assert.match(migration,/jsonb_object_agg\(e\.key,e\.value\)/);
 assert.match(migration,/where e\.key in \('cropX','cropY','cropZoom','flipX','flipY','imageWidth','imageHeight','aspectRatioLocked'\)/);
});
