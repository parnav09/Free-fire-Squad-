# Strat Room implementation progress

## Phase 1 — D1 mobile design
- Complete; PR #288 merged into `feat/strat-room`.
- Validated head `f408369be2c0974509b119eebfb580effb918cee`; Actions run #32 (`53058233453`) SUCCESS: typecheck, build/regression and D1 browser geometry.
- Merge SHA `5d951f9b06d26beb537c7f017dc672ab6f3f49fa`.

## Phase 2 — D2 desktop and tablet
- Complete; PR #289 merged into `feat/strat-room`.
- Validated head `a5b3307d3038c3b163019c8ae86e073d7b103e43`; Actions run #45 (`53060610029`) SUCCESS: typecheck, build/regression, D1/D2 browser checks, keyboard shortcuts and viewport screenshot artifacts.
- Screenshot viewports: 360x640, 390x844, 430x932, 768x1024, 1280x720, 1920x1080.
- Merge SHA `9d8b0af3f3780c21ece379d9f6db45a525ea4c25`.

## Phase 3 — map and local canvas
- COMPLETE; PR #290 merged into `feat/strat-room` only.
- Exact tested PR head: `5f8687f5216fad85e20a955a363e150694487762`.
- GitHub Actions run #81 (`53069934793`): SUCCESS on that exact head. Typecheck, full build/regression, D1, D2, Phase 3 map/canvas browser tests and screenshot artifact upload passed.
- Integration merge SHA: `9142bf0afa5f001b1420c4be7d865c87aac411b9`.
- Implementation: seven map assets, generated WebP derivatives with original fallback, normalized 16-bit delta-encoded stroke coordinates, canvas/rAF renderer, RDP cap 400 points, one-finger draw, two-finger pan/pinch, wheel zoom and local undo.
- Renderer decision: custom uniform camera + canvas overlay instead of Leaflet CRS.Simple; documented in `docs/strat-room/phase3-renderer-decision.md`. It is justified for static raster maps with no geographic CRS/tile requirements.
- Section 10 self-check: no Realtime channel, persistence, parallel drawing store or React pointer-event state updates were added. This is still a local prototype, not multiplayer.
- **Final phone-test checklist (do at the end, before S1 sign-off):**
  1. Stylus: draw continuously, lift/re-enter, and confirm stroke endpoints and pressure-independent input behave consistently.
  2. Palm rejection: rest/touch palm while stylus is drawing; confirm touch does not start, interrupt, or commit a stroke.
  3. Pinch feel: two-finger pan/pinch in/out, move midpoint while pinching, and confirm no accidental stroke is committed.
  4. Performance: test long strokes and repeated zoom/pan on the Android phone; note lag, dropped samples, heat and memory/browser stability.
- These four items are **not verified by CI** and require user physical-device testing. Keep them open until the final end-of-project test.

## Phase 4 — room state machine and realtime foundation
- Started on branch `feat/strat-room-phase4-realtime`, based on Phase 3 integration merge `9142bf0afa5f001b1420c4be7d865c87aac411b9`.
- Scope: explicit room lifecycle, one private channel per room, subscribe-buffer-hydrate-apply ordering, versioned objects/tombstones, ping/pong latency measurement and adaptive message limiter.
- Initial runtime primitives passed GitHub Actions run #84 (`53277305046`) on exact head `72a9a0c3ba365f0138cda44f3d472be8f60f463a`: typecheck, full build/regression, D1/D2, Phase 3, and initial Phase 4 lifecycle/version/limiter/latency tests all SUCCESS. Later schema/adapter commits are not covered by run #84; a new CI run must validate the current head.\n- Added schema-aware migration file `supabase/migrations/20270102090000_strat_room_authorization.sql`, private Supabase adapter, and disposable PostgreSQL test harness. These changes are not yet CI-verified.
- Production membership schema was inspected read-only and documented in `docs/strat-room/production-membership-schema.md`. Actual membership is `public.team_members(team_id,user_id,status)`; existing `public.is_team_member(uuid)` requires `auth.uid()` and `status='active'`. Strat Room reuses it.\n- Exact table/realtime access rule: active room AND `public.is_team_member(room.team_id)`. Realtime topic must exactly equal `strat-room:` plus the room UUID; only `broadcast` and `presence` extensions are authorized for SELECT/INSERT. No heartbeat, last_seen, TTL, or time-based predicates.\n- Database migration files may be authored and tested only in disposable PostgreSQL. Do not apply to production at S1 without the exact approval phrase.
- Section 10 self-check before implementation: preserve one room channel owner, no pre-ready editing/handlers, no React state for high-frequency events, no heartbeat/time-based authorization, no silent errors, and no screen remount.

## Safety / release gates
- No Vercel preview or deployment before S1.
- Production database unchanged; no production migrations applied.
- `main` untouched; no PR into `main`.
- No Vercel/Supabase project settings or secrets changed.
