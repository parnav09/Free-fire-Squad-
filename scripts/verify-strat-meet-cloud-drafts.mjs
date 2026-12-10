import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const read = (path) => readFile(resolve(process.cwd(), path), "utf8");

test("Full Map drafts use bounded cloud storage with per-user RLS and map uniqueness", async () => {
  const sql = await read("supabase/migrations/20261210160000_strat_meet_cloud_drafts.sql");
  assert.match(sql, /create table if not exists public\.strat_meet_drafts/);
  assert.match(sql, /unique index if not exists strat_meet_drafts_owner_map_uidx/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /user_id=\(select auth\.uid\(\)\)/);
  assert.match(sql, /pg_column_size\(snapshot\)<=500000/);
  assert.match(sql, /jsonb_array_length\(snapshot\)<=250/);
  assert.match(sql, /deleted_at/);
  assert.match(sql, /strat_meet_drafts\.team_id/);
});

test("Full Map autosaves locally first, debounces cloud upserts, and only clears local cache after cloud acknowledgement", async () => {
  const component = await read("src/components/StratMeet.tsx");
  assert.match(component, /from\("strat_meet_drafts"\)/);
  assert.match(component, /onConflict: "team_id,user_id,map_id"/);
  assert.match(component, /}, 1100\)/);
  assert.match(component, /if \(window\.localStorage\.getItem\(key\) === localEnvelope\) window\.localStorage\.removeItem\(key\)/);
  assert.match(component, /addEventListener\("online", retry\)/);
  assert.match(component, /cloud sync pending/);
  assert.match(component, /local backup kept/);
});

test("Empty map clears sync as a tombstone so stale offline copies cannot silently resurrect it", async () => {
  const component = await read("src/components/StratMeet.tsx");
  assert.match(component, /deleted_at: annotations\.length === 0 \? new Date\(\)\.toISOString\(\) : null/);
  assert.match(component, /remote && !remote\.deleted_at/);
});
