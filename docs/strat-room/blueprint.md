# Strat Room Canonical Blueprint

## SECTION 3 — Layout rules

- Desktop: left tool rail, right collapsible panel (tool options, participants), top bar. Tooltips show shortcuts. Hover, focus-visible and active states for every control; cursor styles per tool. Design for 1280x720 to 1920x1080 and a tablet 768x1024 that supports touch and mouse together. Mobile and desktop are both first priority.
- Touch input: one finger draws with the active tool; two fingers pan and pinch-zoom; a long press never opens the browser menu; no double-tap zoom, no pull-to-refresh, no text selection on the map (touch-action none on the map surface). Use Pointer Events with coalesced events; palm rejection; support stylus.
- Mouse and keyboard: wheel zoom at the cursor, hold Space and drag (or middle mouse) to pan; shortcuts P pen, Z zone, M marker, R route, E eraser, F follow list, Ctrl+Z undo, Ctrl+Shift+Z redo, Esc cancel the current action or stop following, +/- zoom, 0 reset. Full keyboard navigation, logical focus order, ARIA labels, prefers-reduced-motion respected.
- Interaction collision rules: one z-index scale, written down; sheets never hide the active tool; no two controls overlap at any breakpoint; drawing gestures never trigger UI buttons and buttons never trigger drawing (UI layer first, map surface second); pinch never draws; spectator mode disables drawing visibly. Produce an interaction matrix (every control x touch / mouse / keyboard x states) and check it. All touch targets at least 44x44 px with at least 8 px spacing.

## SECTION 4 — Architecture, clean, one job per part

New folder `src/strat-room/` with: store (single source of truth), channel (exactly ONE realtime channel per room, created and cleaned up in one place), sync (send and receive), follow, tools (one small file per tool), components.

Rules that prevent the old bugs:

- The room is an explicit state machine: idle -> subscribing -> hydrating -> ready (-> reconnecting -> subscribing...). Editing is locked until "ready". Starting a meeting must NOT unmount and remount the screen; one screen instance, one store.
- Hydration order: subscribe first and buffer incoming events; then load the saved board from the database; then apply the buffered events; then ready. Every object has an id (uuid), a version number and a deleted flag; highest version wins per object; deletes are kept as tombstones.
- The drawing layer renders only from the store; no separate refs or parallel state for drawn objects; rendering is not gated on anything that can be late.
- Optimistic editing: my edit shows instantly (under 16 ms), is broadcast to others, and is saved in the background in batches; a failed save is retried and shown in the UI, never silent.
- High-frequency data (pointer, viewport, in-progress stroke) never goes through React state: mutable store plus requestAnimationFrame; no React re-render per network event.
- Draw strokes on a canvas layer; simplify points while drawing (Ramer-Douglas-Peucker), at most about 400 points per stroke; normalized integer coordinates; delta-encoded point arrays.
- Map: Leaflet with CRS.Simple (or an equally smooth approach you justify) over the existing map images; measure image sizes; if large, generate resized WebP and tiles in a build script (keep originals). Coordinates are normalized (0 to 1) so every device shows the same area.

## SECTION 5 — Real-time plan, Supabase Realtime Broadcast + Presence

- One private channel per room: `strat-room:<roomId>`. Authorization (policies on realtime.messages) depends ONLY on "the user is a member of the room's team" and "the room is active". Do NOT use heartbeat, last_seen or any time-based condition.
- Events: obj.add / obj.update / obj.delete (reliable, versioned); draft (in-progress stroke or zone, not saved); cursor; view (camera: normalized visible rectangle, zoom); tool state (tool, color, thickness); ping/pong for latency. Presence: userId, name, color, following (who or null), session id. One user in two tabs counts as one person.
- Follow math: the followed player publishes the visible rectangle in normalized map coordinates; followers fit their map to it with easing; followers buffer about 60 to 100 ms and interpolate.
- Only a player who has at least one follower publishes view, tool and draft state at full rate. Rates: view up to 10 to 12 per second only on change; pointer 3 per second only when moving; draft batches about 10 per second; nothing when the tab is hidden.
- Message budget: Supabase counts messages sent AND delivered (Free plan was 100 messages/second project-wide; check current docs). Prove by simulation that the worst case with 4 clients stays under about 60 messages/second, with an adaptive rate limiter.
- Latency: local feedback within one frame; realistic targets p50 at most 100 ms, p95 at most 200 ms to other players; measure with ping/pong and show a latency pill. Do not promise 10 to 15 ms.
- Reliability: automatic reconnect, then re-enter hydrating before editing resumes; offline edits queued and replayed; never two channels for the same room.

## SECTION 10 — Forbidden patterns

These caused the old bugs:

- Remounting the screen when a meeting starts.
- More than one channel per room.
- Handlers registered before subscription is ready.
- Drawn objects kept in React state plus separate refs.
- Rendering gated on late flags.
- Authorization depending on heartbeat or time.
- Enabling edits before hydration.
- Per-event React re-renders.
- Silent failures.
- Claiming "fixed" without running the check.

## Sections 12 to 14 — Additional agreed requirements

Sections 12 to 14 (self-audit, toolset, ease of use) also apply as agreed earlier. For the design phases D1 and D2, the user's own phone review decides approval. Report "verified by me" and "needs phone verification" instead of a score.
