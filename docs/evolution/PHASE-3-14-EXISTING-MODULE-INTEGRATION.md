# Evolution Phase 3.14 — Existing Module Integration

## Scope

Connect existing Scrims, Tournament, Training, Player, Evaluation and Analytics experiences through the existing canonical session, match, roster and historical role identity. Reuse the Phase 2.9 source adapter and Phase 3.13 evaluation context. This point adds read-only cross-module lineage surfaces; it does not create another match, player or evaluation source of truth.

## Implementation

- Scrims, Tournament and Training source records continue to link through the server-authoritative, idempotent `integrate_canonical_source` adapter. Planning remains a plan until an explicit Training session is created.
- Evaluation contexts remain bound to the exact canonical session, match and historical match-role snapshot created by the Phase 3.13 workflow.
- Added a shared read-only lineage panel mounted in Player / Weekly Review / Player Trends and Analytics.
- The panel displays linked source sessions separately from player evaluation contexts. This makes Training sessions visible even when they have no competitive match or evaluation context; it does not invent a phantom match or infer a player role.
- The panel resolves source record identity, canonical session identity, canonical match, player, exact historical role snapshot and latest immutable score snapshot.
- Final, provisional and insufficient score states remain distinct. Evidence coverage is displayed independently and is never derived from match outcomes.
- Archived canonical sessions remain visible in historical lineage.
- Reads are team-scoped and RLS-governed. All six datasets are read in stable 500-row pages; no fixed row limit silently truncates older team history.
- The existing canonical session ledger and Scrims/Tournament/Training source-link picker also use stable 500-row pages, so older unlinked source records remain discoverable beyond the former 100/250-row cutoffs. Their full-history lists use bounded scroll regions so larger teams do not create unbounded page height.
- Loading, empty, error and retry states are implemented. A team switch or failed refresh clears previously loaded rows so stale data cannot appear under another team.
- Score snapshot reads respect the existing staff-only RLS policy. If a member cannot read snapshots, the panel still renders permitted source and evaluation lineage and clearly marks score history as restricted; it does not weaken database permissions.
- Competitive results remain separate: kills, placement, Booyah and tournament points are never used as internal player-development score inputs.
- No source records, evaluation contexts or score snapshots are mutated by the lineage panel.

## Training boundary

The current canonical scoring context requires an assigned historical match-role snapshot. Phase 3.13 therefore creates scored contexts for Scrim/Tournament matches, not Training sessions. Phase 3.14 surfaces Training source sessions through the canonical source/session list without fabricating a match or role assignment. A future training-specific evaluation workflow would need its own approved session-level role/roster binding and scoring contract; it is not silently emulated here.

## Verification

- Dedicated source-contract tests cover source adapters, canonical foreign-key mapping, exact historical role identity, Player/Analytics mounting, read-only behavior, team scoping, paginated reads, archived history, Training source visibility, error/retry recovery and score-domain separation.
- The consolidated GitHub Actions workflow runs the dedicated Phase 3.14 suite, applicable disposable PostgreSQL migration/security integrations, TypeScript, the complete repository regression chain, responsive UI/touch-target/permission/offline-write acceptance, screenshot artifact upload and the Vite production build.
- Verification is valid only for the exact latest PR head after an uninterrupted successful workflow.
- **Exact-head verification: PASS** on implementation commit `493d2affa639abd451a208165752c61468ee2874`. GitHub Actions push run [#1640](https://github.com/parnav09/Free-fire-Squad-/actions/runs/45174525390) and PR run [#1641](https://github.com/parnav09/Free-fire-Squad-/actions/runs/45174534373) both succeeded with 40/40 steps. The Phase 3.14 browser suite passed five viewport sizes and uploaded the screenshot artifact.
- No production migration, live data write, legacy conversion, data reset, merge to main or production deployment is included.

## Acceptance boundary

A player evaluation can be traced to its player, canonical match/session, exact historical role snapshot and source module without duplicate identities or mixing competitive results with player-development scores. Source sessions without an evaluation (including Training) remain visible as source lineage rather than being misrepresented as evaluated matches.


## Final acceptance linkage

Phase 3.14 is included in the Evolution Phase 3.15 final acceptance gate. Its status is considered verified only when the current exact PR-head workflow passes the dedicated Phase 3.14 contracts, five-viewport Playwright acceptance and the complete regression/build chain. Historical workflow runs on superseded commits are not evidence for the current head.

## Latest release-candidate checkpoint — 2026-11-30

- The current-main session workspace was re-audited during Phase 3.14 integration. It still had fixed `LIMIT 250` for the canonical session ledger and `LIMIT 100` for the Scrims/Tournament/Training source picker; earlier branch-only pagination did not cover the current-main component.
- Replaced fixed limits with stable 500-row range pagination for the session ledger, source picker, session detail sources/matches/roles/lifecycle/roster/participants/substitutions/results and result-version/event history. Result IDs are batched in groups of 100 before loading their histories.
- Added bounded session/source history scroll regions while retaining the existing responsive breakpoints and color system.
- Updated the Phase 2.11 visual fixture to implement Supabase `.range(from,to)`; the first browser run correctly exposed that the fixture did not support the new pagination API. The fixture was fixed; no assertion was removed or waived.
- Exact application-code head `cbc0f7534aea489428433fe73c746154160b1b3d`, push workflow [#1844](https://github.com/parnav09/Free-fire-Squad-/actions/runs/46525624553): Phase 3.14 contracts **PASS**, responsive Playwright acceptance **PASS** at 390, 768, 1024, 1280 and 1440 CSS px, screenshot artifact upload **PASS**. The full code/typecheck/regression/Vite build job also passed.
- The separate production-baseline job failed before migration replay because the protected database host has no IPv4 address from the GitHub Actions runner. This is tracked as a connection-configuration release blocker, not waived as a passing migration test.
- No production migration, live write, merge or production deployment occurred.
