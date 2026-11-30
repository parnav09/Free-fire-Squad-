# Evolution Phase Three — Rubric & Role-Weight Authorized Editor

## Scope
This is a separately reviewable UI delivery stacked on the Phase Three foundation PR. It adds the missing owner/coach authoring surface for the existing Phase 3.5 versioned rubric and Phase 3.6 role-weight configuration contracts.

## Access
- Only active team owners and coaches receive draft creation, editing, publication and retirement controls.
- Other active team members see read-only published configuration as allowed by existing database RLS.
- The database RLS policies and immutable lifecycle triggers remain authoritative; hiding controls is not treated as authorization.

## Rubric authoring
- One stable team-scoped `team_performance` rubric identity.
- Create sequential draft versions. New drafts clone the selected version's criteria as a starting point; all changes remain draft-only.
- Edit criteria guidance and the eleven explicit integer rating anchors (0 through 10) for each active canonical dimension.
- Optional role-specific guidance is limited to roles applicable to the dimension.
- Client validation runs before save/publish; the database validates the same publication invariants.
- Active rubric versions are immutable. Future changes require a new draft. Retired versions and evaluation bindings remain historical records.

## Role-weight authoring
- Configure a separate versioned set for each canonical historical role and active rubric version.
- Only dimensions applicable to the selected role are shown.
- Values are integer basis points, pinned to the canonical dimension-definition version. The set must contain every applicable dimension exactly once and total exactly 10,000 basis points.
- Draft sets can be edited; published sets are immutable; retirement preserves history.
- No equal weights, guessed weights or sample values are prefilled.

## Explicit boundaries
- This editor configures rubric criteria and role weights only. It does not add a percentage score, calculate scores, modify score snapshots, or change tournament results.
- Evaluation contexts continue to bind the exact rubric and weight-set versions using the existing Phase 3.13 atomic workflow.
- No new database migration, production write, legacy conversion, seed data, or production deployment is included.
- The editor is mounted inside the existing Evaluation workspace and follows the existing dark theme and responsive 44px touch-target rules.

## Verification
- Source-contract tests cover owner/coach gating, version lifecycle, rubric anchors, role-weight binding, exact basis-point totals, absence of score calculation, and responsive controls.
- The new test is included in the normal production build test chain.
- Exact-head GitHub Actions typecheck, full test/build and the existing disposable database integration jobs are required before merge.
