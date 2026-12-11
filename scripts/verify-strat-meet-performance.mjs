import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

test("live board records input, server, remote, reconnect, replay and load metrics", async () => {
  const live = await readFile(new URL("../src/components/StratMeetLiveControls.tsx", import.meta.url), "utf8");
  const board = await readFile(new URL("../src/components/StratMeet.tsx", import.meta.url), "utf8");
  const realtime = await readFile(new URL("../src/lib/strat-meet/realtime.ts", import.meta.url), "utf8");
  for (const metric of ["operation_rpc_ms", "sender_action_to_server_ack_ms", "remote_event_to_projection_ms", "server_accepted_to_remote_projection_ms", "realtime_reconnect_ms", "replay_duration_ms", "pending_queue_depth", "checkpoint_rpc_ms", "operations_per_batch"]) {
    assert.ok(live.includes(metric), "missing live collaboration metric: " + metric);
  }
  assert.ok(board.includes("local_input_to_paint_ms", "canvas_frame_interval_ms"), "local canvas input frame latency is not instrumented");
  for (const counter of ["durable_operation_writes", "durable_operation_payload_bytes", "realtime_operation_payload_bytes", "ephemeral_broadcasts", "ephemeral_payload_bytes", "operation_replay_rows", "operation_conflicts", "duplicate_or_gap_events", "realtime_reconnects", "checkpoint_writes", "operation_batches", "durable_operation_broadcasts", "durable_operation_broadcast_payload_bytes"]) {
    assert.ok(live.includes(counter), "missing collaboration load counter: " + counter);
  }
});
