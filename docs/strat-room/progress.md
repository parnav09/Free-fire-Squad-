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
