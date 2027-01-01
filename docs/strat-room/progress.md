# Strat Room implementation progress

## Current phase: D1 — mobile design and local prototype

- PR: #288 (open; base `feat/strat-room`; no merge performed).
- Current head: `57709ef9d04f8c1444073c25a55351ac420f336c`.
- Scope: D1 only. D2 has not started.
- Latest fix: corrected over-escaped regular expressions in `scripts/verify-strat-meet-d1-preview.mjs`. The previous expressions matched literal backslashes instead of the pointer handler, CSS selectors, and expected source patterns. This meant the new checks were malformed and could not reliably validate the implementation.
- GitHub Actions for prior head `05c9ed298ca6b13a565e8596a8be069281561806`: run #25 failed in Playwright layout validation because the test left the QA state-switcher overlay open while measuring the underlying screen. The check reported intentional overlay-to-content intersections, not a typecheck/build failure.
- Fix on current head: the layout test now closes the QA state switcher after selecting each screen, then measures the selected screen's actual controls and spacing.
- Vercel: current-head preview status must be checked after this commit; no production deployment is authorized.
- Android physical-device review: pending user verification.
- Known limitations: all room/network/Follow states remain local-only prototype behavior; no production collaboration, persistence, or backend integration is included.
- Forbidden operations respected: no merge, no production deployment, and no production Supabase/database changes.

## Verification record

| Check | Current result |
|---|---|
| D1 source audit | Inspected |
| D1 regex test correction | Committed |
| Typecheck | Pending exact-head CI |
| Full build/regression suite | Pending exact-head CI |
| Playwright layout matrix (4 viewports × 9 screens) | Re-run required on updated exact head |
| Physical Android review | Needs user verification |


## D1 build/CI separation correction

- Current head before progress update: `59fdfc86c7cc75b546c5ea55ef27c0f79127c331`.
- Removed the Playwright browser-layout runner from the `build` script chain. `npm run build` still runs the static D1 source verification (`test:strat-meet-d1-preview`) and the existing full regression suite.
- Added `test:layout` for the real Playwright geometry matrix. GitHub Actions installs Chromium with `npx playwright install --with-deps chromium` before running `npm run test:layout` as a separate step.
- No checks were skipped, deleted, or weakened. The same four viewport × nine screen geometry test remains required in CI.
- Vercel preview for the previous head failed because its build machine did not have Chromium. A new preview for the corrected head is required; final readiness is not yet confirmed.


## D1 mobile layout collision repair

- Root cause: `.sm-bottom-nav` used `position: sticky` with a viewport-bottom offset. On short viewports it floated over the long Map gallery grid, so map cards intersected the Maps / Start / Join / Room / People controls. The gallery itself is in normal document flow; the overlapping layer was the sticky bottom navigation.
- Fix: return the bottom navigation to normal document flow (`position: relative; bottom: auto`). The map gallery remains scrollable as page content and its cards now finish before the navigation begins. The sticky top bar remains above the page content in its own reserved layout row.
- The existing Playwright layout test is unchanged and remains required: 4 viewport sizes (360x640, 390x844, 430x932, 768x1024) × all 9 screens, 44x44 minimum targets, overlap and 8px spacing checks.
- Validation on this commit: pending exact-head GitHub Actions and Vercel preview checks.
- No D2 implementation, backend work, merge to main, production deployment, or production database changes.


## Phase 1 — D1 mobile design validation (BUILD-ALL record)
- Status: complete; PR #288 merged into `feat/strat-room` only.
- Merge commit / integration head at merge: `5d951f9b06d26beb537c7f017dc672ab6f3f49fa`.
- Validated PR head: `f408369be2c0974509b119eebfb580effb918cee`.
- GitHub Actions run #32 (`53058233453`): SUCCESS on exact PR head. TypeScript typecheck, full build and chained regression suite, explicit D1 verification, Chromium installation, and real-browser layout geometry verification all passed.
- Run #31 root cause: the Playwright harness closed its screen-state switcher after the first screen and did not reopen it before selecting the next screen. Run #32 fix reopens the switcher for each screen; layout assertions were not weakened or removed.
- Section 10 self-check: no new D1 implementation violation found in this phase. The D1 prototype remains local-only; no backend or realtime behavior is claimed.
- Vercel policy: no Vercel preview/deployment was created as part of BUILD-ALL. An older preview existed before this instruction and was not used as a phase gate.
- Known issue: the current D1 workflow does not upload the four-viewport screenshots as workflow artifacts. Add screenshot artifact capture in the next relevant Playwright workflow change without weakening assertions.
- Production database untouched; main branch untouched.
\n\n## Phase 2 — D2 desktop and tablet design (implementation record)\n- Status: implementation pushed for PR/CI validation; not yet complete or merged.\n- Branch: \`feat/strat-room-d2-desktop-design\`; base integration head: \`2323d429efc32eda2fd6197a439dc71c247bc2bc\`.\n- Added isolated \`/strat-room-design-preview\` route with desktop left tool rail, collapsible right panel, top bar, keyboard shortcut handling, map selector, follow popover, and responsive tablet/mobile layout. Existing D1 preview and other app modules remain unchanged.\n- Added interaction matrix at \`docs/strat-room/interaction-matrix.md\`.\n- Added Playwright checks for 360×640, 390×844, 430×932, 768×1024, 1280×720, and 1920×1080; captures screenshots for all six. Workflow uploads artifacts.\n- Section 10 self-check: new D2 screen is isolated from the D1 local prototype. It does not add realtime channels, persistence, or a second shared drawing store. Phase 3 must replace this preview-only interaction layer with the planned single store/canvas architecture before real shared drawing is claimed.\n- Known issues pending CI: geometry and screenshot artifact results not yet verified on GitHub Actions. Phone verification is still required.\n- No Vercel preview/deployment, Supabase migration/application, production setting, or main-branch change.\n