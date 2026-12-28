# Strat Meet — Phase D1 Mobile Design Specification

**Scope:** Local visual/interaction prototype only. No backend, database, Supabase, Realtime or production changes.  
**Preview route:** `/strat-meet-design-preview`  
**Existing app behavior:** Strat Meet retirement placeholder and main navigation remain unchanged.

## 1. Existing design foundation

- `src/styles/tokens.css`: source-of-truth palette, semantic surfaces, status colors, radii, focus and motion tokens.
- `src/styles/foundation.css`: responsive baseline, safe areas, focus-visible and reduced-motion support.
- `src/styles.css`: legacy global styling; new preview CSS remains namespaced.
- `src/App.tsx`: state-driven app navigation and isolated preview path.
- `src/data/stratMeetMaps.ts`: seven existing map assets/order, reused unchanged.
- `src/data/stratMeetAssetLibrary.ts`: existing marker/character asset library, preserved.

## 2. Nine-screen mobile flow

1. **Map gallery:** all seven existing maps.
2. **Start / Join:** selected map, Start Meet, Join active meeting.
3. **Tactical room:** map stage, status/latency pill, participant entry, tool dock, undo and room controls.
4. **Tool options:** tool-specific settings, color, size/width, line/arrow/route style, zone opacity, marker type and eraser mode.
5. **Participants / Follow:** mock participant list and Follow actions.
6. **Spectator:** Watching bar, read-only map and Stop action.
7. **Room feedback:** Loading, Hydrating and Reconnecting states.
8. **Network:** Online/latency, Offline and Error states.
9. **Meeting status:** Ended, Kicked and Empty states.

A small three-dot **States** switcher exposes every screen and sub-state for review.

## 3. Phase 4a tool specification in the prototype

| Tool | Preview controls |
|---|---|
| Select / Move | Select a local mark, tap a new position to move; resize, rotate, duplicate and delete selected mark |
| Pen | Color and width; multi-point local path preview |
| Line | Color, width and solid/dashed/dotted/dash-dot style |
| Arrow | Color, width and filled/open/double arrowhead option |
| Route | Multi-point local path and straight/curved/right-angle/branching/return pattern selector |
| Zone circle | Fill opacity, outline thickness and color |
| Markers | Drop, Rally, Rotate, Rush, Hold/Camp, Enemy Seen, Danger, Observation Point, Loot, Vehicle, Heal/Revive, Airdrop, Watch; size and color |
| Text label | Editable text, size and color |
| Eraser | Object or stroke mode |

The prototype uses local React state. It does not include a production-grade geometry engine, object handles, snapping, persistence or collaboration. Marker initials are rendered on the map; the full type is shown in the marker picker.

## 4. Interaction and responsive rules

- Phone-first, single-column layout; target review sizes: 360×640, 390×844, 430×932.
- Tablet/desktop preview is centered and bounded without changing mobile hierarchy.
- Safe-area padding is used for sticky controls.
- Existing app token names are used; no new brand palette or font is introduced.
- Buttons expose accessible names where needed; selected tools use pressed state; the States switcher exposes expanded state.
- Reduced-motion styling is present.
- Physical Android touch behavior, keyboard-only use, screen-reader output and no-overflow across the target matrix remain unverified until manual QA.

## 5. Explicit exclusions

- No Supabase client calls, SQL, migrations, RLS policies, storage operations, edge functions or Realtime subscriptions.
- No production room state, camera-follow, persistence, hydration, reconnect replay or multi-device broadcast.
- No replacement of the current Strat Meet placeholder.
- No changes to Scores, Scrims, Tournament, Characters, Pets, Evolution or Player Overview.
- No merge or production deployment.
