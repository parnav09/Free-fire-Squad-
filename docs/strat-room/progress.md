# Strat Room implementation progress

## Phase 1 — D1 mobile design
- Complete; PR #288 merged into feat/strat-room.
- Validated head f408369be2c0974509b119eebfb580effb918cee; Actions run #32 (53058233453) SUCCESS: typecheck, build/regression and D1 browser geometry.
- Merge SHA 5d951f9b06d26beb537c7f017dc672ab6f3f49fa. Physical Android review still needs user verification.

## Phase 2 — D2 desktop and tablet
- Complete; PR #289 merged into feat/strat-room.
- Validated head a5b3307d3038c3b163019c8ae86e073d7b103e43; Actions run #45 (53060610029) SUCCESS: typecheck, build/regression, D1/D2 browser checks, keyboard shortcuts and viewport screenshot artifacts.
- Screenshot viewports: 360x640, 390x844, 430x932, 768x1024, 1280x720, 1920x1080.
- Merge SHA 9d8b0af3f3780c21ece379d9f6db45a525ea4c25. Physical phone/tablet review still needs user verification.

## Phase 3 — map and local canvas
- In progress on `feat/strat-room-phase3-map-canvas`; base SHA `9d8b0af3f3780c21ece379d9f6db45a525ea4c25`; PR #290.
- Latest implementation adds normalized 16-bit integer coordinate quantization with delta-encoded point pairs; paint decodes them from the single canvas renderer.
- Pointer handling suppresses touch input while a pen pointer is active. One-finger touch draws; two-finger gesture switches to camera pan/pinch and cancels the in-progress stroke.
- Added real Chromium CDP touch checks, all-seven-map image-load and dimension checks, and tests that pinch changes zoom without adding a stroke.
- Added a Playwright build helper to generate max-2048px WebP derivatives under `public/maps/optimized/`; original map assets remain untouched. Map preview uses generated derivatives.
- Renderer decision documented in `docs/strat-room/phase3-renderer-decision.md`: custom uniform camera + canvas overlay is used because these are static raster maps, with one normalized coordinate system and no geographic/tile requirements. This remains subject to browser and physical-device performance validation.
- Section 10 self-check: no realtime channel, persistence, second drawing store, React pointer-event state updates, or pre-hydration editing added. Pointer/camera/stroke buffers remain refs; canvas paint remains requestAnimationFrame-driven.
- CI on latest exact head is pending. Earlier head `11b7283a822e5776e1679b91af70232ab0d7d8ab` passed run #59; that result does NOT validate these newer changes.
- Needs physical Android verification for stylus, palm rejection, pinch feel, and performance. No Vercel preview/deployment; production DB and main untouched.
