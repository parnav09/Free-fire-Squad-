export type StratMeetMetricName =
  | "local_input_to_paint_ms"
  | "canvas_frame_interval_ms"
  | "sender_action_to_server_ack_ms"
  | "meeting_create_rpc_ms"
  | "meeting_permission_check_ms"
  | "meeting_realtime_auth_ms"
  | "meeting_realtime_ready_ms"
  | "meeting_start_to_board_visible_ms"
  | "meeting_start_to_edit_ready_ms"
  | "operation_cursor_read_ms"
  | "snapshot_hydration_ms"
  | "journal_catch_up_ms"
  | "database_write_rpcs_per_active_user"
  | "database_operation_rows_per_active_user"
  | "operation_rpc_ms"
  | "operation_ack_to_broadcast_ms"
  | "checkpoint_rpc_ms"
  | "remote_event_to_projection_ms"
  | "server_accepted_to_remote_projection_ms"
  | "realtime_reconnect_ms"
  | "replay_duration_ms"
  | "pending_queue_depth"
  | "operations_per_batch"
  | "shared_focus_input_to_preview_ms"
  | "shared_focus_presenter_to_follower_ms"
  | "shared_focus_receive_to_frame_ms"
  | "shared_focus_commit_rpc_ms"
  | "cursor_receive_to_paint_ms"
  | "cursor_sender_to_remote_ms"
  | "ephemeral_broadcast_ack_ms";

export type StratMeetCounterName =
  | "durable_operation_writes"
  | "durable_operation_payload_bytes"
  | "realtime_operation_payload_bytes"
  | "ephemeral_broadcasts"
  | "ephemeral_payload_bytes"
  | "operation_replay_rows"
  | "operation_conflicts"
  | "duplicate_or_gap_events"
  | "realtime_reconnects"
  | "checkpoint_writes"
  | "operation_batches"
  | "operation_retry_attempts"
  | "operation_retry_exhausted"
  | "dropped_operations"
  | "out_of_order_operation_events"
  | "durable_operation_broadcasts"
  | "durable_operation_broadcast_payload_bytes"
  | "shared_focus_preview_broadcasts"
  | "shared_focus_preview_received"
  | "shared_focus_preview_coalesced"
  | "shared_focus_preview_rate_drops"
  | "shared_focus_preview_stale_drops"
  | "shared_focus_durable_commits"
  | "shared_focus_commit_coalesced"
  | "shared_focus_sequence_conflicts"
  | "shared_focus_checkpoint_restores"
  | "cursor_broadcasts_sent"
  | "cursor_broadcasts_coalesced"
  | "object_preview_broadcasts_coalesced"
  | "cursor_broadcast_payload_bytes"
  | "cursor_stale_events_dropped"
  | "ephemeral_broadcast_failures";

const SAMPLE_LIMIT = 512;
type TimedSample = { value: number; at: number };
const samples = new Map<StratMeetMetricName, TimedSample[]>();
const counters = new Map<StratMeetCounterName, number>();
const counterEvents = new Map<StratMeetCounterName, Array<{ at: number; amount: number }>>();

export function recordStratMeetMetric(name: StratMeetMetricName, value: number): void {
  if (!Number.isFinite(value) || value < 0) return;
  const bucket = samples.get(name) ?? [];
  bucket.push({ value, at: Date.now() });
  if (bucket.length > SAMPLE_LIMIT) bucket.splice(0, bucket.length - SAMPLE_LIMIT);
  samples.set(name, bucket);
}

export function incrementStratMeetCounter(name: StratMeetCounterName, amount = 1): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  counters.set(name, (counters.get(name) ?? 0) + amount);
  const now = Date.now();
  const events = (counterEvents.get(name) ?? []).filter(event => now - event.at < 60_000);
  events.push({ at: now, amount });
  if(events.length>1024)events.splice(0,events.length-1024);
  counterEvents.set(name, events);
}

function percentile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

export function getStratMeetPerformanceSnapshot(): {
  generated_at: string;
  metrics: Partial<Record<StratMeetMetricName, {
    count: number; p50: number; p95: number | null; p99: number | null; max: number;
    scenario: string; measurement_source: "browser-local" | "network-backed" | "cross-device-clock-estimate";
    measurement_window: { started_at: string; ended_at: string; duration_ms: number };
  }>>;
  counters: Partial<Record<StratMeetCounterName, number>>;
  rates_per_minute: Partial<Record<StratMeetCounterName, number>>;
} {
  const metrics: Partial<Record<StratMeetMetricName, {
    count: number; p50: number; p95: number | null; p99: number | null; max: number;
    scenario: string; measurement_source: "browser-local" | "network-backed" | "cross-device-clock-estimate";
    measurement_window: { started_at: string; ended_at: string; duration_ms: number };
  }>> = {};
  const crossDeviceClockMetrics = new Set<StratMeetMetricName>(["server_accepted_to_remote_projection_ms","shared_focus_presenter_to_follower_ms","cursor_sender_to_remote_ms"]);
  const networkMetrics = new Set<StratMeetMetricName>([
    "sender_action_to_server_ack_ms", "meeting_create_rpc_ms", "meeting_permission_check_ms", "meeting_realtime_ready_ms", "meeting_start_to_board_visible_ms", "meeting_start_to_edit_ready_ms", "operation_rpc_ms", "operation_ack_to_broadcast_ms", "checkpoint_rpc_ms",
    "server_accepted_to_remote_projection_ms", "realtime_reconnect_ms",
    "shared_focus_commit_rpc_ms", "shared_focus_presenter_to_follower_ms",
    "cursor_sender_to_remote_ms", "ephemeral_broadcast_ack_ms",
  ]);
  for (const [name, timedValues] of samples) {
    const sorted = timedValues.map(sample => sample.value).sort((a, b) => a - b);
    const startedAt = Math.min(...timedValues.map(sample => sample.at));
    const endedAt = Math.max(...timedValues.map(sample => sample.at));
    metrics[name] = {
      count: sorted.length,
      p50: percentile(sorted, 0.5)!,
      p95: sorted.length >= 20 ? percentile(sorted, 0.95) : null,
      p99: sorted.length >= 100 ? percentile(sorted, 0.99) : null,
      max: sorted[sorted.length - 1],
      scenario: name,
      measurement_source: crossDeviceClockMetrics.has(name) ? "cross-device-clock-estimate" : networkMetrics.has(name) ? "network-backed" : "browser-local",
      measurement_window: {
        started_at: new Date(startedAt).toISOString(),
        ended_at: new Date(endedAt).toISOString(),
        duration_ms: Math.max(0, endedAt - startedAt),
      },
    };
  }
  const counterSnapshot: Partial<Record<StratMeetCounterName, number>> = {};
  const rates: Partial<Record<StratMeetCounterName, number>> = {};
  const now = Date.now();
  for (const [name, value] of counters) counterSnapshot[name] = value;
  for (const [name, events] of counterEvents) {
    const recent = events.filter(event => now - event.at < 60_000);
    counterEvents.set(name, recent);
    rates[name] = recent.reduce((total, event) => total + event.amount, 0);
  }
  return { generated_at: new Date().toISOString(), metrics, counters: counterSnapshot, rates_per_minute: rates };
}

export function resetStratMeetPerformanceMetrics(): void {
  samples.clear();
  counters.clear();
  counterEvents.clear();
}
