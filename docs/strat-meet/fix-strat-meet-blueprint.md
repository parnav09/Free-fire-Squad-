# Fix Strat Meet — Four-Phase Deep Fix Blueprint

> **Document type:** Blueprint only. This branch contains planning/documentation only.
> **Repository:** parnav09/Free-fire-Squad-
> **Scope:** Existing Squad OS → Strat Meet → Full Map → map selection → Start Meeting → shared Tactical Board.
> **Evidence:** Both user-supplied recordings: Desktop-site mode (Android browser with Desktop Mode enabled, about 1:59) and Mobile mode (about 12:31).
> **Existing product specification:** PR #229, sections 0–17. Preserve and extend its existing product requirements; do not create a parallel board or meeting product.
> **Strict scope:** Strat Meet only. All other Squad OS modules and Drone remain out of scope.
> **Authorization boundary:** This document does not authorize live Supabase migrations, merge, production deployment, paid infrastructure changes or unrelated-module changes.

---

## 0. Mission and completion definition

Fix Strat Meet reliability using the combined evidence from both recordings. Work in four ordered phases. Each phase must include its relevant premium UI implementation and verification at the same time as its functional work. Do not postpone all UI quality work until the final phase.

Completion requires:
1. Correct meeting lifecycle and role/permission behavior.
2. Deterministic workspace hydration and recovery.
3. Reliable board persistence, acknowledgement, reconnect and stale-operation protection.
4. Stable map assets, map rendering, zoom/pan and tactical tools.
5. Premium desktop, tablet and Android behavior, including mouse, trackpad, keyboard and touch.
6. A new, fresh CI run for every implementation phase and every corrective commit.
7. Regression protection so a later phase cannot silently break an earlier phase.

A disappearing error message is not proof of a fix. Root causes must be traced in source, migrations, server functions, RLS, Realtime and runtime evidence where applicable.

### 0.1 Evidence labels

Use these labels in implementation reports:
- VIDEO-CONFIRMED: directly visible in a recording.
- USER-REPORTED: explicitly reported by the user, not necessarily visible in the recording.
- CODE-VERIFIED: confirmed by tracing current source/server/database implementation.
- TEST-VERIFIED: reproduced or ruled out by deterministic automated tests.
- DEVICE-VERIFIED: confirmed on a physical device/browser.
- HYPOTHESIS: plausible cause, not yet proven.

Do not represent a hypothesis as a root cause.

### 0.2 Recording interpretation

The first recording was captured on a phone with browser Desktop Mode ON. It is a desktop-site interaction context, not a normal phone-layout test. Do not report desktop sidebar, desktop navigation, desktop toolbar density, desktop whitespace or desktop panel arrangement as mobile bugs merely because the physical recording device was a phone.

The second recording is the mobile-mode reference for touch-first layout and mobile interaction.

Both recordings remain valid evidence for functional defects such as map asset instability, workspace loading, permission contradictions, sync state, persistence and map rendering.

---

## 1. Combined issue register

### 1.1 Common issues in both recordings

#### COMMON-01 — Intermittent map picker thumbnails

**Evidence**
- Desktop-site recording: map gallery thumbnails are visible, then appear blank when the picker is opened again.
- Mobile recording: around 03:00 the seven-map picker appears with blank thumbnails; around 05:20 thumbnails appear; around 09:20–09:50 the picker again shows blank imagery before images return.

**Investigate**
- Map gallery component, map metadata registry, thumbnail URL mapping, image component lifecycle, React keys, cache keys, asset host/CDN, lazy-loading observer, image decode failures and retries.
- Determine whether picker remount, map switching, stale async responses, cancelled requests or cache invalidation creates the blank state.
- Check actual network status, failed URL, response code, timing and cache headers where logs are available.
- Verify all seven supported maps have valid thumbnail and full-map asset mappings.

**Fix**
- Use one typed canonical registry for all seven map identities and their thumbnail/full-map assets.
- Use stable keys based on map identity, never array position or transient UI state.
- Model image states explicitly: idle, loading, loaded, failed and retrying.
- Add a premium fallback that preserves card dimensions and map identity.
- Add bounded retry; reopening the picker must not require leaving Strat Meet.
- Reuse valid cached assets and avoid needless refetch on harmless open/close.
- Cancel or ignore stale requests after map switch/unmount.
- Preserve artwork aspect ratio; never stretch or crop important tactical detail.

**Acceptance**
- Reopen picker repeatedly for every map.
- Rapidly switch maps during image loading.
- Test cold/warm cache, slow network, offline/online recovery and failed URL.
- No image remains blank indefinitely; no old map thumbnail appears under a different map.

#### COMMON-02 — Map zoom quality, rendering and viewport stability

**Evidence**
- Desktop-site recording shows overview and zoomed map views; map detail/clarity at closer zoom is a user-visible concern.
- Mobile recording shows map canvas with loading labels and later a blank/failed workspace state. This is a rendering/state concern, but does not by itself prove the same image-resolution root cause.

**Investigate**
- Actual source image dimensions, available resolution variants, format, CSS scaling, device-pixel ratio, image decoding, canvas/SVG overlays, map-stage transform and aspect ratio.
- Determine whether current map is a single raster enlarged beyond useful scale or whether a multi-resolution/tile asset pipeline actually exists. Do not assume tiles exist.
- Trace normalized coordinates through zoom, pan, rotation, resize and map aspect-ratio changes.
- Verify map bounds/clamping and object alignment.
- Profile image decode, repaint and transform performance on desktop and Android.

**Fix**
- Use the highest valid source resolution already available. If source artwork itself is insufficient, document the exact limitation and required source asset; do not invent detail or rely on fake sharpening.
- Use resolution variants/tiles only where supported by actual assets.
- Keep map image, board objects, handles and pointer coordinates in one stable map-space coordinate system.
- Preserve viewport through benign state updates, tool changes and status refresh.
- Define reliable fit-to-map, min/max zoom and pan bounds.
- Make programmatic camera changes interruptible.
- Do not apply blanket CSS transform transitions to the map stage during direct manipulation.
- Image loading must never clear annotations or falsely represent the board as empty.

**Acceptance**
- Fit map, zoom at multiple levels, pan to edges, zoom out and repeat.
- Objects remain aligned after zoom, resize and orientation change.
- Detail is appropriate to actual source resolution.
- No black/blank canvas flash during normal zoom, tool selection or status refresh.

#### COMMON-03 — Workspace, map asset and realtime states are unclear or conflated

**Evidence**
- Desktop-site recording: after leaving and returning to the app/Strat Meet, the workspace must be reopened; exact browser lifecycle cause remains to be reproduced.
- Mobile recording shows Loading Bermuda, Loading live board, Connected/syncing states and Workspace needs attention during the broader flow. A black/empty canvas is visible while loading/error states remain.
- Explicit error: “Workspace needs attention — The shared workspace could not finish loading. Your saved board data is preserved; retry in a moment.”

**Investigate**
- Full startup sequence: map selection → session lookup → authorization → snapshot/checkpoint hydration → operation replay → Realtime subscription → ready state.
- Async races, retries, cancellation and stale completions after map/session switch.
- App visibility/background/foreground, reload, browser suspension, network reconnect and auth refresh.
- Authoritative source for meeting state, workspace hydration, board sync and Realtime connection.
- Distinguish truly empty board from not-yet-hydrated, stale cached, fetch-failed or renderer-failed board.

**Fix**
- Separate state machines for meeting lifecycle, workspace hydration, map asset loading, board sync and Realtime transport.
- Define one explicit workspace readiness contract. Do not show Ready/Connected until required authoritative data and subscription steps complete.
- Add request/session/map generation guards against stale async completion.
- Add bounded retry with backoff and a manual retry action.
- On background/foreground, validate session and connection, reconcile server state and restore without destructive remount.
- Preserve a safe previously loaded local view where permitted, clearly marked stale/offline.
- Error UI must say what failed, whether local work is preserved, whether retry is possible and whether board is read-only/offline.

**Acceptance**
- Cold start, warm reopen, reload, background/foreground, auth refresh, network loss/recovery and stale-response race.
- Empty, loading, stale, offline and failed board states are distinct.
- No false Connected/Synced/Live label while workspace is unavailable.
- Recovery never silently discards saved board data.

### 1.2 Mobile-mode-specific collaboration issues

#### MOBILE-01 — Owner/IGL permission contradiction and Presenter access

**Evidence**
- Around 05:25–05:40, Presenter parnav is shown while Tool Access says No Access.
- Around 06:40–07:10, Paused · Waiting for Presenter appears while Presenter is shown online.
- Presenter selector lists active players. The video does not prove every role or server authorization path.

**Investigate**
- Owner, assigned IGL, Presenter lease, explicit Tool Access grant, active-member state and server authorization.
- UI permission selectors, RPC and RLS. Find any component that equates Presenter with the only editor or treats No Access as nobody being allowed to edit.
- Resolve IGL using authoritative user ID/team assignment, never fixed player slot or display name.
- Check Owner==IGL and multiple granted editors.

**Fix**
- Define one typed permission model with separate meeting controller, permanent Owner edit, assigned IGL edit, explicit active-member Tool Access, Presenter/focus leadership and Viewer roles.
- Owner and assigned IGL always retain board edit rights under the existing team/session authorization model.
- Additional members edit only after explicit server-confirmed grant.
- No Access means no additional player grants; it must not deny Owner/IGL.
- Presenter/focus leadership must not replace the board editor set.
- Meeting administration remains separate from editor access.
- Revocation blocks new durable writes after server confirmation; committed work remains.
- Revoked/disconnected unsent operations must not silently replay. Provide safe local recovery only where compatible with personal-draft boundaries.
- Only authorized controllers may grant/revoke access or end meeting.
- Server RPC/RLS is authoritative; hiding a button is not security.

**Acceptance**
- Owner only; IGL only; Owner==IGL; Owner and IGL different; no extra grants; one/multiple grants; grant/revoke during meeting; Presenter handover; disconnect/reconnect; member removal; stale grant.
- Verify UI and server authorization.

#### MOBILE-02 — Meeting status and Presenter presence mismatch

**Evidence**
- Paused · Waiting for Presenter appears while Presenter is online.
- Connected/syncing labels change during meeting and do not clearly communicate board readiness.

**Fix**
- Distinguish presenter unassigned, offline, reconnecting, meeting paused, workspace loading, board sync pending and realtime disconnected.
- Presence is not proof of board hydration or edit permission.
- Use freshness windows and sequence-safe event handling.
- Avoid flashing between equivalent Syncing/Synced states.
- Every status must derive from the correct authoritative subsystem.

**Acceptance**
- Presenter joins/leaves/reconnects/changes, loses authorization and is replaced.
- Delayed, duplicated and out-of-order presence events.
- No contradictory status combination.

#### MOBILE-03 — Pending board edits, cloud sync and meeting-end persistence

**Evidence**
- Around 05:50–06:30: 4 pending board edits, Retry Sync, Saved on device · cloud sync pending and Saved locally · cloud sync queued.
- Around 07:10–07:20: Clear Board confirmation/success messaging.
- Recording does not prove every pending operation was eventually accepted or rejected.

**Investigate**
- Operation journal, projection/replay, local queue, checkpoint API, snapshot compatibility and Realtime delivery.
- Determine whether live editor mutations still use a legacy snapshot writer while operation primitives exist separately.
- Verify acknowledgement and queue cleanup ordering.
- Inspect meeting end, map change, clear, permission revoke and browser close while operations are pending.

**Fix**
- One end-to-end durable operation pipeline for every board mutation.
- Operation envelope includes stable ID, actor/device, client/server sequence, session/map, schema version and board generation.
- Optimistic local rendering; authoritative server append; acknowledgement; remote projection/replay.
- Idempotent retry and duplicate suppression.
- Deterministic out-of-order handling and sequence-gap recovery.
- Bounded retry with backoff/jitter.
- Persist safe pending queue across refresh where supported; never store auth secrets in operation payload.
- Revalidate permission/session before replay.
- Meeting end settles accepted operations or preserves clearly identified local recovery data; never falsely labels unacknowledged work cloud-saved.
- Preserve snapshot compatibility until end-to-end parity and migration safety are proven.
- Never silently discard committed edits.

**Acceptance**
- Online edit, delayed ack, duplicate response, lost ack, offline, reconnect, reload, concurrent editors, end with pending edits, map switch, permission revoke and conflict.
- Assert exact accepted operation count and final projection.
- No duplicate objects or lost acknowledged operations.

#### MOBILE-04 — Clear Board generation and stale queue protection

**Evidence**
- Clear Board success message appears. The video does not establish whether a stale queued operation later replayed.

**Fix**
- Inspect server clear implementation, export confirmation, board generation/epoch, journal and queue replay.
- Clear is an atomic Owner-authorized server operation under existing product policy.
- Successful clear advances generation; old-generation operations fail closed.
- Old queue entries can never repopulate the cleared board after reconnect.
- Cancelled/failed/uncertain export or clear preserves board.
- Clearing annotations must not delete/change original map asset.
- Do not introduce permanent archive/retention behavior without explicit product approval.

**Acceptance**
- Clear with no pending operations; clear blocked by pending operations; cancel; timeout with unknown result; retry unknown result; stale queue reconnect; second client online; authorization failure.
- Cleared state is authoritative only after server confirmation.

### 1.3 Mobile-mode-specific UI and interaction

#### MOBILE-05 — Tool panels reduce usable map canvas

**Evidence**
- Route settings around 04:10–04:20, Pen/Text settings around 05:55–06:15 and selected-object actions around 06:20–06:30 occupy significant screen area.

**Fix**
- Audit every mobile tool panel.
- Use consistent compact bottom sheets/contextual inspector with clear expand/collapse/dismiss.
- Keep enough map context visible; do not hide selected object or critical map area unnecessarily.
- Preserve related panel state where appropriate.
- Keyboard must not cover text input or primary action.
- Avoid nested scroll conflicts between page, sheet and canvas.
- Move secondary actions into More tools instead of shrinking touch targets.

**Acceptance**
- Route, marker, shape/zone, text, player marker, layer, object actions and More tools.
- Portrait/landscape, keyboard open/closed, safe areas and short viewport heights.

#### MOBILE-06 — Touch gesture arbitration and page scrolling

**Investigate and fix**
- Trace event ownership across map background, objects, route handles, drawing tools, panels, toolbar and page scroll.
- Verify pointer capture/cancel/lost capture, visibility change, resize/orientation and multi-touch.
- Preserve existing pan/zoom/Focus Marker behavior; do not regress it.
- Pinch belongs to map zoom.
- One-finger pan works in intended navigation mode.
- Drawing, route placement, object drag, resize, long-press focus and panel scroll cannot accidentally trigger one another.
- Page must not scroll/exit map when user intends canvas pan.
- Pointer loss/browser interruption clears gesture state.
- Touch feedback is immediate and must not delay pointer capture.

**Acceptance**
- Pan, pinch, draw, route creation, object drag, resize, long-press, second-finger arrival, context menu, orientation change, app background and pointer cancellation.

### 1.4 Desktop-site-mode-specific verification

The first recording is a desktop-site interaction context even though captured on a phone.

#### DESKTOP-01 — Mouse, trackpad and keyboard
- Verify primary select/drag, middle-button pan, Space+primary drag, wheel zoom, trackpad wheel/pinch, right-click context menu and pointer capture.
- Right-click must not accidentally initiate pan or browser navigation.
- Context menu must not leave stale pointer state.
- Coalesce high-frequency trackpad input without excessive rendering/database writes.
- Keyboard shortcuts must not fire while typing in text fields/dialogs.
- Escape, Enter, Delete/Backspace, undo/redo and tool shortcuts respect focus and confirmation.
- Browser zoom/OS scaling must not break map coordinate mapping.

#### DESKTOP-02 — Large viewport/panels
- Preserve established wide-desktop three-column workspace and inspector/tool rail.
- Do not report desktop whitespace/sidebar/tool density as mobile defects.
- Panels must not overlap map controls, handles or canvas focus.
- Verify More, context menus, dialogs and Back.
- Hover must not shift neighboring cards or hitboxes.

#### DESKTOP-03 — Browser lifecycle
- Test tab background/foreground, reload, network switch, auth refresh and browser process recreation where practical.
- Restore selected map/session and last valid board state without claiming old connection is live.
- Distinguish intentional leave/end from browser suspension/tab closure.

---

## 2. Repository and existing implementation investigation

Before Phase 1 code changes, inspect current repository HEAD and map this blueprint to actual code. Historical PR descriptions and CI runs are context, not proof of current integration.

### 2.1 Required inspection
- src/components/StratMeet.tsx
- src/components/StratMeetLiveControls.tsx
- src/components/StratMeet.css
- All Strat Meet helpers/hooks under src/lib/strat-meet/
- Strat Meet tests and verification scripts.
- All Strat Meet migrations: session, permission, operation journal, projection, checkpoint, focus/camera and clear/export.
- RLS policies, RPC signatures, Realtime channels, membership/presence.
- Map metadata/assets, dimensions and URLs.
- Current GitHub Actions workflows and latest runs for current HEAD.

### 2.2 Existing foundations to verify, not blindly rewrite
Repository history describes partial work for Owner/IGL/Presenter, explicit Tool Access, operation journal/idempotency, projection/replay, object revisions, checkpoints, Android Focus Marker, shared viewport/Follow Focus, clear/export protection, desktop gesture fixes and CSS consolidation.

For every foundation:
1. Verify current code exists at current HEAD.
2. Verify live UI calls it.
3. Verify server function/RLS enforces it.
4. Verify end-to-end tests exercise it.
5. Mark disconnected helpers as partial, not complete.
6. Extend the existing authoritative implementation; do not create a second permission resolver, queue, journal or camera system.

### 2.3 Data compatibility
- Existing meeting sessions and board snapshots remain readable.
- Keep operation, snapshot, camera/focus sequence domains and board generation separate unless a reviewed migration proves safe consolidation.
- Migrations additive/backward-compatible wherever possible.
- No destructive production column/row rewrite without reviewed migration and tested backfill.
- Test from empty disposable DB and from supported pre-phase schema baseline.
- Test RLS/RPC for Owner, assigned IGL, granted editor, revoked editor and Viewer.
- No live Supabase migration in ordinary CI.

---

## 3. Premium UI and interaction quality gate — applies during EVERY phase

UI is not deferred to Phase 4. Every phase implements and verifies the relevant premium UI at the same time as its functional change.

### 3.1 Design source of truth
- Preserve Squad OS dark premium visual identity and existing #05060b direction.
- Preserve typography, colors, cards, controls, navigation, spacing rhythm and visual density.
- No unrelated redesign or new design system.
- Premium means precise, calm, legible, responsive and consistent—not excessive glow, blur or decoration.
- Use established vector icon family; no placeholder Unicode glyphs or plain arrow characters as final icons.
- Keep board labels concise and gaming-oriented.

### 3.2 Desktop/laptop
- Preserve established wide-desktop three-column workspace: tool rail, expansive map canvas and inspector/property area where current architecture supports it.
- Consistent default, hover, focus-visible, pressed, active, selected, disabled and busy states.
- Hover elevation restrained; no neighbor layout shift or hitbox change.
- Correct mouse, right-click, middle-button, Space+drag, wheel and trackpad behavior.
- Keyboard shortcuts documented where discoverability matters; never hijack text input.
- Focus order, Escape dismissal, dialog focus management and visible focus ring.
- Panels/menus/dialogs transitions are short and interruptible.
- Map transform remains transition-free during direct manipulation.

### 3.3 Tablet
- Map-first layout and accessible horizontal tools where appropriate.
- Property panels reachable without hiding essential map context.
- Support touch and pointer; never assume hover.
- Orientation change recalculates framing without changing stored object geometry.

### 3.4 Android phone
- Touch-first dock and safe-area-aware bottom controls.
- Practical touch targets around 44–48 CSS px where possible, with safe spacing.
- Compact bottom sheets/context inspectors.
- Keyboard-aware text editing and confirmations.
- Correct one-finger pan, pinch, drawing, route, object and Focus Marker arbitration.
- No sticky hover; immediate pressed feedback.
- Panels must not steal pointer capture or delay input.
- Preserve usable canvas; do not shrink controls into tiny glyphs.
- Respect reduced motion.

### 3.5 Motion, performance and accessibility
- Purposeful, short, interruptible transitions only.
- No flashing sync status, camera rubber-band, layout jump, accidental page scroll, clipping, overlap or hitbox mismatch.
- Local input feedback must not wait for network acknowledgement.
- Target smooth 60 fps on supported devices; measure high-refresh displays rather than assuming.
- Profile long tasks, React rerenders, layout/paint, image decode, SVG complexity and event handlers.
- Reduced motion respected.
- Icon-only controls have accessible names; semantic controls retained.
- Every phase tests relevant desktop, tablet and mobile states.

### 3.6 UI sign-off matrix in every phase
Record results at:
- Wide desktop 1920×1080.
- Standard desktop 1440×900.
- Laptop 1280×800.
- Tablet portrait/landscape 768×1024 and 1024×768 or nearest supported.
- Phone portrait 360×800 and 390×844.
- Phone landscape 844×390 or nearest supported.
- Keyboard-only.
- Mouse/trackpad.
- Touch.
- Reduced motion.
- No horizontal overflow, clipping, hidden primary action or hitbox mismatch.
- Loading, error, offline, permission denied, busy, success and empty states.

Browser screenshots/responsive automation do not replace physical Android/desktop QA. Record device QA separately.

---

## 4. Four-phase implementation sequence

The order is mandatory. A phase must pass its full gate before the next starts. If a later phase breaks an earlier one, stop, repair and rerun all affected prior-phase tests before proceeding.

## PHASE 1 — Meeting lifecycle, permissions and workspace readiness

**Goal:** Remove permission contradictions and make meeting/workspace startup and recovery deterministic.

### 1A. Baseline/root-cause map
1. Record implementation branch and exact HEAD SHA.
2. Inspect current code, migrations, RPC, RLS and Realtime.
3. Draw role/state transition map from actual code.
4. Reproduce video-confirmed symptoms where possible.
5. Identify duplicate sources of truth.
6. Document exact source paths and server calls before edits.
7. Preserve already-working Focus Marker, Follow Focus and board features.

### 1B. Permission resolver
1. Define typed separate concepts: meeting controller; Owner editor; assigned IGL editor; explicit active-member Tool Access; Presenter/focus leader; Viewer.
2. Resolve Owner/IGL by authenticated user ID and authoritative team assignment.
3. Never infer IGL from player slot or display name.
4. Handle Owner==IGL once, without duplicate identity/self-grant.
5. No Access means no extra player grants, not no Owner/IGL access.
6. UI and RPC/RLS use same policy semantics.
7. Grant/revoke controls remain controller-only.
8. Revocation blocks new writes after server confirmation; committed work remains.
9. Reject stale grants after session change, member removal or role change.
10. Audit Presenter lease/handover compatibility before changing semantics.

### 1C. Meeting lifecycle state machine
Define explicit states: idle/not started, starting, active, paused/waiting, reconnecting, ending, ended and failed/recoverable.

For every transition:
- Identify authoritative initiating action.
- Validate controller permission server-side.
- Validate session/map identity.
- Start/stop presence and Realtime subscriptions exactly once.
- Cancel stale timers, requests and obsolete async completions.
- Keep meeting status separate from workspace hydration and board sync.
- Make repeated start/end idempotent.
- Define recovery for timeout with unknown server outcome.
- Prevent old session events from changing current UI.

### 1D. Workspace initialization/recovery
1. Deterministic session lookup → authorization → snapshot/checkpoint hydration → operation state restore → Realtime subscription.
2. Define exact board-ready condition.
3. Separate map asset loading from workspace data loading.
4. Preserve selected map/session during retry.
5. Add bounded retry/manual retry.
6. On foreground return, validate session/connection and reconcile.
7. Distinguish empty, loading, stale cached, read-only/offline and failed.
8. Preserve safe local view during recoverable failure.
9. Guard stale fetch completion by request/session/map generation.
10. Error state must explain failure and recovery action.

### 1E. Phase 1 premium UI delivered alongside
- Accurate Owner/IGL/granted editor/Viewer permission states.
- Compact truthful meeting/workspace/connection statuses.
- No contradictory simultaneous labels.
- Premium skeleton, retry and restrained error treatment.
- Desktop inspector/control hierarchy preserved.
- Mobile touch controls and map visibility preserved.
- Accessible permission picker, Presenter control, retry and End controls.
- Motion never delays Start/End or permission action.

### 1F. Phase 1 tests and gate
Test role matrix including Owner==IGL; RPC/RLS allow/deny; grant/revoke; stale membership; Presenter presence/handover; every lifecycle transition; duplicate start/end; hydration ordering; stale response; background/foreground; reconnect; empty/loading/failed states; UI truthfulness; responsive matrix.

**Exit criteria**
- No contradictory permission state.
- No false Connected/Synced/Live/Ready.
- Workspace recovers without silent data loss.
- All Phase 1 tests/UI matrix pass on a fresh CI run.
- No regression to map selection, Focus Marker, Follow Focus or board interaction.

---

## PHASE 2 — Durable board sync, persistence, offline recovery and clear/end safety

**Goal:** Make every durable edit reliable across local UI, server acknowledgement, concurrency, offline and meeting lifecycle.

### 2A. Trace/unify existing foundations
1. Inspect operation journal, projection/replay, object revision RPCs, checkpoint migration and live editor mutation path.
2. Prove which path actual UI mutations call.
3. Identify any legacy snapshot writer still active.
4. Do not enable concurrent editing because helper/unit tests merely exist.
5. Use one end-to-end pipeline; no second queue/journal.
6. Preserve snapshot compatibility until parity and migration safety are proven.

### 2B. Durable operation contract
Validate stable operation ID, session/map ID, actor/device ID, client sequence, server sequence/revision, object ID/type, minimal payload, schema version, board generation and base object revision where applicable.

Support every currently implemented mutation: create, patch/update, move/transform, resize, rotate, delete, restore, reorder, layer/group changes and object geometry. A tool is not complete until all its mutations use this contract.

### 2C. Optimistic projection and acknowledgement
1. Apply local edit immediately.
2. Queue with stable operation identity.
3. Append via authoritative server RPC.
4. Reconcile server sequence/object revision.
5. Broadcast accepted operation/delta.
6. Deduplicate local echo and remote delivery.
7. Buffer out-of-order delivery and replay contiguous accepted sequence.
8. Recover sequence gaps through bounded fetch/checkpoint.
9. Distinguish pending, acknowledged, rejected, conflicted and recoverable-local.
10. Never label local-only work cloud-saved.

### 2D. Offline queue/reconnect
- Persist safe pending operations across reload where supported.
- Scope queue by user/session/map/device/generation.
- Never store auth secrets in payload.
- Bounded retry with backoff/jitter; no retry storms.
- Revalidate permission/session before replay.
- On revoke/removal/end, stop replay and present explicit outcome.
- Preserve safe local recovery only where it cannot overwrite shared state.
- Remove queue entry only after authoritative acknowledgement or explicit terminal decision.
- Expose concise queue state/count without noisy technical diagnostics.

### 2E. Checkpoint/snapshot/concurrency
- Atomic checkpoint validates session, permission, generation and operation sequence.
- Keep operation, snapshot, camera/focus sequence domains separate.
- Restore object revision metadata.
- Define deterministic same-object conflict policy.
- Preserve unrelated object edits when one object conflicts.
- Do not use blind last-write-wins for meaningful geometry changes.
- Add compaction only after measuring journal size/replay cost.
- Validate late join, reconnect, checkpoint failure and rollback.
- Preserve legacy snapshot compatibility.

### 2F. Meeting end and Clear Board
- Define accepted/pending/rejected/conflicted behavior on end.
- Never claim all saved while acknowledgements remain pending.
- End is idempotent and safe under timeout.
- Clear is distinct Owner-authorized atomic server operation.
- Respect existing export prerequisites and explicit confirmation.
- Successful clear advances board generation.
- Old-generation operations fail closed.
- Cancelled/failed/uncertain export or clear preserves board.
- Original map asset remains untouched.
- Committed edits remain until confirmed clear.

### 2G. Phase 2 premium UI delivered alongside
- Stable local-saved/syncing/synced/offline/retrying/conflict/failed states.
- No blinking equivalent states.
- Pending count reflects real queue.
- Retry busy/disabled state prevents duplicate request.
- Permission-expired/conflict states have clear next actions.
- End confirmation truthfully communicates pending work.
- Clear confirmation premium, accessible and clearly destructive without harsh styling.
- Desktop/mobile sync panels compact and non-obstructive.

### 2H. Phase 2 tests and gate
Test single/multiple editors; same/different object concurrency; duplicate IDs/acks; out-of-order events; sequence gaps; checkpoint recovery; offline queue across reload; reconnect with valid/expired permission; timeout unknown outcome; end with pending edits; clear with stale queue/generation mismatch; snapshot compatibility; Viewer/revoked RLS denial; UI truthfulness.

**Exit criteria**
- Every durable mutation uses one verified pipeline.
- Accepted edits survive reconnect/reload without duplication.
- Unacknowledged edits are never falsely cloud-saved.
- Stale operations cannot overwrite a new generation.
- End/clear safe and idempotent.
- All Phase 1 tests pass on a fresh CI run.

---

## PHASE 3 — Map assets, rendering, viewport and tactical tool integration

**Goal:** Stabilize maps and geometry; connect every existing tactical tool to the verified Phase 2 pipeline.

### 3A. Canonical map registry/assets
1. Inventory seven maps and thumbnail/full-map assets.
2. Record source, dimensions, aspect ratio, format, file size and version.
3. Ensure gallery and board use same canonical map identity.
4. Add fallback/error reporting and cache invalidation.
5. Prevent old asset/state from rendering after map switch.
6. Do not invent missing artwork detail; document source asset limitation.

### 3B. Rendering and viewport
- Trace map coordinate conversion end-to-end.
- Keep annotations, routes, player markers and focus aligned.
- Store geometry in normalized map-space, not CSS pixels.
- Define fit/min/max zoom.
- Preserve viewport across panel/tool state changes.
- Reframe on resize/orientation without changing object geometry.
- Clamp pan to valid map bounds.
- Direct manipulation remains immediate and transition-free.
- Image decode/loading cannot blank board or clear overlays.
- Use resolution/tile levels only if actual source assets support them.

### 3C. Tactical tool integration
Inventory and route every existing mutation through Phase 2 operation contract:
- Routes, waypoints, reorder, geometry and styling.
- Markers/player markers, placement, movement, edit/delete.
- Zones/polygons and currently supported vertex geometry.
- Pen/freehand and currently supported eraser.
- Text create/edit/resize/rotate/style/delete.
- Image placement and currently supported transforms.
- Select/move/resize/rotate/duplicate/lock/unlock/delete.
- Layer visibility/order and existing grouping behavior.
- Undo/redo according to current product scope.

For every tool:
1. Classify pointer-down and gesture owner.
2. Apply immediate local preview.
3. Commit one semantic durable operation at correct gesture boundary.
4. Cancel safely on pointer loss, Escape, permission change or map/session change.
5. Preserve identity and map-space geometry.
6. Use ephemeral drag preview only if supported; never persist every pointer frame.
7. Make mutations replayable and undoable according to defined semantics.
8. Do not add unrelated advanced features simply because helpers exist.

### 3D. Gesture arbitration
- Desktop: primary select/edit, middle pan, Space+primary pan, wheel/trackpad zoom, right-click context menu.
- Mobile: one-finger pan in navigation mode, pinch zoom, tool-specific drawing/route/object gestures, long-press Focus Marker.
- Panel scroll must not become map pan; map pan must not become page scroll.
- Route waypoint drag is not camera pan.
- Focus Marker must not fire during draw/object drag/pinch.
- Pointer capture/cancel/lost capture, blur, visibility, resize and orientation retire stale gestures.
- Preserve existing desktop gesture and Android Focus Marker fixes.

### 3E. Shared viewport/Follow Focus
- Audit existing normalized shared viewport implementation and camera path.
- Keep camera/focus sequence separate from board operation sequence.
- Transient previews use bounded authorized Realtime; settled viewport checkpoint persists only when required.
- Use normalized map-space rectangles/regions, not sender CSS pixels or raw zoom percentages.
- Each recipient computes framing for its own aspect ratio/safe area/zoom limits.
- Presenter input immediate; followers use one interruptible interpolator.
- Manual navigation pauses follow and shows Resume Follow.
- No camera ping-pong, rubber-band, snap or per-frame DB writes.
- Extend existing authoritative camera system; do not create a second one.

### 3F. Phase 3 premium UI delivered alongside
- Map cards: restrained 2–3 px desktop hover elevation, tiny scale, no neighbor shift, keyboard focus equivalent, touch press state.
- Gallery loading/failure preserves card geometry and premium artwork.
- Map zoom/fit/selected map/loading states consistent.
- Established vector icons and clear active/disabled states.
- Compact contextual mobile inspectors; desktop rail/inspector preserved.
- Selection handles precise and do not obscure objects.
- Short interruptible panel transitions.
- Canvas remains visual focus.
- All seven maps/tools/breakpoints get visual regression coverage.

### 3G. Phase 3 tests and gate
Test all seven assets/cache/retry/stale response; cold/warm cache and offline; zoom/pan/fit/bounds; geometry invariance across viewports; every tool mutation through operation pipeline; pointer cancellation/gesture arbitration; desktop mouse/trackpad/keyboard; Android touch/pinch/long-press; two-client Follow Focus/pause/resume/reconnect/stale event; no per-frame camera writes; premium UI screenshot/interaction assertions.

**Exit criteria**
- Map picker and canvas reliable across repeated use.
- Geometry remains aligned.
- Existing tactical tools use one durable pipeline.
- Desktop/mobile gesture ownership deterministic.
- Follow Focus integrated without competing camera path.
- Phases 1 and 2 pass on a fresh CI run.

---

## PHASE 4 — Whole Strat Meet regression, performance, resilience and release readiness

**Goal:** Verify complete Full Map journey and all prior fixes together.

### 4A. End-to-end journey
Open Strat Meet → Full Map → select each map → start meeting → verify Owner/IGL → grant/revoke Tool Access → join second client → use routes/markers/shapes/zones/pen/text → Follow Focus → disconnect/reconnect → reload/background/foreground → reconcile board → end meeting → reopen and verify saved state → test export/clear including cancellation/failure where supported.

### 4B. Failure injection
Slow/offline network; Realtime failure/rejoin; auth refresh; delayed/duplicate/out-of-order responses; RPC timeout unknown outcome; image 404/decode failure; tab suspension; concurrent edits; role revoke during gesture; meeting end with pending queue; clear with second client; stale response after map/session switch.

### 4C. Performance/server load
Measure local input-to-paint, remote operation-to-render, append/ack, reconnect/hydration, queue replay, Realtime preview rate, dropped/coalesced events, durable DB writes, payload size, checkpoint/replay size, long tasks, frame drops, React rerenders, image decode and memory growth. Test representative lower/mid-range Android and desktop. Report p50/p95/p99 where sample size permits; do not claim targets without measurements.

### 4D. Accessibility/visual quality
Keyboard-only journey; screen reader names/status; focus order/dialog management; contrast/disabled/error states; reduced motion; desktop hover/focus/pressed; tablet orientation; phone safe area/keyboard; no clipping/overlap/overflow/layout shift/hitbox mismatch; consistent premium UI across all Strat Meet surfaces.

### 4E. Release/migration readiness
- Empty disposable DB migration chain.
- Upgrade path from supported pre-phase schema.
- RLS/RPC matrix.
- No destructive schema/data change.
- Rollback/recovery plan for additive migration.
- Config assumptions documented.
- Production build and preview behavior verified.
- Physical Android and desktop QA separately recorded.
- No deploy/live migration without explicit authorization.

**Phase 4 exit criteria**
- Full end-to-end suite passes.
- Every P0/P1 issue from both recordings is fixed or explicitly documented with evidence and owner-approved deferral.
- No Phase 1–3 regression.
- Fresh CI green.
- Physical-device QA recorded.
- Migration/release notes complete.
- No unrelated modules changed.

---

## 5. Strict phase sequencing and regression lock

Mandatory order:
1. Phase 1: permissions, lifecycle and workspace readiness.
2. Phase 2: durable sync, persistence, offline/reconnect and clear/end.
3. Phase 3: maps, viewport, tools and gesture integration.
4. Phase 4: full regression, performance and release readiness.

At each phase end:
- Record exact implementation commit SHA.
- Record fresh workflow run URL/ID.
- Record tests and acceptance matrix.
- Preserve all previous-phase tests in subsequent workflows.
- Never delete/weaken a test to make a later phase pass.
- If later work breaks a previous phase, stop forward work, fix it and rerun all affected earlier suites.
- Avoid broad refactors unrelated to phase acceptance.
- Keep schema changes additive and phase-scoped.
- No unrelated module changes.

Use only these status labels: PASS, PARTIAL, FAIL, BLOCKED, NOT RUN. Do not say complete if physical QA, live-service checks or required integration remains unverified.

---

## 6. Fresh CI policy — every phase and every corrective commit

The user requires genuinely new verification, not continuing to rely on old green runs.

### 6.1 Fresh-run rules
1. Each phase produces a new commit and a new GitHub Actions run tied to that exact commit SHA.
2. Old green runs are historical context only, never proof for new code.
3. Do not use Re-run jobs/Re-run all jobs on an old workflow as the authoritative phase verification.
4. Do not reuse prior phase build output, test report, database state, browser profile or result artifact as proof.
5. Start from clean checkout of exact commit.
6. Create a new run-scoped disposable PostgreSQL database/instance for migration, RLS and RPC verification.
7. Apply complete migration chain from repository baseline in that fresh database.
8. Also test upgrade path from supported pre-phase schema.
9. Build from clean build state. Dependency cache may supply packages only; it must not supply compiled output, generated test state or old results. Include cache-independent clean build where practical.
10. Install/launch browser engines in new run as workflow requires; do not rely on old runner state.
11. Every run has unique run URL, run ID, commit SHA, phase label and test summary.
12. On failure, diagnose first causal failure, fix, commit and start a new workflow run. Do not merely rerun the old failed run.
13. Final Phase 4 run freshly executes all Phase 1–4 suites.

### 6.2 Required fresh CI stages
- Clean checkout/toolchain setup.
- Dependency integrity/install.
- TypeScript/type checks.
- Strat Meet architecture/source assertions.
- Unit tests.
- Browser/component tests.
- Responsive/interaction tests.
- Fresh disposable PostgreSQL.
- Full migrations from empty DB.
- Upgrade migration path.
- RLS/RPC authorization tests.
- Operation journal/projection/replay/checkpoint/concurrency tests.
- Realtime lifecycle/event integration harness.
- Clean production build.
- Fresh browser-engine install and smoke tests.
- Phase-specific suite.
- Every previous-phase regression suite.

### 6.3 CI reporting
For each phase report exact commit SHA, fresh run ID/URL, clean runner/workspace status, unique DB fixture identity, migrations applied, suites executed, pass/fail/skip counts, first causal failure/correction, build result, browser/responsive result and physical QA still pending.

Never call skipped/not-run tests passed. Do not silently downgrade a failing assertion or delete coverage.

---

## 7. Supabase and server-side security

- Server-side authorization is authoritative.
- Owner and assigned IGL retain board editing under verified team/session policy.
- Explicit Tool Access scoped to active team member and meeting session.
- Revocation/removal/end blocks new writes and stale replay.
- RLS denies unauthorized access according to existing visibility rules.
- RPC validates actor, session, map, membership, role, active grant, payload, sequence and generation.
- Private Realtime authorization matches intended presence/focus/editor policy.
- Cursor/focus/camera previews are ephemeral, not durable operation rows.
- No per-pointer-frame database writes.
- Migrations additive, transactionally safe and backward-compatible.
- CI only uses disposable databases.
- No service-role secrets in frontend or artifacts.

---

## 8. Scope boundaries

Do not:
- Fix Players, Matches/Tournament, Forge, Lab, Evolution, My Evolution, Weekly Review, Settings or other modules.
- Redesign whole Squad OS shell/navigation.
- Change Full Map/Drone information architecture or implement Drone.
- Replace existing board with parallel canvas.
- Create second permission resolver, operation queue/journal or camera-follow system.
- Delete/rewrite board data to pass tests.
- Remove controls/features to hide UI defects.
- Treat Desktop Mode recording as normal mobile layout.
- Treat empty report/state as bug without checking its eligibility rules.
- Assert root cause from video alone.
- Apply live migrations, merge, deploy or change paid infrastructure without explicit authorization.
- Claim physical QA based on browser automation.
- Reuse old CI result as proof for new commit.

---

## 9. Required phase implementation report

After every phase report:
1. Phase and exact scope.
2. Video issue IDs addressed (COMMON, MOBILE, DESKTOP).
3. Proven root cause with source paths/functions/migrations.
4. Code changes by file.
5. Supabase migration/RPC/RLS changes or reason none were needed.
6. Data compatibility/rollback considerations.
7. UI changes for desktop/tablet/mobile.
8. Tests added/updated.
9. Fresh CI run URL, run ID and commit SHA.
10. Earlier-phase regression results.
11. Physical QA status.
12. Remaining blockers and next phase entry criteria.

Separate code-verified, test-verified and device-verified facts.

---

## 10. Final acceptance checklist

### Permissions/meeting
- [ ] Owner always retains edit rights.
- [ ] Assigned IGL always retains edit rights.
- [ ] Owner==IGL works once without duplicate identity.
- [ ] Tool Access only grants eligible active members.
- [ ] Multiple granted editors work concurrently.
- [ ] Presenter does not revoke Owner/IGL access.
- [ ] Revocation blocks new writes and stale replay.
- [ ] Lifecycle statuses truthful/stable.
- [ ] Start/end/reconnect idempotent and recoverable.

### Workspace/persistence
- [ ] One workspace readiness contract.
- [ ] Empty/loading/stale/offline/failed states distinct.
- [ ] No false Connected/Synced/Live.
- [ ] Local pending edits not falsely cloud-saved.
- [ ] Durable operations idempotent and ordered.
- [ ] Checkpoint/replay and snapshot compatibility work.
- [ ] Meeting end preserves accepted work.
- [ ] Clear atomic and generation-safe.
- [ ] Old queue cannot repopulate cleared board.

### Maps/tools
- [ ] All seven thumbnails reliable.
- [ ] Failed thumbnail retry/fallback.
- [ ] Full-map asset matches selected map.
- [ ] Zoom/pan preserves geometry.
- [ ] Resolution matches available source.
- [ ] Every existing tactical tool uses durable pipeline.
- [ ] Desktop/touch gesture arbitration correct.
- [ ] Follow Focus works across aspect ratios.
- [ ] No camera ping-pong/per-frame durable writes.

### UI/device
- [ ] Existing dark Squad OS identity preserved.
- [ ] Desktop three-column workspace usable.
- [ ] Mouse/trackpad/keyboard correct.
- [ ] Tablet map-first layout usable.
- [ ] Android dock/bottom sheets usable.
- [ ] Keyboard/safe-area correct.
- [ ] Consistent hover/focus/pressed/active/disabled.
- [ ] No clipped/overlapping/hidden/misleading controls.
- [ ] Reduced motion correct.
- [ ] Motion never delays tactical input.
- [ ] Physical Android and desktop QA recorded.

### Verification/release
- [ ] Every phase has a new fresh CI run tied to its commit.
- [ ] No old workflow rerun used as authoritative proof.
- [ ] Fresh disposable DB migration/RLS/RPC pass.
- [ ] Fresh clean production build passes.
- [ ] All prior-phase suites run in later phases.
- [ ] Phase 4 end-to-end suite passes.
- [ ] No unrelated modules changed.
- [ ] No live migration/merge/deploy without authorization.

---

## 11. Source traceability

- Desktop-site-mode recording: map picker, map overview/zoom, thumbnail and browser lifecycle observations.
- Mobile-mode recording: thumbnail intermittency; Presenter/Tool Access mismatch; paused/waiting state; pending edits/cloud sync; blank/loading workspace; workspace recovery error; route/marker/pen/text/object-panel interactions.
- PR #229: authoritative Strat Meet collaboration, map-space, tool, motion, responsive and CSS requirements (sections 0–17).
- PR #228 history: prior implementation foundations and partial verification. Reinspect current code/current HEAD before implementation; historical runs do not replace fresh CI for new commits.

**End of blueprint.**
