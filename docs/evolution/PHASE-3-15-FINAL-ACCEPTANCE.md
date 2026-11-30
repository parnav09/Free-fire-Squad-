# Evolution Phase 3.15 — Regression, Integration & Final Acceptance

## Purpose

Point 3.15 is the final acceptance gate for the complete Evolution Phase Three implementation (3.1–3.14). It adds no new scoring formula, production data model, migration, or user-facing workflow. Its job is to prove that the already-built layers work together and that the evidence is tied to the exact current branch head.

## Implemented acceptance controls

- Dedicated executable contract suite: `scripts/verify-evolution-phase-three-15.mjs`.
- Registered in `npm run build` after the Phase 3.14 source contracts and before `vite build`.
- Registered as a separate GitHub Actions step before the full build.
- CI passes the exact PR source-head SHA (or pushed commit SHA) as `EVOLUTION_PHASE_THREE_EXPECTED_HEAD`. The gate validates its full SHA format and compares it with the GitHub event payload. A missing CI SHA or mismatch fails closed.
- Checks all 14 point reports and dedicated source-contract scripts.
- Checks ordered execution of Phase 3.1–3.14 in the standard build chain.
- Checks the applicable PostgreSQL integration harnesses (3.2–3.8 and 3.10–3.13) are present and wired into the consolidated workflow.
- Checks database security/ACL and atomic context rollback assertions remain in the CI harnesses.
- Checks the Phase 3.14 Playwright browser acceptance for phone, tablet portrait, tablet landscape, laptop and desktop; 502-row pagination; Training and archived source lineage; retry recovery; member-safe restricted score history; and screenshot creation.
- Checks the final acceptance gate itself runs before the production bundle build.

## Acceptance matrix

| Area | Acceptance evidence |
|---|---|
| Canonical dimensions and rubric | Phase 3.2, 3.5 suites and PostgreSQL integrations |
| Evidence provenance and status | Phase 3.3, 3.4, 3.7 suites and PostgreSQL integrations |
| Role weights and coverage | Phase 3.6, 3.8 suites and PostgreSQL integrations |
| Deterministic scoring and history | Phase 3.9, 3.10 suites and PostgreSQL integrations |
| Atomicity and concurrency | Phase 3.11 PostgreSQL harness |
| Security and team isolation | Phase 3.12 PostgreSQL catalog/RLS/ACL harness |
| Evaluation workflow | Phase 3.13 source tests and atomic context PostgreSQL harness |
| Existing-module lineage | Phase 3.14 source tests and Playwright browser harness |
| Responsive UI | 390, 768, 1024, 1280 and 1440 CSS-pixel viewports; screenshot artifacts |
| Repository quality | TypeScript typecheck, complete repository regression chain and Vite production build |
| Commit integrity | Event SHA must equal the expected PR-head/push SHA; stale or cancelled runs do not count |

## Known limitations and release boundaries

1. **Live Supabase migration source of truth:** the Phase 3.12 audit records a mismatch between checked-in migrations and live Supabase migration history. The 3.15 gate intentionally uses isolated disposable PostgreSQL databases. It does not claim that production schema or grants have been reconciled. Production migration remediation remains a separate release blocker and requires an approved live-schema/history audit.
2. **Training scoring:** Phase 3.14 links and displays Training source sessions. The Phase 3.13 scoring context still requires a canonical competitive match and its exact historical match-role snapshot. Training is not silently assigned a fake match or role; a dedicated training-session scoring contract remains future work.
3. **Vercel Preview:** Vercel deployment/preview checks are separate from GitHub Actions. A rate-limit or deployment failure must be reported separately and is not converted into a CI pass. This point does not deploy to production.
4. **Data safety:** no production migration, live Supabase write, data reset, legacy backfill/conversion, merge to main or production deployment is performed.

## Verification record

The authoritative verification record is the latest successful GitHub Actions workflow for the exact current PR head. A run on an earlier commit, a cancelled run, a partial job, or a green Vercel comment check is not sufficient.

- Exact verified PR head: `493d2affa639abd451a208165752c61468ee2874`.
- Dedicated Phase 3.15 acceptance suite: **PASS — 8/8 tests**.
- Full GitHub Actions push workflow [#1640](https://github.com/parnav09/Free-fire-Squad-/actions/runs/45174525390): **SUCCESS**.
- Full GitHub Actions pull-request workflow [#1641](https://github.com/parnav09/Free-fire-Squad-/actions/runs/45174534373): **SUCCESS**.
- Both exact-head workflows completed **40/40 steps**; TypeScript, repository regression chain, applicable disposable PostgreSQL integrations, responsive browser acceptance and Vite production build passed.
- Phase 3.14 browser acceptance: **PASS** at 390, 768, 1024, 1280 and 1440 CSS px; 502-row pagination, Scrim/Tournament/Training source visibility, archived history, retry recovery and member-safe score RLS were verified.
- Screenshot artifact `evolution-phase-three-14-responsive-screenshots`: uploaded successfully.
- Earlier failures from stale build-chain assertions and the missing exact-head environment in the nested build were corrected and rerun. No failure was waived or hidden.

## Completion rule

Point 3.15 is VERIFIED only when the dedicated final gate and the full consolidated workflow succeed on the same exact latest PR head, with no required test skipped or waived. This report must be updated with the resulting commit SHA and workflow run URL after that happens.

## Latest release-candidate checkpoint — 2026-11-30

- Application-code head tested: `cbc0f7534aea489428433fe73c746154160b1b3d`.
- Push workflow [#1844](https://github.com/parnav09/Free-fire-Squad-/actions/runs/46525624553) and pull-request workflow [#1845](https://github.com/parnav09/Free-fire-Squad-/actions/runs/46525637127) both completed the **Typecheck, tests and production build** job successfully.
- Exact-head checks passed: Phase 3.2–3.13 disposable PostgreSQL integrations; Phase 3.13 UI/source contracts; Phase 3.14 source integration contracts; five-viewport Playwright acceptance (390, 768, 1024, 1280, 1440); responsive screenshots; Phase 3.15 exact-head gate; complete repository regression chain; TypeScript typecheck; Vite production build.
- The overall workflows are **not green**: the separate production-baseline ordered migration replay job fails at `Normalize protected Postgres URL without logging credentials`. The protected `SUPABASE_DB_URL` is present and syntactically valid, but its hostname has no IPv4 address from the GitHub Actions runner. Configure the secret privately with the Supabase **Supavisor Session pooler** connection URI on port **5432** (not transaction mode 6543), then rerun the latest exact head.
- Therefore Phase 3.15 remains **IMPLEMENTED — CODE/DB-HARNESS/RESPONSIVE ACCEPTANCE PASS; PRODUCTION BASELINE BLOCKED**. It is not marked fully VERIFIED until the baseline snapshot and ordered migration replay pass on the exact latest head.
- No production migration, live data write, data reset, merge to `main` or production deployment was executed.

## Latest evidence/UI checkpoint — 2026-11-30

- Latest tested application-code head: `afacf313de893bf29812f3442341bf3d745f05bd`.
- Pull-request workflow [#1855](https://github.com/parnav09/Free-fire-Squad-/actions/runs/46527118319): the complete **Typecheck, tests and production build** job succeeded, including Phase 3.2–3.13 disposable PostgreSQL checks, evidence verification/rejection contracts, Phase 3.14 integration, five-viewport Playwright acceptance, screenshot artifacts, Phase 3.15 exact-head gate, repository regression, TypeScript and Vite build.
- The separate production-baseline/migration-replay job failed only at IPv4 endpoint validation. The protected `SUPABASE_DB_URL` is present and syntactically valid, but its hostname has no IPv4 address from the hosted runner. Use Supabase Dashboard → Connect → **Session pooler** and update the GitHub Actions secret `SUPABASE_DB_URL` privately with the URI on port **5432**. Do not use transaction pooler port 6543 and do not paste the URI into chat.
- Vercel Preview for this tested application-code head is **READY**; it is not Production. The current Production deployment remains on `main`.
- Phase 3.15 remains **CODE/DB-HARNESS/RESPONSIVE ACCEPTANCE PASS; PRODUCTION BASELINE BLOCKED**. The overall workflow is not green and the phase is not fully VERIFIED until the schema-only baseline and ordered migration replay pass on the exact latest head.
- No production migration, live write, data reset, merge to `main` or production deployment occurred.
- No default rubric/weights are seeded. First evaluation requires an active rubric and matching role-weight set; the current UI has no in-app rubric/weight authoring editor. This setup dependency is explicit and must not be bypassed with guessed weights.
