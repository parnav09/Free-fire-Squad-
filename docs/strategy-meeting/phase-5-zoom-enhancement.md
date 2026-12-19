# Strat Meet — Phase 5 Zoom Enhancement Addendum

**Applies to:** Phase 5 — Performance, Responsive QA and Release Hardening  
**Status:** User-approved requirement recorded for Phase 5 planning; not implementation approval.

## Requested zoom upgrade

Increase the maximum map zoom capability to **300% (3×)** during Phase 5.

## Requirements

- Raise the maximum supported zoom to 300% while retaining the existing zoom behavior and controls.
- Preserve the original map image aspect ratio; never stretch or crop map geography to simulate additional zoom.
- Keep pan usable and correctly bounded at all zoom levels, including 300%.
- Keep pins, player markers, labels, and other annotations anchored to their normalized map coordinates.
- Preserve sensible marker rendering and usable hitboxes; marker visuals must not grow excessively just because the map is zoomed in.
- Support desktop mouse-wheel/trackpad zoom and Android two-finger pinch zoom.
- Keep zoom focus behavior predictable: desktop zoom should respect the pointer position, and pinch zoom should preserve the focal point between the fingers.
- Fit-to-screen and Reset must continue to return to their expected baseline states.
- Validate image clarity at 300% against each source asset's actual resolution. Do not claim that software zoom creates missing detail; report low-resolution sources where the image becomes visibly soft.

## Phase 5 verification

- Test zoom levels through the full range up to 300% on desktop, laptop, tablet, and Android-sized touch devices.
- Verify pan bounds, focal-point stability, marker anchoring/scaling, selection hitboxes, Fit/Reset, and map export at high zoom.
- Distinguish automated/browser-emulated checks from physical Android device testing.

## Scope boundary

This is a Phase 5 requirement only. Do not change the already-deployed Phase 1 implementation solely for this request, and do not start Phase 5 implementation until its separate briefing, UI/scope decisions, and explicit approval are complete.
