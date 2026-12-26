# Strat Meet Rebuild — Complete Product & Engineering Blueprint

> Status: Planning document only. No implementation, schema migration, production database operation, merge, or deployment is authorized by this document.
>
> Repository: `parnav09/Free-fire-Squad-`
>
> Product context: SQUAD OS is a fan-made team app for the virtual mobile game Free Fire. Terms such as zone, weapon, and damage refer only to in-game tactics.

## 0. Working Agreement and Safety Gates

- The project owner works from an Android phone and is a beginner. Give instructions in simple Hindi (Devanagari) with English technical terms, one actionable step at a time, including exact tap/paste directions when needed.
- Never request passwords, API keys, service-role keys, connection strings, exports, or private data. The repository is public: never commit secrets, database exports, or private data.
- Work in phases and create one PR per phase. After each phase, stop and wait for the exact approval message `approved phase N`.
- Never merge, deploy to production, or apply a migration to production without the separate exact message `approved for production`.
- Never claim a feature or check works unless the relevant check was actually run. Report exact results, exact head commit SHA, and Vercel preview URL/status where applicable. Mark unavailable evidence UNVERIFIED.
- Do not start design or implementation until the owner confirms that the old Strat Meet database objects have been removed.
- Do not touch Scores, Scrims, Tournament, Characters, Pets, Evolution, or Player Overview.
- Keep these existing assets and navigation coverage: `public/maps/full-map/` (seven maps), `src/data/stratMeetMaps.ts`, `src/data/stratMeetAssetLibrary.ts`, the navigation entry, and its regression test.
- Replace the placeholder screen only after Phase 3 is approved.
- Use new names and new architecture. Do not reuse retired implementation code or retired database object names.

## 1. Product Definition

Strat Meet is a real-time shared tactical map room for a team of four to five players.

### Main flow
1. A team member opens Strat Meet and selects a map.
2. A team member starts one active meeting for the team.
3. Other team members can join the active meeting.
4. Every participant sees the same map and shared board.
5. Every participant has the same editing tools: pen, zone circle, marker, route, and eraser.
6. An edit made by any participant appears on every participant's map in real time.
7. The team owner (IGL) can end the meeting and clear the board.

### Follow / spectator behavior
- Follow opens the list of people currently in the meeting.
- Selecting a player makes the current user a spectator of that player.
- A spectator mirrors the followed player's map position, zoom, chosen tool and color, in-progress stroke/zone, and pointer in real time.
- Multiple people may follow one player.
- While following, the map is a read-only mirror. Local map input is locked; the spectator's own cursor and drawing are not published; visible tools are disabled.
- Show a clear `Watching P1` bar with a Stop action.
- Touching or moving the map stops following and shows a short notice.
- If the followed player leaves, following stops with a notice.
- Following a player who is already following someone else is blocked. The list must show the chain, e.g. `P2 → P1`.
- The followed player is not interrupted; they only see a small watcher count, e.g. `2 watching`.

## 2. Design System — Extract, Do Not Invent

Before designing, inspect the repository and document the actual design tokens and reusable components:
- Colors, gradients, fonts, font sizes, radii, spacing, borders, shadows, glow.
- Icon library and icon conventions.
- Button, card, sheet, toggle, tab, tooltip, and form-control styles.
- Existing CSS variables, theme providers, and responsive breakpoints.
- Existing Hindi/English localization approach and message tone.

The visual direction is the existing dark AMOLED neon app style (page background approximately `#05060b`, cyan and violet accents), but the repository's actual tokens are authoritative. Do not invent a new palette, font, or component style. Record exact source file paths in the design deliverable.

Assign each of the four to five players a fixed, color-blind-friendly color drawn from the existing app palette. The same player's color must identify their cursor, label, and list avatar on every client.

## 3. Design Phases — No Real Backend

### Phase D1 — Mobile first
Design portrait layouts for 360×640 through 430×932, including safe-area insets and thumb reach.

### Phase D2 — Desktop second
Design 1280×720 through 1920×1080, plus a 768×1024 tablet layout supporting touch and mouse together.

Both mobile and desktop are first-priority deliverables. Each design phase must provide:
- Written interaction and visual specification.
- Clickable static prototype using fake data and no Supabase.
- Prototype available from the PR's Vercel preview at `/strat-meet-design-preview`.
- Exact preview URL and READY status, if actually available.
- Screenshots and a responsive interaction audit.

### Required screens and states
- Map gallery.
- Start / join.
- Main room.
- Toolbar and tool options (color, thickness, zone radius).
- Participants and Follow list.
- Spectator mode.
- Empty, loading, hydrating, reconnecting, offline, error, meeting-ended, and kicked states.
- Latency indicator.

### Mobile layout
- Top bar: map name, latency pill, participants/Follow button.
- Bottom toolbar with the five core tools.
- Tool options and participant list in bottom sheets.
- Spectator bar pinned directly below the top bar.
- Small zoom-in, zoom-out, and reset controls clear of the toolbar.
- All touch targets at least 44×44 px, with at least 8 px spacing.
- Keep controls at least 16 px from screen edges to avoid browser edge-swipe gestures.
- Respect safe areas and on-screen keyboard.

### Desktop layout
- Left tool rail.
- Top bar.
- Right collapsible panel for tool options and participants.
- Tooltips show keyboard shortcuts.
- Hover, focus-visible, and active states for every control.
- Cursor style reflects the active tool.

### Touch and stylus input
- One finger draws with the active tool.
- Two fingers pan and pinch-zoom.
- Long press must not open the browser context menu.
- Disable double-tap zoom, pull-to-refresh, and text selection on the map surface.
- Use Pointer Events and coalesced events.
- Add palm rejection and stylus support.
- Apply `touch-action: none` to the map surface, with gesture ownership handled explicitly.

### Mouse and keyboard
- Wheel zooms around the pointer.
- Hold Space and drag, or use middle mouse, to pan.
- Shortcuts: P pen, Z zone, M marker, R route, E eraser, F Follow list, Ctrl+Z undo, Ctrl+Shift+Z redo, Esc cancel current action or stop following, +/- zoom, 0 reset.
- Full keyboard navigation and logical focus order.
- ARIA labels on controls.
- Respect `prefers-reduced-motion`.

### Collision and z-index rules
- Define and document one z-index scale.
- Sheets must never hide the active tool.
- No controls may overlap at any breakpoint.
- UI layer owns gestures first; map surface receives only unclaimed gestures.
- Drawing gestures must never trigger UI buttons; button gestures must never start drawing.
- Pinch must never draw.
- Spectator mode must visibly disable drawing.
- Deliver a control × input × state interaction matrix covering touch, mouse/trackpad, stylus, and keyboard.

## 4. Architecture — New, Single-Purpose Modules

Create a new `src/strat-room/` tree with:
- `store/`: single source of truth for room and board state.
- `channel/`: exactly one realtime channel per room; creation and cleanup live in one place.
- `sync/`: event send/receive and reconciliation.
- `follow/`: presence relationships, camera mirroring, interpolation.
- `tools/`: one small module per tool.
- `components/`: UI and canvas/map components.

### Room state machine
Explicit lifecycle:
`idle → subscribing → hydrating → ready`
and on connection loss:
`ready → reconnecting → subscribing → hydrating → ready`.

- Editing remains locked until `ready`.
- Starting a meeting must not unmount/remount the screen. Keep one screen instance and one store.
- Never create multiple channels for the same room.
- Register event handlers only after subscription readiness.

### Hydration and conflict resolution
1. Subscribe first and buffer incoming events.
2. Load the saved board from the database.
3. Apply buffered events to the loaded board.
4. Enter `ready` and unlock editing.

Every object has UUID `id`, integer `version`, and `deleted` flag. Highest version wins per object. Deletions remain as tombstones. First-start drawing, late join, and reconnect must use the same reconciliation path.

### Rendering and optimistic updates
- Drawing layer renders only from the store. No parallel drawn-object refs or duplicate React state.
- Rendering must not depend on late flags.
- Local edit appears immediately (target <16 ms / one frame), broadcasts to others, and persists in background batches.
- Failed saves are retried and surfaced visibly; never fail silently.
- High-frequency pointer, viewport, and in-progress draft data must not pass through React state.
- Use a mutable store plus requestAnimationFrame to update canvas layers; no React re-render per network event.

### Drawing performance and coordinates
- Use canvas for strokes, not hundreds of SVG nodes.
- Simplify points during drawing using Ramer–Douglas–Peucker.
- Target maximum approximately 400 points per stroke.
- Use integer coordinates in normalized map units and delta-encoded point arrays.
- Map coordinates are normalized from 0 to 1 so every device sees the same geographic area.
- Use Leaflet with CRS.Simple over existing map images, or document and benchmark an equally smooth alternative.
- Measure all seven source image dimensions. If a map is large, generate resized WebP and tiles in a build script while retaining originals; load progressively.

## 5. Realtime Plan — Supabase Broadcast + Presence

### Channel and authorization
- Exactly one private channel per room: `strat-room:<roomId>`.
- Realtime authorization depends only on (a) the user being a member of the room's team and (b) the room being active.
- Never authorize based on heartbeat, `last_seen`, or any time-based condition.
- Presence includes `userId`, name, fixed color, `following` (user ID or null), and session ID.
- Two tabs belonging to the same user count as one person in the participant list.

### Event types
- Reliable, versioned: `obj.add`, `obj.update`, `obj.delete`.
- Ephemeral: `draft` (in-progress stroke or zone), `cursor`, `view` (normalized visible rectangle and zoom), tool state (tool, color, thickness), ping/pong latency events.
- Presence reports who is in the room and following relationships.

### Follow camera behavior
- Followed player publishes the visible rectangle in normalized map coordinates.
- Follower fits their viewport to that rectangle, accounting for different device aspect ratios and screen dimensions.
- Buffer roughly 60–100 ms and interpolate to reduce jitter.
- The followed player's view/tool/draft state is sent at full rate only while at least one follower exists.

### Adaptive event rates
- View: up to 10–12 updates/second, only when changed.
- Pointer: up to 3 updates/second, only while moving.
- Draft: batches around 10 updates/second.
- Send nothing when the tab is hidden.
- Adaptive rate limiter lowers rates as active participants increase.

### Message budget
- Verify current Supabase plan limits from current documentation before implementation.
- Historical Free-plan reference was approximately 100 messages/second project-wide; treat this as unverified until checked.
- Simulate four clients and prove worst-case traffic stays below approximately 60 messages/second, counting messages sent and delivered.
- Document behavior at the limit and the point where a plan upgrade is needed.

### Latency
- Local feedback target: under 16 ms (one frame).
- Realistic network target: roughly 40–120 ms to other players; project region is `ap-southeast-1`.
- Measure with ping/pong and show a latency pill: green, amber, red.
- Acceptance target on a normal mobile connection: p50 ≤100 ms and p95 ≤200 ms.
- Never promise 10–15 ms network latency. Report measured results honestly.

### Reliability
- Automatic reconnect.
- Reconnect returns through hydration before editing resumes.
- Offline edits are queued and replayed.
- Never allow two channels for the same room.

## 6. Supabase — Additive and Safe

All new database objects use the `strat_room_` prefix. The following is a proposed design, not permission to apply it.

### Proposed tables
- `strat_room_rooms`: `team_id`, `map_id`, `owner`, `status`, `created_at`, `ended_at`.
- `strat_room_objects`: `room_id`, UUID `id`, `type`, `geometry` JSONB, `style` JSONB, `version` integer, `deleted` boolean, `created_by`, `updated_at`.

### Security and validation
- RLS: only team members can read/write room data.
- Only the owner can end a room or clear the board.
- Writes go through small validated RPC functions with payload-size limits, allowed object types, and version checks.
- Add indexes on `room_id`.
- Realtime policies follow Section 5.
- Test member and non-member access.

### Migration safety
- Migrations are additive and tested by execution on disposable PostgreSQL in CI; create minimal stand-ins for Supabase Realtime objects if needed.
- Do not apply migrations to production until the exact message `approved for production`.
- On production approval: apply migration first, verify with read-only queries, then merge code.
- Never add obsolete legacy objects merely to satisfy a build or test.

## 7. GitHub and Vercel Workflow

- One branch and one PR per phase, named `feat/strat-room-<phase>` (documentation-only planning PR may use `docs/strat-room-complete-blueprint`).
- Every PR lists changed files, behavior, exact test commands/results, and manual test steps.
- CI must run typecheck, all tests, build, and migration execution test against the exact head commit. Report skipped checks honestly.
- Every implementation/design PR should receive a Vercel preview. Report exact URL and READY status only after checking.
- No production deploy before owner merge and explicit production approval.
- Ensure SPA rewrites do not swallow static or well-known paths.
- Map assets receive long-lived cache headers; app code remains network-first so updates appear immediately.
- Every PR includes rollback instructions and explains why any migration is safe to leave in place.
- Keep the public repository free of secrets, exports, and private user data.

## 8. Phase Gates and Build Order

1. **D1:** Mobile design prototype and written spec. Stop for approval.
2. **D2:** Desktop and tablet design prototype and written spec. Stop for approval.
3. **Phase 1:** Map viewer, zoom/pan, pen on one device.
4. **Phase 2:** Room and realtime; two devices see strokes.
5. **Phase 3:** Saving, late join, refresh, reconnect; replace placeholder only after this phase is approved.
6. **Phase 4a:** Core tools and object editing.
7. **Phase 4b:** Advanced tools and layers.
8. **Phase 5:** Follow and spectator mode.
9. **Phase 6:** Performance, security review, accessibility, cleanup.

After every phase, stop and wait for `approved phase N`. No phase approval implies production approval.

## 9. Tests and Quality Assurance — Every Phase

### Unit tests
- Store: versions, tombstones, event ordering.
- Follow math: normalized rectangle to arbitrary screen sizes/aspect ratios.
- Adaptive rate limiter.
- Point simplification.

### Simulated-channel integration tests
- First-start drawing visible immediately.
- Late join receives converged board.
- Reconnect rehydrates and converges.
- Exactly one channel per room.
- Follower mirrors view.
- Tools are locked while following.
- Message count remains under budget.

### Database tests
- Execute migration on disposable PostgreSQL.
- Verify RLS for team member versus non-member.
- Verify owner-only end/clear operations.
- Verify input validation, size limits, and version checks.

### Visual and input QA
Capture screenshots at:
- 360×640
- 390×844
- 430×932
- 768×1024
- 1280×720
- 1920×1080

Check overlaps, clipped controls, safe areas, keyboard focus order, reduced motion, and the interaction matrix. Test:
- Touch.
- Mouse.
- Trackpad.
- Stylus.
- Keyboard.

Browsers:
- Chrome on Android (primary).
- Chrome and Edge on desktop.
- Safari on iPhone if available.

### Smoothness targets
- Aim for 60 fps drawing and panning on a mid-range phone profile.
- No layout shift.
- No jank when another player draws.
- Stable memory during a 30-minute meeting.
- Use 4× CPU throttling and slow-network profiles where browser tooling supports them.

### Owner's two-device checklist
For every phase, provide a short checklist usable from the owner's Android phone plus one second device. Every step must include its exact expected result. Do not claim to test the owner's physical phone; the owner's real-device test is final.

## 10. Forbidden Regression Patterns

- Remounting the screen when a meeting starts.
- More than one channel per room.
- Registering handlers before subscription is ready.
- Keeping drawn objects in React state and separate refs simultaneously.
- Gating rendering on late flags.
- Time/heartbeat-based authorization.
- Enabling edits before hydration completes.
- Per-event React re-renders.
- Silent failures.
- Claiming a fix without running the relevant check.

## 11. Required Response Before Work Starts

Before implementation:
1. Confirm the plan in simple Hindi.
2. Audit repository design tokens and component paths.
3. List the exact screens/states planned for D1.
4. Ask no more than three genuinely necessary questions.
5. Start D1 only after confirming the retired Strat Meet database objects have been removed.
6. Stop for approval after the phase.

## 12. Self-Audit and Quality Bar

At the end of every design and build phase, perform a strict self-audit.

### Approval threshold
- Weighted overall score ≥9.7/10.
- No category below 9.5/10.
- Only then request phase approval.
- If below threshold, fix defects and re-audit, up to three improvement loops. After three loops, report remaining blockers honestly.

### Categories and weights
| Category | Weight |
|---|---:|
| Functional correctness | 20% |
| Realtime sync and latency | 15% |
| Smoothness and performance | 15% |
| Ease of use and clarity | 15% |
| Visual consistency with the app | 10% |
| Responsive layout and input handling | 10% |
| Accessibility | 5% |
| Security and data integrity | 5% |
| Code quality and tests | 5% |

### Evidence rules
- Score every category from 0–10.
- Give a one-line justification and evidence: measurement, screenshot name, test name, or command output.
- A category without evidence cannot score above 9.0.
- Never round up. A score of 10 means zero defects found after adversarial testing.
- Anything not verifiable is marked UNVERIFIED and scored as if it failed.
- Never claim measurements that were not run.

### Adversarial pass
Attempt to break the work with:
- Rapid taps on every control.
- Two players drawing simultaneously.
- Orientation change mid-stroke.
- Switching tabs/apps mid-stroke.
- Network loss and recovery.
- Two tabs for one user.
- Very long strokes and 2,000 objects.
- Rapid follow/unfollow.
- Three followers on one player.
- Joining while another player is drawing.
- Followed player leaving.
- Desktop resize.
- Pinch while drawing.
- Stylus and mouse together.
- Slow device profile.

### Required per-phase audit report
a. Scores table: category, weight, score, evidence.
b. Weighted overall score.
c. Defects found, priority P0–P3, fixed or still open.
d. What keeps each category from 10.
e. Exact measurements: FPS, latency p50/p95, messages/second, bundle size, Lighthouse and axe results. Mark unavailable metrics UNVERIFIED.
f. Two-device checklist.

Never claim that the owner's real phone was tested. Give a checklist for the owner to run.

## 13. Tactical Toolset

### Shared object model and interaction contract
Every persistent tool object uses one model:
`id`, `type`, `geometry`, `style`, `version`, `owner`, `deleted`.

All tools follow the same interaction pattern:
1. Select tool.
2. Preview while dragging or placing points.
3. Commit on release/finish.
4. Esc cancels the current action.

Every object can be selected, moved, restyled, deleted, and undone. Undo/redo is per-user. All persistent changes sync live.

### Core tools — Phase 4a

1. **Select / Move / Resize / Rotate / Duplicate / Delete**
   - Finger-sized handles.
   - Desktop drag-box multi-select.
   - Mobile multi-select toggle.

2. **Pen**
   - Smooth freehand with point simplification.
   - Optional hold-still-to-snap-to-straight-line.

3. **Line**
   - Straight line.
   - Shift on desktop or a mobile toggle snaps to 15-degree increments.

4. **Arrow**
   - Single or double head.
   - Adjustable head size.
   - Straight or curved.

5. **Route**
   - Multi-waypoint path; tap/click to add points.
   - Double-tap or Enter finishes.
   - Numbered waypoints and arrowheads.
   - Solid or dashed.
   - Edit waypoints after creation.
   - Optional per-leg note, e.g. `rotate at 2:30`.

6. **Zone circle**
   - Set center and radius by drag; editable afterwards.
   - Phase label Zone 1 through Zone 9.
   - Color per phase.
   - Optional dashed next-zone style and adjustable fill opacity.
   - Show radius in meters only when map scale is verified.

7. **Markers**
   - Drop point, Rally point, Rotate, Rush, Hold/camp, Enemy seen, Danger, Sniper spot, Loot, Vehicle, Heal/revive spot, Airdrop, Watch.
   - Draw original simple vector icons. Do not use Garena artwork, characters, or logos.

8. **Text label**
   - Short text, size presets, readable background chip.
   - Must work with the on-screen keyboard.

9. **Eraser**
   - Object eraser by tap and stroke eraser by drag.
   - Wide hit area.
   - Never erase another user's objects unless owner mode explicitly allows it; owner/IGL may erase all.

### Advanced tools — Phase 4b

- Highlighter: translucent wide stroke rendered under other objects.
- Shapes: rectangle, ellipse, polygon area with translucent fill.
- Range rings: concentric circles around a point, labeled; meters only with verified scale.
- Ruler: measure between two points; show meters only with verified scale, otherwise relative units and `scale not calibrated`.
- Player tokens: draggable P1–P4/P5 token in the player's fixed color; optional route link.
- Ping: temporary shared pulse at a point, fades after about three seconds, not saved.
- Layers: visibility by type (drawings, zones, markers, tokens, text) and by player; lock objects; `show only my objects`.
- Style panel: five fixed player colors, six tactical colors, custom color; thickness S/M/L/XL; opacity; solid/dashed/dotted; fill on/off. Remember last style per tool.
- Board actions: per-user undo/redo, owner-only clear with confirmation and five-second undo toast, client-side PNG export.
- Do not build save/load strategy plans yet. Mention only as a clearly marked later idea.

### Per-tool specification required before building
For every tool, document:
- Touch gesture.
- Mouse gesture.
- Keyboard shortcut.
- Live preview.
- Commit and cancel behavior.
- Object model and sync behavior.
- Limits and validation.
- Edge cases.
- Accessibility label.
- Tests proving the behavior.

Global limits:
- About 400 points maximum per stroke.
- 2,000 objects maximum per room.
- Text maximum 80 characters.

### Map scale rule
- Never invent distances.
- Add a scale value (meters per normalized unit) per map in the map data file only when supported by a verifiable source.
- Otherwise leave scale empty and show relative units.
- Publish a seven-map table showing verified and unverified scales with sources.

## 14. Ease of Use and Clean UI

### Understand-at-a-glance targets
- Five-second rule: new user understands the purpose of the screen.
- Sixty-second rule: user can start a meeting, draw, and follow someone within one minute without a manual.
- At most two taps to start or join.
- At most two taps to follow someone.

### First-run guidance
- Three-step skippable hints: pick a tool, draw, follow.
- Friendly empty states with one clear primary action.
- Hints appear only when relevant and never block drawing.

### Tool discoverability
- Every tool has an icon and short label.
- Desktop labels always visible; mobile labels appear on long-press or in a label row.
- Desktop tooltips show shortcuts.
- Every tool has clear active state.
- Current color and thickness remain visible in one chip.

### Responsive progressive disclosure
- Mobile: at most six visible tools in bottom bar; remaining tools in a More sheet.
- Desktop: grouped tool rail and collapsible panel.
- Advanced options are one tap away; simple defaults first.
- Sensible defaults for color, thickness, and tool.
- One primary action per screen.

### Feedback and safe actions
- Show loading, saving, offline, reconnecting, someone-drawing, and watching states.
- Use the app's existing Hindi/English localization and tone.
- Errors use plain language and always provide a next step.
- Destructive actions are confirmed or undoable.
- Undo is always visible.

### Cleanliness rules
- Consistent 4/8 px spacing grid.
- One icon set.
- Existing corner radii and elevation.
- Readable text over map via contrast chips.
- No crowded areas or overlapping controls.
- No layout jumps when sheets open.
- No controls under keyboard or browser edges.

### Required collision and usability evidence
- Deliver interaction matrix: control × touch/mouse/trackpad/stylus/keyboard × state.
- Prove no control overlaps or gesture conflicts.
- Run the prototype usability script and report taps/clicks and estimated time on mobile and desktop:
  1. Start a meeting.
  2. Draw a route and a zone.
  3. Follow a player.
  4. Undo a mistake.
  5. Leave and rejoin.
- The owner repeats the same tasks on their Android phone; the owner's real-device test is final.

## Audit Tooling Plan and Known Limits

Planned tools (subject to repository dependencies and environment availability):
- Playwright: responsive screenshots, browser interaction tests, and traces.
- Lighthouse: performance, accessibility, SEO/best-practice reports for the prototype.
- axe-core: automated accessibility scans.
- Browser Performance APIs/DevTools traces: frame timing, long tasks, layout shifts, and rendering investigation.
- Browser network/CPU throttling: simulated slow network and 4× CPU slowdown.
- Vitest or the repository's existing test runner: unit and integration tests.
- Disposable PostgreSQL in CI: migration execution and database policy tests.
- Supabase Realtime simulator or controlled test clients: event ordering, presence, rate budget, and convergence.

Limits:
- Browser simulation is not a substitute for the owner's physical Android device or a second physical device.
- Simulated latency is not measured real-world latency in the Supabase project region.
- Lighthouse and axe-core cannot prove all accessibility or usability requirements.
- CPU/network throttling does not reproduce every mid-range phone thermal, GPU, or memory behavior.
- A 30-minute stability claim requires an actual timed run and recorded memory/frame evidence.
- Any tool unavailable in CI must be marked UNVERIFIED rather than silently omitted.

## Current Authorization State

This file records the requested product and engineering plan only. It does not authorize:
- D1 or D2 design work before the old database cleanup is confirmed.
- Any application code changes.
- Any Supabase migration or production query that mutates data/schema.
- Any merge or production deployment.
