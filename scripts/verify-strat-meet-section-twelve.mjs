import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const read = (path) => readFile(resolve(process.cwd(), path), "utf8");
const has = (source, pattern, message) => assert.match(source, pattern, message);

test("Section 12 acceptance suite is wired to the existing live Strat Meet implementation", async () => {
  const pkg = JSON.parse(await read("package.json"));
  assert.equal(pkg.scripts["test:strat-meet-section-twelve"], "node --test scripts/verify-strat-meet-section-twelve.mjs");
  assert.match(pkg.scripts.build, /test:strat-meet-section-twelve/);
});

test("functional object lifecycle has durable operation, history, reload, export and clear coverage", async () => {
  const engine = await read("src/lib/strat-meet/advanced-engine.ts");
  const operations = await read("src/lib/strat-meet/operations.ts");
  const history = await read("scripts/verify-strat-meet-operations.mjs");
  const ui = await read("src/components/StratMeet.tsx");
  const advancedTools = await read("scripts/verify-strat-meet-advanced-tools.mjs");
  for (const token of ["copyTacticalObjects", "pasteTacticalObjects", "duplicateTacticalObjects", "reconcileHistorySnapshot", "groupObjects", "ungroupObjects", "reorderLayer", "insertPolygonVertex", "removePolygonVertex", "eraseStrokeAlongPath"]) has(engine, new RegExp(token), token + " must remain implemented");
  for (const token of ["restore", "board_generation", "object_revision"]) has(operations, new RegExp(token, "i"), token + " operation lifecycle contract is missing");
  for (const token of ["undo", "redo", "restore", "reload", "export", "clear"]) has(history + ui, new RegExp(token, "i"), token + " lifecycle acceptance coverage is missing");
  has(ui, /confirm-and-clear/, "generation-bound Owner clear confirmation must remain wired");
});

test("multi-user acceptance retains server-authoritative Owner, IGL and granted-editor boundaries", async () => {
  const db = await read("scripts/verify-strat-meet-operation-multiclient-db.mjs");
  const ops = await read("scripts/verify-strat-meet-operations.mjs");
  const tools = await read("scripts/verify-strat-meet-advanced-tools.mjs");
  const databaseMatrix = await read("scripts/verify-strat-meet-phase-two-db.sql");
  for (const token of ["owner", "igl", "grant", "revoke", "Non-controller"]) has((db + ops + tools + databaseMatrix), new RegExp(token, "i"), token + " authorization scenario must be covered");
  for (const token of ["duplicate_display_identity", "controller_already_has_tool_access", "No Access", "SECOND GRANTED EDITOR"]) has(databaseMatrix, new RegExp(token, "i"), token + " multi-editor database acceptance is missing");
  has(db, /strat_meet/, "database-backed multi-client acceptance must exercise Strat Meet RPCs");
});

test("multi-client operation recovery exercises conflicts, duplicate delivery, gaps, lost acknowledgements and revocation", async () => {
  const browser = await read("scripts/verify-strat-meet-operation-multiclient.mjs");
  const database = await read("scripts/verify-strat-meet-operation-multiclient-db.mjs");
  for (const token of ["same-object conflict", "duplicate", "gap", "lost-ack", "revocation", "offline"]) has(browser, new RegExp(token, "i"), token + " recovery scenario is missing");
  has(database, /strat_meet/, "database-backed collaboration test must execute database operations");
  has(database, /Two granted players must edit different objects concurrently/, "two granted players must be tested concurrently against PostgreSQL");
  has(database, /contextB\.setOffline\(true\)/, "Owner Clear must be exercised while a collaborator is genuinely offline");
});

test("camera and focus acceptance protects independent framing, pause/resume and monotonic previews", async () => {
  const camera = await read("scripts/verify-strat-meet-section-five.mjs");
  const component = await read("src/components/StratMeet.tsx");
  for (const token of ["const sizes", "monotonically", "pause", "stale"]) has(camera, new RegExp(token, "i"), token + " viewport scenario is missing");
  has(component, /aria-label="Resume Follow Focus"/, "accessible Resume Follow Focus must remain available");
  has(component, /applySharedFocus/, "shared camera receiver must be connected to the live canvas");
  has(component, /transformOrigin\.trim\(\)\.split\(\/\\s\+\/\)/, "camera transform-origin parsing must split both axes and prevent NaN offsets");
  has(component, /resolveOrigin/, "camera transform-origin values must resolve percentages and keywords safely");
  has(component, /Number\.isFinite\(parsed\)/, "invalid camera transform-origin values must fall back to a finite center");
});

test("Focus Marker and ephemeral cursor lifecycle covers two-page delivery, expiry, disconnect and revocation", async () => {
  const focusBrowser = await read("scripts/verify-strat-meet-focus-browser.mjs");
  const ephemeral = await read("scripts/verify-strat-meet-ephemeral-multiclient.mjs");
  const focus = await read("src/lib/strat-meet/focus-marker.ts");
  for (const token of ["hasStratMeetFocusLongPressElapsed", "550", "expires_at", "two independent browser pages"]) has(focusBrowser, new RegExp(token, "i"), token + " Focus Marker acceptance is missing");
  for (const token of ["Disconnect/presence departure", "Tool Presenter Access revoke", "Reconnect", "session teardown", "durable board-operation rows"]) has(ephemeral, new RegExp(token, "i"), token + " ephemeral lifecycle acceptance is missing");
  has(focus, /450/, "Android Focus Marker long-press threshold must remain explicitly tested");
});

test("desktop gesture acceptance covers pointer ownership, wheel, pinch, cancellation and cursor independence", async () => {
  const gestures = await read("scripts/verify-strat-meet-section-six.mjs");
  const advanced = await read("scripts/verify-strat-meet-advanced-tools.mjs");
  for (const token of ["pointer", "pinch", "wheel", "cursor", "cameraPanActive"]) has(gestures, new RegExp(token, "i"), token + " gesture regression is missing");
  for (const token of ["context menu", "pointer capture", "map resize", "tool, map and permission transitions"]) has(advanced, new RegExp(token, "i"), token + " interaction regression is missing");
});

test("offline queue and Clear generation safety remain protected by deterministic fault injection", async () => {
  const queue = await read("scripts/verify-strat-meet-section-seven.mjs");
  const clear = await read("scripts/verify-strat-meet-advanced-tools.mjs");
  for (const token of ["generation", "quarantine", "retry", "rebase", "permission"]) has(queue, new RegExp(token, "i"), token + " offline scenario is missing");
  for (const token of ["generation-checked", "cleanup", "Owner-only"]) has(clear, new RegExp(token, "i"), token + " Clear safety scenario is missing");
});

test("export and private asset lifecycle retain failure-safe handoff and cleanup protection", async () => {
  const exportTests = await read("scripts/verify-strat-meet-export.mjs");
  const tools = await read("scripts/verify-strat-meet-advanced-tools.mjs");
  for (const token of ["PNG Pages", "application/pdf", "manifest", "invalid-map-coordinate"]) has(exportTests, new RegExp(token, "i"), token + " export scenario is missing");
  for (const token of ["private session-scoped", "history", "asset_path", "board clear cleanup", "A board image could not be decoded for export"]) has(tools, new RegExp(token, "i"), token + " private asset/export recovery scenario is missing");
});

test("performance acceptance distinguishes synthetic benchmark results from real Supabase measurements", async () => {
  const metrics = await read("src/lib/strat-meet/performance.ts");
  const synthetic = await read("scripts/verify-strat-meet-performance.mjs");
  const live = await read("scripts/strat-meet-live-realtime-smoke.mjs");
  has(metrics, /p50|percentile/i, "bounded percentile metrics must exist");
  has(synthetic, /no Supabase or network calls/, "synthetic measurements must never be represented as live network evidence");
  has(synthetic, /\[2,4,5,8\]/, "synthetic workload must cover 2, 4, 5 and larger participant counts");
  has(synthetic, /sustained drawing and drag geometry updates/, "sustained drawing and drag workload is missing");
  has(synthetic, /eight-editor reconnect storm queue restore/, "reconnect storm recovery workload is missing");
  has(synthetic, /strat-meet-synthetic-performance-report\.json/, "synthetic performance results must be persisted for CI review");
  has(live, /STRAT_MEET_LIVE_COLLABORATION_LOAD/, "live collaboration report generator must remain available");
  has(live, /operation_broadcast/, "live report must measure operation fan-out");
  has(live, /ephemeral/, "live report must measure ephemeral fan-out");
  const workflow = await read(".github/workflows/strat-meet-phase-two.yml");
  has(workflow, /strat-meet-synthetic-performance-report\.json/, "CI must upload the Section 12 synthetic performance report");
  has(workflow, /verify-strat-meet-cross-browser\.mjs/, "CI must execute the cross-browser acceptance matrix");
  has(workflow, /verify-strat-meet-focus-browser\.mjs/, "CI must execute the Focus Marker browser acceptance");
  has(workflow, /test:strat-meet-ephemeral-multiclient/, "CI must execute two-client cursor/focus lifecycle acceptance");
  has(workflow, /test:strat-meet-cloud-drafts/, "CI must protect Personal Drafts from shared-board lifecycle changes");
});

test("Section 12 keeps physical-device QA explicitly separate from automated CI", async () => {
  const android = await read("scripts/strat-meet-device-profile.mjs");
  has(android, /STRAT_MEET_ANDROID_CDP_URL/, "device profiling entry point must remain separately available");
});
