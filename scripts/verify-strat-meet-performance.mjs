import test from "node:test";
import assert from "node:assert/strict";
import { getStratMeetPerformanceSnapshot, incrementStratMeetCounter, recordStratMeetMetric, resetStratMeetPerformanceMetrics } from "../src/lib/strat-meet/performance.ts";

test("performance metrics expose bounded p50/p95/p99 summaries and counters", () => {
  resetStratMeetPerformanceMetrics();
  for (const value of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) recordStratMeetMetric("operation_rpc_ms", value);
  incrementStratMeetCounter("durable_operation_writes", 2);
  const snapshot = getStratMeetPerformanceSnapshot();
  assert.deepEqual(snapshot.metrics.operation_rpc_ms, { count: 10, p50: 5, p95: 10, p99: 10, max: 10 });
  assert.equal(snapshot.counters.durable_operation_writes, 2);
  assert.equal(snapshot.rates_per_minute.durable_operation_writes, 2);
  assert.ok(snapshot.generated_at);
});

test("invalid samples and non-positive counters are ignored", () => {
  resetStratMeetPerformanceMetrics();
  recordStratMeetMetric("operation_rpc_ms", Number.NaN);
  recordStratMeetMetric("operation_rpc_ms", -1);
  incrementStratMeetCounter("durable_operation_writes", 0);
  assert.deepEqual(getStratMeetPerformanceSnapshot().metrics, {});
  assert.deepEqual(getStratMeetPerformanceSnapshot().counters, {});
});

test("sample retention is bounded to the most recent 512 measurements", () => {
  resetStratMeetPerformanceMetrics();
  for (let value = 1; value <= 600; value++) recordStratMeetMetric("replay_duration_ms", value);
  const metric = getStratMeetPerformanceSnapshot().metrics.replay_duration_ms;
  assert.equal(metric?.count, 512);
  assert.equal(metric?.p50, 344);
  assert.equal(metric?.max, 600);
});
