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
