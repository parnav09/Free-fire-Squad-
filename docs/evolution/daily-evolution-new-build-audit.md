# Daily Evolution Complete New Build — Audit & Architecture Record

**Audit date:** 2026-12-02  
**Base:** `main` at `121ad67061cf57bfa48d223f052001d478206688`  
**Blueprint:** PR #187, `docs/evolution/daily-evolution-blueprint.md` (blob `7e26156c146977fbe34511046bf0835ecf16c61d`)  
**Implementation branch:** `feat/daily-evolution-complete-new-build`  
**Status:** Audit baseline; no production schema changes, data changes, merge, or deployment.

## Executive decision

Build Daily Evolution as a new peer-evaluation subsystem. The existing Part 3 workspace is not the architectural foundation: it models an Owner/Coach/assigned-IGL evaluator reviewing one selected player and stores one evaluation per player/day. The new blueprint requires every active player to independently evaluate every other active player, with anonymous recipient reports. Reuse the existing Rubric Studio as the authoritative definition/configuration source; do not duplicate or mutate it.

Do not drop or rewrite the old tables or migration history in the initial build. The old Daily Evolution tables are currently empty, but their component, RPCs, policies and triggers are live and have dependencies. Retire them only after the replacement has passed verification and all old callers are removed. Preserve the six legacy Daily Scores rows and all legacy Daily Scores / feedback behavior.

## Repository and release evidence

- Repository: `parnav09/Free-fire-Squad-`; default branch: `main`.
- Audited base commit: `121ad67061cf57bfa48d223f052001d478206688`.
- PR #187 changes only `docs/evolution/daily-evolution-blueprint.md`; it is the specification reference, not an implementation base.
- PR #184 (Daily Evolution Workspace Part 3), #185 (render/loading fix), and #186 (render-crash guard) are merged into main.
- PR #182 (Guided Rubric Studio) is merged. Rubric source is independent and must remain.
- Relevant older branches/PRs include Phase 3 and Phase 4.1 work (#149/#151); the new build branch is based directly on latest verified main and does not stack on those branches.
- Latest Vercel production deployment is READY for main commit `121ad67061cf57bfa48d223f052001d478206688`. No deployment was triggered by this work.
- The commit's GitHub combined status currently exposes a successful Vercel status; the commit-workflow-runs endpoint returned no PR-triggered workflow runs. This is not equivalent to a complete end-to-end CI pass.
- Production migration ledger contains `20261201152641 daily_evolution_workspace` and `20261201152651 rubric_weight_set_delete_guards`. Checked-in filenames use `20261201150000_daily_evolution_workspace.sql` and `20261201170000_rubric_weight_set_delete_guards.sql`. Treat these as a ledger/filename provenance discrepancy; do not replay, rename, or rewrite applied migration history.

## Existing implementation inventory

| Area | Classification | Evidence / action |
|---|---|---|
| `DailyEvolutionWorkspace.tsx`, CSS, error boundary | Incompatible foundation; preserve until cutover | Main integrates it from `src/App.tsx`. It selects a target player and permits Owner/Coach/assigned IGL review; it is not evaluator→N−1 peer rating. Replace the route/workflow after new UI is ready. |
| `daily_evolution_evaluations` | Incompatible schema; currently empty | One row per team/player/day with reviewer workflow, score_average/score_weighted, IGL and summary fields. Not one row per evaluator-target-team-day. |
| `daily_evolution_ratings` | Incompatible schema; currently empty | Child of legacy evaluation; stores dimension/rating/evidence, no independent peer evaluator per rating. |
| `daily_evolution_reviews` | Incompatible schema; currently empty | Owner/Coach/IGL append-only review ledger; not teammate feedback. |
| Old Daily Evolution RPCs | Incompatible; retire after dependency cutover | `save_daily_evolution_evaluation`, `review_daily_evolution_evaluation`, `daily_evolution_can_review`, `daily_evolution_can_view`. |
| Old Daily Evolution policies/triggers | Incompatible; retire after dependency cutover | Current read policies expose evaluation/rating rows based on recipient/reviewer access; immutable-completion/rating/review triggers are scoped to old model. |
| Rubric Studio | Reuse unchanged | `rubric_editor_dimensions`, `rubric_editor_rubrics`, `rubric_editor_versions`, `rubric_editor_criteria`, `rubric_editor_role_weight_sets`, `rubric_editor_role_weights`; `src/lib/rubric-editor.ts`, `RubricRoleWeightEditor.tsx`. |
| Role / IGL assignments | Reuse read-only and snapshot | `team_role_catalog`, `team_player_role_assignments`; confirm assignment at the evaluation-day snapshot. |
| Legacy `daily_scores` and `daily_score_feedback` | Preserve; unrelated legacy workflow | Production has 6 `daily_scores` rows and 0 `daily_score_feedback` rows. Existing RLS/trigger behavior must not be changed as part of this replacement. |
| Reminder/scheduler system | Missing | No matching Daily Evolution reminder cron job or delivery log was found in `cron.job`. |
| Peer report / coaching / trends / My Evolution | Missing | No verified peer aggregate/report, 88-entry coaching library, or 7-/30-day peer trend subsystem found. |

## Production schema findings (read-only)

- Existing `daily_evolution_evaluations`, `daily_evolution_ratings`, and `daily_evolution_reviews` all exist with RLS enabled; each currently has zero rows.
- Old Daily Evolution RPCs are SECURITY DEFINER. The old UI and SQL test scripts call those RPCs; remove those callers before retiring the RPCs.
- Production has six legacy Daily Scores rows. Never delete, rewrite, or repurpose them in this work.
- Rubric Studio currently has one active rubric version for the production team and eight criteria rows. Role-weight sets exist but are draft (Primary Rusher and Secondary Rusher); no active role-weight set was found. Peer /80 scoring must therefore not depend on publishing or changing role weights.
- Existing rubric criteria include canonical dimension keys and rating anchors; use the versioned rubric source and snapshot its definition into each daily report. Do not create a second rubric registry.
- `team_members.player_number` is constrained to 1–10. Active roster snapshot logic must still enforce 4–10 active participants for this workflow and compute N−1 dynamically.
- No matching Daily Evolution reminder cron job was found.
- Migration history must be reconciled against the checked-in filename mismatch before any database migration is applied.

## New architecture direction (subject to exact blueprint verification)

Use a separate peer-evaluation namespace with server-only write/read RPCs and no direct client access to raw submission content:

1. **Day / roster snapshot:** one immutable team/day record with `Asia/Kolkata`, active member identities, role/IGL snapshots, and rubric version/criteria snapshot.
2. **Assignments:** dynamically generate every ordered evaluator→target pair for the frozen roster (N×(N−1)); enforce no self-pair and uniqueness at database level.
3. **Submissions:** one independent evaluator-owned payload per assignment, containing exactly eight 0–10 dimension values, optional evidence, and optional Teammate Feedback. Writes validate current day, membership, ownership, roster snapshot and edit window server-side.
4. **Recipient report snapshots:** create only after at least three valid submissions for a target; store eight unweighted dimension means and their sum (/80), role/rubric snapshots, safely pooled feedback and immutable coaching output. Never expose raw rows, identities, response order or distributions.
5. **Coaching:** a curated, deterministic 8×11=88-entry library with all four required fields, including score-10 maintenance content. Snapshot chosen recommendations into the report.
6. **Trends/goals:** compute only from eligible, compatible immutable reports; 7-/30-day views, gaps rather than zeroes, and explicit insufficient-history states. Display goals read-only.
7. **Reminders/activity:** Owner-managed settings with IST defaults at 12:00, 15:00, 21:00; reminders continue while any of N−1 assignments remain incomplete; idempotent server-side delivery keys; completion board exposes participation metadata only.
8. **UI:** separate evaluator flow and read-only My Evolution pages; keep Rubric Studio independent and preserve unrelated app navigation.

Proposed peer-specific table names must be checked against the complete live schema immediately before migration authoring. No database objects have been created by this audit.

## Safe replacement order

1. Complete dependency/caller inventory for old UI, RPCs, policies, triggers and tests.
2. Implement and test the new peer model under a distinct namespace without modifying Rubric or legacy Daily Scores.
3. Add new UI and server RPCs; move navigation only after end-to-end tests pass.
4. Verify old tables remain empty and no unrelated feature references them. Preserve a rollback path and export/retain schema/data evidence.
5. Only in a separately reviewed forward migration, retire confirmed obsolete old Daily Evolution RPCs, policies, triggers and tables after all callers are gone. Never edit applied migration history.
6. Keep legacy `daily_scores`, `daily_score_feedback`, Rubric Studio, roster, role, tournament, character and pet data untouched.

## Part status baseline

| Part | Status | Reused | New work required |
|---|---|---|---|
| 1 — Peer Evaluation & Access | Missing | Team membership, timezone, role snapshot source | Immutable roster, N−1 assignments, private owned submissions, date/duplicate rules |
| 2 — Rating Form | Incompatible old workflow | Canonical dimension definitions and anchors | Peer-specific form and submission UX |
| 3 — Anonymous Aggregation | Missing | None of old score calculations | Minimum-three eligibility, averages, /80 report, privacy-safe RPC |
| 4 — Historical Snapshots | Partial source only | Rubric version/criteria and role/IGL data | Immutable peer-day/report snapshots and compatibility |
| 5 — Teammate Feedback | Missing in peer model | None | Capture, pooling/suppression, private raw storage |
| 6 — My Evolution | Missing | Existing app navigation/layout primitives | Read-only recipient dashboard/history/detail |
| 7 — Automatic Coaching | Missing | Rubric criteria/anchors | 88 curated entries, deterministic selection, snapshots |
| 8 — Trends & Goals | Missing | Eligible report snapshots | 7-/30-day compatible trend engine and read-only goals |
| 9 — Integration & Verification | Partial repo test infrastructure | Existing Vite/TypeScript and PostgreSQL test conventions | Peer-model DB/privacy/concurrency/UI/regression tests |
| 10 — Reminders & Activity | Missing | Team owner/roster identity | IST preferences, idempotent scheduler/outbox, activity board |

## Verification limitations

- Production schema inspection was read-only. No production migration or data write was run.
- The GitHub connector exposes source files and statuses but this session has no checked-out working tree or verified local Supabase CLI/disposable PostgreSQL runtime. Therefore local build, browser/device checks, and isolated database concurrency/RLS tests are not yet claimed.
- The current main commit reports a successful Vercel status, but a complete GitHub Actions test run for that exact SHA was not returned by the PR-triggered workflow endpoint.
- A previous Daily Evolution CI integration test was observed failing because its fixture attempted to update rubric/weight records that did not satisfy the current activation predicates. This must be repaired in test fixtures without publishing or mutating production Rubric data.

## Non-negotiable boundaries

- PR #187 remains documentation-only and is not merged by this work.
- New branch is based on the latest audited `main`, not a previous Daily Evolution feature branch.
- No merge, production deploy, production schema mutation, destructive retirement, or unrelated feature/data change without explicit approval.
