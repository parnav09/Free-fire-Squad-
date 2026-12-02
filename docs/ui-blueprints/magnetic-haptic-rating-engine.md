# SQUAD OS — Magnetic Haptic Rating Engine (MHRE)

**Document type:** UI/UX blueprint and implementation contract only  
**Status:** Design specification — implementation in progress on a separate feature branch; acceptance checklist remains release-gating  
**Blueprint branch:** `docs/magnetic-haptic-rating-engine-blueprint`  
**Document path:** `docs/ui-blueprints/magnetic-haptic-rating-engine.md`  
**Target module:** Daily Evolution → existing peer-evaluation rating controls  
**Version:** 1.0  
**Prepared:** 2026-12-02

> **Canonical-scale correction (verified against the existing app and production schema):** The existing Daily Evolution peer-rating controls use integers **0–10 inclusive (11 positions)**, including the IGL rubric. This selector must preserve that exact scale. An earlier draft of this blueprint said 1–10; that was inaccurate and must not be implemented. No saved rating, rubric anchor, score, or backend constraint may be transformed.

> **Scope lock:** This document specifies a premium replacement for the *interaction and visual presentation* of the existing 0–10 (11 positions) rating selector. It does not redesign Daily Evolution, change the rating model, change evaluation dimensions, or modify any backend behavior. It must fit the current Squad OS application as it exists. The implementation is tracked separately on the feature branch; this document does not itself authorize merging, deploying, running migrations, or altering production data.

---

## 1. Product intent

Replace the current plain tap/select rating control with a precise, tactile, horizontal selector that feels native to a premium esports operations product.

The final interaction combines three concepts:

1. **Precision Haptic Slider** — continuous finger tracking, a clear selected value, and discrete haptic feedback at valid values.
2. **Magnetic Number Rail** — eleven discrete positions, center focus, and deterministic snapping to one valid number.
3. **Infinite-Feel Number Carousel** — horizontal movement, depth/fade hierarchy, and a natural sense of a moving number rail while preserving hard 0–10 (11 positions) boundaries.

The result is the **Magnetic Haptic Rating Engine (MHRE)**: fluid while the user moves, mechanically precise when the user releases.

### 1.1 User promise

A reviewer can select any integer from 0 through 10 by:
- dragging horizontally;
- tapping a visible number;
- using keyboard/accessibility controls where available.

The selected integer is always unambiguous, visibly confirmed, and passed to the existing rating state exactly as before.

### 1.2 Design principles

- Premium, restrained, precise; not arcade-like.
- Deep Onyx remains the dominant visual field.
- Cyan remains the primary interaction accent; violet remains a secondary accent.
- The selected number is the strongest visual focus.
- Feedback is tactile and subtle, never noisy or distracting.
- Every control remains usable with touch, mouse, keyboard, screen reader, and reduced-motion preferences.
- Responsive layout must be deliberately designed for phone, tablet, laptop, and wide desktop—not merely scaled down.
- No collision, clipping, overlap, hidden value, accidental selection, or ambiguous save state is acceptable.

---

## 2. Non-negotiable scope boundaries

### 2.1 Allowed changes in a future implementation

- Replace the visible rating input control with MHRE.
- Add isolated selector styles, interaction state, and local feedback preferences.
- Add component-level tests and visual regression coverage.
- Add optional sound/haptic settings to the selector UI if the product owner approves their placement.
- Improve the selector's responsive layout without changing the surrounding Daily Evolution page structure.

### 2.2 Explicitly forbidden changes

- No Supabase schema changes or migrations.
- No RPC, Edge Function, trigger, RLS, policy, cron, or database changes.
- No changes to 0–10 (11 positions) rating semantics, allowed values, validation, or calculation.
- No changes to the eight canonical peer-evaluation dimensions or IGL criteria.
- No changes to rubric anchors, rubric snapshots, scoring weights, aggregation, reports, trends, history, privacy, anonymity, or submission rules.
- No changes to assignment selection, draft, submit, correction, or save workflows.
- No conversion of missing/unanswered values to zero or to a default rating.
- No demo ratings or preselected values for a new unanswered dimension.
- No new global navigation, page, dashboard, or unrelated design system.
- No change to the existing Daily Evolution layout, spacing, or color treatment outside the selector's required integration boundary.
- No PR or merge for this blueprint-only record; no deployment.

### 2.3 Source-of-truth rule

The current rating state and current save function remain authoritative. MHRE is a presentation/input adapter only:

`pointer / tap / keyboard → selected integer 0…10 → existing rating state → existing validation → existing save flow`

No second rating state may become a competing source of truth. Any transient animation value must be separate from the committed selected integer and must never be persisted.

---

## 3. Existing Squad OS visual language — mandatory reuse

The app's established design system is authoritative. MHRE must inherit the existing tokens rather than invent a new palette.

### 3.1 Canonical palette

| Role | Existing token / value | Usage in MHRE |
|---|---|---|
| Canvas / deepest background | `#05060B` / `--brand-onyx-950` | Existing page canvas |
| Main surface | `#080B14` / `--brand-onyx-900` | Selector surface |
| Raised surface | `#0B1020` / `--brand-onyx-850` | Rail track / selected well |
| Elevated surface | `#10182A` / `--brand-onyx-800` | Floating selected-value panel |
| Restrained blue | `#183451` / `--brand-blue-700` | Rail base / inactive track |
| Primary cyan | `#70D8ED` / `--brand-cyan-400` | Active marker / focus accent |
| Light cyan | `#A1E9F5` / `--brand-cyan-300` | Selected numeral / subtle highlight |
| Secondary violet | `#9B86F4` / `--brand-violet-400` | Rare secondary state accent |
| Light violet | `#B9AAFF` / `--brand-violet-300` | Secondary detail only |
| Primary text | `#EEF3FF` | Selected number / main labels |
| Secondary text | `#B0BDD5` | Supporting labels |
| Muted text | `#8493AD` | Inactive numbers / helper copy |
| Border | `rgba(164,183,220,0.15)` | Quiet surface separation |
| Strong border | `rgba(164,183,220,0.26)` | Focused/selected outline |

**Do not** introduce a new bright-blue brand, saturated gradient backgrounds, gold/rank colours, red/green score bands, or rainbow rating colours. Do not use violet and cyan at equal prominence. Cyan is primary; violet is secondary.

### 3.2 Surface treatment

- Use the existing onyx surface hierarchy and border tokens.
- Prefer subtle 1px borders and controlled surface contrast over thick outlines.
- Use glow only around the active marker/selected value, with low opacity and a tight radius.
- No permanent bloom behind every number.
- Avoid glassmorphism that reduces text contrast or blurs numerals.
- Avoid decorative chrome, excessive gradients, oversized hero typography, and noisy textures.
- Preserve the surrounding Daily Evolution card, typography, spacing, and component style as-is.

### 3.3 Typography

- Use the application's existing font stack and typography tokens.
- Numerals use tabular figures (`font-variant-numeric: tabular-nums`) to prevent horizontal jumping between 1, 8, and 10.
- Selected number: strong weight, high contrast, visually dominant but not oversized.
- Inactive numbers: medium weight, muted neutral.
- Labels: compact uppercase only for short metadata; never force long labels into uppercase.
- Never shrink text below a readable size to force a fit.
- Text must wrap or reflow before it overlaps another element.

### 3.4 Radius, borders, and shadows

- Reuse current control/card radii.
- Rail track: pill-like or softly rounded, not a giant capsule that dominates the form.
- Selected well: existing card/control radius, subtle border.
- Shadows: restrained depth separation only; no large neon drop shadow.
- Focus indicator must remain visible independently of the selected-state glow.

---

## 4. Core selector anatomy

MHRE consists of a compact group that can be placed inside each existing rating dimension row.

### 4.1 Required elements

1. **Dimension context** — existing dimension title and rubric guidance remain unchanged.
2. **Current value display** — selected number displayed prominently as `N / 10`.
3. **Horizontal number rail** — exactly eleven valid values: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.
4. **Center focus marker** — indicates which number will be committed when the user releases.
5. **Progress/position indicator** — optional thin rail fill; must not be the only way to identify the value.
6. **Feedback status** — subtle state indicator only if useful; avoid adding persistent clutter.
7. **Optional sound/haptic controls** — compact, accessible, independently controllable, and preferably placed once per session/form rather than repeated in every dimension.

### 4.2 Value presentation

- Selected number appears as the primary numeral in a stable display area.
- Format: `08 / 10` or `8 / 10`; use one consistent format across the entire app. Preferred: `08 / 10` for a technical precision feel, provided screen-reader text announces “8 out of 10”.
- The selected value must be visible without requiring the user to infer it from colour, position, or haptic feedback.
- Inactive numbers remain visible and legible.
- The 0 and 10 endpoints must always be visible or discoverable through the rail's bounded position; never simulate an actually infinite range.

### 4.3 Selected-value visual hierarchy

- Selected numeral: primary text colour with restrained cyan accent.
- Adjacent numerals: secondary text.
- Far numerals: muted text but still readable.
- Active marker: cyan line/dot or subtle outlined well.
- Track: low-contrast blue/onyx.
- Optional violet accent may be used for a small secondary metadata marker, not the selected score itself.

---

## 5. Interaction and motion specification

### 5.1 Fluid tracking

- Horizontal drag follows the finger with no perceptible lag.
- The rail must not move vertically when the user drags horizontally.
- Vertical page scrolling must remain possible when the gesture begins outside the rail.
- Gesture arbitration must avoid trapping the user in the rating control.
- Pointer/touch movement should be transformed into a bounded candidate value; it must never create fractional persisted ratings.
- The current candidate is visually previewed during the drag but is not written to the application state until a valid commit point.

### 5.2 Mechanical magnetic lock

On pointer/touch release:
1. Determine the nearest valid integer position.
2. Clamp to the range 0–10 (11 positions).
3. Animate to the exact center of that value's snap position.
4. Commit that integer once.
5. Trigger one soft lock-confirmation haptic where supported.
6. Play one subtle lock sound only if sound is enabled and audio has been unlocked by a user gesture.

No half-step, decimal, out-of-range, or ambiguous final state is allowed.

### 5.3 Inertia and velocity

- A fast swipe may travel more than one value, but it must settle predictably.
- A slow drag must allow deliberate one-step precision.
- Apply a bounded momentum curve; never allow a high-velocity fling to skip unpredictably to an endpoint.
- Use a short settle animation consistent with the app's existing motion language.
- Do not add spring bounce beyond the 1 and 10 boundaries.
- At boundaries, use a restrained stop response, not a dramatic overscroll animation.

### 5.4 Direct tap

- Each number is independently tappable.
- Tapping a number moves the rail to that number and commits the same value as dragging.
- Tap must not require a second confirmation.
- A tap on an already selected value must not create repeated sound/haptic spam.
- The entire visual number cell may be the hit area, but hit areas must not overlap.

### 5.5 Keyboard and assistive interaction

- Provide a semantic slider or equivalent accessible control with minimum 1, maximum 10, and integer step 1.
- Arrow Left/Down decrements by one; Arrow Right/Up increments by one.
- Home selects 1; End selects 10.
- Page Up/Down may move by a larger bounded increment only if tested and documented; omit if it creates confusion.
- Tab moves into/out of the control normally; no keyboard trap.
- Screen readers announce dimension name, current value, minimum, maximum, and “out of 10”.
- Focus state must be visible even when the selected number is also highlighted.
- Do not announce every animation frame. Announce the committed value, not every pixel movement.

### 5.6 Touch and pointer behaviour

- Support touch, pen, and mouse/pointer.
- Use pointer capture only during an active drag and release it on pointer-up/cancel/lost capture.
- Cancel safely if the app loses focus or the pointer leaves unexpectedly.
- Prevent accidental text selection while dragging the rail, without disabling text selection in nearby guidance or form content.
- Do not globally disable browser gestures or page scrolling.
- Respect mobile safe-area insets through the existing app shell.

---

## 6. Haptic feedback specification

### 6.1 Selected profile

**Haptic mode:** subtle per-step tick + distinct soft lock confirmation.

- Crossing a new integer while dragging: one short, low-intensity tick where the platform supports it.
- Re-crossing the same value due to tiny pointer jitter: no repeated tick.
- Releasing and locking: one slightly more distinct confirmation.
- Direct tap: one confirmation tick.
- Boundary reached: optional single soft boundary cue; no repeated buzz while held at the boundary.
- Saving the evaluation: leave the existing save feedback unchanged.

### 6.2 Implementation constraints

- Use feature detection; never assume vibration API availability.
- Do not request unusual permissions.
- Do not vibrate continuously.
- Do not use long, intense, or repeated vibration patterns.
- Throttle/debounce feedback so high-frequency pointer events do not create a vibration storm.
- Haptic feedback is enhancement only. All state changes must remain clear without vibration.

---

## 7. Sound feedback specification

### 7.1 Sound character

- Quiet, dry, minimal, premium mechanical tick.
- A slightly different but still subtle lock sound.
- No weapon sounds, gunfire, game UI imitation, arcade beeps, dramatic bass, voice, or musical cues.
- No sound on every animation frame.
- Sound must never be required to understand the selected rating.

### 7.2 Controls

- Sound and haptic are independent.
- Default preference should respect the app's existing notification/media conventions; do not assume the user wants audio enabled at full volume.
- Provide a clear mute option.
- Persist only a user preference if the app already has an appropriate settings mechanism; do not add a database table for this feature.
- If no suitable settings location exists, keep the preference local to the current session until a separate product decision is made.
- Provide a first-gesture audio unlock path to comply with browser autoplay restrictions.
- Respect device silent mode where the platform exposes it; otherwise do not claim guaranteed silent-mode detection.

### 7.3 Failure handling

If Web Audio is unavailable, blocked, or fails:
- keep slider interaction fully functional;
- do not show an error toast for a nonessential enhancement;
- do not retry aggressively;
- allow haptics to work independently.

---

## 8. Responsive design system

The component must be designed for four primary classes. Breakpoints below are design targets; implementation must align with the existing responsive foundation and avoid introducing conflicting global breakpoints.

### 8.1 Phone — narrow and standard

**Target widths:** 320–430 CSS px, portrait.

- Use one full-width horizontal rail inside the existing dimension card.
- Keep the selected-value display above the rail, centered or aligned to the existing card content.
- Do not force all ten numbers to remain equally large at once on a 320px viewport. Use a moving viewport/window with adjacent values visible and endpoints discoverable by scrolling.
- Maintain a comfortable visible hit area per value; where eleven equally sized hitboxes cannot fit, allow tap-on-visible-values plus drag-to-select. Do not create overlapping invisible hitboxes.
- Avoid horizontal page overflow.
- Dimension title, helper text, and rating control stack vertically when needed.
- Feedback toggles should not consume the width of the rail; place them in a compact settings row or shared control.
- Respect top/bottom safe-area insets and the app's bottom navigation.
- Ensure the selected number and `/10` remain visible above the rail, not clipped by a keyboard or viewport resize.

### 8.2 Large phone / landscape phone

**Target widths:** 431–760 CSS px and short landscape heights.

- Keep the rail horizontal.
- Use a compact vertical layout; do not let a large selected-value panel consume the whole viewport height.
- On short landscape screens, reduce decorative vertical padding, not text size or hitbox size.
- Ensure the rating row can be operated without the bottom navigation covering it.
- Permit page scrolling around the control.

### 8.3 Tablet

**Target widths:** 761–1024 CSS px.

- Keep the existing Daily Evolution tablet layout and card hierarchy.
- Rail can use more horizontal breathing room; selected number remains visually anchored.
- If the surrounding evaluation form uses two columns, each rating control must remain contained within its own column with `min-width: 0`.
- Do not allow the rail to push its card wider than the grid.
- Avoid placing sound/haptic settings in a narrow third column.
- Maintain alignment between all dimension rows even when labels wrap.

### 8.4 Laptop and desktop

**Target widths:** 1025 CSS px and above.

- Preserve the current app shell, persistent navigation, sticky topbar, and content width.
- Selector should occupy the existing rating-control region; do not create a new oversized dashboard panel.
- Use generous but restrained spacing.
- The rail may display all ten values at once when each value receives a clear non-overlapping hit target.
- Keep dimension description and rating control aligned without truncating long labels.
- At wide desktop sizes, cap the selector width; do not stretch it across the entire page.
- On small laptop heights, avoid sticky selector behaviour that blocks the form's Save/Submit controls.

### 8.5 Responsive breakpoints and fluid sizing

- Follow existing `foundation.css` and design-system breakpoints first.
- Use CSS `clamp()` only for non-critical spacing/type values.
- Never calculate hitbox dimensions from viewport width in a way that makes targets smaller than the minimum.
- Use `minmax(0,1fr)`, `min-width:0`, and wrapping to prevent grid/flex overflow.
- Avoid fixed widths for dimension titles, helper text, and buttons unless the existing design system explicitly requires them.
- No page-level horizontal scrollbar at any supported viewport.

---

## 9. Hitbox and precision contract

This is a release-blocking area.

### 9.1 Minimum target sizes

- Each directly tappable number target must be at least the existing design-system standard of 44 × 44 CSS px wherever feasible.
- If the compact rail cannot fit ten 44px cells, do not compress or overlap ten invisible targets. Use the scrolling viewport and expose a 44px target for each currently visible number.
- The drag surface itself must be at least 44px high and wide enough for a comfortable thumb gesture.
- Toggle buttons, mute controls, and any close/settings controls must meet the same minimum.
- Visual glyph size may be smaller than the hitbox, but the hitbox must be visible/inspectable in layout and must not overlap adjacent controls.

### 9.2 Hit testing

- Every number has a unique deterministic hit region.
- No two adjacent hitboxes overlap.
- Decorative glow and shadow must use `pointer-events: none`.
- The selected-value label must not intercept drag events intended for the rail.
- The rail must not cover the dimension title, evidence field, feedback textarea, or submit controls.
- Pointer coordinates map to one value using a documented nearest-position calculation.
- Repeated pointer events at the same index do not re-commit or re-trigger feedback unnecessarily.

### 9.3 Precision acceptance

- A tap near the boundary between two values must resolve deterministically to the nearest center.
- A drag ending exactly at the midpoint must follow one documented tie-break rule consistently (prefer the value in the direction of travel).
- The selected display, accessible value, and application state must always agree.
- Rapid drag-release sequences must not commit stale animation state.
- Pointer cancellation must not accidentally commit an unintended intermediate value.

---

## 10. Layout, typography, and collision prevention

### 10.1 No-overlap rules

The following are absolute failures:
- button text colliding with another label;
- number glyphs touching/overlapping neighbouring number glyphs;
- a selected value covering the `/10` label;
- dimension titles colliding with rating controls;
- tags/badges covering the rail or each other;
- sound/haptic controls overlapping the rail;
- clipped focus outlines;
- truncated helper text that removes important meaning;
- save buttons covered by sticky or fixed elements.

### 10.2 Content sizing

- All flex/grid children that may shrink must use `min-width: 0`.
- Use `overflow-wrap: anywhere` only for long unbroken identifiers, not as a substitute for good layout.
- Labels wrap naturally; never force single-line text where it causes collision.
- Button labels may wrap only where the button height can grow without clipping; otherwise use a shorter approved label.
- Numeric values use tabular numerals.
- Keep adequate line-height and separation between metadata tags.
- Never position a badge over text to save space.

### 10.3 Tag and badge system

If a compact status/feedback label is shown:
- use existing badge components and semantic tokens;
- keep label text short;
- use a single row with wrapping or a dedicated metadata row;
- never place many decorative tags around every rating;
- do not use colour as the only signal;
- avoid displaying the same state in both a badge and adjacent text;
- badges must not become interactive hit targets unless explicitly designed as buttons.

### 10.4 Buttons and text

- Minimum height 44px.
- Adequate horizontal padding for the longest approved label.
- Use `white-space: normal` where wrapping is expected; use `min-width: 0`.
- Never use ellipsis for critical actions such as Save, Submit, Retry, or Mute.
- Focus/active/disabled states must preserve text contrast.
- Disabled state must be distinguishable without making the text unreadable.

---

## 11. State model and edge cases

The visual component may represent these states, but it must not redefine business state.

| State | Expected UI |
|---|---|
| Unanswered | No selected number; neutral prompt; no prefilled default |
| Dragging | Live preview follows pointer; existing committed value remains safe until commit |
| Snapping | Brief settle animation toward nearest integer |
| Selected | Exact integer shown and committed to existing rating state |
| Keyboard focus | Visible focus ring plus current selected value |
| Disabled/read-only | Existing value displayed; no drag/tap mutation |
| Reduced motion | Immediate or very short state change, no inertia-heavy transition |
| Haptic unavailable | No error; selection remains functional |
| Sound unavailable/blocked | No error; selection remains functional |
| Pointer cancelled | Restore last committed value |
| Component unmounted mid-animation | Cancel pending animation and feedback safely |
| Rapid repeated input | Latest valid interaction wins; no stale commit |
| Form saving | Follow existing disabled/busy state; do not create a second save lifecycle |
| Save error | Existing error handling remains authoritative |

### 11.1 Unanswered value rule

- Never silently select 5, 0, or any other default.
- Unanswered must remain distinct from rating 1.
- If the existing form uses empty string/null for unanswered, preserve that exact representation.
- The selected numeral display may show an em dash or “Not rated” until a value is selected, but this is presentation only.

### 11.2 Existing rating compatibility

- Only integers 0–10 (11 positions) may be emitted.
- Do not emit strings unless the current form state expects strings; if it does, use the same conversion boundary as the current selector.
- Do not alter the current validation rule for required dimensions.
- Do not change how IGL-specific criteria are rated.
- Do not change how saved draft values are restored.

---

## 12. Performance and implementation architecture

### 12.1 Component isolation

Recommended future component boundary:

`MagneticHapticRatingSelector`

Suggested inputs (adapt to existing code conventions; not a mandated API):
- current value (nullable/empty when unanswered);
- disabled/read-only flag;
- dimension label for accessible naming;
- value-change callback emitting one valid integer or the existing empty representation;
- optional haptic/sound preference;
- optional reduced-motion override only if the app already has a preference mechanism.

The component must not import Supabase, call RPCs, know assignment IDs, or save submissions.

### 12.2 State separation

Maintain three distinct concepts:
1. **Committed value** — value currently held by the existing form.
2. **Preview value** — transient integer under the user's finger.
3. **Animation position** — visual position used while easing to the snap point.

Only the committed value is passed to the existing form callback. Preview and animation values must never be serialized or persisted.

### 12.3 Rendering performance

- Avoid a large animation dependency for a ten-value selector.
- Prefer CSS transforms/opacity for visual movement.
- Use `requestAnimationFrame` only where measured necessary for pointer tracking or inertia.
- Avoid React state updates on every raw pointer event if this causes whole-form re-rendering.
- Keep animation work isolated to the selector.
- Avoid layout reads/writes in a repeated loop that cause forced synchronous layout.
- Cancel animation frames and event listeners on unmount.
- Avoid expensive blur filters, full-screen shadows, canvas, WebGL, or large media assets.
- No network requests are required for rating selection.

### 12.4 Device and browser compatibility

- Progressive enhancement: core selection must work even if pointer capture, vibration, or Web Audio is unavailable.
- Test current Android Chrome/PWA, iOS Safari where supported by the product, desktop Chromium, Firefox, and Safari.
- Avoid relying on hover to reveal essential controls.
- Support touch and mouse without double firing pointer and legacy touch events.
- Do not assume hardware haptics exist on desktop.
- Sound must be unlocked through a user gesture; do not autoplay on page load.

### 12.5 Offline behaviour

- MHRE itself requires no network.
- Existing offline/draft persistence and sync behaviour must remain unchanged.
- Do not add a separate local queue or synchronization pathway.
- Do not let a visual preference write trigger rating submission.

---

## 13. Integration points in Daily Evolution

### 13.1 Placement

- Replace only the current rating input within each existing peer-evaluation dimension card/row.
- Keep dimension title, description, rubric guidance, evidence entry, teammate feedback, progress indicators, privacy messaging, and actions in their existing locations.
- Preserve current card order and page structure.
- Do not change the surrounding UI to make room; adapt the selector to the existing control slot.
- Apply the same selector to the IGL criteria only if those existing controls use the same 0–10 (11 positions) rating scale and product owner confirms parity. Otherwise preserve their existing control until separately approved.

### 13.2 Existing data flow

- Existing value → selector selected state.
- User gesture → valid integer.
- Existing form state update callback.
- Existing validation and submission code.
- Existing save RPC and draft/submit flow.
- Existing history and reporting.

No other route or data flow is allowed.

### 13.3 No hidden scoring transformations

The selector must not:
- normalize 0–10 (11 positions) into 0–100;
- map the number to a label that changes the score;
- apply role weights;
- average ratings;
- infer a score from swipe distance beyond selecting one of the ten integer values;
- change the rubric's descriptive anchors.

---

## 14. Accessibility and inclusive interaction

- Use a semantic slider/adjustable role with integer min/max/step.
- Accessible name includes the dimension label.
- Accessible value text reads “N out of 10”.
- Keyboard control is complete and tested.
- Visible focus outline uses the existing focus token.
- Colour contrast must be measured for all active, inactive, disabled, and focus states.
- Do not communicate selection only through cyan glow.
- Respect `prefers-reduced-motion`.
- Do not require sound or vibration.
- Support 200% zoom without clipping or horizontal page overflow.
- At 320 CSS px, controls remain operable without text overlap.
- Ensure screen readers do not announce decorative rail ticks or each animation frame.
- Provide a non-drag alternative: direct number tap and keyboard control.

---

## 15. Motion specification

### 15.1 Motion character

**Chosen profile:** Fluid Scroll + Mechanical Lock.

- While dragging: direct, low-latency movement.
- On release: short controlled settle to the nearest value.
- On selected value: subtle scale/focus transition.
- On direct tap: quick position transition.
- No overshoot that makes the displayed value temporarily misleading.
- No perpetual pulse, shimmer, floating, or looping animation.

### 15.2 Motion safety

- Respect reduced-motion preferences by removing inertia and reducing or eliminating transforms.
- Do not animate layout dimensions in a way that shifts nearby form content.
- Do not move the dimension card itself.
- Do not animate every inactive number independently.
- Ensure the selected integer changes only at the defined commit point.
- Avoid flashes and high-frequency luminance changes.

---

## 16. Sound and haptic preference UX

### 16.1 Preferred placement

Use one compact preference control for the evaluation session/form, not a repeated row of toggles under every dimension.

Possible compact presentation:
- `Haptics On/Off`
- `Sound On/Off`

Use existing settings patterns if available. Do not invent a new settings page solely for this component.

### 16.2 Preference semantics

- Haptic and sound can be enabled independently.
- The selector remains complete with both disabled.
- The UI must show the current preference clearly.
- Preference changes must not modify ratings or save state.
- If preferences are not persisted, label them as session controls rather than implying permanent settings.

---

## 17. Security, privacy, and data integrity

- The component contains no secrets and performs no privileged operation.
- No reviewer identity, recipient identity, score, or feedback is sent to a third-party sound/haptic service.
- No analytics event may include the rating value unless already explicitly approved by the product's privacy policy.
- No external asset/CDN is required.
- No raw pointer coordinates are persisted.
- No new API endpoint or backend permission is needed.
- Existing server-side validation remains the final authority for accepted ratings.

---

## 18. Testing and quality gates

### 18.1 Unit tests

- Initial unanswered state remains unanswered.
- Existing value is displayed correctly.
- All integers 0–10 (11 positions) can be selected.
- No value outside 0–10 (11 positions) is emitted.
- Tap selects the exact tapped number.
- Drag selects the nearest integer.
- Midpoint tie-break is deterministic.
- Boundary clamping works at 1 and 10.
- Pointer cancellation restores the last committed value.
- Repeated same-value interactions do not emit duplicate commits.
- Keyboard controls work.
- Disabled/read-only state cannot change.
- Haptic/sound unavailable does not block selection.
- Reduced-motion mode removes momentum/long animation.
- Unmount cancels animation and listeners.

### 18.2 Integration tests

- Existing form state receives the same value type as before.
- Existing unanswered validation remains unchanged.
- Draft restoration displays the saved integer.
- Submit sends exactly the existing rating payload.
- Existing save error and busy states remain unchanged.
- No extra save occurs during drag, snap, tap, or feedback.
- No changes to dimension count, order, rubric anchors, IGL criteria, or report values.
- All current Daily Evolution tests continue to pass.

### 18.3 Visual regression matrix

Capture and inspect at minimum:

| Device class | Viewport target | Required checks |
|---|---|---|
| Narrow phone | 320 × 640 | No overflow, visible number, operable targets |
| Standard phone | 360 × 800 | Thumb use, rail snapping, safe areas |
| Large phone | 430 × 932 | Balanced spacing, no over-wide control |
| Phone landscape | 844 × 390 | Compact height, no blocked actions |
| Small tablet | 768 × 1024 | Card containment, no grid overflow |
| Tablet landscape | 1024 × 768 | Rail width, form alignment |
| Laptop | 1280 × 800 | Existing shell preserved, no collision |
| Desktop | 1440 × 900 | Content cap, typography, precise hitboxes |
| Wide desktop | 1920 × 1080 | No stretched rail or excessive whitespace |

### 18.4 Manual device QA

- Android Chrome browser.
- Installed Android PWA.
- Touchscreen laptop/tablet where available.
- Mouse and trackpad.
- Keyboard-only operation.
- Screen reader smoke test.
- Haptics enabled/disabled.
- Sound enabled/disabled and browser audio blocked.
- Reduced-motion enabled.
- Device text scaling/zoom increased.
- Low-power/slow device performance.

### 18.5 Release-blocking visual defects

Any of the following fails acceptance:
- overlapping text, numbers, buttons, chips, or badges;
- clipped selected number or `/10`;
- hitboxes below the required target size without a justified accessible alternative;
- accidental selection while vertically scrolling the page;
- horizontal page overflow;
- a rail that cannot reach 0 or 10;
- selected display differing from form state;
- animation ending between values;
- inaccessible focus or keyboard trap;
- vibration/audio spam;
- controls hidden behind bottom navigation, safe-area inset, or keyboard;
- a visual redesign of unrelated Daily Evolution UI.

---

## 19. Acceptance checklist

### Visual quality
- [ ] Existing Squad OS onyx/cyan/violet palette reused exactly.
- [ ] Surrounding Daily Evolution UI remains as-is.
- [ ] Selected value has clear visual hierarchy.
- [ ] No excessive glow, gradients, or decorative clutter.
- [ ] Typography and spacing remain consistent with the app.

### Interaction
- [ ] Horizontal fluid drag.
- [ ] Magnetic integer snap.
- [ ] Predictable bounded inertia.
- [ ] Direct tap selection.
- [ ] Keyboard/accessibility selection.
- [ ] Clear 1 and 10 boundaries.
- [ ] Preview and committed value remain separate.

### Feedback
- [ ] Subtle per-step haptic where supported.
- [ ] Distinct soft lock confirmation.
- [ ] Subtle optional tick/lock sounds.
- [ ] Independent haptic and sound controls.
- [ ] No feedback storm or autoplay failure.

### Responsive and hitbox quality
- [ ] Phone portrait and landscape.
- [ ] Tablet portrait and landscape.
- [ ] Laptop and desktop.
- [ ] Minimum hit target preserved.
- [ ] No collisions, overlap, clipping, or horizontal page overflow.
- [ ] Safe areas and bottom navigation respected.

### Regression and scope
- [ ] Existing 0–10 (11 positions) values unchanged.
- [ ] Existing unanswered semantics unchanged.
- [ ] Existing form state/save path unchanged.
- [ ] Existing database/RPC/schema untouched.
- [ ] Existing reports/history/privacy untouched.
- [ ] No unrelated UI changes.
- [ ] Automated and manual checks pass before release.

---

## 20. Implementation sequencing (future work only)

The implementation branch is following this sequence. The blueprint remains the product/QA contract; it does not independently authorize merge or deployment:

1. Re-inspect the current main branch and exact Daily Evolution rating control.
2. Confirm the live value representation and all current call sites.
3. Build an isolated selector component with no backend imports.
4. Unit-test pointer, snap, keyboard, boundaries, and cancellation.
5. Integrate only at the existing rating control slot.
6. Verify the existing value/save contract with integration tests.
7. Run the complete responsive visual matrix.
8. Conduct Android PWA touch/haptic/audio QA.
9. Review a preview build and obtain product-owner approval.
10. Only then create an implementation PR. Do not merge or deploy without separate authorization.

---

## 21. Definition of done

MHRE is considered design-approved only when:
- this specification is complete and reviewed;
- the existing design system is preserved;
- the selector interaction is unambiguous;
- all device classes have explicit layout rules;
- hitbox and collision rules are testable;
- haptic and sound fallbacks are documented;
- the existing Daily Evolution data contract is protected;
- the implementation team can build it without guessing at core behaviour.

**Final product definition:** A horizontal, deep-onyx, cyan-accented precision number rail that moves fluidly with the finger, snaps mechanically to one of ten integer values, gives restrained haptic and optional sound feedback, and remains a frontend-only replacement for the existing Daily Evolution rating selector.

---

## 22. Change control

Any future proposal that changes the rating scale, value semantics, scoring, rubric, database, save flow, or Daily Evolution page structure is outside this blueprint and requires a separate product decision and specification update.

Changes limited to spacing, responsive sizing, contrast, motion tuning, or hitbox geometry may be refined during implementation only if they preserve all non-negotiable rules above and do not alter the established Squad OS visual identity.
