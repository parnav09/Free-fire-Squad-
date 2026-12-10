# Strat Meet — Advanced Tactical Collaboration & Board Engine Blueprint

> **Status:** Planning / implementation handoff only. This document does not implement or authorize implementation by itself.
>
> **Repository:** `parnav09/Free-fire-Squad-`
>
> **Implementation PR (source of truth):** [PR #228](https://github.com/parnav09/Free-fire-Squad-/pull/228)
>
> **Implementation branch (must be reused):** `feat/strat-meet-advanced-tactical-workspace`
>
> **Branch head when this blueprint was prepared:** `7eb5a43cbea0c0b61841b60b11168fa8301918d1`
>
> **This blueprint PR:** documentation only, based on `main`. Do not implement the feature on this docs branch. When the user says “Continue”, all product/code implementation must resume on the existing PR #228 branch. Keep PR #228 open/draft until the user separately authorizes readiness, merge, or deployment.

---

## 0. Non-negotiable scope and product location

Build the Advanced Tactical Tools Engine **inside the existing Squad OS → Strat Meet → Full Map workflow**.

The product flow is:

1. Open **Strat Meet**.
2. Choose one of its two existing sections:
   - **Full Map** — this is the scope of this work.
   - **Drone** — separate existing section; do not replace, redesign, or fold it into this work.
3. Open Full Map and select a supported map.
4. Start a meeting for that selected map.
5. Open the shared Tactical Board for that map.
6. Owner / assigned IGL manage meeting controls and editor access; authorized editors work on the same board.
7. All participants receive durable board edits and relevant focus/viewport cues in real time.
8. Export the finished plan if desired; explicitly clear it when the Owner decides the planning is no longer needed.

Do not create a separate meeting product, separate board, parallel canvas, or replacement navigation. Keep personal drafts separate from the shared meeting board. Do not change the existing Full Map / Drone information architecture.

### Visual and product constraints

- Preserve the current Squad OS visual source of truth: premium dark theme (including the existing `#05060b` direction), typography, colors, cards, controls, navigation, and visual density.
- Do not introduce a new design system or unrelated restyle.
- Desktop/laptop is a first-class workspace; Android phone is equally important and must be touch-first.
- Keep the interface understandable with concise gaming-oriented labels. Do not add long instructional paragraphs to the board UI.
- No clipped controls, accidental page zoom, overlapping labels, blank/black board, or hitboxes that differ from their visible controls.
- Use the existing More tools area when the mobile tool dock is crowded.
- All board coordinates must be map-relative and independent of device pixel dimensions.

---

## 1. Meeting roles, authority, and editing model

A key requirement clarified by the user: **Owner and assigned IGL retain editing access at all times.** Granting a player access must not remove the IGL's ability to edit.

### 1.1 Roles

| Actor | Meeting administration | Shared board editing |
|---|---|---|
| Owner | Full meeting control, start/end, access grants/revokes, clear board | Always allowed |
| Assigned IGL | Meeting control within existing controller rules, grant/revoke player access, guide planning | Always allowed |
| Explicitly granted player | No meeting/roster administration | Allowed while grant is active |
| Other player / Viewer | View board, see shared updates, request access if supported | No permanent shared edits |

Do not infer the IGL from a fixed player slot. The IGL may be P1, P2, P3, P4, or another active member depending on the team. Resolve the assigned IGL by user ID and current team assignment, not player number or display name.

### 1.2 Tool Access control

- Only Owner and assigned IGL see the **Tool Access** control.
- Tapping it opens a simple active-member picker showing display name and player number/role where available.
- Exclude Owner and assigned IGL from the selectable list because they already have permanent edit access. If Owner and IGL resolve to the same user, show that identity only once and never offer it as a grant target.
- Do not hardcode P1/P2/P3/P4 as IGL.
- Selecting a player grants that active member shared-board editing immediately after the server confirms the grant.
- Multiple selected players may edit concurrently if the Owner/IGL grants multiple players.
- **No Access** means there are no additional player grants; Owner and assigned IGL still retain editing access.
- Revoking a player's grant immediately blocks new durable operations from that player. Already committed work remains on the board.
- A revoked player's unsent local operations must not silently reappear or overwrite the shared board. Show a clear permission-expired state and preserve a local recovery copy only where safe and consistent with the existing personal-draft boundary.
- Owner/IGL can continue editing while one or more granted players edit. No exclusive editor lock should remove the IGL's access.
- Server-side RPC/RLS validation is authoritative. Hiding or disabling a button in React is not security.

### 1.3 Keep administration separate from edit access

The existing PR #228 contains a single-current-Presenter lease/request/handover model. Do not blindly overload that one field to represent all editor grants. During implementation, audit and separate these concepts:

- **Meeting controller:** Owner and assigned IGL.
- **Board editor set:** Owner + assigned IGL + explicitly granted active team members.
- **Presenter / focus leader:** only retain this concept if needed for existing meeting compatibility or a distinct presentation function. It must not revoke Owner/IGL editing or accidentally make other granted editors read-only.

Preserve existing meeting start/end and legacy handover behavior unless a tested migration path is required. Document the final mapping before changing existing RPC semantics.

---

## 2. Low-latency collaboration and server-load budget

The target is the lowest practical perceived delay without overwhelming Supabase, Realtime, Postgres, or mobile connections. Do not promise zero milliseconds. Measure end-to-end behavior and optimize against real results.

### 2.1 Required architecture

Use a hybrid model:

1. **Local optimistic rendering:** the editor sees their own action immediately; UI must not wait for a database round trip.
2. **Ephemeral Realtime Broadcast:** cursor positions, touch focus markers, temporary pointer, drag previews, and viewport-focus hints. Do not persist these high-frequency events as rows.
3. **Durable granular operations:** create/update/delete/restore/reorder/group operations for board objects. Persist only actual committed edits, not every cursor pixel or intermediate render frame.
4. **Server-authoritative sequencing:** server validates session, active team membership, current editor grant, object bounds, operation identity, sequence/version, and clear-generation.
5. **Realtime fan-out:** after an accepted durable operation, notify other participants with the operation or compact state delta.
6. **Periodic compact checkpoint/snapshot:** used for late join/reconnect/recovery, not as the normal payload for every edit.
7. **Local pending queue:** retain unacknowledged operations during transient offline periods and replay safely after reconnect.

### 2.2 Operation model

Use a versioned operation envelope with, at minimum:

- `op_id` (globally unique/idempotency key)
- `session_id`
- `actor_id`
- `client_id` / device instance
- `client_sequence`
- server sequence / revision
- object ID and operation type
- minimal before/after patch or validated payload
- schema version
- clear-generation / board epoch
- created/accepted timestamps

Supported operation types must cover create, update/patch, move/transform, resize, rotate, delete, restore, reorder, group/ungroup, and any object-specific geometry edit. Validate payload size and geometry server-side.

### 2.3 Avoid excessive server load

- Never write a database row for every mousemove, touchmove, cursor frame, or temporary pointer animation.
- Throttle ephemeral cursor/focus broadcast to a practical bounded rate (initial design target: roughly 10–20 updates/second per active pointer, adaptive downward on constrained mobile networks). This is a starting point to measure, not a hard product promise.
- For object drags, broadcast lightweight transient previews while dragging; persist the final transform as one durable operation on pointer-up. Use a bounded recovery checkpoint only if required by tests to avoid losing long interactions.
- Batch multiple durable operations in a small bounded window when that reduces round trips without making the UI feel delayed. Flush immediately for critical actions (delete, clear, permission revocation, completed gesture) and on safe lifecycle boundaries.
- Compress/simplify freehand paths before persistence; avoid storing redundant points.
- Deduplicate with `op_id`; reject duplicate replays without writing again.
- Use bounded retry with backoff and jitter; do not create retry storms.
- Subscribe once per active session and clean up channels/timers/listeners on map/session change.
- Do not poll the entire board at high frequency. Use Realtime and bounded reconnect/state refresh.
- Avoid full-board JSON snapshots for each edit. Snapshots are recovery checkpoints only.
- Measure database writes per minute, broadcast messages per active user, payload sizes, reconnect replay sizes, and Postgres RPC duration.

### 2.4 Latency and performance verification

Instrument:
- local input-to-paint latency;
- sender action-to-server-ack latency;
- server-accepted operation-to-remote-render latency;
- p50/p95/p99 where sample sizes permit;
- dropped/duplicate/out-of-order operation counts;
- Realtime reconnect time;
- database writes and payload bytes per active user;
- CPU/frame time on lower/mid-range Android devices.

Suggested initial acceptance targets on a stable network in the same deployment region: local optimistic feedback within one or two animation frames; remote operation visibility p50 around or below 100 ms and p95 around or below 250 ms. Treat these as test targets, not guaranteed internet SLAs. If real-device measurements miss them, profile and tune rather than hiding the result.

Keep the Supabase data region and Vercel/server function placement aligned where possible. Do not change production region or infrastructure without inspecting current configuration and getting explicit authorization if a paid/irreversible change is involved.

---

## 3. Desktop cursor and crosshair

Desktop/laptop gets the true live crosshair cursor:

- Distinct stable color per participant; label with concise player name/number.
- Map-relative coordinates so it remains correctly positioned at every zoom and viewport size.
- Smooth interpolation for remote cursor display, but do not alter the local map camera when another user's cursor moves.
- Temporary pointer / attention ping to identify a precise location.
- Cursor/pointer is ephemeral and must disappear on disconnect, permission revoke, session end, or timeout.
- Cursor traffic must use the low-cost ephemeral channel, not durable board operations.
- Right-click context menus must work inside the board without accidentally triggering browser navigation/context behavior outside the board.

## 4. Android touch focus marker and first-use micro-tutorial

Do not show a fake mouse cursor on phones. Use a touch-native **Focus Marker** that maps to the same normalized map coordinate system as desktop crosshair.

### 4.1 First-use tutorial

When a player first receives Tool Access on a mobile device, show a short, premium, non-blocking visual coach mark:

- Dim/softly blur the surrounding board area, while keeping the target interaction area and instruction visually clear.
- Briefly highlight the map interaction surface and show a compact instruction such as **“Press and hold to place focus”**.
- Use a subtle animated hold/ring indicator around the intended touch point or a small demonstration marker.
- The hint must not block the board or steal the user's first real touch.
- Auto-dismiss after the user successfully performs the long-press; also auto-dismiss after a short timeout (initial target 3–4 seconds) and provide an obvious dismiss/skip affordance.
- Show only on first eligible mobile use per user/device or until successfully completed; do not repeatedly interrupt every meeting.
- Do not show this mobile tutorial on desktop.
- Respect reduced-motion settings and avoid flashing or excessive blur.

### 4.2 Focus gesture

- Long-press on an eligible empty/map area places a temporary Focus Marker with the user's identity/color.
- Initial long-press threshold target: around 400–500 ms, tuned on physical Android.
- The marker appears at the normalized map coordinate, with a brief touch ripple/halo and a small player label.
- It is visible to desktop as a crosshair-style focus indicator and to other phones as a touch Focus Marker.
- It expires or is cleared by the user; it is not a permanent board object.
- Do not trigger long-press while drawing, placing a route point, dragging an object, resizing, or using a conflicting multi-touch gesture.
- Use pointer capture and explicit gesture arbitration to prevent long-press from also starting a pan, selection, or browser context action.
- Touch targets for controls should be sized for fingers (target 44–48 CSS px minimum where practical), with enough spacing to prevent adjacent tool activation.

### 4.3 Viewer behavior

A Viewer without edit permission may still use ephemeral focus/attention markers if allowed by the meeting policy. This does not grant permanent board-edit permission. If the meeting restricts attention markers to editors, enforce that policy in the channel/server authorization layer as well as UI.

---

## 5. Shared viewport, zoom, map framing, and cross-device synchronization

A desktop and phone cannot share identical pixel zoom or pixel offsets. They must share **map-space intent**, not raw CSS pixels.

### 5.1 Shared map coordinate model

- Persist all objects, cursors, touch focus, and camera focus in normalized map coordinates (0..1) or a documented stable map-space coordinate system.
- Represent a shared focus as a map-space point or rectangle/region plus source actor, sequence, timestamp, and intent type.
- Each device calculates its own local camera transform to frame that same map-space region inside its own viewport dimensions and aspect ratio.
- Desktop may show a larger physical area; mobile may need a closer crop. Both must keep the selected focus region visible and centered without assuming equal screen sizes.

### 5.2 Focus-follow behavior

- When Owner/IGL or a granted editor deliberately taps/places/edits an object or requests a focus area, broadcast a compact **shared focus intent**.
- Other participants in Follow mode smoothly frame that map-space point/region in the center of their own viewport.
- The focus region should include enough surrounding map context to understand the callout; do not blindly copy the sender's zoom factor.
- When a participant manually pans/zooms their own board, pause auto-follow for that participant and show a compact **Follow Focus** affordance. Their personal navigation must not fight the shared focus stream.
- Participants can resume following with one tap/click.
- A deliberate new shared focus from the active editor updates followers.
- On first meeting join, initialize each participant to a sensible full-map fit; then apply the current shared focus if one exists.

### 5.2.1 Automatic shared centering across different screen sizes

The user's requested "centralize" behavior is a **shared map-space focus**, not synchronized screen pixels or identical zoom percentages.

- When Owner/IGL or an explicitly granted editor deliberately places an object, commits a meaningful map edit, selects an object and invokes focus, or explicitly taps the map to explain a location, publish a focus intent containing the normalized map-space point and (when available) the object's/selection's bounding region.
- A participant in Follow Focus mode smoothly centers that same point/region in their own map viewport. The desktop may show more surrounding terrain; the phone may use a closer fit. Both must keep the important point/region visible and legible.
- Calculate each device's camera transform locally from its own viewport width/height, map aspect ratio, safe areas, and minimum/maximum zoom. Never copy the sender's raw CSS pixel offset, physical pixel coordinate, or zoom factor to another device.
- For a point-only intent, frame a useful context radius around the point. For an object or selection, frame its map-space bounds with responsive padding. Clamp the resulting camera so the map cannot be flung out of view.
- Do not emit focus intents for toolbar taps, property inspector changes, panel controls, cursor movement, or incidental touches. A gesture is classified once at pointer-down and only the completed eligible canvas action may publish focus.
- If the user is actively panning/zooming locally, pause auto-follow immediately and preserve their personal camera. Show a compact Follow Focus control; resume only after an explicit user action or a clearly defined meeting-follow preference.
- The sender's own camera must not jump just because they placed an object. Local editing remains immediate; other participants independently frame the focus.
- If a focus region cannot fit at the device's minimum zoom, center the region and show the largest useful portion without violating map bounds.
- When an Owner/IGL or granted editor is deliberately using the map camera to explain an area, publish the settled **visible map-space rectangle** once after the pan/zoom gesture ends (debounced; initial target around 250–350 ms after gesture settle). Do not stream every animation frame or persist camera frames. This lets a desktop user zoom out to show a whole tactical area and lets a phone independently fit that same area.
- A sender's deliberate camera movement while in Share/Present Focus mode is a focus intent; a receiver's manual camera movement is local navigation and pauses Follow Focus. Keep these two directions distinct so a receiver never triggers viewport ping-pong.
- If the sender zooms out to show a larger region, send that larger normalized map-space rectangle, not a point and not the sender's zoom percentage. If the sender zooms in to explain a smaller area, send the smaller region. Each recipient computes its own fit and padding.
- On initial join, fit the full map first; then apply the latest valid shared focus if Follow Focus is enabled.

### 5.3 Avoid viewport ping-pong and multi-user conflicts

- Do not broadcast every local camera animation frame to the database.
- Broadcast explicit focus intents and a throttled transient camera preview only when useful.
- Give every focus intent a monotonic revision/sequence and actor identity.
- Use deterministic arbitration so two simultaneous editors cannot create an infinite focus tug-of-war. A new explicit focus intent may supersede the previous one; while a participant is actively navigating locally, their follow mode is paused.
- Keep independent local camera state separate from the shared focus state.
- Owner/IGL remain able to edit even while another player has Tool Access. The player who is currently explaining an area can publish a focus intent without taking away the others' editing rights.
- Do not center the map on every incidental tap (e.g. toolbar/property inspector taps). Only map-canvas interactions or explicit “show this area” actions should create focus intents.
- For object edits, focus the object's map-space bounds, not merely the finger/cursor location, when this improves comprehension.

### 5.4 Multi-tap and multi-touch

- Distinguish single tap, long-press, double tap, pinch, two-finger pan, object drag, drawing, and route placement explicitly.
- Pinch zoom must preserve the map point under the pinch centroid.
- Two-finger pan must not create accidental object selections.
- Multiple simultaneous pointers must be tracked by pointer ID; one pointer cannot overwrite another's state.
- Only one active gesture may own a given local pointer sequence. Cancel/finish gestures deterministically on pointercancel, lost capture, blur, route/tool switch, permission revoke, or session change.
- Concurrent users may edit different objects simultaneously. Same-object concurrent edits must use operation-level conflict resolution (see section 7), not last full snapshot wins.
- Concurrent focus intents must not mutate board objects or overwrite each other's durable work.

---

## 6. Desktop pan/zoom/crosshair bug — mandatory root-cause audit

The user reported an existing desktop issue: while explaining the map with a crosshair/cursor and trying to drag/pan the map, the map unexpectedly zoomed or jumped outside the visible area, left/right click behavior felt wrong, and panning did not behave reliably.

Do not apply a superficial CSS patch. Reproduce and identify the actual root cause before fixing.

### 6.1 Inspect

Audit the existing `src/components/StratMeet.tsx`, `StratMeet.css`, and all pointer/wheel handlers:

- `stageRef`, `viewportRef`, `panRef`, `pointersRef`, `pinchRef`, `dragRef`;
- pointerdown/move/up/cancel and pointer capture;
- mouse button mapping (left, middle, right);
- Space+drag and middle-button pan;
- wheel versus Ctrl/Meta+wheel trackpad zoom;
- CSS `touch-action`, `overflow`, `transform-origin`, pointer-events, and nested scrolling;
- whether map image dimensions/load timing change the transform;
- whether crosshair movement is accidentally routed into pan/zoom;
- whether coordinates are converted using stale bounding boxes or the wrong scale;
- whether browser context menu or page-level zoom intercepts gestures;
- whether pinch state leaks into the next pointer gesture;
- whether map bounds/clamping are computed in screen pixels instead of map coordinates.

### 6.2 Required interaction contract

- Left click/tap in Select mode selects an object; drag moves the selected object.
- Middle-button drag pans the map.
- Space + left-drag pans the map.
- Right-click opens an in-board contextual menu; it must not pan or zoom.
- Wheel over the board zooms only according to a deliberate, documented behavior. Trackpad pinch/Ctrl+wheel zooms around the pointer/centroid; ordinary page scrolling should not unexpectedly zoom the map.
- Pan deltas must be converted correctly under current zoom/device pixel ratio.
- Zoom must be anchored around the cursor or pinch centroid and clamped to map bounds.
- Cursor/crosshair movement must never change map zoom or offset.
- Leaving/re-entering the board, pointercancel, pointer capture loss, window blur, and tool changes must reset stale gesture state.
- The map must remain reachable; no pan should fling it permanently outside the usable viewport.

### 6.3 Regression tests

Cover mouse left/middle/right, Space+drag, wheel, trackpad pinch, touch pinch, two-finger pan, crosshair movement, rapid pointer down/up, pointercancel, map image load/resize, and repeated gesture sequences at multiple zoom levels. Test desktop browsers and physical Android, not only responsive emulation.

---

## 7. Offline queue and deterministic conflict reconciliation

The offline path must protect user work without creating a reconnect storm or server write spike.

- Keep unacknowledged durable operations in a bounded local queue scoped to user, team, session, and board epoch.
- Use stable operation IDs and idempotent server acceptance.
- Reconnect with jittered backoff and bounded batch sizes.
- Consolidate redundant pending updates to the same object when safe (e.g. several position changes become the final transform), while preserving semantically meaningful operations and ordering.
- Reconcile server sequence/revision before replay.
- Different-object operations should merge independently.
- Same-object conflicts require deterministic rules: reject stale revisions or apply explicit field-level merge where safe; never silently replace the entire board snapshot.
- Delete versus update, group versus delete, lock versus edit, and permission revoke versus queued write must have explicit outcomes.
- Server permission is rechecked at replay time. A revoked editor cannot replay stale writes after access is removed.
- If the board was cleared while a device was offline, its old-epoch operations must be rejected and must not resurrect deleted planning.
- Show concise states: Offline, Syncing, Synced, Conflict needs attention. Avoid false “saved” indicators before server acknowledgement.
- Provide safe recovery for rejected local work without silently merging it into the new shared board.
- Do not store cursor frames, temporary focus markers, or viewport animations in the durable offline queue.

---

## 8. Export, Clear Board, atomic deletion, and fresh planning

The user wants finished planning exportable to the device Gallery, and wants the shared server board cleared when the planning is no longer needed so old data does not accumulate.

### 8.1 Export is not the same as Clear

**Do not automatically delete the shared board merely because an export image was generated or a download/share action was launched.** A browser cannot always prove that the user actually saved the image to the Android Gallery, and export success does not necessarily mean the Owner wants to discard the shared plan.

Preferred safe workflow:

1. User taps Export.
2. Generate the image and verify the export-generation/download or share handoff succeeded.
3. Show a clear success state.
4. Offer **Clear Board** as a separate action, or an explicit combined **Export & Clear** action with an additional confirmation.
5. Only after Owner confirmation, begin server-side clear.

If the user later explicitly chooses an automatic “Export & Clear” preference, it must still require a deliberate confirmation for the current board and must not silently clear on a background export.

### 8.1.1 Export failure, full device storage, and proof of save

The export path must protect the shared plan if the device cannot save the image.

1. Render the export locally and validate that the output Blob exists, has a non-zero size, uses an allowed image MIME type, and has the expected dimensions. Treat render/encoding errors, a tainted canvas, missing Blob, and zero-byte output as export failures.
2. Prefer a supported native share flow with a File when available; otherwise use a normal download handoff. Keep the original board open and unchanged throughout.
3. A browser generally cannot reliably inspect free space in the user's Gallery or prove that Android's download/share target actually persisted the file. Storage quota estimates for browser origin storage are not proof of Gallery capacity. Do not claim "saved to Gallery" merely because a Blob was generated or a share/download intent was launched.
4. If rendering, file creation, download handoff, or sharing fails—or the user reports storage full—show a recoverable failure state with **Retry**, a lower-resolution/compressed export option, and the option to free device storage and retry. Never clear the shared board on any failure or uncertain outcome.
5. After a successful handoff, ask the Owner to verify the file is visible in Gallery/Files and explicitly confirm before offering/starting Clear. The confirmation must be deliberate and tied to the current map/session and board generation.
6. If the Owner cannot confirm the file exists, keep the shared board intact and allow another export attempt. A cancelled share sheet, dismissed download, or uncertain browser result is not a successful save confirmation.
7. If the user explicitly chooses Clear without exporting, that remains a valid Owner decision after the destructive confirmation; do not block Clear by requiring an export.

### 8.1.2 Export & Clear state machine

Use a single explicit state flow to prevent race conditions:

- `editing` → `exporting` → `export_handoff_ready` → `owner_save_confirmed` → `clear_confirming` → `clearing` → `cleared_new_generation`.
- Any export error/cancel/storage-full result returns to `editing` with all shared board content intact.
- Owner declining Clear after export returns to `editing`; the board and its server data remain available.
- The Clear request carries the exact session/map ID and current board generation. If a new edit arrives before Clear commits, the server must either include it in the generation being cleared after Owner confirmation or reject the stale clear request and require reconfirmation; it must never silently clear a different/newer planning generation.
- Disable duplicate Clear submissions while one transaction is in progress. The RPC must be idempotent so retries cannot create partial or repeated destructive side effects.
- On successful clear, all online clients immediately render the empty new generation. Offline clients must discard/reject old-generation operations when they reconnect.

### 8.2 Clear Board behavior

- The visible **Clear Board** action clears the shared planning for the selected map/session.
- Only Owner may execute the destructive clear unless the user explicitly changes this policy later. IGL may help plan and edit but should not silently erase the team's work.
- Confirm the exact map/session and explain that all participants will see the empty board.
- Server-side authorization is mandatory.
- Use one atomic, idempotent server transaction/RPC to:
  1. mark the board/session as clearing or advance its clear generation;
  2. reject new operations against the old generation;
  3. delete durable board objects and board snapshots;
  4. delete operation/event history and undo/redo history for that shared board;
  5. invalidate pending queued operations for the old generation;
  6. remove shared-board-only temporary metadata.
- Retain only minimal session metadata and a small clear-generation/tombstone marker needed to prevent stale clients from resurrecting old data. This is not retained planning content.
- Broadcast one compact board-cleared event so every participant immediately renders an empty board and discards stale in-memory state.
- Reconnect/reload must hydrate the empty board for the new generation.
- A device that reconnects later must not replay old-epoch operations.
- Personal drafts remain separate and must not be deleted by shared-board Clear unless a distinct explicit personal-draft delete is requested.
- Map assets, character/pet reference data, team membership, and unrelated meeting configuration must never be deleted by this action.

### 8.3 Storage and background cleanup

Database row deletion and object-storage blob deletion are not one atomic transaction. If custom uploaded images exist:

- Commit the board clear and enqueue storage-object cleanup in the same database transaction/outbox.
- A bounded, idempotent cleanup worker deletes only the referenced board-owned files.
- Retry failures without blocking the new empty board.
- Do not use broad bucket wipes or delete shared map assets.
- Record cleanup completion/failure in minimal operational metadata, not in retained board content.

### 8.3.1 No indefinite server archive when a meeting ends

The shared board is a **live meeting workspace**, not a permanent server backup or archive.

- While the meeting is active, keep the minimum durable board state required for live collaboration, reconnect, and session recovery.
- When the meeting ends, mark the board as expired-pending-cleanup and start a bounded grace window so the Owner can still return and export if they have not done so. Recommended initial grace window: **24 hours** after meeting end; make the duration centrally configurable and verify it against actual product/session behavior before release.
- Notify the Owner that the shared plan will be permanently cleared at the expiry deadline, and provide an Export action during the grace window. Do not extend the deadline silently through background reads or cursor activity.
- At expiry, use a bounded scheduled cleanup worker to run the same idempotent atomic clear/generation invalidation path and enqueue referenced uploaded-image blobs for deletion. Batch cleanup to avoid spikes; do not poll every board continuously.
- If the Owner manually clears earlier, delete the planning immediately through the atomic clear path; do not retain a hidden content backup, soft-deleted snapshot, undo archive, or recoverable server copy.
- After cleanup, retain only the minimum non-content session/tombstone metadata needed for authorization, idempotency, cleanup retries, and stale-client rejection. Remove that metadata when its safety/operational retention window expires.
- An export saved to the user's device is the independent copy. The server must not keep a second export archive unless the user later explicitly asks for a separate cloud-export feature.
- Be transparent: if the Owner neither exports nor returns within the grace period, the plan is permanently deleted and cannot be restored from the server. The UI must warn before the deadline.

### 8.4 Fresh planning

After Clear succeeds:
- the selected map remains selected;
- all participants see a fresh empty shared board;
- the same meeting can continue or a new planning epoch can begin according to existing session lifecycle;
- new edits start syncing under the new generation;
- the old shared plan is not recoverable through normal board history;
- the exported local image remains the user's independent copy.

---

## 9. Complete Advanced Tactical Tools scope

All tools must use one canonical object model and behave consistently in Quick and Advanced modes. A feature is not complete just because a toolbar icon exists.

### 9.1 Object and selection controls

- select, move, duplicate, lock/unlock, delete, restore, copy/paste;
- multi-select by modifier/selection box/lasso;
- group/ungroup;
- align and distribute;
- resize handles and rotation handles;
- snapping, bounds, z-order and hit testing;
- right-click/context menu on desktop;
- mobile contextual bottom sheet and finger-sized handles.

### 9.2 Routes and arrows

- multi-point route drawing;
- straight, curved, right-angle, branching, parallel, return/retreat route patterns;
- line style: solid, dashed, dotted, dash-dot;
- arrowheads and directional variants;
- editable waypoints and per-segment style where supported;
- route label, color, width, opacity, duplicate, reverse, join/split;
- robust hit testing and endpoint/waypoint handles.

### 9.3 Drawing and erasing

- pencil/freehand, brush, highlighter, straight arrow;
- pressure/width where device support exists, without making it required;
- partial stroke eraser and lasso erase;
- eraser must not accidentally delete pins, players, routes, zones, or unrelated objects;
- path simplification and bounded payload size.

### 9.4 Shapes, zones, and geometry

- rectangle, circle/ellipse, triangle, polygon and any agreed tactical geometry;
- true polygon vertex editing, add/remove vertex, close polygon;
- resize/rotate handles;
- zone types and boundary styles;
- overlap detection/visual warnings;
- valid map-bound clamping and geometry-aware hit testing.

### 9.5 Tactical markers and in-game library

- verified in-game tactical icons, character/object markers, player/squad markers and custom labels;
- use trusted/approved assets and keep the library data-driven;
- do not invent game character artwork or use unverified fan assets as official art;
- allow color, size, rotation, layer, label and visibility where relevant.

### 9.6 Images and branding

- upload with strict MIME/type/size limits;
- crop, flip, rotate, replace, aspect-ratio lock, resize;
- alt text/label and layer controls;
- custom image markers only where useful;
- upload storage lifecycle must integrate with Clear Board cleanup;
- do not store huge base64 images inside every operation or snapshot.

### 9.7 Layers, groups, legend, and styles

- create/rename/reorder/duplicate/lock/hide/isolate/search layers;
- group/ungroup and move groups;
- semantic tactical legend with editable labels, colors, symbols, order, visibility, export inclusion;
- color palettes, fill/stroke, opacity, line width and object style controls;
- layer state must be consistent across participants and saved as durable operations.

### 9.8 Canvas navigation and history

- zoom, pan, fit map, reset view, focus-follow;
- undo/redo based on accepted operations and actor/permission rules;
- collaborative history must not allow one user to silently undo another user's later work;
- snapshots/checkpoints support reload/reconnect but do not replace operation history;
- keyboard shortcuts on desktop; touch-first equivalents on Android.

---

## 10. Cross-device UI and interaction quality

### Desktop/laptop

- Large map workspace, stable tool rail, contextual inspector, layers/history/participants panels.
- Mouse wheel and trackpad behavior must be deliberate and consistent.
- Space+drag and middle-button pan.
- Crosshair cursor and contextual menu.
- Keyboard shortcuts, multi-select, handles, precise snapping.
- Keep cursor movement independent of camera movement.

### Android phone

- Touch-first dock with More tools.
- Contextual bottom sheet; layers/participants can slide up without obscuring the board permanently.
- 44–48 CSS px target size for primary touch controls where practical.
- Pinch zoom, two-finger pan, single tap, long press, drag and draw gesture arbitration.
- Mobile Focus Marker and first-use tutorial from section 4.
- Never require hover, right-click, keyboard shortcut, or pixel-precise tiny handles.
- Avoid tool switching that loses an in-progress gesture.
- Do not reduce feature capability just because the viewport is small; use progressive disclosure and bottom sheets.

---

## 11. Security and data boundaries

- Server checks active session, team membership, Owner/IGL identity, editor grants, session status, lease/grant expiry, board generation, operation size and schema.
- RLS and security-definer RPCs must use a safe fixed search_path and least privilege.
- Realtime channels must be scoped to the exact meeting session/team and authorize who can publish/receive each event class.
- Ephemeral cursor/focus events must not become durable board content.
- Viewer cannot smuggle durable operations through a direct RPC or Realtime payload.
- Grant/revoke, clear, end meeting, and storage cleanup must be race-safe and idempotent.
- Do not leak evaluator/private data from unrelated Squad OS modules.
- Do not delete personal drafts or global map/character/pet assets during shared-board cleanup.

---

## 12. Test matrix — required before calling implementation complete

### Functional object lifecycle
For every object/tool: create, select, edit, move, resize, rotate, duplicate, group, ungroup, reorder, lock, unlock, delete, restore, undo, redo, save, reload, reconnect, export, clear.

### Multi-user collaboration
- Owner + IGL edit simultaneously.
- Owner + IGL + one granted player edit simultaneously.
- Multiple granted players edit different objects simultaneously.
- Two editors edit the same object; deterministic conflict result.
- Owner grants access; IGL still edits.
- IGL grants access; Owner still edits.
- Revoke one player while they are dragging or offline.
- No Access removes extra player grants but keeps Owner/IGL access.
- Duplicate Owner/IGL identity and player-name collisions.
- Player leaves team or becomes inactive during a meeting.
- Direct unauthorized RPC and Realtime publish attempts are rejected.

### Cursor, focus, and viewport
- Desktop crosshair to desktop and Android.
- Android long-press marker to Android and desktop.
- First-use hint appears once, auto-dismisses on successful hold or timeout, and never blocks first interaction.
- Map focus region centers correctly on different aspect ratios.
- Local manual pan pauses follow; Follow Focus resumes.
- Two simultaneous focus intents do not create camera ping-pong.
- Cursor movement never pans/zooms the map.
- Focus marker expires on timeout/disconnect/revoke/session end.

### Desktop gesture regression
- left/middle/right click;
- middle drag;
- Space+left drag;
- wheel zoom and trackpad pinch;
- right-click context menu;
- pointer capture/loss/cancel;
- crosshair movement;
- map image loading and resize;
- repeated rapid gestures at multiple zoom levels.

### Android physical-device QA
- real Android phone, not just browser responsive emulation;
- long-press threshold and tutorial;
- finger target sizes;
- pinch and two-finger pan;
- drawing/route gesture conflicts;
- bottom-sheet and dock collisions;
- orientation and viewport changes;
- low/unstable mobile data and background/foreground reconnect.

### Offline and clear safety
- offline edits queue and replay once;
- duplicate/reordered events are idempotent;
- same-object conflict;
- clear while another participant is online;
- clear while another participant is offline;
- old-generation queued operations cannot resurrect data;
- export generation failure never clears the board;
- export success alone never silently clears;
- Owner-confirmed clear deletes board data and image blobs through the bounded cleanup path;
- personal drafts and shared map assets remain untouched.

### Performance and server load
- 2, 4, 5, and larger realistic participant counts;
- cursor/focus message rate and payload caps;
- sustained drawing and drag;
- concurrent object operations;
- reconnect storm simulation;
- clear operation and cleanup queue;
- p50/p95/p99 latency, database writes, RPC duration, Realtime messages, payload bytes, CPU and Android frame rate.

### CI and verification gates
- TypeScript check;
- advanced engine unit tests;
- UI/interaction regression tests;
- disposable PostgreSQL migration/RLS/RPC tests;
- Realtime authorization tests;
- browser desktop and responsive tests;
- production bundle;
- manual physical Android QA evidence;
- performance/load test report;
- verify no unintended changes to Drone, other Strat Meet workflows, Personal Drafts, or unrelated Squad OS modules.

---

## 13. Known implementation state at blueprint creation

This is a status snapshot, not a claim that the feature is complete.

### PR #228 current state

- PR #228 is open and Draft; branch: `feat/strat-meet-advanced-tactical-workspace`.
- Current head recorded: `7eb5a43cbea0c0b61841b60b11168fa8301918d1`.
- Existing implementation already has route/draw/shape/zone/marker object families, basic editing controls, selection/movement, duplicate/lock/delete, layer visibility, undo/redo, keyboard shortcuts, responsive mobile dock/property panel, meeting collaboration scaffolding, Presenter assignment/request/approval RPCs, and a camera commit path.
- Current collaboration still uses snapshot-based board commits/events (`event_type: "snapshot"`) rather than full granular operation sync. This must be replaced/extended carefully, with backward-compatible migration and recovery.
- Current presence type contains identity/player metadata but not live cursor/focus coordinates.
- Camera state has a separate commit function, but it currently follows the existing Presenter lease model. It is not yet the complete cross-device shared-focus-region/follow system specified here.
- The current board UI has local undo/redo stacks; operation-aware collaborative undo/redo remains to be completed.
- The current PR description itself lists remaining tool gaps: freehand brush/pencil/highlighter and partial/lasso erasers; true polygon vertex editing/full geometry; verified in-game icon library; image crop/flip/replace; advanced layer ordering/grouping/isolation/search and editable legend; lasso/multi-select/group/align/distribute/rotate/resize; operation-level offline reconciliation and live cursors; full desktop/mobile QA and physical Android testing.
- The reported desktop map pan/zoom/crosshair bug has not yet been root-caused and fixed.
- The new mobile Focus Marker/tutorial, Tool Access multi-editor model, shared viewport framing, atomic clear workflow, and server-load/latency instrumentation are new requirements captured by this blueprint.

### Latest known CI result for the recorded head

Workflow run `48616523900` completed with **failure**. PostgreSQL migration/RLS checks, TypeScript, Phase 1 and Phase 2 checks passed. The advanced engine suite passed 10/10. The advanced UI suite failed one assertion: it expected `setTool("marker")`, but the UI did not contain that exact marker tool setter. The production bundle and browser checks were skipped after that failure. Fix the test or implementation based on the actual intended marker UX; do not weaken coverage by deleting the requirement. The separate P2 Combined Release workflow run `48616523951` succeeded. Vercel preview deployment was previously blocked by the Free daily deployment quota; this is not the same as a source-code CI failure.

### Existing source areas already inspected

- `src/components/StratMeet.tsx`
- `src/components/StratMeetLiveControls.tsx`
- `src/lib/strat-meet/realtime.ts`
- `src/lib/strat-meet/advanced-engine.ts`
- Presenter/meeting migrations, including `20261210180000_strat_meet_controller_presenter_assignment.sql` and `20261210210000_strat_meet_owner_igl_request_approval.sql`.

Re-audit actual branch contents before implementation; the code may move after this snapshot.

---

## 14. Implementation sequencing on PR #228

Implement in coherent phases on the **existing** `feat/strat-meet-advanced-tactical-workspace` branch. Do not create a replacement implementation branch.

1. **Baseline and regression repair:** inspect current branch/head, reproduce pan/zoom bug, fix failing CI assertion correctly, add reliable gesture tests.
2. **Authorization model:** separate Owner/IGL permanent edit rights from additional player Tool Access grants; server-side grant/revoke, No Access, concurrent editor tests.
3. **Operation engine:** versioned operation schema, idempotency, server sequencing, durable op RPC/table, operation broadcast, checkpoint migration, compatibility/recovery from existing snapshots.
4. **Low-latency collaboration:** optimistic local rendering, transient previews, batching, rate limits, metrics, payload/write budgets.
5. **Viewport and pointer:** desktop crosshair, Android focus marker/tutorial, shared map-space focus region, per-device framing, follow/pause/resume, conflict arbitration.
6. **Offline recovery:** local operation queue, safe replay, deterministic conflicts, old-generation rejection.
7. **Advanced tools completion:** drawing/eraser, polygon geometry, icon library, image editor, layers/groups/legend, transforms and context menu.
8. **Export/clear:** export validation, Owner-confirmed atomic board clear, epoch/tombstone, storage outbox cleanup, fresh planning.
9. **QA and hardening:** complete functional matrix, physical Android QA, performance/load evidence, security tests, CI all green.

The phases may overlap only when dependencies are understood and tests remain reliable. Do not claim complete based on a visual toolbar or mocked browser test.

## 15. Explicit handoff and authorization rules

- This PR is a **blueprint-only PR**.
- Future implementation must continue in **PR #228**, branch `feat/strat-meet-advanced-tactical-workspace`.
- Do not merge this blueprint PR or PR #228 unless the user explicitly asks.
- Do not deploy production unless the user explicitly asks.
- Do not apply migrations to the live Supabase project as part of blueprint creation.
- Keep Drone section and unrelated app modules unchanged.
- When the user says **“Continue”**, use this blueprint together with the existing PR #228 history and implement the full scope; do not ask the user to paste these requirements again.
- If any implementation trade-off is necessary, preserve data safety, Owner/IGL control, low server load, low perceived latency, cross-device usability, and the existing Squad OS design first.

---

## 16. Premium visual system, motion design, and interaction finish

This section is a required quality gate for every UI element added or modified in PR #228. It extends the existing Squad OS visual source of truth; it is not permission to replace the app's established theme or redesign unrelated modules.

### 16.1 Quality bar and platform parity

- The interface must feel like a finished premium tactical workspace, not a prototype assembled from browser-default controls, emoji, arbitrary Unicode symbols, or generic text arrows.
- Desktop/laptop and Android phone have **equal product priority**. Neither platform may receive a reduced-quality visual system or unfinished fallback. Desktop receives precision-focused hover, focus, keyboard, pointer, and panel motion; Android receives equally deliberate touch feedback, press states, sheet transitions, gesture feedback, and safe-area handling.
- Desktop's larger viewport makes abrupt transitions, inconsistent spacing, weak iconography, and frame drops more visible. Audit and tune desktop at realistic wide and standard laptop sizes, not only a narrow responsive emulation.
- Mobile must preserve the same visual finish and functional capability through responsive layout and progressive disclosure, not by shrinking desktop controls or hiding important actions.
- Preserve Squad OS dark palette, established typography, cyan/violet accents, border language, density, and component identity. Do not add unrelated gradients, glass effects, glow, or animation merely to make the screen look busy.

### 16.2 Motion tokens and timing

Create one documented motion token layer and use it consistently instead of scattered one-off transition durations.

- Define purposeful tokens for micro feedback, control transitions, panel/sheet movement, modal entrance/exit, and map/object selection feedback.
- Use transform and opacity for most motion. Avoid animating layout dimensions, large shadows, filters, or expensive blur on every frame.
- Use a restrained easing family: responsive ease-out for entrances, ease-in for exits, and a smooth standard curve for state changes. Spring-like motion is reserved for small bounded interactions where it improves clarity; it must not feel bouncy or toy-like.
- Motion should communicate hierarchy and state: active tool, selected object, opening/closing panels, confirmation, save/sync feedback, focus-follow, and navigation.
- Avoid over-animation, looping decoration, flashing, exaggerated bounce, long delays, and motion that blocks the next action.
- Never animate every map object or rerender the whole canvas just to decorate a state change. Keep canvas pan/zoom/draw input immediate and isolate decorative transitions from pointer processing.
- Respect the prefers-reduced-motion media preference and an equivalent app-level reduced-motion policy. Reduced motion must preserve state clarity and feedback without unnecessary travel/scale effects.
- Ensure transitions do not leave hidden controls focusable, intercept pointer input after exit, or create layout jumps.

### 16.3 Desktop-specific finish

- Use deliberate hover, focus-visible, pressed, selected, disabled, and loading states for every actionable control. Hover is an enhancement, never the only indication of state.
- Tool rail icons must be a coherent, crisp vector icon family with consistent optical size, stroke weight, alignment, and internal padding. No emoji or arbitrary text glyphs for primary navigation or tool controls.
- Use purposeful tooltips for icon-only controls, with consistent delay/placement and keyboard accessibility.
- Back navigation must use a designed branded back control/icon treatment—not a bare arrow character. Its hit area, label, icon alignment, focus ring, hover and pressed feedback must be consistent with the app's premium controls.
- Context menus, inspectors, floating panels, dialogs, and More tools must enter/exit with restrained opacity/position transitions and correct stacking/focus behavior.
- Hover states must not cause card/tool rail layout shifts. Prefer border, background, and subtle elevation changes; any lift must be restrained and consistent.
- Canvas zoom, pan, selection, drag handles, and object manipulation must remain frame-stable and immediate at desktop refresh rates. Avoid state churn or expensive effects on pointermove.

### 16.4 Android-specific finish

- Android controls must have comfortable finger targets (at least 44–48 CSS px where practical), adequate spacing, clear active/pressed states, and safe-area-aware placement.
- Use touch feedback that begins immediately on press; do not depend on hover. Press states should feel deliberate and premium without scaling so far that adjacent controls move or the hit target changes.
- Bottom sheets, More tools, dialogs, and inspectors must use consistent, short, interruptible transitions. They must not cover the map unnecessarily or jump when the keyboard opens.
- Preserve gesture arbitration: animation must never delay pointer capture, long-press recognition, pinch zoom, panning, drawing, route placement, or selection.
- Ensure the mobile tool dock remains legible and does not collapse to tiny glyphs. Use the same vector icon family and visual language as desktop.
- Respect Android reduced-motion preferences and orientation/safe-area changes. Verify on an actual Android device in addition to browser responsive tests.

### 16.5 Buttons, navigation, and component consistency

- Audit every visible button, icon button, select, input, toggle, tab, menu item, chip, card, and confirmation action in the Strat Meet scope.
- Each control must have coherent default, hover (where available), focus-visible, pressed, active/selected, disabled, and busy states as appropriate.
- Remove browser-default-looking or placeholder controls only when they are actually present; replace them with app-native styling without changing their behavior or removing the action.
- All icon-only actions require an accessible name. Decorative SVGs must be hidden from assistive technology; interactive controls retain semantic button/link elements.
- Back, close, zoom, fit, export, clear, More, layer visibility/order, undo/redo, and object actions must use a consistent icon/label system. Do not use plain arrow characters as the final icon treatment.
- Keep destructive actions visually distinct but restrained. Confirmation dialogs must have clear hierarchy, readable copy, and keyboard/touch-safe actions.
- Maintain visible focus indication and sufficient contrast. Do not remove native keyboard accessibility while styling controls.

### 16.6 Performance and animation verification

- Target smooth 60 fps interaction on supported desktop and Android devices; test 90/120 Hz displays without assuming every device can sustain those rates.
- Profile long tasks, React rerenders, layout/paint, SVG complexity, image decoding, shadows/blur, and event-handler work during continuous pan, zoom, drawing, drag, selection, and panel transitions.
- Keep pointer/touch input on the shortest path to visual feedback. Avoid waiting for server acknowledgements before showing local press/selection/drag feedback.
- Use animation-frame scheduling only where it actually coalesces visual work; cancel scheduled frames/listeners on unmount and avoid duplicate animation loops.
- Do not use CSS transitions on the map stage transform while direct manipulation is active. If a programmatic focus transition is needed, make it interruptible and cancel it as soon as the user manually navigates.
- Add tests for reduced motion, keyboard focus, hover/pressed/disabled states, panel transitions, navigation/back control, and no layout shift. Add performance checks for long pointer sessions and multi-user updates.
- CI/browser screenshots are not proof of real-device smoothness. Record physical Android QA and desktop browser/device QA separately, including any known limitations.
- A UI item may be marked complete only after functional regression passes and the animation does not degrade input responsiveness, collaboration latency, or server-load budgets.

### 16.7 Audit-first implementation rule

Before changing visuals in PR #228:
1. Inventory the current UI and map each existing component/action to its current behavior.
2. Identify genuinely cheap/inconsistent treatments (placeholder glyphs, bare arrows, browser-default controls, inconsistent states, abrupt or conflicting transitions, duplicate/conflicting CSS overrides).
3. Preserve components that already meet the quality bar; do not remove features, actions, or established layouts just to make the screen look different.
4. Replace only the weak treatment, retain the same semantic action and event flow, and add regression coverage.
5. Report every removed/replaced visual treatment with its exact component/control and reason. If a change risks altering workflow, behavior, data, or the established Squad OS design, stop and ask the Owner before proceeding.

### 16.8 Shared live camera choreography — smooth Follow Focus

This subsection makes the Owner's live zoom/pan explanation a first-class presentation behavior. It extends the existing map-space focus requirements; it does not create a second viewport-sync system.

**Expected user experience**
- When the authorized meeting presenter (normally the Owner or assigned IGL) zooms in, zooms out, pans, or deliberately frames a tactical area to explain it, connected participants automatically follow that view. No per-gesture approval, confirmation dialog, or "accept camera" prompt is required.
- A presenter can explain a close-up and then zoom back out to show a wider area. Followers should understand the same tactical context continuously rather than seeing a sudden jump, a rubber-band effect, a camera snap, or a delayed catch-up.
- The presenter's own camera remains fully local and immediate; it must never chase its own broadcast.
- The default for a newly joined live participant is Follow Focus enabled. A participant may manually pan/zoom at any time; that action pauses follow on that device and reveals a clear, compact Resume Follow control. Resuming applies the latest shared view smoothly.
- If the presenter changes map, the existing map/session transition rules apply; do not animate a camera across unrelated map coordinates.

**Coordinate model**
- Publish a normalized map-space viewport rectangle (left, top, right, bottom) and a focal point, with optional selected-object bounds. Never copy CSS pixels, device offsets, window dimensions, or raw zoom percentages between devices.
- Each follower computes a fit for its own viewport, aspect ratio, safe areas, and supported zoom limits. A wide laptop may reveal extra surrounding context; a portrait phone may use a closer crop while preserving the same focal region and tactical meaning.
- For point-only focus, use a stable context radius. For an object/selection, fit its bounds with responsive breathing room. For a presenter zoom-out, publish the larger visible map-space rectangle so followers also widen their context instead of remaining stuck on the old close-up.
- Clamp only to valid map bounds and device zoom limits. Avoid arbitrary minimum zoom jumps or offset corrections that make the map appear to snap.

**Motion model**
- Local presenter input is direct-manipulation: wheel, trackpad, drag, pinch, and toolbar zoom update immediately and remain anchored to the pointer/pinch focal point.
- Followers use an interruptible camera interpolator for remote focus changes. Use a short, restrained ease (initial target 180–280 ms for a settled transition); for a continuing presenter gesture, consume coalesced focus previews with a shorter adaptive interpolation window so the follower feels connected rather than repeatedly restarting a long animation.
- Interpolate focal position and visible-region scale in map space, not independent raw x/y offsets. Preserve the focal point during zoom. Avoid overshoot, bounce, elastic edges, and long easing tails.
- Schedule visual updates with one requestAnimationFrame loop per active remote transition; cancel/replace it on newer focus data, manual navigation, map changes, unmount, or reduced-motion preference. Do not run multiple competing camera loops.
- When reduced motion is enabled, switch to immediate or very short non-spatial updates while retaining clear focus-state feedback.
- Never put a CSS transition on the map-stage transform during direct manipulation. Remote-follow interpolation is a dedicated, interruptible camera controller, not a blanket CSS transform transition.

**Realtime and server-load model**
- Do not persist a database camera row on every wheel/pinch frame. The current camera RPC path must be audited so transient zoom motion does not become repeated durable writes.
- Send transient camera/focus previews through the existing authorized private Realtime channel, throttled/coalesced to a bounded rate (initial target 15–20 updates per second; tune from measurements). Local rendering remains smooth at the device refresh rate; network previews are interpolated by followers.
- At the end of a deliberate gesture, publish one final settled viewport rectangle after a short debounce (initial target 250–350 ms after the gesture settles). Persist only that final camera checkpoint when required for reconnect/session recovery, using sequence checks and idempotency.
- Do not broadcast every animation frame, cursor pixel, or intermediate CSS transform. Batch/coalesce updates, drop superseded previews, and keep payloads small.
- Camera/focus events are authorized by the active Presenter/Owner-IGL control model. Ordinary viewers cannot overwrite shared focus. A granted editor's local navigation remains local unless they explicitly use a permitted Share Focus action.
- Separate camera sequence/version from board-operation sequence. Camera previews must not increment board snapshots, trigger board persistence, or compete with annotation synchronization.
- On reconnect, load the latest durable settled camera checkpoint, then accept only newer authorized Realtime focus sequence values. Reject stale events and old-session/map focus.
- Instrument local input-to-frame latency, presenter-to-follower perceived latency, preview rate, durable camera commits, dropped/coalesced events, and reconnect recovery. Keep focus traffic inside explicit Realtime payload and rate budgets.

**Gesture classification and conflict rules**
- Only completed, deliberate viewport gestures publish shared focus: wheel/trackpad zoom, pinch zoom, map pan used to explain a region, Fit, or an explicit focus/share action.
- Toolbar clicks, object selection, inspector edits, annotation drags, drawing, cursor movement, and incidental taps must not accidentally change the shared camera.
- The gesture classifier must know whether pointer input is manipulating the map camera, an annotation, a tool control, or a panel. Do not infer "presenter is explaining" from every pointer movement.
- A receiver's manual pan/pinch immediately cancels the current follow animation and pauses follow; no tug-of-war or camera ping-pong.
- If two authorized presenters/editors can publish focus, serialize focus ownership through the existing Presenter/controller permission. Do not allow simultaneous cameras to fight. A deliberate handoff changes the source cleanly.

**Acceptance tests**
- Owner zooms in on a named tactical region on a laptop: phone and other laptop follow the same map-space region smoothly without a prompt.
- Owner zooms out to show the whole rotation: all followers widen to the corresponding region, not just retain the previous close-up.
- Presenter pans to another part of the map: followers settle on that region with no snap, bounce, or oscillation.
- Portrait phone, landscape phone, tablet and wide desktop each compute a valid independent framing of the same normalized region.
- Trackpad high-frequency wheel events are coalesced; no per-frame database writes occur.
- Viewer manually navigates during follow: animation cancels immediately, follow pauses, and resume returns to the latest presenter region.
- Newer camera events supersede older ones; reconnect restores the last durable settled camera and ignores stale previews.
- Reduced-motion mode, 60 Hz and high-refresh displays retain correct behavior.
- Camera updates never delay local pan/zoom, annotation drawing, collaboration, or board persistence.

### 16.9 Premium Full Map selection-card interaction

The map-selection gallery must communicate focus with a restrained depth hierarchy: the card under the pointer is slightly elevated while neighboring cards remain visually grounded. This is a subtle optical lift, not a large floating tile or a carousel bounce.

- On a desktop mouse/trackpad hover, raise only the hovered card by approximately 2–3 CSS px and use a tiny scale increase (around 1.005–1.01 maximum), a cleaner border highlight, and a restrained shadow. The hovered card becomes the clear foreground item; all other cards stay at their normal position and must not shift layout.
- Use a consistent 180–230 ms ease-out transition for hover-in and a slightly faster, controlled return for hover-out. Avoid delayed movement, exaggerated lift, large scale, or glow that obscures map artwork.
- Keep the image clipped to its frame. A very small image emphasis is allowed only if it does not crop important map details or create expensive repaint work.
- Keyboard focus receives the same clear elevation/border hierarchy without requiring a mouse. The selected/pressed state gives immediate tactile feedback without changing card dimensions or moving neighboring cards.
- On touch devices, do not emulate sticky hover. Use a clear immediate pressed state and a short, interruptible selection transition; opening the chosen map must not wait for a decorative animation to finish.
- Respect reduced motion: remove spatial lift/scale and keep a fast border/background state change.
- Test the gallery at narrow phone, large phone, tablet, laptop and wide desktop sizes, including keyboard-only navigation and horizontal gallery scrolling.

### 16.10 Premium motion is functional, not decoration

- Apply the same interaction quality bar to Full Map entry, map gallery, Start Meeting, live state changes, presenter controls, tool selection, More panels, inspector changes, object selection, export/clear confirmations, and Back navigation.
- Use a short transition only where it clarifies cause and effect. Do not add animation to every element indiscriminately.
- Any transition that delays a tactical action, changes map geometry, steals pointer capture, hides state, or adds measurable input latency is a defect.
- The product must feel coherent across the whole journey, not merely have a polished toolbar. Audit the complete Full Map path from section entry to map choice, meeting start, live camera-follow, board editing and exit.
- Do not remove a useful existing control or feature to simplify the visuals. If a behavior change is necessary, ask the Owner before implementation.

## 17. CSS override consolidation and responsive source-of-truth

The existing Strat Meet stylesheet has accumulated multiple historical responsive and post-QA override blocks. Consolidation is required, but it must be behavior-preserving and evidence-led.

1. Inventory all selectors and media-query blocks in `StratMeet.css`; record the effective desktop, tablet, phone and narrow-phone values before editing.
2. Establish one canonical base rule per component, followed by a small, ordered responsive layer. Use explicit breakpoint groups for wide desktop, standard desktop/laptop, tablet, phone and narrow phone. Avoid overlapping max-width rules that silently undo each other.
3. Merge duplicate declarations for workspace grid, canvas column, tool rail, mobile dock, properties panel, map viewport/stage, map cards, live-viewer layout and More panels. Keep component-specific styles (dialogs, waypoint rows, image markers, layers, text markers) intact unless an actual duplicate is proven.
4. Remove only superseded declarations after their effective value and behavior have been carried into the canonical rule. Do not blanket-delete old CSS, change the established layout, hide controls, shrink hit targets, or alter the Full Map flow.
5. Preserve desktop's dedicated tool rail / expansive canvas / inspector layout; tablet's accessible horizontal tools and usable canvas; phone's touch-first dock, safe-area padding and readable inspector; narrow phone's overflow protection.
6. Keep interaction/motion tokens in one place. Avoid stacking multiple transitions for the same property, repeated reduced-motion blocks, contradictory display rules, and unnecessary `!important`. Keep the map-stage direct-manipulation transform transition-free.
7. Add a source-level check against known duplicate/conflicting responsive selectors and run the full Strat Meet CI. Compare before/after screenshots and interaction behavior at 360×800, 390×844, 768×1024, 1280×800, 1440×900 and 1920×1080 (or nearest supported devices).
8. Verify keyboard focus, hover, press, tool visibility, panel placement, scroll behavior, canvas dimensions, touch targets and no horizontal overflow. Real desktop and Android device QA remains mandatory.
9. If computed styles or existing behavior cannot be established safely, stop and ask rather than guessing. Consolidation is not a redesign mandate.

### 17.1 Current audit findings to resolve

- The current stylesheet has multiple responsive blocks that restate `.strat-workspace-layout`, `.strat-tool-rail`, `.strat-mobile-tools`, `.strat-properties`, and map sizing at overlapping breakpoints. The effective layout changes several times through the cascade.
- Desktop has a dedicated three-column layout in the later wide-desktop block, while earlier base/QA declarations describe a different two-column or map-first layout. Consolidation must preserve the later intended desktop layout.
- Mobile dock visibility is toggled in several separate blocks, including contradictory `display:none`, `display:grid`, and `!important` rules. Reduce this to one authoritative phone rule plus the desktop/tablet hide rule.
- Map gallery card hover currently lifts by 2 px, but its transition is relatively abrupt and it lacks a unified keyboard/pressed state. Refine it to the restrained premium elevation described in section 16.9.
- A legacy pseudo-element still exists for the Back icon even though the custom SVG now supplies the glyph; remove the obsolete pseudo-element rule after verifying all Back buttons render the SVG consistently.
- Keep the QA-specific live-viewer restrictions, desktop More panel, mobile More panel, image marker sizing, waypoint-row layout and confirmation dialog behavior while consolidating surrounding breakpoints.
- The live camera currently uses a durable camera RPC after a short debounce and broadcasts a camera-bearing board event. Audit this path against section 16.8: transient camera previews must use bounded Realtime traffic, while durable persistence happens only after a settled gesture. Do not silently change authorization or recovery semantics.

