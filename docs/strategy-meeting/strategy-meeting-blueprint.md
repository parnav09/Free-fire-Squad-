# SQUAD OS — STRAT MEET
## Complete Product Blueprint
**Module:** Strategy Meeting  
**Short Name:** Strat Meet  
**Product:** Squad OS  
**Game Scope:** Free Fire  
**Implementation Stack:** Existing React + TypeScript + Vite + Supabase  
**Status:** Blueprint only — no implementation started

---

# 1. Product Vision

Strat Meet is a universal, real-time, Free Fire map-based strategy workspace for every Squad OS team. The Owner or the team's already-assigned IGL selects one of the seven confirmed built-in Free Fire maps, marks the plan directly on the map, and explains it to the entire team.

As the Presenter adds or changes a pin, route, zone, shape, label, or drawing, the same change should appear on all connected team members' screens with the lowest practical latency.

This is a visual briefing board, not a coaching course, voice-calling product, tournament module, or in-game telemetry system.

## Core principles

1. Universal across teams and player-role configurations.
2. Seven built-in Free Fire map assets supplied by the user, with the exact map list verified against supplied originals.
3. IGL is read automatically from existing Team Settings.
4. Owner and IGL cannot edit simultaneously; one Presenter at a time.
5. All authorized team members see the same live board.
6. Draft recovery is automatic.
7. Final strategy is saved to the user's own device.
8. Supabase holds only temporary collaboration state, not permanent strategy archives.
9. Temporary server state is deleted after successful device save, or after a defined abandoned-session expiry.
10. Existing Squad OS visual design and navigation are preserved.

# 2. Naming and Navigation

- Desktop navigation label and workspace heading: **Strategy Meeting**
- Mobile navigation label and compact heading: **Strat Meet**
- Feature identity: **Strat Meet**

Add this as a new tab in the existing Squad OS navigation. Do not replace, remove, or repurpose an existing tab. Match existing typography, colors, spacing, active states, icon treatment, and responsive behavior.

# 3. Team Roles and Permissions

The feature must not assume a fixed P1/P2/P3/P4 roster or a particular role as IGL. It must read the actual team roster and role assignments.

## Automatic IGL detection

- Read the IGL already assigned in Team Settings.
- Do not ask the user to select the IGL again inside Strat Meet.
- Reflect any later Team Settings IGL change automatically.
- If no IGL is assigned, show a clear note:

> No IGL assigned yet. The Owner can host this meeting, or assign an IGL in Team Settings.

The Owner can still host a meeting without an assigned IGL.

## Permission model

| Member | Permission |
|---|---|
| Owner | Create, host, take over, end meeting, manage access |
| Assigned IGL | Host, draw, edit, explain strategy |
| Other team members | View live board |
| Temporary Co-Editor | Edit only when explicitly granted |

## Single Presenter lock

Only one person can edit the shared board at a time.

- If IGL is Presenter, Owner is a Viewer unless taking over.
- If Owner is Presenter, IGL is a Viewer.
- Owner can explicitly take over Presenter control.
- Handover releases the previous Presenter lock before granting the new one.
- If Presenter disconnects, the lock expires after a server-controlled timeout.
- A second editor must never silently overwrite the active Presenter.
- Enforce the lock server-side; disabling a frontend button is not sufficient.

# 4. Seven-Map Library — Full Map and Drone View

The agreed top-level map experience has exactly **two modes**:

1. **Full Map**
2. **Drone View**

There is no separate Aerial Views mode or third top-level tab. Aerial-style overhead images are included within Drone View because they are part of the same static overhead-image family. The user has confirmed a seven-map gallery; the exact seven map identities and variants must still be verified against the supplied assets before the manifest is locked. Bermuda and Bermuda Remastered remain separate entries if both are included in the confirmed set.

All map and location images are user-supplied app-bundled static assets, not Supabase Storage uploads.

Suggested static asset structure:

- `public/maps/map-01`
- `public/maps/map-02`
- `public/maps/map-03`
- `public/maps/map-04`
- `public/maps/map-05`
- `public/maps/map-06`
- `public/maps/map-07`

Use stable map IDs and a manifest rather than relying on folder order or display names.

## Premium two-mode entry screen

On opening Strat Meet, show two premium mode cards/tabs only:

- **Full Map**
- **Drone View**

The screen must feel like a polished part of the existing Squad OS product, not a generic image gallery. Preserve Squad OS's dark visual identity, existing design tokens, typography, spacing, card treatment, and interaction language. Use restrained depth, clear hierarchy, refined borders/surfaces, deliberate active/pressed states, and subtle motion only where it improves feedback. Do not introduce unrelated colors, oversized hero text, decorative clutter, or a third mode.

The two mode choices must remain easy to understand and comfortably tappable on Android, while scaling cleanly across phone, tablet, laptop, and desktop.

## Full Map flow

1. **Open Full Map:** Show all seven confirmed map cards together in one responsive gallery.
2. Each card displays the approved full-map image, with the verified map name anchored consistently at the bottom-left corner.
3. Keep image crops consistent across cards without stretching or distorting map geography. Preserve enough detail to recognize each map.
4. **Select a map:** Tapping a card opens that map's full-size image in the editable strategy canvas.
5. The Presenter can pan and zoom the map and use the same annotation workspace for player positions, routes, zones, arrows, labels, symbols, and tactical drawings.

## Drone View flow

1. **Open Drone View:** Show the same seven-map selection gallery, using the map's approved Drone View preview where available.
2. **Select a map:** Tapping a map such as Bermuda opens a dedicated gallery containing all available Drone View images belonging only to that map.
3. Include both close-up and wider aerial-style static overhead images in this one Drone View collection. Do not split them into a separate Aerial mode or duplicate the same image under artificial categories.
4. Show all available verified area images for the selected map together. The number of images may differ by map; do not force equal counts or create placeholders that look like real assets.
5. Each image card must show the verified place/location name in a consistent bottom-corner label (default bottom-left; use bottom-right only when the left corner would obscure important map detail). Keep the label readable with a subtle translucent dark backing and sufficient contrast.
6. The place-name label must not cover important buildings, roads, landmarks, or tactical details. Keep the label as a UI overlay/metadata where possible; do not permanently paint text onto or degrade the original source image.
7. Tapping an image opens it in a larger canvas using the same annotation tools as Full Map. The user can pan and zoom while explaining the strategy.

## Location naming and asset verification

- Verify every displayed map and location name against the exact user-supplied image/reference and map version.
- Maintain a map-specific manifest with stable map IDs, location IDs, verified display names, aliases/search terms where useful, asset paths, view type, dimensions, and coordinate-registration metadata.
- Do not require a separate list of every place name as the primary Drone View navigation. The selected map's image gallery is the area-discovery interface.
- Never mix images or place names from Bermuda and Bermuda Remastered.
- If a location name is uncertain, mark it unverified and ask the user; never invent a label.
- Do not fabricate missing views, use old web thumbnails, or make low-resolution images appear like genuine close-ups.

## Annotation alignment between views

- Full Map and Drone View images use the same annotation workspace and tool vocabulary.
- Store annotations in normalized coordinates relative to the active image/view.
- Preserve or transform annotation positions between a full map and a Drone View image only when verified image-to-map registration metadata exists (crop bounds or an equivalent transform).
- If registration is unavailable, treat that Drone View image as its own canvas and do not imply that annotations automatically align across views.

## Image asset preparation and quality

The user-provided original map and Drone View images are the visual source of truth.

For each supplied image:
- Keep the original file unchanged as the archival source.
- Create a separate optimized presentation derivative for the app.
- Apply restrained, consistent color grading, balanced contrast, natural clarity/sharpness, and readable labels without changing the actual geography or tactical meaning.
- Preserve terrain, water, buildings, roads, landmarks, and map labels.
- Avoid over-saturation, crushed shadows, halos, artificial textures, excessive sharpening, or invented detail.
- Preserve source aspect ratio and sufficient resolution for the intended zoom level.
- Do not use AI-generated detail to invent buildings, roads, landmarks, or map geometry. If a source is too small or blurry for a reliable close-up, flag it and request a better source.
- Keep map imagery separate from strategy annotations so image processing never bakes tactical pins/routes into the base image.
- Present a sample original/enhanced pair to the user and obtain approval of the visual treatment before batch-processing the full asset set.

## Seven-map asset decision gate

The user has specified a seven-map gallery. Phase 1 must inventory the supplied assets and confirm the exact seven map names/versions, including whether Bermuda and Bermuda Remastered are separate entries. If fewer than seven usable full-map assets are available, report the missing maps and request the relevant originals; do not silently reduce the gallery or fill gaps with unrelated/old imagery. Drone View coverage is allowed to vary by map and must reflect only the images actually supplied and verified.

## Asset requirements

- Preserve original image quality and aspect ratio; avoid unnecessary compression.
- Maintain enough resolution to inspect buildings and small map details when zoomed.
- Decode only the selected map and its relevant Drone View assets where practical to reduce mobile memory use.
- Keep map images and user-created strategy data as separate objects.
- Bundle approved map and Drone View images as static app assets; do not upload them to Supabase Storage.
- Keep source originals and app-optimized derivatives clearly separated.
- Include a manifest linking each map, verified location name, view type, image path, dimensions, and coordinate-registration metadata.

# 5. Responsive Workspace Design

## Desktop and laptop

Three main areas:

**Left toolbar**
- Drawing and marker tools
- Tool selection
- Color controls
- Undo / redo

**Center map canvas**
- Selected Free Fire map
- Live markers, routes, zones, and drawings
- Zoom and pan

**Right properties panel**
- Selected object properties
- Player assignment
- Color, opacity, size, line style
- Text label and layer visibility

Compact top header:
- Strategy Meeting
- Selected map
- Presenter name
- Team presence
- Live / syncing / reconnecting / offline state
- Save to Device
- End Meeting

## Tablet

- Compact toolbar
- Canvas receives most available space
- Properties panel opens when needed
- Support both touch and mouse input

## Mobile

- Map canvas receives maximum screen space.
- Compact top bar for map, Presenter, and sync status.
- Bottom dock for frequently used tools.
- Expandable drawer for advanced tools.
- Object settings in a bottom sheet.
- Full-screen map mode.
- Clear zoom controls.
- Precise, visible tool selection and hitboxes.

## UI quality requirements

- Preserve Squad OS dark theme and existing design tokens.
- No unrelated redesign or external UI chrome.
- No text collisions, overlapping panels, or clipped controls.
- Dropdowns must look and behave like dropdowns.
- Interactive hit targets should be at least 44 CSS px where practical.
- Correct active, hover, pressed, focus, and disabled states.
- Support keyboard, mouse, touch, and trackpad.
- Use concise, familiar gaming English rather than unnecessary technical wording.

# 6. Advanced Free Fire Map Tool Suite

All tools must be designed for Free Fire map briefing, not copied as a generic whiteboard from another game.

## A. Selection and navigation

1. Select object
2. Move object
3. Pan map
4. Zoom in
5. Zoom out
6. Fit map to screen
7. Reset view
8. Focus selected object
9. Multi-select
10. Lock / unlock object

## B. Pins and markers

1. Drop point
2. Player position
3. Squad gathering point
4. Hold position
5. Observation point
6. Objective marker
7. Avoid-area marker
8. Start point
9. End point
10. Numbered marker

Each marker can contain:
- Assigned player
- Assigned role
- Marker color
- Short label
- Optional description
- Marker icon
- Marker size

Player assignments must come from the live team roster. Do not hardcode P1/P2/P3/P4. Support the actual active team roster, including teams with different member counts and role arrangements.

## C. Route and line tools

1. Straight line
2. Directional arrow
3. Multi-point route
4. Curved route
5. Dashed route
6. Freehand route
7. Route start and end
8. Route waypoints
9. Route label
10. Route edit / delete

A route can be assigned to an individual player or the whole squad.

## D. Area and zone tools

1. Circle
2. Ellipse
3. Rectangle
4. Polygon
5. Freehand area
6. Safe-zone overlay
7. Danger-zone overlay
8. Restricted / avoid area
9. Custom highlight area
10. Zone boundary

### Zone color conventions

| Zone | Default visual |
|---|---|
| Safe zone | Translucent white or cyan fill with clear border |
| Danger zone | Red border and transparent red fill |
| Restricted / avoid area | Amber or muted red with transparent fill and dashed border |
| Custom area | User-selected color and adjustable transparency |

Zone colors must have consistent meanings, not be decorative only.

## E. Freehand tools

1. Pen
2. Highlighter
3. Smooth freehand line
4. Eraser
5. Undo
6. Redo
7. Clear selected object
8. Clear current layer

Highlighter opacity must remain low enough to keep map details visible.

## F. Text and labels

- Text label
- Small callout
- Number label
- Player name label
- Route name
- Zone name

Support font size, alignment, color, and optional background.

## G. Tactical symbols

- Direction indicator
- Squad marker
- Player marker
- Gathering symbol
- Observation symbol
- Warning symbol
- Start / finish marker

Symbols should improve map comprehension without cluttering the canvas.

# 7. Smart Color Engine

Do not use a basic browser color input as the complete color experience. Build a polished color selector consistent with Squad OS.

## Color controls

- Preset palette
- Custom color picker
- Hex color input
- Recent colors
- Player color assignment
- Opacity slider
- Separate border and fill colors
- Line width
- Line pattern

## Color defaults

| Object | Default |
|---|---|
| Player marker | Distinct player color |
| Squad marker | Squad accent |
| Player route | Assigned player's color |
| Safe zone | Translucent white / cyan |
| Danger zone | Transparent red |
| Restricted area | Amber / muted red |
| Pen | Selected color |
| Highlighter | Selected color with opacity |
| Text | High-contrast text |

Player colors must remain distinguishable. Never rely on color alone: show player name and/or role as well.

# 8. Smart Zoom and Marker Rendering

Store annotation positions in normalized map coordinates, independent of screen size and zoom. Zooming must never move a marker to a different map location.

## Zoom behavior

- Mobile: two-finger pinch zoom
- Desktop: mouse wheel and trackpad
- Drag: pan
- Fit to screen: show complete map
- Focus: zoom to selected pin or area
- Optional keyboard shortcuts

## Adaptive marker behavior

- Markers remain anchored to their original map coordinates.
- Selected markers become more prominent.
- Player names and labels remain legible.
- Zoomed-out views compact labels to avoid collisions.
- Important markers receive sensible display priority.
- Hitboxes remain usable even when the visual marker shrinks.
- Clamp rendered marker size to minimum and maximum screen sizes.

Do not let markers disappear at low zoom or cover the map excessively at high zoom.

# 9. Layers

Provide separate layers:

1. Base Map — locked
2. Drop Points
3. Player Positions
4. Routes
5. Zones
6. Freehand Drawings
7. Text and Labels
8. Custom Markers

Each layer supports show/hide, lock/unlock, clear layer, and selection. This lets the Presenter focus the team on one part of the plan without removing other work.

# 10. Live Collaboration

All connected members should see one shared board. The Presenter’s changes must propagate without requiring refresh.

## Event types

- Pin added, moved, updated, deleted
- Route started, updated, completed, deleted
- Zone created, updated, deleted
- Shape updated
- Object deleted
- Layer visibility changed
- Text updated

## Realtime architecture

**Supabase Realtime Broadcast**
- Live annotation events
- Pin and route updates
- Drawing updates
- Object changes

**Supabase Presence**
- Online members
- Current Presenter
- Active board presence
- Connection state

**Supabase Database**
- Temporary current board snapshot
- Session status
- Presenter lock
- Last confirmed sync state

Do not use Presence for every high-frequency pointer movement. Use Broadcast for high-frequency collaboration events.

## Event envelope

Every event should include:
- Session ID
- Event ID
- Actor ID
- Sequence number
- Object ID
- Event type
- Payload
- Timestamp

Ignore duplicate and stale events. If a client detects a sequence gap, it should request the latest confirmed snapshot and reconcile safely.

# 11. Low-Latency Performance

Render the Presenter’s local interaction immediately; do not wait for a server acknowledgement before showing a pin.

## Proposed engineering targets

| Measurement | Target |
|---|---|
| Local interaction | Immediate / optimistic |
| Local drawing | Smooth 60 FPS target |
| Connected remote update | p50 150–250 ms target |
| Remote update | p95 under 600 ms target |
| Reconnection | Automatic |
| State recovery | Latest confirmed snapshot |

These are targets for measurement, not guaranteed network SLAs. Actual latency depends on device, connection quality, server region, and network conditions.

## Optimization strategy

1. Optimistic local rendering.
2. Small event payloads.
3. Broadcast only changed objects.
4. Batch drawing points.
5. Avoid unnecessary React re-renders.
6. Optimize image decode and canvas rendering.
7. Throttle cursor updates.
8. Ignore duplicate events.
9. Avoid repeatedly recreating Realtime channels.
10. Reconcile state after reconnect.

The built-in map image must not be sent with every event. Each app already has the same bundled map asset.

# 12. Automatic Draft and Recovery

Draft recovery is separate from Final Save.

As the Presenter works, persist a local draft automatically.

## Local draft

Use IndexedDB for:
- Current board state
- Selected map
- Annotations
- Layers
- Zoom / view state
- Last confirmed event sequence

Persist after meaningful actions and use safe batching for drawing.

## Temporary server draft

For team members to reconnect and recover the shared board, store only a temporary current snapshot on the server.

This is not version history:
- One current snapshot per active session.
- New snapshot replaces old snapshot.
- No permanent archive.
- No historical versions.

Undo/redo may use a bounded local command history, but must not create permanent server history.

# 13. Network Failure and App Closure Protection

## A. Internet disconnects

- Local drawing remains usable where possible.
- Local draft continues saving.
- Remote members see the last confirmed state.
- Show a clear Offline state.
- Queue pending changes locally.

## B. App closes

- Previously persisted local draft remains available.
- Temporary server snapshot remains available during its retention window.
- On reopen, offer Resume.
- Reconcile local and server state.
- Do not claim changes made after closure can be recovered; only persisted changes can be recovered.

## C. Presenter reconnects

- Identify the active session.
- Load latest server snapshot.
- Compare local draft.
- Remove duplicate events.
- Safely sync pending changes.

## D. Owner and IGL both try to edit

- Enforce single Presenter lock.
- Show current Presenter.
- Allow explicit Owner takeover.
- Do not allow concurrent silent writes.

## E. Internet disconnects during Final Save

- Keep local draft.
- Do not falsely show Save Complete.
- Allow retry.
- Do not delete temporary server data until device save is confirmed.

## F. Browser storage full

- Warn the user.
- Do not silently delete the current draft.
- Offer export / storage recovery.
- Do not show success before the data is persisted.

# 14. Final Save to Device

Final strategy files must not be stored in Supabase.

## Save choices

1. Save Map Image
2. Save Editable Strategy
3. Save Both
4. Don't Save — Discard

## Formats

**PNG**
- Complete map
- Visible annotations
- Zones
- Player markers
- Routes
- Labels

**Editable Strategy Project**
- Suggested extension: `.stratmeet`
- JSON-based project file
- Original map identifier
- Annotation objects
- Player assignments
- Colors
- Layers
- Object properties
- Normalized map coordinates

## Device save flow

1. User selects Save.
2. Show save choices.
3. Prepare final export.
4. Open device save picker where supported.
5. Let user confirm destination.
6. Verify save completion as far as browser APIs allow.
7. Only then start server cleanup.

Use the File System Access API where supported and permitted. Provide a reliable download fallback for browsers without a compatible save picker. Never claim the app can silently write to arbitrary phone folders without user permission.

# 15. Automatic Server Cleanup

After successful device save:
- Delete temporary board snapshot.
- Delete temporary session state.
- Delete temporary annotation data.
- Release Presenter lock.
- Close Realtime channels.
- Delete local draft only after successful final save is confirmed.

If the user does not save, retain recoverable draft state.

For abandoned sessions, use server-side expiry cleanup. Proposed default: delete inactive temporary session state after 48 hours, extending expiry when active-session activity is recorded.

Do not rely only on the browser being open to run cleanup. Use a server-side scheduled cleanup process.

# 16. Technical Architecture

## Existing stack

The current repository context indicates:
- React 19.3.1
- TypeScript
- Vite 8.3.6
- Supabase JS 2.117.1
- Existing TacticalLab UI
- Existing WorkspaceShell
- Existing dark theme tokens

Preserve this foundation; do not introduce an unrelated application architecture.

## Canvas technology

Recommended candidate for evaluation: **React Konva + Konva**.

Validate React 19 compatibility, mobile touch behavior, zoom/pan, object selection, image export, memory use, and performance in a small prototype before committing to the dependency.

## Suggested component structure

- `src/components/StratMeet/`
- `StratMeet.tsx`
- `StratMeet.css`
- `MapLibrary.tsx`
- `MapCanvas.tsx`
- `ToolRail.tsx`
- `ToolProperties.tsx`
- `PlayerAssignment.tsx`
- `ColorPicker.tsx`
- `LayerPanel.tsx`
- `MeetingHeader.tsx`
- `SaveToDevice.tsx`

## Suggested logic structure

- `src/lib/strat-meet/`
- `types.ts`
- `map-assets.ts`
- `canvas-geometry.ts`
- `annotation-operations.ts`
- `event-protocol.ts`
- `realtime-client.ts`
- `presenter-lock.ts`
- `draft-storage.ts`
- `export-project.ts`
- `cleanup.ts`

These are proposed boundaries. Confirm actual repository conventions before creating files.

# 17. Supabase Data Architecture

No permanent user strategy archive.

Use only temporary collaboration data.

## `strat_meet_sessions`

- Session ID
- Team ID
- Map ID
- Owner ID
- Assigned IGL ID
- Current Presenter ID
- Session status
- Last activity
- Expiry timestamp

## `strat_meet_live_state`

- Session ID
- Current board snapshot
- Last sequence number
- Last updated timestamp

One current state per session. Replace the previous snapshot; do not create a historical version on each save.

## Security requirements

- RLS enabled.
- Authenticated team membership validation.
- Owner / IGL Presenter authorization.
- Viewer read-only access.
- Private Realtime channels.
- Server-verified Presenter lock.
- Never expose Supabase service-role keys in frontend code.

Do not upload map images or final strategy files to Supabase Storage.

# 18. UI Status Feedback

| Status | Meaning |
|---|---|
| LIVE | Connected to team |
| SYNCING | Changes are being sent |
| OFFLINE | No network connection |
| RECONNECTING | Reconnecting |
| DRAFT SAVED | Local draft persisted |
| SAVING TO DEVICE | Final export in progress |
| SAVED TO DEVICE | Device save succeeded |
| CLEANING UP | Temporary server data is being deleted |

Never show a successful save state before the file is actually saved.

# 19. Phase-wise Implementation Plan

Every phase must deliver its complete scope: UI, logic, backend where required, workflows, responsive behavior, and tests. Do not ship a partial UI and defer its essential functionality to a later phase.

## PHASE 1 — Workspace and Map Foundation

**UI and feature scope**
- New Strategy Meeting navigation tab.
- Desktop full label and mobile short label.
- Map selection screen and approved map gallery.
- Seven-map count is user-confirmed; verify the exact seven map names/versions against the supplied originals before locking the asset manifest.
- Two-mode premium entry UI only: Full Map and Drone View; no separate Aerial Views mode.
- Seven-map gallery in both modes, with verified map names consistently placed at the bottom-left of each map card.
- Full Map → select map → full-size editable canvas.
- Drone View → select map → gallery of all available close-up and wider aerial-style static overhead images for that map.
- Verified place-name label on each Drone View image, bottom-left by default or bottom-right when needed to avoid covering map detail.
- Consistent, responsive image-card sizing and premium Squad OS styling across phone, tablet, laptop, and desktop.
- Verified map/location names and spelling manifest.
- Original-image preservation and separate enhanced derivatives with consistent color grading, natural sharpness/clarity, and readable labels.
- Image quality review at fit-to-screen and target zoom levels; flag inadequate sources instead of inventing details.
- Coordinate-registration metadata between full-map and Drone View images wherever cross-view annotation alignment is supported.
- Main canvas.
- Pan and zoom.
- Fit to screen.
- Select and move.
- Basic pin tools.
- Basic player assignment.
- Basic text labels.
- Local draft storage.
- PNG export.
- Responsive layout.

**Asset preflight — mandatory before Phase 1 planning is finalized**
1. Read the current Strat Meet blueprint and inspect the current implementation/asset branch state.
2. Search the repository and available project/conversation files for map images already supplied or committed.
3. Produce an asset inventory with exact file paths, map names, location names, image dimensions/resolution, and whether each is original, enhanced, or missing.
4. If the user's images are already present, reuse them and do not ask the user to upload them again.
5. If images are not present or cannot be accessed, explicitly tell the user that the map images have not been found/are not available in the checked sources, then ask the user to provide them. Never claim they were saved merely because they were mentioned or linked in chat.
6. Do not use old web thumbnails or guessed image URLs as substitutes for missing user assets.
7. Confirm the final map count and map list with the user before locking the asset manifest.
8. Review sample original/enhanced image pairs and the color-grading/sharpness treatment with the user before batch-processing all assets.
9. Do not begin feature implementation until the Phase 1 plan, UI direction, asset inventory, and scope have passed the mandatory user-approval workflow in Section 22.

**Logic**
- Map asset manifest.
- Map-specific location manifest and name search/index.
- Full-map and per-map Drone View asset manifest, including verified location labels and optional image-to-map registration.
- Normalized map coordinates.
- Image-to-canonical-map coordinate registration metadata where available.
- Local draft model.
- Annotation data model.

**Tests**
- Every approved map asset loads and matches its displayed map name.
- Every approved location name opens the correct map-specific preview.
- Bermuda and Bermuda Remastered assets/location lists never cross-load.
- Full Map and Drone View are the only top-level modes; both map-selection flows work, and Drone View shows only verified assets belonging to the selected map.
- Coordinate registration is verified for views that claim shared annotation alignment.
- Image sharpness, color grading, text readability, and zoom quality are reviewed against the preserved originals.
- Missing/low-resolution area images are reported rather than fabricated.
- Zoom and pan.
- Pin placement.
- Player assignment.
- Save and reload.
- Desktop, tablet, and Android/mobile layout.

**Completion gate:** A user can select an approved map, find a verified location by name, automatically open its correct image preview, switch to a supported view, create and move markers, and export a local map image. The user has approved the final map asset set and image treatment.

## PHASE 2 — Live Meeting and Realtime Sync

**UI and feature scope**
- Create meeting.
- Automatic IGL detection.
- No-IGL notice.
- Owner host mode.
- IGL host mode.
- Single Presenter lock.
- Owner takeover.
- Live pin sync.
- Live object sync.
- Team presence.
- Online / offline indicators.
- Viewer mode.

**Backend**
- Temporary session tables.
- Realtime Broadcast.
- Presence.
- Private channel authorization.
- RLS policies.
- Presenter lease.

**Tests**
- Two devices.
- Five team members.
- Owner / IGL lock.
- Live pin delivery.
- Duplicate events.
- Unauthorized editing.
- Reconnection.

**Completion gate:** A pin created by the IGL appears on every connected member's screen without refresh.

## PHASE 3 — Advanced Free Fire Tool Suite

**UI and feature scope**
- All pin types.
- Route tools.
- Arrow tools.
- Freehand drawing.
- Shapes.
- Safe zone.
- Danger zone.
- Restricted area.
- Advanced color picker.
- Opacity.
- Border and fill.
- Line styles.
- Advanced player markers.
- Layers.
- Undo / redo.
- Adaptive marker scaling.
- Advanced zoom behavior.

**Logic**
- Tool operation engine.
- Annotation serialization.
- Layer visibility.
- Event batching.
- Object-level broadcast.

**Tests**
- Every tool.
- Color accuracy.
- Zone transparency.
- Marker readability.
- Zoom in / out.
- Multi-device rendering.
- Undo / redo.

**Completion gate:** The Presenter can create a complete strategy with advanced tools and every viewer sees it correctly.

## PHASE 4 — Auto Recovery, Device Save and Cleanup

**UI and feature scope**
- Automatic local draft.
- Temporary server snapshot.
- Offline draft queue.
- Reconnect recovery.
- App-close recovery.
- Save to Device.
- PNG export.
- Editable project export.
- Save Both.
- Discard confirmation.
- Server cleanup.
- Expiry cleanup.
- Storage error handling.

**Logic**
- Single mutable snapshot.
- Snapshot replacement.
- Event sequence recovery.
- Scheduled cleanup.
- Export verification.
- Safe deletion.

**Tests**
- Internet loss.
- App closure.
- Browser refresh.
- Storage full.
- Save cancelled.
- Export failure.
- Server cleanup failure.
- Expired session.
- Reopen draft.

**Completion gate:** Draft is recoverable, final export is saved to the device, and temporary server data is deleted only after confirmed save.

## PHASE 5 — Performance, Responsive QA and Release Hardening

**UI and feature scope**
- Canvas performance.
- Large map optimization.
- Smooth zoom.
- Touch, mouse, and trackpad.
- Precise hitboxes.
- Responsive layout.
- Low-end Android optimization.
- Realtime latency monitoring.
- Error recovery.
- Accessibility.
- Final UI polish.

**Tests**
- Android phone.
- Desktop.
- Laptop.
- Tablet.
- Mouse.
- Touchscreen.
- Weak network.
- Reconnect.
- Five-member meeting.
- Save and cleanup.
- Browser storage limits.

**Completion gate:** The full feature is stable, clear, and usable across target devices.

# 20. Acceptance Criteria

The feature is complete only when:

1. All seven confirmed full-map assets load correctly.
2. No map image is uploaded to Supabase Storage.
3. Owner and IGL cannot edit simultaneously.
4. Team IGL is detected automatically.
5. Presenter drawings reach all connected members live.
6. Viewers cannot edit without permission.
7. Pins retain correct map coordinates while zooming.
8. Markers remain understandable at zoomed-out scale.
9. Tools render correct colors and transparency.
10. Local draft survives network loss.
11. A recoverable draft is available after reopening the app.
12. Final strategy can be saved to the user's device.
13. Temporary server data is deleted after successful save.
14. No permanent strategy version history exists.
15. Existing Squad OS UI and navigation remain intact.
16. Existing modules continue to work.

# 21. Explicitly Out of Scope

Do not add these without separate approval:
- Voice calling.
- In-game live telemetry.
- Automatic in-game player tracking.
- Automatic zone detection.
- Tournament management.
- Coaching courses.
- Strategy version history.
- Permanent Supabase strategy archive.
- Other games' maps.
- Other games' toolsets.
- Unnecessary team-role restrictions.

---

# Final Product Definition

**Strat Meet** is Squad OS's universal Free Fire map-based live strategy meeting workspace.

The Owner or already-assigned IGL selects one of the seven confirmed maps through Full Map or Drone View, creates the strategy on the selected image, and explains it live to the entire team.

All team members see the same live strategy. Draft recovery is automatic. Final strategy is saved to the user's own device. Temporary server data is deleted after successful device save or abandoned-session expiry.

The feature is a new, independent workspace inside the existing Squad OS design system.

---

## Implementation Guardrails

- This PR contains documentation only.
- Do not implement UI, components, migrations, RPCs, Edge Functions, Realtime channels, or deployment in this PR.
- Do not merge this PR unless explicitly requested.
- Future implementation must follow the five phase gates above.
- Before coding, inspect current repository conventions and verify the current Team Settings IGL source, team roster source, navigation architecture, and Supabase Realtime configuration.
- User-provided originals for the seven confirmed full maps, plus whichever Drone View images are available, are prerequisites for final asset integration.


# 22. Mandatory Phase-by-Phase Planning and User Approval Workflow

This workflow is mandatory in every new chat and every future implementation session. It overrides any tendency to start coding immediately or to implement multiple phases together.

## 22.1 New-chat continuation rule

When the user says to continue Strat Meet, start from this blueprint and the current state of its PR/implementation branch. Read this document before proposing work. Do not ask the user to paste the blueprint again when it is available in the repository. Briefly state the current phase and its actual status based on repository evidence; never assume a phase is complete merely because it was discussed.

**Mandatory map-asset preflight for every new chat before asking the user to resend anything:** Inspect the current implementation/asset branch and search repository paths plus accessible Project/conversation files for the map images and map asset manifest. Report what was actually found, with exact paths and map/location coverage. If the required images are present, reuse those exact assets and tell the user they are available. If they are absent or inaccessible, say plainly that the images were not found in the checked sources and ask the user to provide them. A link, prior discussion, or statement that the user intends to upload images is not proof that image files were saved. Never claim that an image is stored in GitHub unless a repository file/path confirms it. Do not substitute old web thumbnails or guessed sources. Also re-check the confirmed map count and whether Bermuda and Bermuda Remastered are separate approved assets.

## 22.2 One phase at a time — planning before implementation

For each phase, follow this exact sequence:

1. **Phase briefing first:** Present a detailed, phase-specific plan before writing implementation code. Explain the objective, user-visible screens, UI layout, every included interaction/tool, data flow, local/server responsibilities, permissions, responsive behavior, failure/recovery states, accessibility/touch behavior, tests, dependencies, and explicit exclusions.
2. **Identify open decisions:** Clearly separate what the blueprint already decides from what still needs the user's choice. Do not quietly make major product or UI decisions on the user's behalf.
3. **UI proposal and selection:** Before implementing the phase UI, show concrete visual directions/options (for example, Option A / B / C) with concise differences in layout, density, tool placement, and interaction. Ask the user to select one, combine options, or provide their own reference/design. Options must respect the existing Squad OS design system and device requirements; they must not introduce an unrelated redesign.
4. **Feature upgrade opportunity:** Ask whether the user wants to add, change, or remove anything in this phase. Invite specific feature upgrades and UI/UX refinements. Evaluate proposed additions against performance, complexity, security, mobile usability, and the product's stated exclusions. Explain trade-offs and update the phase plan before implementation.
5. **Explicit approval gate:** Show the final agreed scope and ask for clear approval to implement that phase. No implementation begins until the user approves. Silence, a request to discuss, or approval of a UI option alone is not implementation approval.
6. **Implement only the approved phase:** Work only within that phase's agreed scope. Do not start, scaffold, or partially implement later phases. Do not silently add unapproved features.
7. **Verification and completion report:** Run the relevant automated checks and report exactly what passed, failed, was not run, or remains blocked. Distinguish automated checks from real-device/manual QA. Do not claim Android, tablet, desktop, touch, mouse, or haptic testing unless it was actually performed.
8. **Phase closeout:** Provide a checklist mapping every phase requirement to implementation evidence and test status. List remaining defects, limitations, deferred items, and any user decisions still needed. Only call the phase complete when its completion gate is genuinely met.
9. **Next phase only after closeout:** After the current phase is verified and closed, begin the next phase with a fresh detailed briefing and repeat this entire approval workflow. Never auto-advance into implementation of the next phase.

## 22.3 Required phase briefing structure

Every phase briefing must contain:
- Phase goal and why it exists.
- Exact in-scope features and out-of-scope items.
- Screen-by-screen UI proposal for desktop, tablet, and Android/mobile.
- Concrete UI options for the user to choose or replace with their own design.
- Interaction details, controls, gestures, states, and empty/error/loading/offline states.
- Data architecture and security implications, including any schema/RPC/Edge Function/Realtime changes if applicable.
- Performance and compatibility considerations.
- Test plan and objective completion criteria.
- Dependencies, blockers, assets needed, and decisions required from the user.
- For Phase 1, the actual seven-map asset inventory and exact paths; which full-map and Drone View images are present or missing; image dimensions/resolution; location-label verification status; image-to-map registration status; and confirmation of the exact seven map names/versions.
- For Phase 1, a before/after sample of the proposed image color grading, contrast, sharpness, and label readability for user review before applying the treatment to the complete asset set.
- A clear list of possible upgrades, with trade-offs, rather than silently adding them.

## 22.4 Change control and scope protection

- The user may request changes or upgrades during planning. Incorporate accepted changes into the written phase plan before implementation.
- If a requested addition changes architecture, security, data retention, realtime behavior, or the agreed phase boundary, explain the impact and ask for approval before proceeding.
- Maintain the existing Squad OS visual identity and navigation. Do not replace the current app UI with a new design system.
- Do not treat suggestions/options as accepted requirements until the user chooses them.
- Keep a clear distinction between: (a) blueprint requirements, (b) user-approved phase decisions, (c) implemented work, and (d) verified work.
- If a new-chat context is incomplete, retrieve the latest blueprint and PR/branch state from GitHub before asking the user to repeat details.

## 22.5 Non-negotiable rule

**Plan → show UI options → collect feature/UI upgrades → finalize scope → obtain explicit approval → implement one phase → verify → close phase → then plan the next phase.**

This sequence is mandatory for Phase 1 through Phase 5. The user must have a meaningful opportunity to shape each phase before implementation begins.
