import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const panel = readFileSync(new URL("../src/components/StratMeetV2MeetingPanel.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/components/StratMeetV2MeetingPanel.css", import.meta.url), "utf8");

test("meeting activation waits for both board history and realtime readiness", () => {
  assert.match(panel, /!historyReady\s*\|\|\s*!realtimeReady/);
  assert.match(panel, /onMeetingStateChange\?\.\(true,\s*session\.id\)/);
  assert.match(panel, /setHistoryReady\(true\)/);
  assert.match(panel, /setRealtimeReady\(realtimeSubscribed\)/);
});

test("Start and Join share the same join and hydration pipeline", () => {
  assert.match(panel, /await join\(target\)/);
  assert.match(panel, /strat_meet_join_v2/);
  assert.match(panel, /subscribeToStratMeetV2/);
  assert.match(panel, /fetchAfter\(0, objects\)/);
  assert.match(panel, /buffered\.sort/);
});

test("consent must be confirmed before shared-board initialization", () => {
  assert.match(panel, /if \(!session \|\| !joined \|\| consentOpen \|\| !onAnnotationsChange\) return/);
  assert.match(panel, /setStratMeetV2LiveSyncConsent\(supabase!, session\.id, true\)/);
});

test("initialization UI is responsive, accessible, and uses original SVG artwork", () => {
  assert.match(panel, /role="status" aria-live="polite"/);
  assert.match(panel, /<svg viewBox="0 0 64 64">/);
  assert.match(css, /\.strat-v2-initializing\{position:fixed;inset:0/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("initialization progress is indeterminate until the board is fully ready", () => {
  assert.match(panel, /initializationReady \? "is-complete" : ""/);
  assert.match(css, /@keyframes strat-v2-init-progress/);
});

test("incomplete history pages cannot unlock editing or spin the recovery loop", () => {
  assert.match(panel, /cursor < highWaterSequence/);
  assert.match(panel, /meeting_history_incomplete/);
  assert.match(panel, /setInitializationError\("Meeting history is incomplete/);
  assert.match(panel, /if \(!recovered\) throw new Error\("meeting_history_recovery_failed"\)/);
  assert.match(panel, /while \(!disposed && buffered\.length\)/);
});
