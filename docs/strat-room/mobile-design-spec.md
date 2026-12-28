# Strat Meet — Phase D1 Mobile Design Specification

Repository base: main at 8c1c5ec781d5bb0e756b860ce2acea57a3bf539f (PR #286 merge commit).
Scope: mobile-first visual and interaction design only. No backend, database, Supabase, Realtime, or production changes.

## 1. Existing design system audit

Inspected sources:
- src/styles/tokens.css — canonical semantic and brand tokens.
- src/styles/foundation.css — responsive shell, safe areas, focus treatment, and tap targets.
- src/styles.css — existing feature styling and retirement placeholder.
- src/App.tsx — app shell, state-driven section navigation, and retired Strat Meet placeholder.
- src/data/stratMeetMaps.ts — seven existing full-map assets and display order.
- src/data/stratMeetAssetLibrary.ts — existing character and marker asset catalog; preserved unchanged.
- src/main.tsx, vite.config.ts, package.json — app entry, build configuration, and test scripts.

### Canonical visual tokens

| Purpose | Existing token/value |
|---|---|
| Canvas | --brand-onyx-950: #05060b |
| Surface | #080b14 |
| Raised surface | #0b1020 |
| Elevated surface | #10182a |
| Primary accent | --brand-cyan-400: #70d8ed |
| Secondary accent | --brand-violet-400: #9b86f4 |
| Primary text | #eef3ff |
| Secondary text | #b0bdd5 |
| Muted text | #8493ad |
| Success / warning / danger | #79d9b2 / #edc779 / #ff8999 |
| Minimum target | --tap-min: 44px |
| Control / card / panel radius | 10px / 14px / 18px |
| Motion | 140ms / 190ms / 260ms |
| Font | Existing global Inter-first system stack |

The prototype consumes these tokens and does not introduce a second brand palette.

## 2. Mobile information architecture

The design-preview route is isolated at /strat-meet-design-preview. The existing Strat Meet retirement placeholder and main navigation remain unchanged.

1. Top bar: back-to-Squad-OS link, Strat Meet identity, D1 preview label.
2. Room heading: contextual title and short instruction; squad member cluster.
3. Map surface: selected map, personal/live state, full-map canvas, local marks, clear-preview control.
4. Map selector: seven existing maps, in the existing source-of-truth order.
5. Tool dock: Select, Pen, Route, Zone, Marker, Color. Six visible actions maximum.
6. Primary action: Start Meet / End preview room; clear distinction between private planning and room-ready preview.
7. Disclosure: prototype is local-only and does not connect to a backend.

## 3. Interaction contract in this prototype

- Map selector switches among all seven existing map assets.
- Tool selection updates active state and accessibility pressed state.
- Tapping the map places a local sample mark for the selected drawing tool.
- Color control opens six color choices.
- Clear-preview removes local sample marks only.
- Squad cluster opens a mock participant list.
- Start Meet toggles a local room-ready preview state. It does not create a room or broadcast anything.
- Back link returns to the app root.
- Map pan/zoom is not implemented; helper text is explicitly marked demo guidance only.

## 4. Responsive and accessibility rules

- Phone-first single-column layout; design targets: 360×640, 390×844, 430×932.
- Tablet/desktop preview remains centered and bounded; map area expands without changing mobile hierarchy.
- Safe-area padding uses env(safe-area-inset-top/bottom) where relevant.
- Controls meet or exceed the existing 44px interaction contract where practical.
- Tool buttons expose aria-pressed; expandable controls expose aria-expanded; map has an accessible label.
- Reduced-motion preference disables entrance animation.
- Narrow-width rules reduce spacing and label size to avoid horizontal overflow.

## 5. Explicit exclusions

- No Supabase client calls, SQL, migrations, policies, edge functions, or Realtime subscriptions.
- No changes to realtime.messages policies; policy work is deferred to later approved build phases.
- No replacement of the current Strat Meet placeholder.
- No edits to Scores, Scrims, Tournament, Characters, Pets, Evolution, or Player Overview.
- No production deployment, merge, or production database operation.
- No claim that real Android devices or multi-device synchronization were tested.

## 6. Next-phase dependencies

Before implementation phases, separately specify the real room state machine, authorization model, object persistence, event schemas, follow behavior, reconnect/hydration ordering, and operational rate/latency budgets. The visual prototype is not evidence that any of those systems exist.
