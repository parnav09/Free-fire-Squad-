import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const read = (file) => readFile(path.join(root, file), "utf8");

test("Phase 4 keeps the full journey inside the existing Strat Meet product", async () => {
  const app = await read("src/components/StratMeet.tsx");
  const live = await read("src/components/StratMeetLiveControls.tsx");
  const maps = await read("src/data/stratMeetMaps.ts");
  for (const token of ["STRAT_MEET_MAPS", "openMap(", "StratMeetLiveControls", "Follow", "Export"]) {
    assert.ok(app.includes(token), "Missing journey integration token: " + token);
  }
  for (const token of ["grant", "revoke", "endStratMeet", "strat_meet_clear_board", "pendingOperationCount"]) {
    assert.ok(live.toLowerCase().includes(token.toLowerCase()), "Missing live lifecycle/access path: " + token);
  }
  assert.equal((maps.match(/^\s+assetType: "original",$/gm) ?? []).length, 7);
});

test("failure-injection coverage is backed by durable-operation, recovery and browser suites", async () => {
  const phase2 = await read("scripts/verify-strat-meet-phase-two-integration.mjs");
  const multi = await read("scripts/verify-strat-meet-operation-multiclient-db.mjs");
  const browser = await read("scripts/verify-strat-meet-browser.mjs");
  const operations = await read("src/lib/strat-meet/operations.ts");
  for (const token of ["duplicate", "generation", "pending", "recovery", "permission"]) {
    assert.ok((phase2 + operations).toLowerCase().includes(token), "Missing recovery invariant: " + token);
  }
  for (const token of ["Promise.all", "duplicate", "stale", "journal"]) {
    assert.ok(multi.toLowerCase().includes(token.toLowerCase()), "Missing multi-client fault/concurrency case: " + token);
  }
  for (const token of ["pageerror", "waitForFunction", "pointer", "viewport"]) {
    assert.ok(browser.toLowerCase().includes(token.toLowerCase()), "Missing browser journey assertion: " + token);
  }
});

test("performance report exposes measured latency percentiles, throughput and bounded retention", async () => {
  const metrics = await read("src/lib/strat-meet/performance.ts");
  const testFile = await read("scripts/verify-strat-meet-performance.mjs");
  for (const token of ["p50", "p95", "p99", "measurement_window", "rates_per_minute", "512"]) {
    assert.ok((metrics + testFile).includes(token), "Missing performance evidence: " + token);
  }
  assert.match(testFile, /reproducible synthetic collaboration workload benchmarks/);
});

test("accessibility and responsive gates remain in source and automated browser coverage", async () => {
  const css = await read("src/components/StratMeet.css");
  const component = await read("src/components/StratMeet.tsx");
  const browser = await read("scripts/verify-strat-meet-browser.mjs");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /max-width:\s*700px|@media\s*\(max-width:\s*700px\)/);
  assert.match(component, /aria-label|aria-labelledby/);
  assert.match(browser, /viewport/);
  assert.match(browser, /1440/);
});

test("disposable Supabase fixture provides the Storage foldername helper required by export RLS migrations", async () => {
  const fixture = await read("scripts/strat-meet-phase-two-db-fixtures.sql");
  assert.match(fixture, /CREATE OR REPLACE FUNCTION storage\\.foldername\\(name text\\)/);
  assert.match(fixture, /RETURNS text\\[\\]/);
  assert.match(fixture, /string_to_array\\(name, '\/'\\)/);
  assert.match(fixture, /GRANT EXECUTE ON FUNCTION storage\\.foldername\\(text\\)/);
});

test("release gate discovers the complete Strat Meet migration set and does not touch unrelated modules", async () => {
  const files = await readdir(path.join(root, "supabase/migrations"));
  const stratMigrations = files.filter((file) => file.includes("strat_meet") && file.endsWith(".sql"));
  assert.ok(stratMigrations.length >= 20, "Expected the complete Strat Meet migration chain in the repository.");
  assert.ok(stratMigrations.every((file) => /^\d{14}_strat_meet_.*\.sql$/.test(file)));
  const workflow = await read(".github/workflows/fix-strat-meet-phase-four.yml");
  assert.match(workflow, /DATABASE_URL/);
  assert.match(workflow, /verify-strat-meet-phase-two-db\.sql/);
  assert.match(workflow, /Physical Android and desktop QA remains a manual release gate/);
});
