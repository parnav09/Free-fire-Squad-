# Squad OS Evolution — Live Status Register

**Last manually reconciled:** 2026-12-01  
**Repository:** `parnav09/Free-fire-Squad-`  
**Default branch:** `main`  
**Status meaning:** This is a dated snapshot. Always refresh the linked PRs and current `main` before acting.

## Read this first

- [ChatGPT / developer handoff](./CHATGPT-HANDOFF.md) — mandatory startup instructions and next action.
- [Independent delivery blueprint PR #176](https://github.com/parnav09/Free-fire-Squad-/pull/176) — new phase-by-phase delivery contract. At last check it was OPEN, not merged. Its document is on branch `docs/evolution-independent-delivery-blueprint`, path `docs/evolution-version-2-independent-blueprint.md`.
- [Original Version 2 master blueprint](../evolution-version-2.md) — preserved source/historical specification.
- `AGENTS.md` — repository-wide instructions requiring future sessions to load this handoff.

## Critical corrections to earlier summaries

1. **Phase Two is not waiting to be implemented.** PR #144 consolidated points 2.1–2.12 and was merged to `main` on 2026-11-21. Earlier statements that 2.9–2.12 were still missing were stale.
2. **Phase One is partly on main.** PR #143 merged points 1.1–1.5-D on 2026-11-21. The separate closure record PR #136 is still open and unmerged at last check. Do not claim the closure record itself is merged.
3. **Phase Zero PR #114 is merged.** Do not reimplement Phase Zero unless a current audit identifies a regression or missing acceptance requirement.
4. **Phase Three is not released.** PR #149 is open, non-mergeable at last check, and blocked because `SUPABASE_DB_URL` is present but its configured database hostname has no IPv4 address from the GitHub Actions runner. The job expects a schema-only production snapshot and replay of 20 pending migrations. No production migration was applied by that PR.
5. **Phase Four is not complete.** PR #151 only implements the session-first context selector (4.1); it does not save evaluations, implement manual evaluation, or complete the full Phase Four workflow.
6. **The new independent-delivery blueprint is not yet on main.** PR #176 is open and is documentation-only. This handoff PR references it; do not assume the blueprint path exists on `main` until #176 merges or its content is deliberately incorporated.

## Phase-by-phase status

| Phase | Scope | Verified repository state at last check | Required next action |
|---|---|---|---|
| 0 — Legacy Fixes | Repair existing Evolution regressions; protect old records and existing modules | PR #114 merged 2026-11-20. Legacy scope included Daily Evaluation defaults/self-target/duplicate protections, India date consistency, realtime refresh behavior, feedback write pause, legacy task-write pause, and old review/trend validation. | **Audit only.** Compare current `main` and production behavior against the new Phase 0 acceptance list. Do not rebuild already merged fixes. Make a targeted regression fix only if evidence shows a real defect. |
| 1 — Identity, Membership, Timezone | Auth UUID, team/membership identity, active membership, team context, timezone/date and authorization contracts | PR #143 merged 2026-11-21 through 1.5-D. PR #136 is OPEN, not merged; it records owner-approved closure/waivers for 1.5-E. PR #135 is CLOSED, unmerged, and records an earlier “acceptance with exceptions / not fully verified” disposition. | Reconcile #136 evidence with current `main` and live schema/RPC grants. Keep the explicit exceptions visible: clean replay baseline waived (not a technical PASS); leaked-password protection excluded/disabled per prior owner direction; historical full-chain replay remains NOT VERIFIED. Do not restart Phase One from scratch. |
| 2 — Session & Match Context | Canonical sessions/matches, lifecycle, roster/role snapshots, substitutions, verified results, source adapters, integrity, UI, regression | PR #144 merged 2026-11-21, covering 2.1–2.12. Exact-head report in PR says 204 Node assertions passed and disposable PostgreSQL / responsive browser acceptance passed. Older PRs #118–#140 are historical/stacked work; #144 is the consolidated merge. | Treat implementation as merged. Verify production migration ledger and actual user-facing Sessions/module integration only if not already evidenced. Do not re-implement 2.1–2.12 or merge old stacked PRs (#126–#140) without a fresh need. |
| 3 — Evidence, Rubric & Scoring Engine | Canonical six dimensions, versioned rubric, evidence model/privacy, deterministic scoring, coverage/confidence, legacy compatibility | PR #131 is an older open draft implementation record. PR #149 is the current Phase Three-only release candidate (3.1–3.15), OPEN and non-mergeable at last check. PR #132 is a separate open draft addressing recursive RLS during rubric activation. #149 says exact pending migration replay is blocked before connection because protected `SUPABASE_DB_URL` is present but the configured database host has no IPv4 address from the GitHub Actions runner; 20 pending migrations expected. | Ask the owner to replace the protected `SUPABASE_DB_URL` value privately with the Supavisor Session pooler URI (port 5432) from Supabase Dashboard → Connect; the current secret exists but its host does not resolve to IPv4 from GitHub Actions. Then re-run the exact-head schema snapshot + ordered migration replay. Confirm whether #132's RLS recursion fix is included in #149's head; if not, integrate safely. Verify current PR #149 head/checks and all 3.1–3.15 acceptance before merge/deploy. No production migration/reset/backfill until approved gates pass. |
| 4 — Daily Evaluation Workspace | Session-first and standalone/manual evaluation, six-dimension states, evidence/private feedback, atomic save, idempotency, correction audit | PR #151 is OPEN draft, scope 4.1 session-first context selection only. It explicitly does not write scores/evidence/feedback/assignments/evaluation records. Its PR description reports typecheck, Phase 2/3 contracts, build and Playwright responsive acceptance PASS on head `430af5b001bcdffd30fa2056e32cd8c5dd4c9eb1`; its production-baseline migration replay gate was blocked by the missing `SUPABASE_DB_URL` and Phase Three release state. | Preserve 4.1; inspect current base/head and relationship to #149 before changing it. Implement missing 4.2 standalone/manual path with mandatory reason and immutable Manual source label; finish 4.3–4.5 semantics, atomic persistence, idempotent retry and audited correction. Ship the complete Phase Four as one independent vertical slice; do not claim #151 alone completes Phase Four. |
| 5 — Peer Feedback & Anonymous Receipt | Peer assignments, privacy-preserving anonymous feedback, reviewer/recipient separation and small-team anonymity policy | No complete implementation/acceptance PR established in this audit. | New independent vertical slice. Define anonymity thresholds and explicitly disclose when a small team cannot provide meaningful anonymity. Do not depend on Phase Four being deployed; optional links must degrade gracefully. |
| 5-B — Evaluation Activity & Daily Pending Tracker | Assignment tracker, 24-hour grace and following 24-hour visible pending window, server-time expiry | No complete implementation/acceptance PR established. | New independent slice with its own assignment projection/status. Never invent a pending/completed item when the provider record is absent. |
| 5-C — Matches Evaluation | Evaluation tied to real Scrims/Tournament match and actual participants/role snapshots | No complete implementation/acceptance PR established. | New independent slice using Phase Two canonical match contracts. Keep match results separate from development scores; never fabricate role or match evidence. |
| 6 — Unified Development Tasks | One canonical task identity/lifecycle across manual, evaluation, feedback, drill and review sources | No complete Evolution Phase Six acceptance PR established in this audit. Existing Planning/Training task flows remain legacy integration surfaces. | New canonical task vertical slice. Prevent duplicate copies across Planning/Training/Evolution; allow standalone manual tasks if optional source modules are unavailable. |
| 7-A — Weekly Team Review | Member-submitted team review, nine team dimensions, weekly submission/pending state and history | No complete implementation/acceptance PR established. | New independent member-submission workflow. Keep missing submission distinct from a zero rating. |
| 7-B — Coach-led Weekly Review | Coach/IGL review, optional source inputs, coverage, evidence-based recommendations and immutable published versions | No complete implementation/acceptance PR established. | New independent coach workflow. It must still work with manual observations if optional Evaluation/Tasks/Feedback sources are absent. |
| 8 — Player Trends | 7/30-day, season/custom trends, role/rubric comparability, sample size, coverage/confidence | No complete implementation/acceptance PR established. | New independent analytics slice. Do not compare incompatible rubric versions/roles without a defensible compatibility rule; expose insufficient data. |
| 9 — Squad Analytics | Competitive performance analytics separated from player-development analytics | No complete implementation/acceptance PR established. | New independent slice. Competitive kills/placement/points must never be mixed into or silently change development scores. |
| 10 — Realtime, Offline Queue & Data Quality | Durable offline queue, transactional outbox, idempotent replay, realtime, conflict handling and data-quality monitoring | Full Phase Ten is not verified. Adjacent UI/connection work: PR #174 merged 2026-11-26 (restored compact team sync indicator); PR #175 merged 2026-11-26 (separated server reachability from team sync/auth state with REST heartbeat). | Audit the current user-reported “green then red” behavior separately from server reachability. Do not assume #175 fixed team-data synchronization. Trace the exact state transition, heartbeat, auth/team state, local queue and realtime invalidation. A focused hotfix may be shipped independently before full Phase Ten. |
| 11 — UI, Accessibility & Regression Quality | Responsive, accessible UI and regression coverage across modules | Some responsive/browser checks exist in #144 and #151, but no complete cross-app Phase Eleven acceptance is established. | Targeted audit, not a wholesale redesign. Fix verified defects and add missing accessibility/mobile/tablet/desktop regression coverage while preserving existing visual system. |
| 12 — Independent Release & Production Verification | Reusable per-phase feature flag, migration/release gate, rollback, smoke test, observability and release record | Blueprint requirement; no complete reusable toolkit implementation established. | Build as a reusable release process/toolkit, not a final gate that blocks all prior phases. Every phase retains its own release gate. |

## Key PR register

| PR | Current recorded disposition | Why it matters |
|---|---|---|
| [#114](https://github.com/parnav09/Free-fire-Squad-/pull/114) | MERGED 2026-11-20 | Phase Zero legacy fixes |
| [#143](https://github.com/parnav09/Free-fire-Squad-/pull/143) | MERGED 2026-11-21 | Phase One through 1.5-D |
| [#136](https://github.com/parnav09/Free-fire-Squad-/pull/136) | OPEN, not merged | Phase One final closure record with owner-approved exceptions |
| [#144](https://github.com/parnav09/Free-fire-Squad-/pull/144) | MERGED 2026-11-21 | Consolidated Phase 2.1–2.12 |
| [#131](https://github.com/parnav09/Free-fire-Squad-/pull/131) | OPEN draft, not merged | Earlier consolidated Phase Three implementation branch |
| [#132](https://github.com/parnav09/Free-fire-Squad-/pull/132) | OPEN draft, not merged | Recursive RLS policy fix for rubric activation; confirm inclusion in #149 |
| [#149](https://github.com/parnav09/Free-fire-Squad-/pull/149) | OPEN, non-mergeable at last check | Phase Three 3.1–3.15 release candidate; blocked by missing protected `SUPABASE_DB_URL` |
| [#151](https://github.com/parnav09/Free-fire-Squad-/pull/151) | OPEN draft, not merged | Phase 4.1 session-first selector only |
| [#176](https://github.com/parnav09/Free-fire-Squad-/pull/176) | OPEN, not merged | Independent-delivery blueprint |
| [#177](https://github.com/parnav09/Free-fire-Squad-/pull/177) | OPEN, mergeability/checks must be refreshed | Persistent phase status, ChatGPT handoff, AGENTS instructions and README entry point |
| [#174](https://github.com/parnav09/Free-fire-Squad-/pull/174) | MERGED 2026-11-26 | Compact team sync indicator restoration |
| [#175](https://github.com/parnav09/Free-fire-Squad-/pull/175) | MERGED 2026-11-26 | Server reachability indicator separation/heartbeat |

## Independent delivery contract

Every new phase must be a complete vertical slice that can be independently built, tested, merged, deployed and activated. A phase may consume existing stable contracts through adapters, but must not require another *new* Evolution phase to be deployed first.

Required for every phase:
- scoped UI + server/data behavior + additive migrations where needed;
- tests on the exact PR head, including relevant team isolation/authorization/privacy;
- feature flag or safe activation path;
- migration/replay and rollback instructions;
- mobile/tablet/desktop acceptance where UI is involved;
- observable success/failure states and production smoke checks;
- optional cross-phase integrations degrade gracefully;
- no duplicate identity systems, phantom records, fabricated context, or hidden destructive data rewrites.

## Status vocabulary

Use these labels precisely:
- **PLANNED** — scope documented, no implementation claimed.
- **IN PROGRESS** — active code/PR work.
- **IMPLEMENTED** — code exists; verification may still be incomplete.
- **VERIFIED** — specified tests/acceptance passed on an exact commit; list the evidence.
- **MERGED** — GitHub confirms merge into `main`.
- **DEPLOYED** — deployment provider confirms production deployment of the relevant commit.
- **RELEASED** — production smoke tests and required feature activation confirm the capability is usable.

Never collapse these into a single “complete” label.

## Update protocol

Whenever Evolution work changes:
1. Refresh the relevant PR(s) from GitHub; record state, draft, base/head, exact SHA, checks, merge SHA/date.
2. Inspect `main` to confirm what is actually present.
3. Verify Supabase migration ledger/schema and Vercel production deployment separately when the task requires them.
4. Update this register and the handoff file in the same PR/branch.
5. Record unresolved blockers and a single precise next action.


## Live refresh — 2026-12-01 (verified from GitHub)

- Current `main` head: `bc7cb674fbcdc30e3c2934e8e6e030f31e21120d`. Its combined commit status currently reports Vercel success.
- Phase Three PR #149 branch `release/evolution-phase-three-only` head: `cbc0f7534aea489428433fe73c746154160b1b3d`; comparison with main: 24 commits ahead, 0 behind. Exact-head GitHub Actions run #1845: application/typecheck, all listed Phase 2/3 verification steps, disposable PostgreSQL tests, responsive browser acceptance and production build PASS. The separate production-baseline replay job FAILS at the URL validation step because the configured host has no IPv4 resolution. The production schema snapshot, restore and pending-migration replay were SKIPPED; no production baseline or replay result exists for this run. Vercel preview deployment for #149 was reported READY on 2026-11-30.
- The database secret is not missing. Owner action: replace it privately with the Supabase Supavisor Session pooler connection URI on port 5432 (not transaction pooler 6543). Never paste the URI/password into chat.
- The #132 RLS fix targets an older migration path that is absent from the #149 branch. The #149 Phase 3.5 migration uses the newer versioned-rubric schema and private trigger guards; its disposable PostgreSQL verification step passed in run #1845. Do not claim the old #132 PR was merged or directly included; treat its old-schema fix as superseded only after a code/schema review confirms no legacy path remains.
- Phase 4.1 PR #151 head remains `430af5b001bcdffd30fa2056e32cd8c5dd4c9eb1`; comparison with current main: 10 commits ahead, 44 behind, diverged. Do not merge this branch directly. Preserve its 4.1 implementation as source material and rebuild/rebase the complete Phase Four vertical slice from a clean current-main branch after the Phase Three baseline gate is resolved.
- Handoff PR #177 head: `0bab7216c172293583ddada95809ee8a6f07beaa2`; 6 commits ahead, 0 behind. Its Vercel preview status is success and its GitHub Actions run #1817 completed successfully.
- Blueprint PR #176 head: `01fe6096887b5d8b5ded38f9f037d5c17c0f3a21`; 1 commit ahead, 0 behind. Its GitHub Actions run #1814 completed successfully and its Vercel preview status is success.
- No production merge/deployment or Supabase production migration is confirmed by this refresh.
