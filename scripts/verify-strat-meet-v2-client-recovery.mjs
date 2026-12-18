import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Strat Meet v2 persists pending operations in a committed IndexedDB outbox", async () => {
  const source = await read("../src/lib/strat-meet-v2/offline-queue.ts");
  assert.match(source, /indexedDB\.open/);
  assert.match(source, /keyPath: \["sessionId", "opId"\]/);
  assert.match(source, /transaction\.oncomplete/);
  assert.match(source, /export async function enqueueStratMeetV2Operation/);
  assert.match(source, /export async function removeStratMeetV2QueuedOperation/);
});

test("Strat Meet v2 replays queued edits only after authorization and consent can be rechecked", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  assert.match(panel, /appendStratMeetV2Operation\(supabase, item, true\)/);
  assert.match(panel, /removeStratMeetV2QueuedOperation\(session\.id, item\.opId\)/);
  assert.match(panel, /if \(!session \|\| !joined \|\| consentOpen\) return/);
  assert.match(panel, /replayQueuedOperationsRef\.current/);
  assert.match(panel, /isRetryableStratMeetV2Error/);
});

test("Strat Meet v2 paginates operation history and recovers sequence gaps", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  assert.match(panel, /gt\("operation_sequence", cursor\)/);
  assert.match(panel, /lte\("operation_sequence", highWaterSequence\)/);
  assert.match(panel, /strat_meet_board_state_v2/);
  assert.match(panel, /range\(0, 499\)/);
  assert.match(panel, /recoverMissingOperations/);
  assert.match(panel, /status===\"SUBSCRIBED\"/);
});

test("mobile touchpad opens from map input and retains manual drawer/touchpad controls", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const touchpad = await read("../src/components/StratMeetMobileTouchpad.tsx");
  assert.match(workspace, /pointerType===\"touch\"/);
  assert.match(workspace, /setMobileTouchpadOpen\(true\)/);
  assert.match(workspace, /strat-settings-edge-tab/);
  assert.match(workspace, /strat-touchpad-toggle/);
  assert.match(touchpad, /onPointerMove/);
  assert.match(touchpad, /onPlace/);
});

test("touchpad and desktop mouse share one ephemeral Realtime cursor stream with per-player identity", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const workspace = await read("../src/components/StratMeet.tsx");
  assert.match(panel, /strat-meet-v2-cursors:/);
  assert.match(panel, /\.on\("broadcast",\s*\{event:"cursor"\}/);
  assert.match(panel, /channel\.send\(\{type:"broadcast",event:"cursor"/);
  assert.match(panel, /event:"cursor_leave"/);
  assert.match(panel, /lastPoint\)sendPoint\(lastPoint\)/);
  assert.match(panel, /joinedParticipants/);
  assert.match(panel, /joined_at\.localeCompare/);
  assert.match(panel, /aria-label=\{"Show full name: "\+name\}/);
  assert.match(workspace, /cursorPublisherRef\.current\?\.\(point\)/);
  assert.match(workspace, /onMove=\{delta=>setMobileTouchpadCursor/);
  assert.match(workspace, /strat-shared-cursor/);
  assert.doesNotMatch(panel, /strat_meet_operations_v2.*cursor/i);
});
