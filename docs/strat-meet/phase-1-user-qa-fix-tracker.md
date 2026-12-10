# Strat Meet Phase 1 — User QA Fix Tracker

This is a tracking-only draft PR. It records issues and requested UX improvements reported during real user acceptance testing. No application code, migrations, or production deployment are included in this PR.

## Reported fixes — pending implementation

### Full Map entry and Choose Map gallery
- [ ] Remove the small arrow shown in the Full Map UI.
- [ ] Improve map thumbnail/image loading performance so images appear faster.
- [ ] Set Choose Map order exactly:
  1. Bermuda
  2. Purgatory
  3. Kalahari
  4. Nexterra
  5. Solara
  6. Alpine
  7. Bermuda Remastered
- [ ] Remove technical image metadata such as image dimensions from user-facing cards. Show only the map image and map name.
- [ ] Keep the map name in its existing lower label area; do NOT overlay it in the map image or center of the image. After dimensions are removed, adjust the name's vertical position slightly lower as needed so it remains visually balanced in that same label area.
- [ ] Keep the map name horizontally centered in its existing label area, with card spacing/alignment preserved.

### Desktop Choose Map mouse navigation
- [ ] Make mouse-wheel scrolling/navigation through the Choose Map gallery smoother and more controlled on desktop. Avoid abrupt/jumpy movement when browsing from one map card to another. Preserve existing map selection behavior and do not regress canvas zoom/pan interactions.

### Full Map workspace — tool layout (desktop and mobile)
- [ ] Reorganize the workspace so the selected map is displayed above the tool controls, and the tool controls sit below the map in a clear, easy-to-use area.
- [ ] Keep the five tools together in that lower area: Select, Pan, Pin, Player, Text.
- [ ] When a tool is selected, show that tool's settings/details immediately below its tool selection (or in a clearly adjacent details region that stays visually associated with the active tool). For example, selecting Player should reveal player-related settings directly underneath/next to the Player tool, not detached elsewhere or pushed awkwardly below the workspace.
- [ ] Consider a compact two-tab structure only if needed to keep the five tool choices and active-tool details organized; do not hide the map or make users hunt for controls.
- [ ] Apply the same information hierarchy and interaction pattern on desktop and mobile; adapt layout responsively without overlap, excessive scrolling, or clipped controls.
- [ ] Preserve the existing Squad OS visual language and current tool behavior while improving placement and usability.

### Draft persistence, recovery, and clear-map action
- [ ] Strengthen the map-draft autosave/recovery experience so annotations and edits are saved by default as the user works, without requiring PNG export or a separate manual save step.
- [ ] If the app/browser is closed unexpectedly or the phone/computer shuts down, reopening the same team/map should restore the most recently saved working state and continue from where the user left off.
- [ ] Make the saved/recovered state reliable and clear to the user; do not imply an edit is saved until persistence has actually succeeded. Preserve map/team/user draft isolation.
- [ ] Add a clearly labeled **Clear Map** action to remove all annotations/changes from the currently selected map in one operation, for starting a fresh discussion.
- [ ] Protect against accidental clearing with a confirmation step, and ensure clearing one map does not erase drafts belonging to other maps or users.
- [ ] The Clear Map confirmation must be a polished, premium confirmation dialog—not a browser-default or cheap-looking popup. Design and verify it separately for desktop and mobile, with responsive sizing, balanced spacing, clear hierarchy, precise alignment, comfortable hit targets, and correctly placed actions.
- [ ] Use restrained color grading consistent with Squad OS. The Cancel/destructive-action colors must be subtle and controlled, not overly bright or visually aggressive. Check contrast, hover/focus/pressed/disabled states, button sizing, spacing, and alignment.
- [ ] Make the actions unambiguous: Cancel safely dismisses without changing the draft; the clearly labeled destructive confirmation clears only the current map after confirmation. Prevent accidental activation and verify keyboard, mouse, and touch behavior.

### Player marker label behavior
- [ ] Improve the P1/player marker label while positioning or moving a player marker: show the player identifier/name initially so the user can identify which player is being placed.
- [ ] Then smoothly fade/hide the label after the brief requested display interval, leaving the marker less visually obstructive so placement can be more precise.
- [ ] Apply the same label behavior to the corresponding press-and-hold/drag interaction where applicable; retain clear identification when a marker is first selected or moved.


### Premium responsive workspace and active-tool UX (desktop and mobile — equal priority)
- [ ] Before changing the layout, inspect the current implementation and the user's described workflow, compare relevant interaction/layout references, and evaluate more than one practical arrangement. Choose based on clarity and ease of use, not novelty. Record the reasoning in the implementation PR.
- [ ] Treat desktop and mobile as equally important acceptance targets. Implement and verify the desktop experience first, then implement and verify the mobile adaptation; do not downgrade mobile quality or defer its design decisions.
- [ ] Design the tool bar and active-tool indicator deliberately for each form factor. Evaluate where the active tool icon/state belongs, how it is visually distinguished, and how its settings remain clearly connected to it. Desktop may use a side-by-side map/tools or map/settings arrangement where space supports it; mobile should use a touch-friendly, compact arrangement. Do not force identical positioning when it harms usability.
- [ ] Replace the current cheap-looking Select/selection control treatment with a cohesive premium interaction style consistent with Squad OS. Apply the same quality bar to desktop and mobile while preserving clear affordances, visible selected state, and accessible hit targets.
- [ ] Keep Select, Pan, Pin, Player, and Text easy to identify and switch between. Keep active-tool settings/details close to the active tool, with no detached panel, ambiguous association, overlap, clipping, or unnecessary scrolling.
- [ ] Preserve the existing map-first workflow and current functional behavior unless a change is explicitly required by these UX fixes. Avoid decorative complexity that makes tools harder to understand.

### Player label visibility timing
- [ ] For the player identifier/name shown while placing or moving a player marker, use a brief but genuinely perceivable display window. The user's revised preference is approximately 1–2 seconds before a smooth fade/hide (rather than the earlier 10–20 ms note).
- [ ] Validate the final timing in real interaction on both desktop and mobile; ensure the label is visible long enough to identify the player, but does not obstruct precise placement. Keep the label available again when the marker is selected or moved.

### Text tool — sizing, fit, and readability
- [ ] Upgrade Text tool controls so users can enter text and adjust its size, using an interaction quality consistent with the Player tool's controls.
- [ ] Support long text without letting it overflow the map, cover unrelated controls, or become unusably large. Provide intuitive resizing/font-size adjustment so users can fit the annotation to the intended map area.
- [ ] Define a sensible minimum readable size and ensure text remains legible against map details; do not shrink text so far that important map features (including house/building details) become impossible to see.
- [ ] Verify text creation, editing, resizing, moving, and selection on desktop and touch devices, including short and long text cases.

### Map image and annotation loading synchronization
- [ ] Fix the reported race where saved pins/annotations reappear before the selected map image has finished loading, leaving annotations visible over a temporarily blank/missing map.
- [ ] Coordinate map-image readiness with draft/annotation presentation. Keep the workspace in a clear loading state until the correct map image and its corresponding saved annotations are ready, or otherwise prevent overlays from appearing on an absent/wrong map background.
- [ ] Ensure the map image and its annotations become visible as one coherent workspace state, without losing, resetting, or delaying persistence of the saved draft. Test slow network, cached reload, switching maps, and reopening a previously edited map.
- [ ] Preserve strict team/user/map isolation so an image or annotation from another map/session is never briefly displayed.

### Reliable autosave, recovery, and high-resolution export
- [ ] Treat autosave as currently intermittent per user report; investigate and fix the underlying persistence/retry/state-confirmation behavior rather than only changing the indicator.
- [ ] Persist edits automatically and reliably while the user works. On app/browser close, navigation away, or unexpected device shutdown, reopening the same team and map (for example, Bermuda) must restore the latest successfully saved annotations and discussion layout.
- [ ] Handle pending writes, network interruption, reconnect/retry, and app backgrounding safely. Show accurate saving/saved/offline/error state; never show “saved” before the server/local durable write has succeeded. Avoid silent loss or duplicate/stale writes.
- [ ] Keep autosaved working drafts independent per team, user, and map. Switching maps must restore that map's own draft; reopening one map must not show another map's annotations.
- [ ] Add an explicit Export action so users can export the current map with its discussion annotations to the device's gallery/photos or a clearly accessible device storage destination.
- [ ] Export should offer high-resolution output, with 1080p and up to 2K quality where supported. Preserve map aspect ratio, annotation positions, text sizing, and visual clarity; do not stretch/crop the map or silently export a low-resolution preview.
- [ ] Export is an additional share/output path, not a replacement for autosave. Closing the app must not require users to export in order to preserve their work.
- [ ] Keep the confirmed Clear Map action: clear only the currently selected map's annotations after an explicit confirmation; do not delete the underlying map image or drafts for other maps/users.


### Desktop pointer, wheel, and scroll behavior
- [ ] Audit all desktop mouse interactions across the Choose Map gallery and Full Map workspace: wheel scrolling, canvas zoom, gallery scrolling, pointer hover, click, drag, and tool interactions must not conflict.
- [ ] Ensure mouse-wheel behavior is context-aware and predictable: scrolling the gallery should navigate the gallery smoothly; scrolling/zooming over the map should affect the canvas only when that interaction is intended. Avoid abrupt jumps, accidental map zoom while browsing cards, or page scroll traps.
- [ ] Verify trackpad and standard mouse behavior where practical, including clear cursor feedback, sensible scroll/zoom sensitivity, and no unintended event capture by toolbars or dialogs.
- [ ] Treat desktop mouse usability as a first-class acceptance requirement, not just a visual responsive check.

### Strat Meet shared camera / zoom synchronization
- [ ] Fix the reported live-meeting issue: when the Owner or IGL zooms or pans the map, other participants/players currently see pins but do not see the presenter's zoomed/panned map view and must zoom manually.
- [ ] Determine and implement the intended shared-view behavior so participants receive the complete meeting canvas state, not only annotations/pins. This includes the presenter's map camera transform (zoom level and pan/viewport position) and any other shared visual state required to understand the discussion.
- [ ] Keep shared camera updates synchronized with the correct active meeting, selected map, presenter/Owner/IGL authority, and existing presenter handover rules. Do not let an unauthorized viewer overwrite the presenter's shared camera state.
- [ ] Ensure camera updates are delivered reliably to all participants, including late joiners and reconnecting participants; restore the latest authoritative shared view from a valid snapshot/state sequence rather than leaving participants on stale local zoom.
- [ ] Avoid feedback loops where a participant applying a received camera update republishes it as a new presenter update. Preserve smooth local interaction and avoid jitter, oscillation, or excessive network traffic by using appropriate update throttling/coalescing and sequence protection.
- [ ] During an active meeting, viewers must not have independent map navigation that diverges from the presenter: no personal zoom/pan override. They follow the presenter's shared camera and complete shared canvas state. Outside a live meeting, normal Full Map navigation and editing behavior remains unchanged.
- [ ] Test Owner-presenting, IGL-presenting, handover, multiple viewers, late join, reconnect, map switch, and desktop/mobile combinations. All participants should see the same intended map region and zoom when shared-view mode is active.

### Clear Map behavior — user-confirmed workflow
- [ ] Preserve the map's saved discussion automatically when switching away and returning; the user explicitly confirmed that the prior discussion/annotations should remain available by default.
- [ ] Starting a fresh discussion is an intentional action: the user presses **Clear Map**, reviews the premium confirmation dialog, and confirms. Do not clear automatically on map re-entry or map switching.
- [ ] Cancel must leave all existing annotations and the saved draft untouched. Confirm must clear only the currently selected map's annotations and then persist that cleared state reliably.


### Presenter selection, exclusive control, read-only viewers, and automatic failover
- [ ] Meeting setup must make the meeting map explicit before Start Meeting. Example: the IGL selects **Bermuda** and starts the meeting; Bermuda must open as the active meeting map for the presenter and every participant, with the shared camera/annotation state initialized for that map. Do not leave viewers on a previous map or require them to select the meeting map manually.
- [ ] Place the compact **Presenter Control** selector in a predictable, easy-to-find upper meeting-controls area (not over the map or among annotation tools). It should clearly show the current presenter and allow the authorized Owner to select Owner or IGL before starting the meeting; preserve the same clear hierarchy on desktop and mobile.
- [ ] During an active meeting, the meeting map selection is part of the authoritative shared meeting state. Viewers cannot switch the shared meeting map; a valid presenter-controlled map change, if supported, must update all participants together.
- [ ] Add a compact, clearly labeled **Presenter Control** selector in the meeting setup/controls so the authorized meeting controller can choose whether the Owner or IGL is the active presenter. Keep the control visually secondary and compact; it must not dominate the map workspace.
- [ ] Enforce exactly one active presenter at a time. The selected presenter alone has authority to control the shared meeting map, including zoom, pan, pins, player markers, text annotations, and their create/move/edit/delete operations.
- [ ] If Owner and IGL are the same account/person, represent them as one presenter identity and avoid duplicate choices, duplicate leases, or conflicting permissions.
- [ ] If Owner and IGL are different people, allow the authorized presenter choice before the meeting starts. Any in-meeting presenter change must use the existing authorized handover flow and atomically revoke the old presenter's authority before granting the new presenter's authority.
- [ ] Owner authority and active-presenter authority are distinct. The Owner retains meeting-management/authorized takeover authority, but must not concurrently edit/control the shared map while the IGL is the active presenter. The Owner controls the shared map when selected as active presenter or after a valid takeover/handover.
- [ ] During a live meeting, all non-presenter participants are strict read-only viewers. They can see the active map and all shared annotations, but cannot add, move, edit, or delete pins, player markers, or text; cannot change the selected map; and cannot zoom/pan or otherwise override the shared presenter camera.
- [ ] Hide editing tools/actions from viewers rather than presenting misleading enabled-looking controls. Show a clear, compact **LIVE · VIEW ONLY** state and identify the active presenter. Viewer UI must remain map-focused and easy to understand on desktop and mobile.
- [ ] Viewers must follow the presenter's complete live view: selected map, zoom level, pan/viewport position, pins, player markers, text, marker positions, and subsequent edits/deletions. Late joiners and reconnecting viewers must receive the latest authoritative meeting snapshot and sequence, not an outdated local view.
- [ ] Enforce viewer read-only permissions at the backend/RPC/database/realtime authorization layer as well as in the UI. Hiding controls alone is insufficient. Reject unauthorized writes and shared-camera updates from viewers, including manually constructed requests.
- [ ] Keep read-only restrictions scoped to the live meeting session only. When a user leaves/ends the meeting and opens Full Map independently outside a live meeting, their normal permitted map navigation and editing experience remains available.
- [ ] Implement automatic presenter failover using the existing presenter lease/heartbeat and authorization architecture: if the active Owner-presenter disconnects or loses a valid lease, transfer presenter authority to the eligible IGL; if the active IGL-presenter disconnects or loses a valid lease, transfer it to the eligible Owner.
- [ ] Failover must be single-writer and race-safe. Revoke/expire the previous presenter's lease before the alternate presenter becomes active; prevent split-brain control, stale sessions, duplicate presenters, and concurrent writes during network interruptions.
- [ ] If Owner and IGL are the same person and that person disconnects, do not create a duplicate/self-transfer. Pause shared presentation and preserve the latest successfully saved state until that person reconnects or an explicitly authorized recovery path is used.
- [ ] If both Owner and IGL are disconnected/unavailable, pause the live presentation, retain the meeting/map context, and rely on reliable autosave of the latest successfully persisted state. Do not silently end the meeting or discard the draft.
- [ ] When an eligible presenter reconnects, restore the same active meeting and selected map (for example, Bermuda), latest annotations, text/player markers, and authoritative shared zoom/pan state. Resume only after presenter authority is safely re-established.
- [ ] Ensure presenter selection, handover, and failover work consistently on desktop and mobile. Test Owner-presenter, IGL-presenter, Owner=IGL, both disconnecting, one disconnecting, reconnect, late join, simultaneous/reordered events, and unauthorized viewer attempts.
- [ ] Preserve the existing meeting lifecycle and unrelated Phase 1/Phase 2 behavior. Do not weaken current presenter lease, heartbeat, handover, snapshot sequence, or reconnect protections while adding these rules.

### Presenter / viewer acceptance scenarios
- [ ] Scenario A — IGL selected: IGL starts a meeting on Bermuda. Bermuda opens for all participants. IGL zooms, pans, and edits annotations; every viewer sees the same map region and all changes in sync. Viewers cannot interact with or alter the shared map.
- [ ] Scenario B — Owner selected: Owner starts/presents the meeting. The same full-control and viewer-follow rules apply, with IGL and all other participants read-only until a valid handover.
- [ ] Scenario C — Owner and IGL are the same person: only one presenter identity/control lease exists; no duplicate selection or permission conflict occurs.
- [ ] Scenario D — Active presenter disconnects: authority transfers to the other eligible Owner/IGL according to the failover rule, without overlapping control. All viewers follow the new presenter's authoritative view.
- [ ] Scenario E — Both Owner and IGL disconnect: meeting pauses, latest saved work remains safe, and the same meeting/map/view can be restored when an eligible presenter reconnects.
- [ ] Scenario F — Viewer leaves live meeting: outside the meeting, their ordinary Full Map access returns according to their normal app permissions; live-meeting read-only restrictions do not persist globally.
- [ ] Run all scenarios on desktop and mobile, including slow network, reconnect, and late-join conditions.

## User verification notes
- [x] User reports that opening a selected map displays the map correctly: no reported crop, stretch, orientation, or blank/black-area issue.
- [x] User reports desktop zoom controls (+/−), mouse-wheel canvas zoom, and zoom up to 400% work correctly.
- [x] User reports desktop Select/Pan drag navigation works correctly.
- [x] User reports mobile map interaction/controls work correctly overall.
- [x] User reports pins can be moved/repositioned with finger interaction.
- [x] User reports existing annotations/markers can be selected, moved, and deleted; the current selection-control presentation feels cheap and needs a premium UX redesign.
- [ ] Autosave/recovery behavior after unexpected app/device closure needs verification; user requested stronger recovery and a Clear Map action.
- [ ] Player marker label timing/fade behavior needs implementation and user verification.
- [ ] Remaining Phase 1 and Phase 2 acceptance checks are still in progress; append new findings here as the user reports them.

## Scope and release guardrails
- This PR is documentation/tracking only.
- Implement fixes in a separate implementation PR after QA notes are complete or the user explicitly asks to start implementation.
- Do not merge or deploy this tracker PR without explicit user approval.
