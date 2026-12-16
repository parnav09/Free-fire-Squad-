import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeStratMeetPointer } from "../src/lib/strat-meet/realtime.ts";
import { canStartStratMeetFocusMarker, getStratMeetFocusCoachStorageKey, hasStratMeetFocusLongPressElapsed, normalizeStratMeetFocusPoint, shouldCancelStratMeetFocusPress, shouldShowStratMeetFocusCoach, STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS, STRAT_MEET_FOCUS_LONG_PRESS_MS, STRAT_MEET_FOCUS_MOVE_CANCEL_PX } from "../src/lib/strat-meet/focus-marker.ts";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Phase 2 migration creates isolated, RLS-protected live collaboration records", async () => {
  const sql = await read("../supabase/migrations/20261210120000_strat_meet_phase_two_live_collaboration.sql");
  for (const table of ["strat_meet_sessions", "strat_meet_live_state", "strat_meet_handover_requests"]) {
    assert.ok(sql.includes("create table if not exists public." + table));
    assert.ok(sql.includes("alter table public." + table + " enable row level security"));
  }
  assert.ok(sql.includes("strat_meet_one_active_session_per_team"));
  assert.ok(sql.includes("presenter_lease_expires_at"));
  assert.ok(sql.includes("jsonb_array_length(p_snapshot)>250"));
  assert.ok(sql.includes("pg_column_size(p_snapshot)>500000"));
  assert.ok(sql.includes("map_not_supported"));
});

test("Presenter authority is server-enforced and all mutations use restricted RPCs", async () => {
  const sql = await read("../supabase/migrations/20261210120000_strat_meet_phase_two_live_collaboration.sql");
  for (const rpc of ["strat_meet_create_session", "strat_meet_heartbeat", "strat_meet_commit_board", "strat_meet_takeover", "strat_meet_request_handover", "strat_meet_respond_handover", "strat_meet_end_session", "strat_meet_can_broadcast"]) {
    assert.ok(sql.includes("create or replace function public." + rpc));
    assert.ok(sql.includes("revoke all on function public." + rpc));
    assert.ok(sql.includes("grant execute on function public." + rpc));
  }
  assert.ok(sql.includes("owner_only_takeover"));
  assert.match(sql,/last_activity_at=now\(\),expires_at=now\(\)\+interval '2 hours'/);
  assert.match(sql,/current_presenter_id=v_request\.requester_id,[\s\S]*expires_at=now\(\)\+interval '2 hours'/);
  assert.ok(sql.includes("presenter_lease_not_owned"));
  assert.ok(sql.includes("handover_request_not_available"));
  assert.ok(sql.includes("realtime.messages.extension='broadcast'"));
  assert.ok(sql.includes("returns boolean language sql stable security definer set search_path=''"));
  assert.ok(sql.includes("realtime.messages.extension='presence'"));
});

test("Realtime client uses private channels, presence and sequenced snapshots", async () => {
  const client = await read("../src/lib/strat-meet/realtime.ts");
  assert.match(client, /private: true/);
  assert.match(client, /presence: \{ key: presenceKey \}/);
  assert.match(client, /presenceState/);
  assert.match(client, /board_snapshot/);
  assert.match(client, /sequence_number/);
  assert.match(client, /strat_meet_commit_board/);
});

test("Live workspace covers meeting lifecycle, presenter handover, recovery and map switching", async () => {
  const ui = await read("../src/components/StratMeetLiveControls.tsx");
  for (const label of ["Create Meeting", "Take Over", "Request to Present", "Accept", "Decline", "End Meeting", "Open Active Map"]) {
    assert.ok(ui.includes(label), "Missing live control: " + label);
  }
  assert.match(ui, /loadStratMeetOperations/);
  assert.match(ui, /replayBoardOperations/);
  assert.match(ui, /operationReady/);
  assert.match(ui, /checkpointStratMeetBoard/);
  assert.match(ui, /session.map_id!==mapId/);
  assert.match(ui, /loadStratMeetState/);
  assert.match(ui, /heartbeatStratMeet/);
  assert.match(ui, /queuedSnapshotRef/);
  assert.match(ui, /sequenceRef/);
  assert.match(ui, /onBoardAccessStateChange/);
});

test("Phase 1 map workstation remains additive and viewer mode is enforced", async () => {
  const component = await read("../src/components/StratMeet.tsx");
  const app = await read("../src/App.tsx");
  const maps = await read("../src/data/stratMeetMaps.ts");
  assert.match(component, /STRAT_MEET_MAPS/);
  assert.match(component, /runTacticalExport/);
  assert.match(component, /createStratMeetPngPagesZip/);
  assert.match(component, /createStratMeetPdfBlob/);
  assert.match(component, /const canEditCanvas = !isArchivedPreview && \(canEdit \|\| \(liveMeetingActive && canEditLiveBoard\)\) && \(!liveMeetingActive \|\| \(canEditLiveBoard && liveMapMatches\)\)/);
  assert.match(component, /<StratMeetLiveControls/);
  assert.ok(app.includes('team.membership_role === "owner" || iglUserId === sessionUserId'));
  assert.ok(app.includes("assignedIglId={iglUserId || null}"));
  for (const map of ["alpine.jpg","bermuda.png","bermuda-remastered.jpg","kalahari.jpg","nexterra.jpg","purgatory.jpg","solara.jpg"]) {
    assert.ok(maps.includes(map), "Missing original Phase 1 map reference: " + map);
  }
});

test("Disposable PostgreSQL harness exercises the real migration and authorization boundaries", async () => {
  const fixtures = await read("../scripts/strat-meet-phase-two-db-fixtures.sql");
  const db = await read("../scripts/verify-strat-meet-phase-two-db.sql");
  assert.match(fixtures, /CREATE SCHEMA auth/);
  assert.match(fixtures, /CREATE SCHEMA realtime/);
  assert.match(db, /strat_meet_create_session/);
  assert.match(db, /strat_meet_request_handover/);
  assert.match(db, /strat_meet_respond_handover/);
  assert.match(db, /strat_meet_takeover/);
  assert.match(db, /viewer broadcast unexpectedly accepted/);
  assert.match(db, /non-member can read team meeting/);
});


test("QA follow-up migration provides selected presenter, single-writer failover and authoritative camera persistence", async () => {
  const sql = await read("../supabase/migrations/20261210143000_strat_meet_presenter_camera_recovery.sql");
  for (const rpc of ["strat_meet_create_session_selected", "strat_meet_failover_to_self", "strat_meet_commit_camera"]) {
    assert.ok(sql.includes("create or replace function public." + rpc));
    assert.ok(sql.includes("revoke all on function public." + rpc));
    assert.ok(sql.includes("grant execute on function public." + rpc));
  }
  assert.match(sql, /camera_sequence_number/);
  assert.match(sql, /presenter_lease_expires_at>now\(\)/);
  assert.match(sql, /selected_presenter_not_eligible/);
  assert.match(sql, /failover_not_authorized/);
  assert.match(sql, /camera_state_out_of_range/);
});

test("Presenter selection, live-viewer locking, camera following and QA map workflow are wired into the UI", async () => {
  const controls = await read("../src/components/StratMeetLiveControls.tsx");
  const component = await read("../src/components/StratMeet.tsx");
  const maps = await read("../src/data/stratMeetMaps.ts");
  assert.match(controls, /selectedPresenterId/);
  assert.match(controls, /strat_meet_create_session_selected|createStratMeet\(supabase,teamId,mapId,presenterId\)/);
  assert.match(controls, /failoverStratMeetToSelf/);
  assert.match(controls, /commitStratMeetFocus/);
  assert.match(controls, /intent:\"settled-camera\"/);
  assert.doesNotMatch(controls, /commitStratMeetCamera\(/);
  assert.match(controls, /onCameraChange/);
  assert.match(component, /is-live-viewer/);
  assert.match(component, /LIVE · VIEW ONLY/);
  assert.match(component, /mapImageReady/);
  assert.match(component, /Clear Map/);
  assert.match(component, /fontSize/);
  const ids = [...maps.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["bermuda", "purgatory", "kalahari", "nexterra", "solara", "alpine", "bermuda-remastered"]);
});

// Trigger the Strat Meet-only CI after updating the legacy Phase 1 regression assertion.

test("object drags use transient previews and persist only after gesture completion", async () => {
  const boardObjectDrag = await read("../src/components/StratMeet.tsx");
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const realtime = await read("../src/lib/strat-meet/realtime.ts");
  const ephemeral = await read("../src/lib/strat-meet/ephemeral.ts");
  assert.ok(boardObjectDrag.includes('event_type:"object-preview"'));
  assert.ok(boardObjectDrag.includes("boardGestureActive={boardGestureActive}"));
  assert.ok(boardObjectDrag.includes("setBoardGestureActive(false)"));
  assert.ok(live.includes("if(boardGestureActive||!operationReady"));
  assert.ok(live.includes('event_type==="object-preview"'));
  assert.ok(realtime.includes('"board_object_preview"'));
  assert.ok(realtime.includes("isValidStratMeetEphemeralChannelEvent"));
  assert.ok(ephemeral.includes('"object-preview":"board_object_preview"'));
  assert.ok(ephemeral.includes("CHANNEL_EVENT[event.event_type]!==channelEvent"));
});

test("durable operations are bounded, ordered, atomic batches", async () => {
  const migration = await read("../supabase/migrations/20261212010000_strat_meet_bounded_operation_batches.sql");
  const realtime = await read("../src/lib/strat-meet/realtime.ts");
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const serverTest = await read("../scripts/verify-strat-meet-operation-concurrency.sh");
  assert.ok(migration.includes("v_count > 10"));
  assert.ok(migration.includes("operation_batch_order_invalid"));
  assert.ok(migration.includes("strat_meet_append_operation_with_history"));
  assert.ok(migration.includes("revoke all on function public.strat_meet_append_operations_batch"));
  assert.ok(realtime.includes('client.rpc("strat_meet_append_operations_batch"'));
  assert.ok(live.includes("appendStratMeetOperationsBatch"));
  assert.ok(live.includes("batchItems.length===10"));
  assert.ok(live.includes("batchPayloadBytes+operationBytes>500000"));
  assert.ok(live.includes('recordStratMeetMetric("operations_per_batch"'));
  assert.ok(serverTest.includes("atomic-batch"));
  assert.ok(serverTest.includes("DUPLICATE_BATCH"));
});

test("ephemeral object previews are authorized only for active editors", async () => {
  const policy = await read("../supabase/migrations/20261212011000_strat_meet_object_preview_realtime_policy.sql");
  const dbTest = await read("../scripts/verify-strat-meet-phase-two-db.sql");
  assert.ok(policy.includes("board_object_preview"));
  assert.ok(policy.includes("strat_meet_can_edit_board"));
  assert.ok(dbTest.includes('{"event":"board_object_preview"}'));
  assert.ok(dbTest.includes("revoked editor object preview broadcast was unexpectedly accepted"));
});


test("desktop cursor uses stable normalized map coordinates across transformed viewports", async () => {
  const realtime = await read("../src/lib/strat-meet/realtime.ts");
  const boardCursorCoordinates = await read("../src/components/StratMeet.tsx");
  const cameraGestures = await read("../src/lib/strat-meet/camera-gestures.ts");
  assert.match(realtime, /export function normalizeStratMeetPointer/);
  assert.match(realtime, /bounds\.width<=0\|\|bounds\.height<=0/);
  assert.match(realtime, /Math\.max\(0,Math\.min\(1,\(clientX-bounds\.left\)\/bounds\.width\)\)/);
  assert.match(realtime, /Math\.max\(0,Math\.min\(1,\(clientY-bounds\.top\)\/bounds\.height\)\)/);
  assert.match(cameraGestures, /export function shouldPublishStratMeetCursor/);
  assert.match(boardCursorCoordinates, /shouldPublishStratMeetCursor\(\{pointerType:event\.pointerType,meetingActive:liveMeetingActive,canEdit:canEditCanvas,cameraPanActive:!!\(panRef\.current\?\.pointerId===event\.pointerId/);
  assert.match(boardCursorCoordinates, /normalizeStratMeetPointer\(event\.clientX,event\.clientY,bounds\)/);
  assert.ok(boardCursorCoordinates.indexOf("shouldPublishStratMeetCursor(")<boardCursorCoordinates.indexOf("const box=selectionBoxRef.current"),"Cursor publication must run before tool-specific pointermove early returns.");
  assert.doesNotMatch(boardCursorCoordinates, /lastCursorPublishRef/);
});

test("desktop cursor broadcasts coalesce at adaptive bounded network rates", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const ephemeral = await read("../src/lib/strat-meet/ephemeral.ts");
  const metrics = await read("../src/lib/strat-meet/performance.ts");
  const adaptive = await read("../src/lib/strat-meet/adaptive-rate.ts");
  assert.match(live, /createStratMeetEphemeralCoalescer/);
  assert.match(live, /cursorCoalescerRef\.current\?\.push\(draft,adaptiveRateRef\.current\?\.snapshot\(\)\.intervalMs\?\?50\)/);
  assert.match(live, /lastObjectPreviewPublishRef\.current<\(adaptiveRateRef\.current\?\.snapshot\(\)\.intervalMs\?\?50\)/);
  assert.match(live, /getEphemeralNetworkHints/);
  assert.match(live, /sendLatencyMs/);
  assert.match(adaptive, /target=offline\?250:constrained\?180:degraded\?120:50/);
  assert.match(adaptive, /this\.hints\.saveData===true/);
  assert.match(adaptive, /healthySamples>=4/);
  assert.match(adaptive, /clamp\(Math\.round\(this\.interval\),40,250\)/);
  assert.match(live, /cursor_broadcasts_coalesced/);
  assert.match(live, /draft\.event_type!==\"cursor\"&&draft\.event_type!==\"object-preview\"/);
  assert.match(live, /object_preview_broadcasts_coalesced/);
  assert.match(live, /cursor_broadcasts_sent/);
  assert.match(live, /sendEphemeralRef\.current\(draft\)/);
  assert.match(ephemeral, /export function createStratMeetEphemeralCoalescer/);
  assert.match(ephemeral, /pending=value;onCoalesced\?\.\(value\)/);
  assert.match(ephemeral, /lastSentAt=-Infinity/);
  assert.match(metrics, /cursor_receive_to_paint_ms/);
  assert.match(metrics, /cursor_sender_to_remote_ms/);
  assert.match(metrics, /cursor_stale_events_dropped/);
});
test("desktop cursor lifecycle clears every pointer and attention event on disconnect, departure, revoke, session change and expiry", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const ephemeral = await read("../src/lib/strat-meet/ephemeral.ts");
  const realtime = await read("../src/lib/strat-meet/realtime.ts");
  assert.match(live, /setEphemeralEvents\(\[\]\)/);
  assert.match(live, /retainPresentStratMeetEphemeralEvents\(current,activeIds,sessionId\)/);
  assert.match(live, /removeStratMeetEphemeralActor\(current,event\.user_id\)/);
  assert.match(live, /retainStratMeetEphemeralSession\(current,session\.id\)/);
  assert.match(live, /pruneStratMeetEphemeralEvents\(current\)/);
  assert.match(live, /isFreshStratMeetEphemeralEvent\(event\)/);
  assert.match(ephemeral, /event_type: "cursor" \| "focus" \| "preview" \| "object-preview"/);
  assert.match(ephemeral, /MAX_AGE_MS/);
  assert.match(ephemeral, /activeActorIds\.has\(event\.actor_id\)/);
  assert.match(ephemeral, /event\.actor_id!==actorId/);
  assert.match(live, /draft\.event_type==="cursor"\?1600/);
  assert.match(live, /cursor_stale_events_dropped/);
  assert.match(realtime, /expires_at/);
});

test("remote desktop crosshairs interpolate smoothly without changing local camera and honor reduced motion", async () => {
  const boardCrosshair = await read("../src/components/StratMeet.tsx");
  const css = await read("../src/components/StratMeet.css");
  assert.match(boardCrosshair, /className=\{"strat-live-pointer strat-live-pointer-"\+event\.event_type\}/);
  assert.match(boardCrosshair, /left:String\(event\.x\*100\)\+"%"/);
  assert.match(boardCrosshair, /top:String\(event\.y\*100\)\+"%"/);
  assert.match(boardCrosshair, /1\/Math\.max\(1,zoom\)/);
  assert.match(css, /transition:left 70ms linear,top 70ms linear/);
  assert.match(css, /strat-cursor-attention-ping/);
  assert.match(css, /prefers-reduced-motion:reduce\).*strat-live-pointer-cursor/);
  assert.match(boardCrosshair, /ephemeralEvents\.filter\(event=>event\.event_type==="cursor"\|\|event\.event_type==="focus"\)/);
});

test("normalized desktop cursor coordinates are accurate, bounded and reject invalid viewport geometry", () => {
  assert.deepEqual(normalizeStratMeetPointer(200, 100, { left: 100, top: 50, width: 200, height: 100 }), { x: 0.5, y: 0.5 });
  assert.deepEqual(normalizeStratMeetPointer(50, 25, { left: 100, top: 50, width: 200, height: 100 }), { x: 0, y: 0 });
  assert.deepEqual(normalizeStratMeetPointer(400, 200, { left: 100, top: 50, width: 200, height: 100 }), { x: 1, y: 1 });
  assert.equal(normalizeStratMeetPointer(100, 50, { left: 100, top: 50, width: 0, height: 100 }), null);
  assert.equal(normalizeStratMeetPointer(Number.NaN, 50, { left: 100, top: 50, width: 200, height: 100 }), null);
});

test("Android focus marker requires an eligible single-touch background gesture and editor access", () => {
  const base = { pointerType:"touch", button:0, pointerCount:1, tool:"select", liveMeetingActive:true, canEditCanvas:true, isCanvasBackground:true };
  assert.equal(canStartStratMeetFocusMarker(base), true);
  assert.equal(canStartStratMeetFocusMarker({...base,tool:"pan"}), true);
  for (const patch of [{pointerType:"mouse"},{button:2},{pointerCount:2},{tool:"draw"},{tool:"route"},{liveMeetingActive:false},{canEditCanvas:false},{isCanvasBackground:false}]) assert.equal(canStartStratMeetFocusMarker({...base,...patch}), false);
});
test("Android focus marker uses a 450ms long press, normalized map coordinates and a 10px movement cancel boundary", () => {
  assert.equal(STRAT_MEET_FOCUS_LONG_PRESS_MS,450);
  assert.equal(STRAT_MEET_FOCUS_MOVE_CANCEL_PX,10);
  assert.equal(hasStratMeetFocusLongPressElapsed(100,549),false);
  assert.equal(hasStratMeetFocusLongPressElapsed(100,550),true);
  assert.deepEqual(normalizeStratMeetFocusPoint(200,100,{left:100,top:50,width:200,height:100}),{x:.5,y:.5});
  assert.equal(normalizeStratMeetFocusPoint(50,25,{left:100,top:50,width:200,height:100}),null,"out-of-bounds points must be rejected, not clamped");
  assert.equal(normalizeStratMeetFocusPoint(301,100,{left:100,top:50,width:200,height:100}),null);
  assert.equal(normalizeStratMeetFocusPoint(200,151,{left:100,top:50,width:200,height:100}),null);
  assert.deepEqual(normalizeStratMeetFocusPoint(430,280,{left:30,top:50,width:800,height:460}),{x:.5,y:.5},"normalized map points remain stable across different viewport bounds");
  assert.equal(normalizeStratMeetFocusPoint(100,50,{left:0,top:0,width:0,height:100}),null);
  const press={pointerId:7,x:100,y:100,mapX:.5,mapY:.5,startedAt:0};
  assert.equal(shouldCancelStratMeetFocusPress(press,7,110,100),false);
  assert.equal(shouldCancelStratMeetFocusPress(press,7,110.1,100),true);
  assert.equal(shouldCancelStratMeetFocusPress(press,8,500,500),false);
});
test("first-use focus coach mark appears only for touch editors and is persisted once per user", () => {
  assert.equal(STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS,3500);
  const eligible={liveMeetingActive:true,hasToolAccess:true,coarsePointer:true,storedValue:null};
  assert.equal(shouldShowStratMeetFocusCoach(eligible),true);
  assert.equal(shouldShowStratMeetFocusCoach({...eligible,hasToolAccess:false}),false);
  assert.equal(shouldShowStratMeetFocusCoach({...eligible,liveMeetingActive:false}),false);
  assert.equal(shouldShowStratMeetFocusCoach({...eligible,coarsePointer:false}),false);
  assert.equal(shouldShowStratMeetFocusCoach({...eligible,storedValue:"dismissed"}),false);
  assert.equal(getStratMeetFocusCoachStorageKey("user-a"),"squad-os:strat-meet:focus-coach:v1:user-a");
  assert.notEqual(getStratMeetFocusCoachStorageKey("user-a"),getStratMeetFocusCoachStorageKey("user-b"));
});
test("focus gesture lifecycle cancels pending presses on tool changes, orientation, visibility and pointer loss", async () => {
  const boardFocusLifecycle=await read("../src/components/StratMeet.tsx");
  assert.match(boardFocusLifecycle,/window\.addEventListener\("orientationchange",cancelForViewportChange\)/);
  assert.match(boardFocusLifecycle,/window\.addEventListener\("resize",cancelForViewportChange\)/);
  assert.match(boardFocusLifecycle,/handleStratMeetBoardAccessState[\s\S]*?focusPressStartRef\.current=null/,"session, map and permission changes must retire pending focus gestures");
  assert.match(boardFocusLifecycle,/focusCoachGenerationRef\.current\+=1;\s*focusCoachKeyRef\.current="";\s*setFocusCoachMarkVisible\(false\)/,"session and map transitions must clear stale coach timers and overlays");
  assert.match(boardFocusLifecycle,/const hasToolAccess=canEditLiveBoard&&liveMapMatches&&!isOwner&&assignedIglId!==userId/);
  assert.match(boardFocusLifecycle,/document\.addEventListener\("visibilitychange",cancelWhenHidden\)/);
  assert.match(boardFocusLifecycle,/tool!=="select"&&tool!=="pan"\)\)cancelFocusPress\(\)/);
  assert.match(boardFocusLifecycle,/onPointerCancel=\{\(event\)\s*=>\s*\{/);
  assert.match(boardFocusLifecycle,/onLostPointerCapture=\{\(event\)\s*=>\s*\{/);
  assert.match(boardFocusLifecycle,/pointersRef\.current\.size!==1/);
  assert.match(boardFocusLifecycle,/onPointerDownCapture=\{\(event\)=>\{\s*const pending=focusPressStartRef\.current;\s*if\(event\.pointerType==="touch"&&pending&&pending\.pointerId!==event\.pointerId\)\{cancelFocusPress\(\);touchTapRef\.current=null;\}/);
  assert.match(boardFocusLifecycle,/publishFocusMarker\(pending\)/);
  assert.match(boardFocusLifecycle,/startedAt:event\.timeStamp/);
  assert.match(boardFocusLifecycle,/hasStratMeetFocusLongPressElapsed\(pending\.startedAt,event\.timeStamp\)/);
  assert.match(boardFocusLifecycle,/if\(focusPressTimerRef\.current!==undefined\)window\.clearTimeout\(focusPressTimerRef\.current\)/);
  assert.match(boardFocusLifecycle,/useEffect\(\(\)=>\(\)=>\{cancelFocusPress\(\);if\(focusCoachTimerRef\.current!==undefined\)window\.clearTimeout\(focusCoachTimerRef\.current\);\}/);
  assert.match(boardFocusLifecycle,/try\{storedValue=window\.localStorage\.getItem\(key\);\}catch\{\}/);
  assert.match(boardFocusLifecycle,/onClick=\{\(\)=>dismissFocusCoachMark\("dismissed"\)\}/);
  assert.match(boardFocusLifecycle,/focusPressStartRef\.current\?\.pointerId===event\.pointerId\)return/,"pending long-press must suppress the smaller pan slop until it completes or movement cancels it");
  assert.match(boardFocusLifecycle,/panRef\.current=null;touchTapRef\.current=null;\s*publishFocusMarker\(pending\)/,"completed long-press must not fall through to the normal touch-tap annotation action");
  assert.match(boardFocusLifecycle,/if\(elapsed&&pointersRef\.current\.size===1\)\{touchTapRef\.current=null;publishFocusMarker\(pending\);\}/);
  assert.match(boardFocusLifecycle,/shouldCancelStratMeetFocusPress\(focusPress,event\.pointerId,event\.clientX,event\.clientY\)\)\{cancelFocusPress\(\);touchTapRef\.current=null;\}/);
  assert.match(boardFocusLifecycle,/pending\.pointerId!==event\.pointerId\)\{cancelFocusPress\(\);touchTapRef\.current=null;\}/);
  assert.match(boardFocusLifecycle,/dismissFocusCoachMark\("presented"\)/);
  assert.match(boardFocusLifecycle,/STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS/);
  assert.match(boardFocusLifecycle,/focusCoachGenerationRef/);
  assert.match(boardFocusLifecycle,/focusCoachShownKeyRef\.current===key/,"coach display is tracked per signed-in user rather than a component-wide boolean");
  assert.match(boardFocusLifecycle,/localStorage\.setItem\(key,"presented"\)/,"presentation is persisted before route or meeting remount");
  assert.match(boardFocusLifecycle,/focusCoachGenerationRef\.current!==generation\|\|focusCoachKeyRef\.current!==key/);
  assert.match(boardFocusLifecycle,/matchMedia\("\(pointer: coarse\)"\)/);
  assert.match(boardFocusLifecycle,/const hasToolAccess=canEditLiveBoard&&liveMapMatches&&!isOwner&&assignedIglId!==userId/,"Owner and assigned IGL do not masquerade as newly granted Tool Access members");
  assert.match(boardFocusLifecycle,/role="status" aria-live="polite"/);
  assert.match(boardFocusLifecycle,/role="group".*aria-label=\{event\.display_name\+" shared "/);
  assert.doesNotMatch(boardFocusLifecycle,/navigator\.maxTouchPoints|"maxTouchPoints"\s+in\s+navigator/);
  const css=await read("../src/components/StratMeet.css");
  assert.match(css,/safe-area-inset-top/);
  assert.match(css,/strat-focus-coach\{pointer-events:none/);
  assert.match(css,/strat-focus-coach button\{pointer-events:auto/);
  assert.match(css,/strat-focus-coach button\{[^}]*min-height:44px/);
  assert.match(css,/strat-live-pointer-dismiss\{[^}]*width:44px;height:44px/);
  assert.match(css,/strat-focus-marker-arrive/);
  assert.match(css,/strat-focus-marker-ripple/);
  assert.match(css,/@media\(pointer:fine\).*strat-live-focus-ring/);
  assert.match(css,/prefers-reduced-motion:reduce[\s\S]*strat-live-focus-ring/);
});


test("operation retries are bounded and manual recovery preserves queued edits", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  assert.match(live, /if\(attempts>=8\)/);
  assert.match(live, /Automatic retries paused after 8 attempts/);
  assert.match(live, /retryExhaustedRef\.current=false/);
  assert.match(live, /Retry Sync/);
  assert.match(live, /meeting_not_active/);
  assert.match(live, /writePendingOperationQueue\(window\.localStorage,operationStorageKey,pendingOperationsRef\.current\)/);
});

test("Session 1 Tool Access refreshes every connected controller and revalidates on reconnect", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const boardToolAccess = await read("../src/components/StratMeet.tsx");
  const migration = await read("../supabase/migrations/20261212014000_strat_meet_snapshot_permission_guard.sql");
  const idempotentMigration = await read("../supabase/migrations/20261212015000_strat_meet_idempotent_tool_access.sql");
  const authMigration = await read("../supabase/migrations/20261212016000_strat_meet_tool_access_list_auth_guard.sql");
  const snapshotEditorMigration = await read("../supabase/migrations/20261212017000_strat_meet_snapshot_editor_authority.sql");
  const membershipLockMigration = await read("../supabase/migrations/20261212018000_strat_meet_tool_access_membership_lock.sql");
  const workflow = await read("../.github/workflows/strat-meet-phase-two.yml");
  const database = await read("../scripts/verify-strat-meet-phase-two-db.sql");
  const concurrency = await read("../scripts/verify-strat-meet-operation-concurrency.sh");
  assert.match(live, /const refreshOwnBoardPermission=async\(\)=>/);
  assert.match(live, /!boardEditAllowedRef\.current\|\|operationConflictRef\.current\|\|retryExhaustedRef\.current\)return/);
  assert.match(live, /while\(pendingOperationsRef\.current\.length&&!disposed&&boardEditAllowedRef\.current&&!operationConflictRef\.current&&batchesThisPass<maxBatchesPerPass\)/);
  assert.match(live, /const maxBatchesPerPass=5/);
  assert.match(live, /const refreshControllerToolAccess=async\(\)=>/);
  assert.match(live, /const rows=await listStratMeetToolAccess\(client,sessionId\);\s*if\(!disposed&&requestId===toolAccessRefreshSequenceRef\.current\)\{setToolAccessGrants\(rows\);setToolAccessStatus\("ready"\);\}/);
  assert.match(live, /let permissionPollTimer:number\|undefined;/);
  assert.match(live, /permissionPollTimer=window\.setInterval/);
  assert.match(live, /window\.clearInterval\(permissionPollTimer\)/);
  assert.match(live, /Permission saved, but the live notification could not be delivered/);
  assert.match(live, /permissionRefreshSequenceRef=useRef\(0\)/);
  assert.match(live, /requestId!==permissionRefreshSequenceRef\.current/);
  assert.match(live, /toolAccessRefreshSequenceRef=useRef\(0\)/);
  assert.match(live, /requestId===toolAccessRefreshSequenceRef\.current\)\{setToolAccessGrants\(rows\);setToolAccessStatus\("ready"\);\}/);
  assert.match(live, /Permission could not be verified\. Editing and pending-operation replay are paused/);
  assert.match(live, /const allowed=await refreshOwnBoardPermission\(\)/);
  assert.match(live, /message\.includes\("board_edit_not_authorized"\)\|\|message\.includes\("meeting_not_active"\)/);
  assert.match(live, /boardEditAllowedRef\.current=false;setBoardEditAllowed\(false\);\s*const localAnnotations=annotationsRef\.current/);
  assert.match(live, /if\(!allowed\|\|disposed\)return;[\s\S]{0,120}await sync\(\);\s*if\(boardEditAllowedRef\.current&&!operationConflictRef\.current\)await drain\(\)/, "Reconnect clears stale workspace errors before refreshing the durable board and replaying permitted edits.");
  assert.match(live, /const previouslyAuthorized=boardEditAllowedRef\.current;\s*const canKeepOfflineDraft=previouslyAuthorized&&hydratedOnce;\s*setOfflineDraftAllowed\(canKeepOfflineDraft\);\s*\+\+permissionRefreshSequenceRef\.current;\s*boardEditAllowedRef\.current=false/);
  assert.doesNotMatch(live, /Promise\.all\(\[refreshOwnBoardPermission\(\),refreshControllerToolAccess\(\)\]\)/);
  assert.match(live, /if\(event\.user_id===userId\)void refreshOwnBoardPermission\(\)/);
  assert.match(live, /void refreshControllerToolAccess\(\)\.catch/);
  assert.match(live, /toolAccessBusy\?\"Updating…\"/);
  assert.match(live, /toolAccessStatus==="loading"\?\"Loading…\"/);
  assert.match(live, /toolAccessStatus==="error"\?\"Unavailable\"/);
  assert.match(live, /Access list could not be verified/);
  assert.match(live, /role=\"status\" aria-live=\"polite\"/);
  assert.match(migration, /not public\.strat_meet_can_edit_board\(p_session_id\)/);
  assert.match(migration, /strat_meet_sync_active_session_igl/);
  assert.match(migration, /strat_meet_revoke_inactive_member_tool_access/);
  assert.match(idempotentMigration, /on conflict\(session_id,user_id\) do nothing/);
  assert.match(authMigration, /if v_actor is null then\s*raise exception 'authentication_required' using errcode='28000'/);
  assert.match(authMigration, /v_actor is distinct from v_owner/);
  assert.match(snapshotEditorMigration, /not public\.strat_meet_can_edit_board\(p_session_id\)/);
  assert.doesNotMatch(snapshotEditorMigration, /current_presenter_id<>auth\.uid\(\)/);
  assert.match(membershipLockMigration, /from public\.team_members tm[\s\S]*order by tm\.user_id\s+for update/);
  assert.match(membershipLockMigration, /from public\.strat_meet_sessions[\s\S]*for update/);
  assert.match(workflow, /20261212018000_strat_meet_tool_access_membership_lock\.sql/);
  assert.match(live, /if\(session&&!canEditBoard\)/);
  assert.match(live, /session\.map_id!==mapId\|\|!canEditBoard\|\|connection!=="online"/);
  assert.match(live, /annotations:queuedSnapshotRef\.current/);
  assert.match(live, /const hasLocalWork=pendingOperationsRef\.current\.length>0\|\|!!queuedSnapshotRef\.current\|\|hasChangedSnapshot/);
  assert.match(live, /preserveRecoveryCopy\(localAnnotations,true\)/);
  assert.match(live, /Unsent local edits · saved for recovery, not synced/);
  assert.match(live, /preserveRecoveryCopy\(localAnnotations,true\)/);
  assert.match(live, /savedRecovery\?\.requiresManualRecovery===true/);
  assert.match(live, /connection!==\"online\"&&offlineDraftAllowed/);
  assert.match(live, /session\.map_id===mapId&&!operationConflict&&\(boardEditAllowed\|\|\(connection!==\"online\"&&offlineDraftAllowed\)\)/);
  assert.match(live, /boardEditAllowed&&connection===\"online\"&&operationConflict&&\(pendingOperationCount>0\|\|!!queuedSnapshotRef\.current\)/);
  assert.match(live, /requiresManualRecovery:connection!==\"online\"/);
  assert.match(live, /OFFLINE · LOCAL DRAFT/);
  assert.match(live, /offline edits · saved for recovery, not synced/);
  assert.match(live, /Offline edits are preserved for recovery\. Review and rebase them deliberately/);
  assert.match(live, /const previouslyAuthorized=boardEditAllowedRef\.current/);
  assert.match(live, /requiresManualRecovery:false/);
  assert.match(live, /if\(!boardEditAllowedRef\.current\|\|connectionRef\.current!==\"online\"\)\{setNotice\(\"Reconnect and verify current Tool Access before rebasing recovered work\./);
  assert.match(live, /operationConflict&&\(pendingOperationCount>0\|\|!!queuedSnapshotRef\.current\)/);
  assert.match(boardToolAccess, /\[tool,map\?\.id,screen,canEditCanvas,liveSessionId,cancelPointerGestures\]/);
  assert.match(boardToolAccess, /setLiveSessionId\(sessionId\)/);
  assert.match(live, /onBoardAccessStateChange\(!!session,editorReady,!!session&&session\.map_id===mapId,session\?\.id\?\?null\)/);
  const boardDrag=await read("../src/components/StratMeet.tsx");
  assert.match(boardDrag, /anchorId:string/);
  assert.match(boardDrag, /anchorId:id,startClientX:event\.clientX/);
  assert.match(boardDrag, /find\(item=>item\.id===activeDrag\.anchorId\)/);
  assert.match(live, /unsynced local edits · not on shared board/);
  assert.match(live, /Unsent local edits · saved for recovery, not synced/);
  assert.doesNotMatch(live, /if\(session&&!canEditBoard\)\{queuedSnapshotRef\.current=null/);
  assert.match(live, /queuedSnapshotRef\.current&&canEditBoard\)void flushSnapshot\(\)/);
  assert.match(database, /Snapshot writes are board edits, not Presenter-only meeting controls/);
  assert.match(database, /revoked Presenter unexpectedly committed a stale legacy snapshot/);
  assert.match(database, /revoked editor unexpectedly committed an operation checkpoint/);
  assert.match(database, /revoked editor unexpectedly invoked collaborative undo/);
  assert.match(database, /revoked editor unexpectedly committed shared focus/);
  assert.match(database, /Assigned IGL grant did not authorize the player/);
  assert.match(database, /Non-controller unexpectedly granted Tool Access/);
  assert.match(database, /Non-controller unexpectedly revoked Tool Access/);
  assert.match(database, /Authenticated caller without auth\.uid unexpectedly listed Tool Access/);
  assert.match(database, /Previous IGL retained authority after reassignment/);
  assert.match(database, /Inactive team member retained Tool Access/);
  assert.match(database, /Inactive assigned IGL retained permanent edit authority/);
  assert.match(database, /Reactivated configured IGL did not regain assigned IGL authority/);
  assert.match(database, /Unauthenticated caller unexpectedly executed board authorization/);
  assert.match(concurrency, /Concurrent Owner\/IGL grants produced an inconsistent permission set/);
  assert.match(concurrency, /Concurrent membership deactivation and Tool Access grant left stale authority/);
  assert.match(concurrency, /Reactivation silently restored a grant after the membership race/);
  assert.match(concurrency, /Concurrent revocations left an inconsistent permission row/);
  assert.match(concurrency, /Owner and granted player could not commit concurrently/);
});

test("initial live editing stays locked until the shared board projection is hydrated", async () => {
  const live = await read("../src/components/StratMeetLiveControls.tsx");
  const component = await read("../src/components/StratMeet.tsx");
  assert.match(live, /const editorReady=canEditBoard&&hydrated&&operationReady&&readySessionId===session\?\.id&&!operationConflict/);
  assert.ok(live.includes('&&(connection==="online"||offlineDraftAllowed)'), "The first live edit must wait for an online Realtime channel; established offline recovery remains supported.");
  assert.match(live, /\[session\?\.id,session\?\.map_id,mapId,canEditBoard,hydrated,operationReady,readySessionId,operationConflict,connection,offlineDraftAllowed,onBoardAccessStateChange\]/);
  const liveHydrationBranch = component.slice(component.indexOf("if (liveMeetingActive) {"), component.indexOf("void (async () => {", component.indexOf("if (liveMeetingActive) {")));
  assert.doesNotMatch(liveHydrationBranch, /setAnnotations\(\[\]\)/, "The map effect must not overwrite the controller's fast hydrated projection.");
  const accessHandler = component.slice(component.indexOf("const handleStratMeetBoardAccessState"), component.indexOf("const dismissFocusCoachMark"));
  assert.match(accessHandler, /if\(active&&mapMatches&&sessionId&&liveBoardResetSessionRef\.current!==sessionId\)/);
  assert.match(accessHandler, /setAnnotations\(\[\]\)/, "Personal annotations are cleared once before shared-board hydration begins.");
});


test("durable edits broadcast immediately after database acknowledgement while journal catch-up runs in parallel", async () => {
  const source = await read("../src/components/StratMeetLiveControls.tsx");
  const drainStart = source.indexOf("const drain=async()=>");
  const ack = source.indexOf('recordStratMeetMetric("sender_action_to_server_ack_ms"', drainStart);
  const syncStart = source.indexOf("const syncPromise=sync();", drainStart);
  const broadcast = source.indexOf("await Promise.all(broadcastEvents.map(event=>broadcastStratMeetOperation", syncStart);
  const syncWait = source.indexOf("const confirmed=await syncPromise;", broadcast);
  assert.ok(drainStart >= 0 && ack > drainStart && syncStart > ack && broadcast > syncStart && syncWait > broadcast,
    "The durable peer broadcast must begin after DB acknowledgement and before waiting for journal catch-up.");
  assert.match(source, /recordStratMeetMetric\("operation_ack_to_broadcast_ms"/);
  assert.match(source, /gestureJustEnded\?0:40\)/, "Non-gesture board changes should not sit behind a long debounce.");
});
