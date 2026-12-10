import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Phase 2 adds isolated collaboration tables and does not rewrite Phase 1 map assets", async () => {
  const sql = await read("../supabase/migrations/20261210120000_strat_meet_phase_two_live_collaboration.sql");
  assert.match(sql, /create table if not exists public\.strat_meet_sessions/);
  assert.match(sql, /create table if not exists public\.strat_meet_live_state/);
  assert.match(sql, /create table if not exists public\.strat_meet_handover_requests/);
  assert.match(sql, /alter table public\.strat_meet_sessions enable row level security/);
  assert.match(sql, /presenter_lease_expires_at/);
  assert.match(sql, /strat_meet_commit_board/);
});

test("Presenter authorization is server-side and Realtime separates broadcast from presence", async () => {
  const sql = await read("../supabase/migrations/20261210120000_strat_meet_phase_two_live_collaboration.sql");
  assert.match(sql, /strat_meet_takeover/);
  assert.match(sql, /strat_meet_request_handover/);
  assert.match(sql, /strat_meet_respond_handover/);
  assert.match(sql, /realtime\.messages\.extension='broadcast'/);
  assert.match(sql, /realtime\.messages\.extension='presence'/);
  assert.match(sql, /current_presenter_id=auth\.uid\(\)/);
  assert.match(sql, /revoke all on function public\.strat_meet_commit_board/);
});

test("Realtime client uses private channels, presence, snapshots and sequence IDs", async () => {
  const client = await read("../src/lib/strat-meet/realtime.ts");
  assert.match(client, /private: true/);
  assert.match(client, /presenceState/);
  assert.match(client, /board_snapshot/);
  assert.match(client, /strat_meet_commit_board/);
  assert.match(client, /sequence_number/);
});

test("Live controls include create, owner takeover, handover response and meeting end", async () => {
  const ui = await read("../src/components/StratMeetLiveControls.tsx");
  assert.match(ui, /Create Meeting/);
  assert.match(ui, /Take Over/);
  assert.match(ui, /Request Handover/);
  assert.match(ui, /Accept/);
  assert.match(ui, /Decline/);
  assert.match(ui, /End Meeting/);
  assert.match(ui, /setInterval\(\(\)=>void refreshPending\(\),3500\)/);
});

test("Phase 1 map manifest and original asset paths remain present", async () => {
  const component = await read("../src/components/StratMeet.tsx");
  const maps = await read("../src/data/stratMeetMaps.ts");
  assert.match(component, /STRAT_MEET_MAPS/);
  assert.match(component, /exportPng/);
  assert.match(component, /300% \(3×\)/);
  for (const map of ["alpine.jpg","bermuda.png","bermuda-remastered.jpg","kalahari.jpg","nexterra.jpg","purgatory.jpg","solara.jpg"]) {
    assert.ok(maps.includes(map), `Missing Phase 1 map asset reference: ${map}`);
  }
});
