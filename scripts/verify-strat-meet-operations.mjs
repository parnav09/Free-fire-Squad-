import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("durable operation migration preserves legacy snapshot and camera sequences", async () => {
  const sql = await read("../supabase/migrations/20261211010000_strat_meet_durable_operations.sql");
  assert.match(sql, /add column if not exists operation_sequence_number/);
  assert.match(sql, /add column if not exists checkpoint_operation_sequence/);
  assert.match(sql, /add column if not exists board_generation/);
  assert.match(sql, /strat_meet_operations/);
  assert.match(sql, /unique \(session_id, op_id\)/);
  assert.match(sql, /unique \(session_id, actor_id, client_id, client_sequence\)/);
  assert.match(sql, /strat_meet_append_operation/);
  assert.match(sql, /board_generation_conflict/);
  assert.match(sql, /operation_id_reuse/);
  assert.match(sql, /client_sequence_reuse/);
  assert.match(sql, /operation_sequence_number = v_next_sequence/);
  assert.doesNotMatch(sql, /set snapshot\s*=/i, "Appending an operation must not rewrite the legacy snapshot.");
  assert.match(sql, /strat_meet_can_edit_board/);
  assert.match(sql, /s\.assigned_igl_id = auth\.uid\(\)/);
  assert.match(sql, /s\.current_presenter_id = auth\.uid\(\)/);
});

test("operation journal is RLS-readable and clients can only append through the revision-checked RPC", async () => {
  const sql = await read("../supabase/migrations/20261211010000_strat_meet_durable_operations.sql");
  const lockMigration = await read("../supabase/migrations/20261211120000_strat_meet_locked_object_enforcement.sql");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.strat_meet_operations from public, anon, authenticated/);
  assert.match(sql, /grant select on public\.strat_meet_operations to authenticated/);
  assert.match(sql, /for select to authenticated using/);
  assert.match(sql, /revoke all on function public\.strat_meet_append_operation/);
  assert.match(lockMigration, /revoke all on function public\.strat_meet_append_operation\([^;]+from public,anon,authenticated/);
  assert.match(lockMigration, /grant execute on function public\.strat_meet_append_operation_v2/);
  assert.match(lockMigration, /board_object_locked/);
  assert.match(lockMigration, /operation_checkpoint_snapshot/);
  assert.match(lockMigration, /checkpoint_operation_sequence/);
  assert.match(sql, /board_operation/);
});

test("Realtime client exposes versioned append, replay query and optional operation events without removing snapshots", async () => {
  const client = await read("../src/lib/strat-meet/realtime.ts");
  assert.match(client, /export type StratMeetOperation =/);
  assert.match(client, /appendStratMeetOperation/);
  assert.match(client, /strat_meet_append_operation/);
  assert.match(client, /loadStratMeetOperations/);
  assert.match(client, /operation_sequence/);
  assert.match(client, /checkpoint_operation_sequence/);
  assert.match(client, /board_generation/);
  assert.match(client, /board_operation/);
  assert.match(client, /onOperationEvent\?/);
  assert.match(client, /commitStratMeetBoard/);
  assert.match(client, /board_snapshot/);
});

test("database regression harness covers duplicate replay, separate sequence domains and permissions", async () => {
  const sql = await read("../scripts/verify-strat-meet-phase-two-db.sql");
  const fixture = await read("../scripts/strat-meet-phase-two-db-fixtures.sql");
  assert.match(fixture, /payload jsonb NOT NULL DEFAULT/);
  assert.match(sql, /Replaying the same operation ID and client sequence is idempotent/);
  assert.match(sql, /operation append unexpectedly overwrote the legacy snapshot/);
  assert.match(sql, /Owner permanent edit permission failed/);
  assert.match(sql, /Viewer operation append unexpectedly accepted/);
});

test("object revision migration provides optimistic concurrency and replay primitives are covered", async () => {
 const migration = await read("../supabase/migrations/20261211020000_strat_meet_operation_projection.sql");
 const engine = await read("../src/lib/strat-meet/operations.ts");
 assert.match(migration,/strat_meet_append_operation_v2/);
 assert.match(migration,/object_revision_conflict/);
 assert.match(migration,/partition by session_id, board_generation, object_id/);
 assert.match(migration,/board_generation=p_board_generation/);
 assert.match(engine,/replayBoardOperations/);
 assert.match(engine,/readPendingOperationQueue/);
 assert.match(engine,/applyOptimisticOperation/);
});

test("atomic checkpoint stores snapshot and per-object revision metadata", async () => {
 const migration = await read("../supabase/migrations/20261211030000_strat_meet_operation_checkpoints.sql");
 const client = await read("../src/lib/strat-meet/realtime.ts");
 assert.match(migration,/strat_meet_checkpoint_board/);
 assert.match(migration,/checkpoint_operation_sequence=p_operation_sequence/);
 assert.match(migration,/object_revisions=p_object_revisions/);
 assert.match(migration,/operation_checkpoint_snapshot=p_snapshot/);
 assert.match(migration,/checkpoint_snapshot_sequence_number=sequence_number\+1/);
 assert.match(client,/checkpointStratMeetBoard/);
 assert.match(client,/findAcceptedStratMeetOperations/);
});

test("live board is wired to operation replay, optimistic mutation, durable queue and checkpointing", async () => {
 const live = await read("../src/components/StratMeetLiveControls.tsx");
 const editor = await read("../src/components/StratMeet.tsx");
 assert.match(live,/loadStratMeetOperations/);
 assert.match(live,/findAcceptedStratMeetOperations/);
 assert.match(live,/replayBoardOperations/);
 assert.match(live,/createStratMeetChannel/);
 assert.match(live,/appendStratMeetOperation/);
 assert.match(live,/broadcastStratMeetOperation/);
 assert.match(live,/diffBoardObjects/);
 assert.match(live,/readPendingOperationQueue/);
 assert.match(live,/writePendingOperationQueue/);
 assert.match(live,/retryDelayMs/);
 assert.match(live,/checkpointStratMeetBoard/);
 assert.match(live,/operationReady/);
 assert.match(live,/recoveryStorageKey/);
 assert.match(live,/legacySnapshotAhead/);
 assert.match(live,/checkpointSnapshotSequenceRef/);
 assert.match(live,/!operationReady/);
 assert.match(editor,/StratMeetLiveControls/);
 assert.match(editor,/liveMeetingActive\) \{ liveMeetingTouchedRef\.current = true; return; \}/);
 assert.match(editor,/liveMeetingActiveRef\.current/);
 assert.match(editor,/setHydratedMapKey\(key\)/);
 assert.match(editor,/Loading live board/);
});

test("operation RPC accepts bounded compressed image data and validates image metadata",async()=>{
 const migration=await read("../supabase/migrations/20261211010000_strat_meet_durable_operations.sql");
 assert.match(migration,/pg_column_size\(payload\) <= 500000/);
 assert.match(migration,/imageData/);
 assert.match(migration,/imageAlt/);
 assert.match(migration,/length\(p_payload->>'imageData'\) > 480000/);
});

test("two-context browser harness covers live replay, conflicts, offline reload and checkpoints",async()=>{
 const browser=await read("../scripts/verify-strat-meet-operation-multiclient.mjs");
 for(const requirement of ["board_operation","Duplicate delivery","object_revision_conflict","pageA.reload","checkpoint","generation_mismatch"])assert.ok(browser.includes(requirement),requirement);
});

test("live editor lifecycle uses session-scoped recovery, safe rebase and missed-event catch-up",async()=>{
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const editor=await read("../src/components/StratMeet.tsx");
 const styles=await read("../src/components/StratMeet.css");
 const controls=await read("../src/components/StratMeetLiveControls.css");
 assert.match(live,/partitionPendingOperationsBySession/);
 assert.match(live,/rebaseBoardObjects/);
 assert.match(live,/operationPollTimer/);
 assert.match(live,/operationConflictRef/);
 assert.match(live,/baseAnnotations/);
 assert.match(live,/strat-live-end-button/);
 assert.match(editor,/setHydratedMapKey\(key\)/);
 assert.match(editor,/Loading live board/);
 assert.match(styles,/white-space:\s*pre-wrap/);
 assert.match(controls,/\.strat-live-actions \.strat-live-end-button/);
 assert.doesNotMatch(controls,/\.strat-live-actions button:last-child/);
});

test("disposable database exercises locked-object rejection and authorized unlock",async()=>{
 const sql=await read("../scripts/verify-strat-meet-phase-two-db.sql");
 assert.match(sql,/Locked state is reconstructed from the immutable checkpoint/);
 assert.match(sql,/locked object update was unexpectedly accepted/);
 assert.match(sql,/OWNER MUST NOT BYPASS LOCK/);
 assert.match(sql,/UNLOCKED EDIT ACCEPTED/);
});

test("Tool Access grants are controller-managed, active-member-only and independent of Presenter leases",async()=>{
 const migration=await read("../supabase/migrations/20261211130000_strat_meet_multi_editor_tool_access.sql");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const ui=await read("../src/components/StratMeetLiveControls.tsx");
 const editor=await read("../src/components/StratMeet.tsx");
 const db=await read("../scripts/verify-strat-meet-phase-two-db.sql");
 assert.match(migration,/create table if not exists public\.strat_meet_tool_access/);
 assert.match(migration,/meeting_controller_required/);
 assert.match(migration,/tool_access_target_not_active/);
 assert.match(migration,/strat_meet_can_edit_board/);
 assert.match(migration,/strat_meet_set_tool_access/);
 assert.match(migration,/strat_meet_list_tool_access/);
 assert.match(migration,/board_cursor/);assert.match(migration,/board_focus/);assert.match(client,/board_access/);
 assert.match(client,/canEditStratMeetBoard/);
 assert.match(client,/listStratMeetToolAccess/);
 assert.match(client,/setStratMeetToolAccess/);assert.match(client,/broadcastStratMeetEphemeral/);assert.match(client,/onEphemeralEvent/);
 assert.match(ui,/Tool Access/);
 assert.match(ui,/toggleToolAccess/);assert.match(ui,/publishEphemeral/);assert.match(ui,/expires_at/);
 assert.match(ui,/member\.user_id!==session\.owner_id&&member\.user_id!==session\.assigned_igl_id/);
 assert.match(editor,/onBoardAccessStateChange/);
 assert.match(db,/Assigned IGL grant did not authorize the player/);
 assert.match(db,/Revoked member retained board edit access/);
 assert.match(db,/Revoked member operation replay was unexpectedly accepted/);
 assert.match(db,/revoked Presenter unexpectedly committed a stale legacy snapshot/);
 assert.match(db,/revoked editor unexpectedly committed an operation checkpoint/);
 assert.match(db,/revoked editor unexpectedly invoked collaborative undo/);
 assert.match(db,/revoked editor unexpectedly committed shared focus/);
 assert.match(db,/Previous IGL retained authority after reassignment/);
 assert.match(db,/Inactive team member retained Tool Access/);
});

test("collaborative history is persisted, actor-scoped, revision-checked and wired to live undo/redo",async()=>{
 const migration=await read("../supabase/migrations/20261211150000_strat_meet_collaborative_history.sql");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const editor=await read("../src/components/StratMeet.tsx");
 for(const token of ["strat_meet_operation_history","strat_meet_append_operation_with_history","strat_meet_history_status","strat_meet_history_action","operation_history_actor_mismatch","object_revision_conflict","board_generation_conflict"])assert.ok(migration.includes(token),token);
 assert.match(migration,/foreign key\(session_id,op_id\) references public\.strat_meet_operations/);
 assert.match(migration,/history_state='undone'/);
 assert.match(client,/appendStratMeetOperationWithHistory/);
 assert.match(client,/performStratMeetHistoryAction/);
 assert.match(live,/historyStatus\.can_undo/);
 assert.match(live,/Other editors' changes were preserved/);
 assert.match(editor,/historyActionsRef\.current\?\.undo\(\)/);
 assert.match(editor,/historyActionsRef\.current\?\.redo\(\)/);
});

test("reversible operation diffs encode property presence and redo invalidation",async()=>{
 const operations=await read("../src/lib/strat-meet/operations.ts");
 const migration=await read("../supabase/migrations/20261211150000_strat_meet_collaborative_history.sql");
 assert.match(operations,/unsetAfter:string\[\]/);
 assert.match(operations,/beforePatch\.\_\_unset=unsetBefore/);
 assert.match(migration,/history_state in \('applied','undone','discarded'\)/);
 assert.match(migration,/history_state='discarded'/);
 assert.match(migration,/operation_id_reuse/);
 assert.match(migration,/v_history\.undo_op_id=p_compensation_op_id/);
});
