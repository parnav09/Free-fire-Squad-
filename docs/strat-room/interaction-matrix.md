# Strat Room D2 interaction matrix

D2 is a design-only workspace preview. It does not connect to Supabase, persist objects, or synchronize multiple users.

| Control | Touch | Mouse | Keyboard | States / expected behavior |
|---|---|---|---|---|
| Tool rail: Select, Pen, Zone, Marker, Route, Eraser | Tap (44px+ control target on mobile rail) | Click / hover tooltip | V, P, Z, M, R, E | Active tool is visibly selected; focus ring is visible |
| Follow list | Tap Follow | Click / hover tooltip | F | Opens member list; Escape closes and stops following |
| Zoom in/out | Tap + / − | Click; wheel zooms at cursor | + / − | Zoom bounded; reset returns 100% |
| Reset view | Tap Reset | Click | 0 | Camera offset reset |
| Pan | Two-finger drag | Space+drag or middle-button drag | Hold Space while dragging | Map view moves; drawing is not emitted |
| Pinch zoom | Two-finger pinch | N/A | N/A | Two pointers control camera only |
| Draw preview | One finger | Primary pointer | Select a drawing tool first | One-pointer gesture adds a local preview mark |
| Undo / redo affordances | Tap | Click | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | D2 preview displays intent only; real history arrives in later phase |
| Right panel | Tap Panel | Click | Tab then Enter/Space | Collapsible; tool options and squad presence |
| Map selector | Native select | Native select | Keyboard select | Changes displayed map |
| Leave room | Tap | Click | Tab then Enter/Space | Preview notice only; no room is actually ended |

## Viewport coverage

- Mobile: 360×640, 390×844, 430×932 (D1 layout regression remains in CI).
- Tablet: 768×1024; left tool rail, map workspace, and right options panel remain visible.
- Desktop: 1280×720 through 1920×1080; full left rail, canvas, right panel, top bar.
- Touch targets: D2 controls are sized to at least 44px on touch layouts; keyboard focus uses the app focus token.
- Shortcuts: P pen, Z zone, M marker, R route, E eraser, F follow, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Escape, +/−, 0, Space+drag, wheel zoom at cursor.
