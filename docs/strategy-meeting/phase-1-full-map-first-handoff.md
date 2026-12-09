# Strat Meet — Phase 1 Full Map First / New-Chat Handoff

**Status:** Planning and asset inventory only. No feature implementation has been approved or started.
**Applies to:** Phase 1 — Workspace and Map Foundation.
**Priority:** Complete Full Map first. Drone View remains visibly marked **Upcoming** until the user supplies its images and separately approves that work.

## 1. Current scope decision

The entry screen retains exactly two mode cards:
- **Full Map** — available in Phase 1.
- **Drone View** — visible as a premium, non-interactive/disabled **Upcoming** card. Do not open an empty gallery, placeholder map images, or fake content.

Do not add Aerial View as a separate mode or tab.

Phase 1 must fully implement the Full Map journey only:
1. Open Strat Meet.
2. Choose **Full Map**.
3. Navigate to a dedicated Full Map library page showing all seven maps.
4. Select one map card.
5. Navigate to a separate, dedicated map-workstation page for that selected map.
6. Use the workstation canvas and its Phase 1 approved tools.

These are distinct screens/routes or equivalent dedicated page states with clear back navigation. Do not cram the mode selector, seven-map gallery, and editing workstation into one long page or one overloaded screen. Preserve selected map and draft state when navigating back where practical.

## 2. Supplied Full Map inventory

The uploaded archive Full Maps (1).zip contains seven files. Dimensions and actual image encodings were inspected from the archive:

| Display name | Canonical asset path | Actual format | Dimensions |
|---|---|---:|---:|
| Alpine | public/maps/full-map/alpine.jpg | JPEG | 1024 × 1024 |
| Bermuda | public/maps/full-map/bermuda.png | PNG | 938 × 938 |
| Bermuda Remastered | public/maps/full-map/bermuda-remastered.jpg | JPEG (archive filename incorrectly ends in .png) | 1024 × 1024 |
| Kalahari | public/maps/full-map/kalahari.jpg | JPEG | 1024 × 1024 |
| Nexterra | public/maps/full-map/nexterra.jpg | JPEG (archive filename incorrectly ends in .png) | 1024 × 1024 |
| Purgatory | public/maps/full-map/purgatory.jpg | JPEG (archive filename incorrectly ends in .png) | 1000 × 1000 |
| Solara | public/maps/full-map/solara.jpg | JPEG (archive filename incorrectly ends in .png) | 4096 × 4096 |

The source files must be preserved byte-for-byte. Correct the misleading filename extensions when committing the files; do not re-encode or recompress the originals merely to match the old extension. Keep a manifest with stable IDs, display names, exact paths, real format, dimensions, and source attribution. Do not mix Bermuda and Bermuda Remastered.

**Asset status:** The seven files are confirmed in the user-uploaded archive and their actual formats/dimensions have been checked. They are **not yet confirmed as committed to GitHub**. The next implementation chat must check the repository for exact asset paths before asking for another upload. Do not claim these files are already stored in GitHub until those paths are visible in the repository.

## 3. Premium map selection presentation

The UI must follow the existing Squad OS dark design system. Do not create a separate visual identity.

### Entry screen
- Two balanced, premium mode cards: Full Map and Drone View.
- Full Map is the active/available choice.
- Drone View has a restrained **UPCOMING** status, clear but not visually louder than the Full Map action.
- Avoid oversized hero headings, noisy gradients, decorative clutter, or unrelated accent colors.

### Full Map library page
- Display all seven map cards together in a responsive gallery.
- Use consistent card proportions and spacing at every breakpoint.
- Preserve each map's full geography: use contain-style image presentation or an equivalent non-cropping treatment; never stretch or crop away map edges.
- Use a restrained dark surface behind the map preview, subtle border/depth, and a legible map name at the bottom-left.
- Make the whole card a clear touch target with polished hover, focus, pressed, and selected states.
- Do not make cards so large that mobile users must scroll excessively, or so small that map identity becomes unclear.

### Dedicated workstation page
- Selecting a map opens a separate focused workspace page, not an inline expansion inside the gallery.
- The map canvas receives the dominant space.
- Desktop/laptop: compact header, left tool rail, central map canvas, contextual properties panel.
- Tablet: canvas-first layout; tool rail and properties can collapse into drawers.
- Android/mobile: full-screen canvas, compact top bar, bottom tool dock, expandable advanced tools, and bottom-sheet object properties.
- Provide an obvious Back to Maps action and preserve draft work.
- Pan/zoom, fit-to-screen, basic selection/move, approved basic pins, basic player assignment, and text labels belong to Phase 1 only as defined in the main blueprint.

## 4. Responsive and visual quality rules

Do not hardcode one fixed layout size for every device. Use responsive breakpoints and fluid sizing:
- Phone: one-column gallery with comfortable cards and no horizontal overflow.
- Tablet: adaptive two-column or compact multi-column gallery depending on available width.
- Laptop/desktop: balanced multi-column gallery that uses available width without stretching cards.
- The workstation rearranges panels by available space, not by assuming a specific device model.
- Keep consistent image aspect ratios, gutters, card radii, text hierarchy, and control sizing.
- Target at least 44 CSS px for touch controls where practical.
- Avoid clipped map edges, overlapping labels, tiny hitboxes, text collisions, and fixed pixel widths that break on Android.
- Keyboard, mouse, trackpad, and touch must have coherent interaction states.

## 5. Free-only implementation constraint

The user requires the feature to be buildable and usable without paid services or paid asset hosting:
- Store approved map images as static assets in the existing GitHub repository and bundle them with the app.
- Do not use Supabase Storage for map images.
- Do not add paid map/image APIs, paid UI libraries, paid canvas services, or paid hosting dependencies.
- Prefer existing project dependencies and browser-native capabilities where sufficient.
- Avoid Git LFS for this small supplied asset set; keep the total asset size checked and ordinary Git hosting limits in mind.
- Do not create any paid subscription, usage-based API, or new billable service requirement.
- Supabase Realtime/backend functionality from later phases must use the existing project's available/free allowance where possible; if a requested capability cannot reliably fit free limits, explain the limitation and obtain user approval before adding a paid dependency. Never silently enable billing.

## 6. Drone View future reminder

When a new chat begins and the user asks to continue Strat Meet:
- Read the current blueprint and this handoff file first.
- Inspect the repository and accessible files for the seven Full Map assets and manifest.
- Reuse the exact committed Full Map assets if present; do not ask for another upload unnecessarily.
- Keep Drone View displayed as **Upcoming** in Phase 1.
- Do not build its gallery, image selector, location labels, or canvas integration until the user supplies Drone View images and explicitly approves that later scope.
- Do not replace Upcoming with fabricated previews or empty placeholder cards.

## 7. Mandatory approval workflow remains in force

This file records decisions and requirements; it is not implementation approval. Follow Section 22 of the main blueprint:
1. Inspect current repo, branch, assets, and app conventions.
2. Present the detailed Phase 1 plan and screen-by-screen UI proposal.
3. Show concrete UI options and invite user upgrades.
4. Finalize the Full Map-only Phase 1 scope.
5. Ask for explicit implementation approval.
6. Implement only the approved Phase 1 scope.
7. Run checks and report exact results; distinguish automated checks from real-device QA.
8. Do not merge or deploy unless separately requested.

**No implementation, merge, or deployment is authorized by this handoff.**
