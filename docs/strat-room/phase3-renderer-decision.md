# Phase 3 renderer decision

## Choice
Use the existing lightweight CSS camera transform plus a single HTML canvas overlay instead of adding Leaflet CRS.Simple.

## Why this is equivalent for this phase
- The source maps are static raster images with known pixel dimensions; no geographic CRS, tile server, geographic bounds, or map-layer plugin behavior is needed.
- The camera is a uniform scale plus translation over a fitted image rectangle. Pointer positions are converted through the inverse camera transform and then normalized to the source map rectangle, so saved coordinates remain device-independent.
- The same camera transform drives the map image and the canvas. Strokes are rendered in one animation-frame pass; pointer movement does not trigger React renders.
- Pinch uses the two-pointer midpoint and distance to preserve the focal point while scaling; wheel zoom uses the cursor as its anchor. This keeps the interactions directly testable without Leaflet's additional event and layer abstractions.

## Trade-off and validation
This avoids adding a new runtime dependency and keeps the drawing surface under one coordinate system. It is not a claim that custom code is automatically faster than Leaflet. The required Playwright checks cover image dimensions, drawing, canvas paint, wheel zoom, touch drawing, pinch zoom, and the rule that a pinch cannot commit a stroke. Physical Android stylus/palm behavior and perceived smoothness still require device verification.

## Coordinates and payload representation
Input points are normalized to [0,1], quantized to unsigned 16-bit integer coordinates, then stored as delta pairs. The canvas decodes those deltas only when painting. RDP simplification caps a stroke at 400 points while preserving both endpoints.
