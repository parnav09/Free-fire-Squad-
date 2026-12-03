# Repository Working Instructions

## Mandatory Evolution context load
Before implementing, reviewing, or answering "continue", "next phase", "work on Phase X", or any Evolution-related task:

1. Read `docs/evolution/CHATGPT-HANDOFF.md` first.
2. Read `docs/evolution/STATUS.md` for the last recorded status and known blockers.
3. Read `docs/evolution-version-2-independent-blueprint.md` from the branch/PR linked in the handoff if it is not yet on `main`; do not assume PR #176 has merged.
4. Read the relevant original phase specification and current implementation files/migrations/tests.
5. Query GitHub for the latest state of every relevant PR and inspect its current base, head SHA, merge status, checks and comments. A status written in this repository is a snapshot, not live truth.
6. Inspect current `main` and compare it with open branches before deciding what is already implemented.

## Status and safety rules
- Never equate implemented, CI-verified, merged, deployed, and released. Record each separately.
- Do not rebuild work already merged or verified. Identify missing acceptance items and implement only those.
- Do not merge or deploy merely because a PR is open or marked mergeable.
- Do not copy a stacked PR's branch history blindly. Prefer a clean branch from current `main` for an independent phase.
- Preserve existing production data, Auth users, Character Profiles and Pet catalogue. Use additive migrations unless a reviewed migration explicitly requires otherwise.
- Do not expose secrets. Never ask for or print database passwords or connection strings in chat, logs, or commits.
- Keep each new Evolution phase independently buildable, testable, mergeable, deployable and feature-flagged. Optional integrations must degrade gracefully.
- Update `docs/evolution/STATUS.md` and `docs/evolution/CHATGPT-HANDOFF.md` in the same workstream whenever implementation status, blockers, PRs, merge/deploy state, or next actions change.
- Record exact PR numbers, branch names, commit SHAs, workflow results, migration versions, and deployment evidence when available. If not verified, explicitly say `NOT VERIFIED`.
- Before finishing a task, leave a precise "Next action" in the handoff so a fresh chat can resume without guessing.
