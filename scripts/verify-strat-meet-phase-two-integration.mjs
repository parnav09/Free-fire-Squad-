import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("live board mutations use the durable operation pipeline, not the legacy snapshot writer", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const operations = await read("../src/lib/strat-meet/operations.ts");
  for (const contract of [
    "diffBoardObjects(current.objects,target as BoardObject[]",
    "admitPendingOperations(pendingOperationsRef.current,drafts",
    "writePendingOperationQueue(window.localStorage,operationStorageKey,nextQueue)",
    "applyOptimisticOperations(confirmed,ready)",
    "appendStratMeetOperationsBatch(client,sessionId,batchItems.map",
    "removeAcceptedPendingOperations(pendingOperationsRef.current,accepted)",
    "confirmed.lastSequence<lastAcceptedSequence",
    "pendingOperationsRef.current.some(row=>batchIds.has(row.operation.op_id))",
  ]) assert.ok(live.includes(contract), "Missing live durable-pipeline contract: " + contract);
  assert.ok(operations.includes("export function writePendingOperationQueue"));
  assert.ok(operations.includes("export function readPendingOperationQueue"));
  const legacyWriter = live.indexOf("const flushSnapshot=useCallback");
  const legacyRpc = live.indexOf("commitStratMeetBoard(supabase,session.id,next,nextSequence)");
  assert.ok(legacyWriter >= 0 && legacyRpc > legacyWriter, "Legacy snapshot writer must remain isolated as a compatibility path.");
  assert.match(live.slice(legacyWriter, legacyRpc + 80), /operationReady/);
});

test("meeting end is blocked while durable operations or legacy snapshot work remain unsettled", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const endHandler = live.slice(live.indexOf("const end=async()=>"), live.indexOf("\n\n  return <section", live.indexOf("const end=()=>")));
  assert.match(endHandler, /pendingOperationsRef\.current\.length/);
  assert.match(endHandler, /operationSyncBusyRef\.current/);
  assert.match(endHandler, /queuedSnapshotRef\.current/);
  assert.ok(endHandler.indexOf("Sync all pending board edits") < endHandler.indexOf("await endStratMeet"));
  assert.match(live, /disabled=\{busy\|\|pendingOperationCount>0\|\|operationSyncBusyRef\.current\|\|!!queuedSnapshotRef\.current\}/);
  assert.match(endHandler, /the meeting remains active/);
});

test("clear remains server-authoritative, generation-scoped and refuses unsettled work", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const clearStart = live.indexOf("const clearSharedBoard=useCallback");
  const clearEnd = live.indexOf("},[session?.id,session?.map_id,isOwner", clearStart);
  assert.ok(clearStart >= 0 && clearEnd > clearStart);
  const clear = live.slice(clearStart, clearEnd);
  assert.match(clear, /pendingOperationsRef\.current\.length\|\|operationSyncBusyRef\.current/);
  assert.ok(clear.includes("queuedSnapshotRef.current"), "Legacy snapshot work must block clear/export until it is settled.");
  assert.ok((clear.match(/queuedSnapshotRef\\.current/g) ?? []).length >= 1 || clear.includes("queuedSnapshotRef.current"), "Queue guard must be present in the clear lifecycle.");
  assert.match(clear, /strat_meet_clear_board/);
  assert.match(clear, /strat_meet_confirm_export_and_clear_board/);
  assert.match(clear, /boardGenerationRef\.current/);
  assert.match(clear, /Old-generation operations cannot replay/);
});

test("pending queue is session-scoped, generation-checked and recovery-safe", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const operations = await read("../src/lib/strat-meet/operations.ts");
  for (const contract of [
    "readPendingOperationQueue(window.localStorage,operationStorageKey)",
    "const pendingIds=pendingOperationsRef.current.map(item=>item.operation.op_id)",
    "findAcceptedStratMeetOperations(client,sessionId,pendingIds)",
    "item.operation.board_generation!==generation",
    "preserveRecoveryCopy(annotationsRef.current,true)",
    "rebaseBoardObjects(saved.baseAnnotations,saved.annotations,confirmed.objects)",
  ]) assert.ok(live.includes(contract), "Missing queue recovery contract: " + contract);
  assert.match(operations, /export function reconcilePendingOperations/);
  assert.match(operations, /export function rebaseBoardObjects/);
  assert.match(operations, /PENDING_QUEUE_LIMITS/);
});

test("sync status and pending-work copy never describe local-only edits as cloud-saved", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  assert.match(live, /SYNCING · "\+pendingOperationCount\+" PENDING/);
  assert.match(live, /SYNCED/);
  assert.match(live, /OFFLINE · LOCAL DRAFT/);
  assert.match(live, /saved for recovery, not synced/);
  assert.match(live, /unsynced local edits · not on shared board/);
});


test("legacy session creation persists the authenticated starter identity", async () => {
  const migration = await read("../supabase/migrations/20261215200709_strat_meet_create_session_starter_identity.sql");
  assert.match(migration, /create or replace function public\.strat_meet_create_session\(\s*p_team_id uuid,\s*p_map_id text\s*\)/);
  assert.match(migration, /return public\.strat_meet_create_session_selected\(p_team_id,p_map_id,auth\.uid\(\)\)/);
});





test("Owner and IGL controller access errors take precedence while former starters remain permanent editors", async () => {
  const migration = await read("../supabase/migrations/20261215201114_strat_meet_controller_access_error_precedence.sql");
  const controllerGuard = migration.indexOf("if p_user_id=v_owner");
  const starterGuard = migration.indexOf("if p_user_id=v_session.started_by");
  assert.ok(controllerGuard >= 0 && starterGuard > controllerGuard, "current Owner/IGL status must be checked before the former-starter guard");
});
