# Standalone Rubric & Role Weightage Editor

This feature is intentionally independent of Evolution Phase Three PR #149. Its migration creates and owns the `rubric_editor_*` tables; it does not read or write the Phase Three `evolution_rubric_*` tables.

## Scope
- Integrated into the existing Evaluation workspace.
- Team-scoped rubric identity with sequential Draft / Active / Retired versions.
- Six canonical dimensions: Communication; Coordination & Trade Support; Decision Making; Positioning; Map Awareness & Rotation; Role Execution.
- Every dimension has explicit criteria guidance and eleven required rating anchors (0–10). Optional guidance can be written for each canonical role.
- A new rubric version copies the selected version's criteria into a draft; published and retired versions are immutable.
- Role weight sets are scoped to one team, one active rubric version and one canonical role.
- Weight entries are integer basis points. Every applicable dimension is required and the total must equal exactly 10,000 before publication.
- Roles: Primary Rusher, Secondary Rusher, Third Rusher / Flanker, Sniper + IGL, Substitute / Flex, Other.

## Authorization and integrity
- Active team owners and coaches can create, edit, publish and retire configuration.
- Active team members can read team configuration.
- RLS and database triggers enforce authorization and lifecycle rules; UI visibility is not the security boundary.
- Criteria and weight child rows can only change while their parent is a draft.
- Publication validates complete dimension coverage, all 0–10 anchors, applicable role dimensions and the exact basis-point total.

## Explicit exclusions
- No percentage score, player score formula, score snapshot or tournament result is added or changed.
- No existing legacy evaluation is converted, deleted or rewritten.
- No dependency on PR #149, its branch, its migrations, or its database tables.
- No production database migration or production deployment is performed by this PR. Apply the included migration through the project's normal reviewed migration rollout.

## Verification
The production build includes a dedicated contract test for schema isolation, dimensions, role registry, RLS access, lifecycle immutability, exact weight totals, Evaluation workspace mounting and mobile touch-target styling. CI also runs the repository's disposable database migration replay.
