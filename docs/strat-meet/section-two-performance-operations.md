# Strat Meet Section 2 — Performance and live collaboration acceptance

This document defines the safe, reproducible checks for the seven Section 2 completion items. All live tests are staging-only. Do not point the load harness at production.

## 1. Adaptive transient-event pacing

The client starts at 50 ms (20 Hz) on a healthy connection. It increases the interval when browser connection hints, measured Realtime send acknowledgements, repeated send failures, queue depth, or active-peer count indicate pressure. It slows down immediately and recovers gradually after sustained healthy acknowledgements. The interval is bounded between 40 and 250 ms.

The browser's Network Information API is optional. Missing `navigator.connection` data is supported; measured Realtime acknowledgement latency and online/offline state remain available.

Run the deterministic controller suite:

```sh
npm run test:strat-meet-adaptive-rate
```

## 2. Authenticated staging Realtime and multi-editor load

Create a dedicated staging team, active Strat Meet session, and 2–8 staging accounts. Each test account must be an active team member with explicit Tool Presenter Access / board-edit permission for the test session. Do not use personal accounts or production data.

Configure these GitHub Actions secrets:

- `STRAT_MEET_SUPABASE_URL`
- `STRAT_MEET_SUPABASE_ANON_KEY`
- `STRAT_MEET_STAGING_SESSION_ID`
- `STRAT_MEET_STAGING_TEST_USERS_JSON` — JSON array of 2–8 objects with `email` and `password`; use dedicated staging-only accounts.

Configure these repository variables:

- `STRAT_MEET_ENV=staging`
- `STRAT_MEET_ALLOW_LIVE_LOAD_TEST=true`

The script authenticates each user independently, joins the real private session Realtime channel, verifies cursor and object-preview fan-out, creates/updates/deletes temporary marker objects through the revision-checked database RPC, reads back the operation journal from another authenticated client, then verifies operation broadcast fan-out. The temporary board objects are deleted in the same run. The operation journal retains its audit rows by design.

The harness supports 2–8 simultaneous editors. Each editor sends 60 cursor/object-preview events and creates, updates, then deletes 10 temporary objects (30 durable operations) using batches no larger than the server's 10-operation limit. It reports p50/p95/p99 for broadcast acknowledgements, durable batch RPC acknowledgements, and remote delivery elapsed time; it also reports payload bytes, operation rows/minute, batch RPCs per active editor, events per active editor/minute, operation throughput, fan-out counts, and channel status. A successful run writes `strat-meet-live-load-report.json`.

Run manually only against the staging session:

```sh
STRAT_MEET_ENV=staging STRAT_MEET_ALLOW_LIVE_LOAD_TEST=true \
  npm run test:strat-meet-live-realtime
```

The command requires the environment variables listed above. Missing credentials cause an explicit SKIPPED result, not a false PASS.

## 3. Region alignment audit

Configure:

- Secret `STRAT_MEET_SUPABASE_ACCESS_TOKEN`
- Secret `STRAT_MEET_VERCEL_TOKEN`
- Variable `STRAT_MEET_SUPABASE_PROJECT_REF`
- Variable `STRAT_MEET_VERCEL_PROJECT_ID`
- Optional variables `STRAT_MEET_VERCEL_TEAM_ID` and `STRAT_MEET_VERCEL_DEPLOYMENT_ID`

Run:

```sh
npm run audit:strat-meet-regions
```

The audit reads Supabase project region metadata and Vercel project region metadata; deployment metadata is included when a deployment ID is supplied. It reports ALIGNED, REVIEW_REQUIRED, INSUFFICIENT_REGION_METADATA, or SKIPPED. Known region-code mappings are explicit; unknown codes are never guessed. It writes `strat-meet-region-audit-report.json`. This is configuration alignment evidence, not proof of runtime placement or measured RTT. It does not change infrastructure or deployment settings.

## 4. Real Android frame/long-task profiling

Connect a physical Android device to a trusted local Playwright CDP endpoint, open the Squad OS staging site, sign in, and navigate to the Strat Meet board before running the profiler. Set:

- `STRAT_MEET_ANDROID_CDP_URL` — the local debugging endpoint
- Optional `STRAT_MEET_DEVICE_URL` — an HTTPS or localhost Strat Meet URL to open in the existing authenticated browser context.

Run:

```sh
npm run profile:strat-meet-android
```

The profiler records viewport/device pixel ratio, hardware concurrency, device memory when exposed, Chromium JS heap usage when available, animation-frame interval p50/p95/p99, estimated dropped frames, and long-task p95/max plus main-thread long-task occupancy (a responsiveness proxy, not OS CPU utilization). Keep the board visible during the 15-second sample and actively pan/zoom or edit during that window. Repeat during a real pan/zoom and multi-editor session to capture interaction load. This does not replace physical touch/gesture acceptance.

## 5. Measurement interpretation

- `sender_action_to_server_ack_ms`, `operation_rpc_ms`, `checkpoint_rpc_ms`, `shared_focus_commit_rpc_ms`, and `ephemeral_broadcast_ack_ms` are measured on one client around a real network request.
- Cross-device timestamps can include device clock skew. Metrics derived from server/client or sender/receiver wall clocks are labelled `cross-device-clock-estimate`; do not treat them as precise one-way network latency.
- Synthetic in-process replay benchmarks remain labelled synthetic and must not be presented as Supabase network measurements.
- Compare stable same-region results with the blueprint's initial targets: local optimistic feedback within one or two animation frames; remote operation visibility p50 around/below 100 ms and p95 around/below 250 ms. These are diagnostic targets, not internet SLAs.
- Report sample counts and measurement windows with every percentile. Do not hide misses by averaging across devices or network conditions.

## 6. Server-load tuning rules

Do not tune from synthetic replay timings. Use the authenticated staging report and preserve per-editor and per-network-condition samples. Keep durable batches at or below 10 operations and payloads bounded by the RPC contract. Keep ephemeral traffic at or below 20 Hz on healthy networks; the adaptive controller reduces it toward 4 Hz under severe pressure. If same-region remote-operation p95 exceeds 250 ms, inspect RPC latency, batch size, Realtime delivery, and client projection separately before changing one variable. If write/message rates grow without corresponding committed edits, fix the sender path rather than increasing server capacity. Repeat the same workload after each change and compare p50/p95/p99, payload bytes, operation rows/minute, batch RPCs/editor, and dropped/duplicate/gap counts. No production tuning is inferred from a missing or skipped staging report.

## 7. Infrastructure and release safety

No production region change, Vercel deployment, Supabase production migration, PR merge, or paid infrastructure change is performed by these scripts. Review any proposed region move and its cost/availability impact separately before authorizing it.
