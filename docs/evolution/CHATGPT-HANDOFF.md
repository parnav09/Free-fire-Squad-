# Squad OS Evolution — ChatGPT / Developer Handoff

> **Read this file before continuing any Evolution work.** This is the persistent entry point for a fresh ChatGPT chat, coding agent, or developer.

**Last reconciled:** 2026-12-01  
**Repository:** `parnav09/Free-fire-Squad-`  
**Default branch:** `main`  
**Project:** Squad OS (Supabase + Vercel)

## Fast resume instructions

When the user says **"next phase", "continue Evolution", "work on Phase X", or similar**:

1. Read `AGENTS.md`.
2. Read this file and `docs/evolution/STATUS.md`.
3. Read the independent-delivery blueprint from [PR #176](https://github.com/parnav09/Free-fire-Squad-/pull/176). At last check #176 is OPEN, not merged; its file is at `docs/evolution-version-2-independent-blueprint.md` on branch `docs/evolution-independent-delivery-blueprint`. Fetch that branch/file directly if it is not yet on `main`.
4. Refresh live GitHub state for the relevant PRs. At minimum check #136, #149, #151, #176, and any newer PRs referencing the target phase. Do not trust this snapshot without refreshing it.
5. Inspect current `main`, relevant migrations, RPCs, UI, tests and current PR diffs. Establish what is already merged before changing code.
6. If the user says "next phase" without a number, choose the earliest incomplete/unblocked phase using the status register. Current recommended implementation sequence: resolve Phase Three release blocker (#149), then finish the complete Phase Four vertical slice. Do not restart Phases 0–2.
7. Implement only missing scope. Create a clean branch from current `main` for an independent phase unless the user explicitly asks to continue an existing PR and its branch strategy is still safe.
8. Update `STATUS.md` and this handoff as work proceeds and at the end. Leave a precise next action.

## What the latest user asked for

The user wants the complete Evolution phase history, problems, PR state, latest work and next steps saved in GitHub so a new chat can automatically discover where work stopped and continue when they say "next phase". This handoff system is the response to that request. The documentation PR is [#177](https://github.com/parnav09/Free-fire-Squad-/pull/177), currently OPEN and not merged.

## Truth about the current project state (2026-12-01 snapshot)

### Already merged — do not rebuild

- **Phase Zero:** PR #114 merged 2026-11-20. Perform an audit/regression check only; no reimplementation without a proven gap.
- **Phase One:** PR #143 merged 2026-11-21 through 1.5-D. PR #136 is an open final closure/waiver record, not merged. Preserve the approved exception details; do not claim clean replay was technically passed.
- **Phase Two:** PR #144 merged 2026-11-21 and consolidates 2.1–2.12. This corrects earlier stale summaries that said points 2.9–2.12 were still incomplete. Do not rebuild or merge old stacked point PRs.

### Current Evolution blockers / in-progress work

- **Phase Three:** PR #149 is the current 3.1–3.15 release candidate, OPEN and non-mergeable at last check. Its workflow reports the protected GitHub Actions secret `SUPABASE_DB_URL` is missing; the ordered replay job needs a schema-only snapshot and replay of 20 pending migration versions. No production migration/reset/backfill was performed by that PR. PR #131 is an older open draft. PR #132 is an open draft for a recursive RLS policy fix; verify whether its fix is already in #149 before deciding whether to integrate it.
- **Phase Four:** PR #151 is open/draft and implements only 4.1 session-first context selection. It does not write evaluation records or implement standalone/manual evaluation, atomic save, idempotent retries or audited corrections. Its PR description records exact-head typecheck, Phase 2/3 regression, production build and responsive Playwright acceptance as PASS on `430af5b001bcdffd30fa2056e32cd8c5dd4c9eb1`, but its production-baseline migration replay gate was blocked by the Phase Three / IPv4 database endpoint release issue.
- **Independent Blueprint:** PR #176 is open, not merged, documentation-only and was mergeable at last check. It defines independent vertical-slice delivery. The original `docs/evolution-version-2.md` is preserved.
- **Persistent handoff:** PR #177 is open, not merged at last check. It adds this handoff, the phase status register, root `AGENTS.md`, and README entry links. Do not assume these instructions are on `main` until #177 merges.

### Other recent merged work that can affect debugging

- PR #174 merged 2026-11-26: restored compact team sync indicator and its existing green/yellow/red mapping.
- PR #175 merged 2026-11-26: separated server reachability from team sync/auth state and added a read-only Supabase REST heartbeat.
- These changes do **not** prove that the user's reported team-data sync issue (green then red) is fixed. Server reachability and actual team-data sync are different states. Diagnose the exact source of the red transition before claiming resolution.
- PR #170 merged 2026-11-26: Tournament Day detail and one-tap batch save. Preserve Tournament behavior while doing Evolution work.

## Phase-by-phase continuation summary

| Phase | State | Do next |
|---|---|---|
| 0 | Legacy fixes merged (#114) | Audit only; fix demonstrated regressions |
| 1 | 1.1–1.5-D merged (#143); closure record #136 open | Reconcile final 1.5-E evidence/owner-approved waivers; no rebuild |
| 2 | 2.1–2.12 consolidated and merged (#144) | Verify production migration ledger/runtime only where evidence is missing |
| 3 | Release candidate #149 open, non-mergeable | Resolve protected secret configuration outside chat, rerun exact-head snapshot/replay, verify #132 RLS fix inclusion, then assess merge/release |
| 4 | 4.1 only in #151 | Preserve 4.1; implement 4.2–4.5 and ship full independent Phase Four |
| 5 | Planned | Peer feedback and privacy-safe anonymous receipt |
| 5-B | Planned | Evaluation activity / daily pending tracker |
| 5-C | Planned | Matches Evaluation |
| 6 | Planned | Unified canonical development task system |
| 7-A | Planned | Member-submitted Weekly Team Review |
| 7-B | Planned | Coach-led Weekly Review |
| 8 | Planned | Player trends and defensible comparability |
| 9 | Planned | Squad analytics; competitive and development scores separate |
| 10 | Partially adjacent work only; full phase unverified | Offline queue, outbox, replay, realtime, conflict/data-quality; diagnose current sync bug |
| 11 | Some responsive checks exist; full acceptance unverified | Targeted UI/accessibility/regression audit, no wholesale redesign |
| 12 | Planned reusable release toolkit | Per-phase feature flags, migration/rollback, smoke tests and release evidence |

Full point-level detail, scope and blockers are in [STATUS.md](./STATUS.md).

## Independent phase implementation rules

Every new phase must be independently buildable, testable, mergeable, deployable and activatable. No new Evolution phase may require another new Evolution phase to be deployed first.

- Build a complete vertical slice: UI, server/data logic, schema/migrations when required, tests, docs, feature flag, observability and rollback notes.
- Consume existing Auth/team/membership/timezone/session/match contracts through adapters. Do not create duplicate identity systems.
- Optional links to other phases must degrade gracefully when that phase is absent or disabled.
- Never fabricate sessions, matches, roster/role snapshots, evidence, evaluations, scores, feedback, reviews or tasks.
- Keep team isolation, permissions, privacy, provenance, idempotency and transaction integrity.
- Use additive migrations; protect existing production data, Auth users, Character Profiles and Pet catalogue.
- Never treat "implemented", "verified", "merged", "deployed" and "released" as synonyms.
- A PR being open or mergeable is not permission to merge or deploy.
- Do not use a stacked feature branch as a hidden dependency for a supposedly independent phase. Prefer a fresh branch from current `main`.

## Secrets and production safety

- Never request the user to paste `SUPABASE_DB_URL`, passwords, service-role keys or other secrets into chat.
- If the protected database secret is missing or its endpoint is unreachable, explain the required GitHub Settings → Secrets and variables → Actions update. The owner must enter the connection URI directly in GitHub; never request it in chat.
- Never run destructive production resets, test-data cleanup, or broad migrations as a shortcut.
- Production deployment must be confirmed from Vercel deployment status and the deployed commit SHA, not inferred from a merged PR.

## Update contract — mandatory after each work session

Update both:
- `docs/evolution/STATUS.md`
- `docs/evolution/CHATGPT-HANDOFF.md`

Record:
- date and exact repo branch/head SHA;
- PR number, title, state, draft/mergeability, base/head and exact SHA;
- implemented points vs unimplemented points;
- exact test commands/results and workflow run links;
- migration versions applied/pending and evidence source;
- merge commit/date if merged;
- Vercel production deployment URL/commit/status if deployed;
- unresolved issues, risks and owner decisions/waivers;
- one clear next action.

If something cannot be verified, write **NOT VERIFIED**. Do not fill gaps with assumptions.

## Recommended next action from this snapshot

**Continue Phase Three release readiness, not a new Phase Zero/One/Two implementation.**

1. Refresh PR #149 and inspect its latest workflow/check details and branch head.
2. Confirm whether `SUPABASE_DB_URL` now exists as a protected repository secret. If missing, provide the user the exact GitHub Settings steps; never ask them to share the value.
3. Inspect PR #149 diff and confirm the recursive rubric-activation RLS correction from #132 is present and covered by tests.
4. Rerun the exact-head production schema snapshot + 20-migration disposable replay gate.
5. Only after the gate passes, re-evaluate Phase Three merge/release readiness.
6. Then reconcile PR #151 against the now-current main and finish Phase Four as one independent vertical slice.

**Do not claim any of these steps have happened until the GitHub/Supabase/Vercel evidence confirms them.**


## Live resume checkpoint — 2026-12-01

**Current main:** `bc7cb674fbcdc30e3c2934e8e6e030f31e21120d` (Vercel status success).

**Phase Three #149 exact head:** `cbc0f7534aea489428433fe73c746154160b1b3d`, branch `release/evolution-phase-three-only`, 24 ahead / 0 behind main. Latest exact-head workflow #1845 has the full application/typecheck, Phase 2/3 source and disposable-Postgres tests, responsive browser acceptance and production build passing. The only failing job is the production-baseline ordered migration replay: the secret exists, but the configured host has no IPv4 DNS result. The schema-only production snapshot, restore and pending migration replay were skipped. The Vercel preview for this branch was READY on 2026-11-30. Do not merge or deploy until the owner updates the secret privately to the Supavisor Session pooler endpoint on port 5432 and the exact-head replay passes.

**RLS reconciliation:** PR #132 targets an older migration file absent from #149. The #149 branch has the newer versioned-rubric migration with `evolution_private` trigger guards; the corresponding Phase 3.5 disposable PostgreSQL verification passed in run #1845. Do not say #132 itself was merged/included. Confirm no legacy migration path remains before closing that issue as superseded.

**Phase Four:** PR #151 remains 4.1-only at head `430af5b001bcdffd30fa2056e32cd8c5dd4c9eb1`, and its branch is 10 ahead / 44 behind current main. It must not be merged directly. After Phase Three is released, create a clean Phase Four branch from current main, port/rebuild the verified 4.1 behavior, then complete manual evaluation, reason + immutable Manual provenance, six-dimension state handling, atomic save, idempotency, duplicate protection, and audited corrections as one independently releasable vertical slice.

**Documentation branches:** #177 is 6 ahead / 0 behind with Vercel success and Actions run #1817 success; #176 is 1 ahead / 0 behind with Vercel success and Actions run #1814 success. Neither is merged as of this checkpoint.

**Next action:** Owner privately replaces `SUPABASE_DB_URL` in GitHub Actions with the Supabase Dashboard → Connect → Supavisor Session pooler URI (port 5432). Then rerun only the latest #149 exact-head workflow and inspect the schema-only baseline + ordered replay result. Never paste the URI or password into chat. No production migration, merge, or deployment is authorized by this checkpoint.
