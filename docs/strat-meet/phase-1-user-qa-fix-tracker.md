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

### Player marker label behavior
- [ ] Improve the P1/player marker label while positioning or moving a player marker: show the player identifier/name initially so the user can identify which player is being placed.
- [ ] Then smoothly fade/hide the label after the brief requested display interval, leaving the marker less visually obstructive so placement can be more precise.
- [ ] Apply the same label behavior to the corresponding press-and-hold/drag interaction where applicable; retain clear identification when a marker is first selected or moved.
- [ ] Exact fade delay needs confirmation during implementation: the user described approximately 10–20 milliseconds. Validate the intended feel because that interval may be too short to be perceptible; do not silently choose a different duration.

## User verification notes
- [x] User reports that opening a selected map displays the map correctly: no reported crop, stretch, orientation, or blank/black-area issue.
- [x] User reports desktop zoom controls (+/−), mouse-wheel canvas zoom, and zoom up to 400% work correctly.
- [x] User reports desktop Select/Pan drag navigation works correctly.
- [x] User reports mobile map interaction/controls work correctly overall.
- [x] User reports pins can be moved/repositioned with finger interaction.
- [ ] Autosave/recovery behavior after unexpected app/device closure needs verification; user requested stronger recovery and a Clear Map action.
- [ ] Player marker label timing/fade behavior needs implementation and user verification.
- [ ] Remaining Phase 1 and Phase 2 acceptance checks are still in progress; append new findings here as the user reports them.

## Scope and release guardrails
- This PR is documentation/tracking only.
- Implement fixes in a separate implementation PR after QA notes are complete or the user explicitly asks to start implementation.
- Do not merge or deploy this tracker PR without explicit user approval.
