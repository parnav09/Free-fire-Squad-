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
