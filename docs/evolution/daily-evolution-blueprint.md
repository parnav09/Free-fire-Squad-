# Squad OS — Daily Evolution Blueprint

**Repository:** `parnav09/Free-fire-Squad-`  
**Document status:** Product and implementation blueprint; not evidence of implementation  
**Scope:** Daily Evolution peer evaluation, private aggregation, My Evolution, coaching, trends, and release verification  
**Team capacity:** 5-player standard squad; configurable upgrade capacity up to 10 active players  
**Primary design target:** 5-player squad, with all data contracts and workflows supporting 4–10 active players  
**Last updated:** 2 December 2026

> This is the dedicated blueprint for the Daily Evolution workstream. It supplements the broader Evolution Version 2 master blueprint; it does not replace or silently rewrite that wider product roadmap. If an existing implementation or master document conflicts with this specification, inspect both and record the reconciliation before changing code or data.

## 1. Product goal

Build a private, fair, daily peer-evaluation loop that turns teammate observations into useful personal development reports. Every active teammate evaluates every other active teammate, never themselves. Recipients see only eligible anonymous aggregates, their own coaching, trends, and history.

This is a product specification only. Saving this document does not implement code, alter Supabase, run migrations, merge branches, or deploy.

## 2. Team size and evaluation capacity

- Standard squad experience is designed around **5 active players**.
- A team may be upgraded to a maximum of **10 active players**. The roster and evaluation model must support this limit from the database/API layer upward.
- Do not hard-code four peer reviewers, four ratings, or a five-row roster. Calculate eligible targets and expected peer submissions from the current active roster.
- Each active evaluator rates every other active teammate: for roster size N, each evaluator has N−1 targets and each target can receive N−1 peer submissions.
- Five-player example: each player rates 4 teammates and can receive 4 peer submissions.
- Ten-player example: each player rates 9 teammates and can receive 9 peer submissions.
- Keep the common five-player workflow compact and easy to use; the ten-player capacity must still work without truncation, missing assignments, or fixed-size assumptions.
- Team-size changes must use the active roster snapshot applicable to that evaluation day. Define and test how joins, leaves, suspensions, and roster changes affect eligibility; never silently rewrite a submitted historical evaluation cohort.

## 3. Evaluation rules

### 3.1 Evaluator and target rules

- Every active team member may evaluate every other active team member.
- Self-rating is forbidden in both UI and backend/database enforcement.
- Each evaluator-target-team-day combination has one submission maximum.
- Every evaluator owns an independent submission. No shared draft and no evaluator overwriting another evaluator's submission.
- An evaluator may edit only their own submission during the daily evaluation window.
- Evaluators cannot view other evaluators' individual submissions.
- Evaluation date is the team's local current date, supplied read-only in the UI and enforced server-side. No backdating or client-selected date.
- Store evaluator identity internally only as needed for authorization, edit ownership, audit, and duplicate prevention. Never expose it through recipient-facing report APIs/RPCs.

### 3.2 Rating form

- Preserve the eight canonical Core Performance Dimensions and their existing canonical identifiers:
  - `communication`
  - `coordination_trade_support`
  - `decision_making`
  - `positioning`
  - `map_awareness_rotation`
  - `role_execution`
  - `adaptability_response`
  - `team_discipline_review`
- Each dimension uses a 0–10 rating.
- Include optional evidence/observation for the rating.
- Include optional free-text field named **Teammate Feedback**.
- IGL-specific criteria remain a separate, explicitly scoped rubric section; do not silently fold IGL criteria into the eight core dimensions or the /80 score.
- Preserve role guidance and rubric anchors. Any changes to rubric definitions must be versioned.

## 4. Privacy, eligibility, and anonymous aggregation

- Recipients never see individual ratings or individual dimension values.
- Recipients see only aggregated dimension averages once the report is eligible.
- Do not reveal evaluator names, player slots (P1/P2 etc.), labels, submission order, timestamps, response-level distributions, or any mapping between feedback and evaluator.
- No individual rating distribution or breakdown if it could enable identity inference.
- A report requires at least **3 valid peer submissions** for that recipient/day. Fewer than 3 means a waiting/no-data state, not a partial report.
- In a five-player team, a fully evaluated recipient normally has 4 eligible peer submissions. In a ten-player team, up to 9. The threshold remains three; it is not fixed to four.
- Owner, Coach, and Member roles must not access individual evaluator identities or raw peer submissions through normal app screens, APIs, or RPCs.
- Feedback must be pooled or summarized. Suppress unique, identifying, or context-revealing comments. Never display author, slot, submission time, or an author-to-comment mapping.
- Be truthful in product documentation: privileged Supabase project/database administrators may technically access stored records. Do not promise that database administrators cannot access data.
- Enforce privacy at the data/API/RPC boundary, not only by hiding UI elements.

## 5. Scoring rules

- Calculate the team peer average independently for each of the eight dimensions.
- **Overall Performance Score = sum of the eight dimension averages, out of 80.**
- Example: if the eight dimension averages sum to 65.6, display **65.6/80**.
- Do not convert this score to /10 or confuse it with a role-weighted score.
- If role-weighted scoring is retained, show and define it separately; do not mix it into the simple /80 score.
- IGL criteria remain separate unless a future approved rubric explicitly defines a combined score.
- Missing ratings/days are not zero. Do not create scores for ineligible or missing data.
- Preserve decimal precision. If coaching content needs a discrete rating anchor, choose the nearest integer anchor while displaying the actual decimal.
- User-facing screens should show useful values and dimension names only. Do not add technical explanations such as “8 dimensions,” “80 maximum score,” calculation formulas, response counts, database terms, or aggregation mechanics.

## 6. My Evolution — recipient dashboard

Create a separate navigation page named **My Evolution**, distinct from the evaluator's Daily Evaluation form.

### 6.1 Main page

- Show today's performance/status.
- Show today's overall /80 score and eight dimension averages only when the report passes the eligibility threshold.
- Before eligibility, show a clear no-data/waiting state; never show a fake zero.
- Today must not appear as a history entry until an eligible report exists.
- Once eligible, today's score appears on the main page and the date is added to Daily Performance History.
- Include visual dimension indicators, Automatic Coaching overview, and Performance Trend overview.
- Put Daily Performance History below the overview, available by scrolling.

### 6.2 Historical daily detail

Tapping a past date opens a separate detail page containing:
- That date's overall /80 score and eight dimension averages.
- Detailed dimension explanations.
- Automatic Recommendations generated for that date.
- Anonymous pooled Teammate Feedback.
- Role and IGL snapshot applicable to that date.
- Comparison with the previous valid report, when comparable.
- Rubric version snapshot used for that report.

Historical reports are immutable snapshots. Later ratings, role changes, rubric edits, recommendations, or trend calculations must not overwrite an earlier report.

### 6.3 Read-only boundary

My Evolution is entirely read-only for Owner, Coach, and Member. No role can edit/delete ratings, scores, recommendations, history, or snapshots from this area. Enforce this at UI and database/API/RPC level. This does not remove an evaluator's ability to edit their own submission within the permitted daily evaluation window in the separate evaluation workflow.

## 7. Automatic Coaching Engine

- Build a curated rubric-linked recommendation library for **8 dimensions × 11 rating anchors (0–10) = 88 entries**.
- Every entry includes:
  1. What needs improvement (or what to maintain at 10).
  2. Why it matters.
  3. A practical next-match action.
  4. A practice drill.
- Score 10 must contain maintenance/consistency guidance, not an empty result.
- Recommendations may consider dimension, exact score, confirmed player role, IGL assignment, historical trend, and previous focus.
- Use deterministic curated content tied to the rubric; do not return arbitrary generic AI advice.
- Preserve exact decimal display. Use nearest integer anchor only to select the curated entry.
- Keep **AUTO COACHING** separate from **TEAM FEEDBACK**. Coaching is rubric-linked guidance; Team Feedback is anonymous pooled human feedback.
- Historical recommendations must be snapshotted with the report and remain stable.

## 8. Performance Trend and personal improvement goals

- Provide 7-day and 30-day views.
- Show overall /80 trend and trends for all eight dimensions.
- Compare only valid previous reports.
- Identify strongest dimension, most improved, repeated weakness, stable area, and current focus area when the data supports those conclusions.
- Distinguish sustained improvement from a one-day fluctuation; do not overstate a trend.
- Missing days are gaps, never zero values.
- If there is insufficient comparable history, show **Insufficient History** rather than fabricating a trend.
- Compare only compatible rubric, role, and weighting configurations, or apply a documented correct normalization.
- Charts must remain readable and responsive on mobile, tablet, desktop, and PWA.
- Personal goals may include current focus, improvement target, recommended drill, previous goal, and progress.
- My Evolution displays goals read-only unless a separate, explicitly approved goal-editing workflow is specified.

## 9. UI/UX requirements

- Premium dark visual language consistent with Squad OS background `#05060b`.
- Use restrained muted teal, soft sage, muted amber, and limited soft red. Avoid harsh neon, excessive gradients, and clutter.
- Clear typography, balanced spacing, subtle score bars, and readable charts.
- Responsive on laptop, tablet, Android/mobile, and installed PWA.
- No horizontal overflow; controls must be touch-friendly.
- Preserve existing app styling and unrelated screens/data. Do not make broad UI changes outside Daily Evolution scope.
- Keep internal implementation details out of user-facing UI.

## 10. Work packages — independent scope, mergeable delivery

These are distinct work packages, not a forced linear dependency chain. Shared contracts (IDs, eligibility rules, report shape, rubric version) must be documented so work can be integrated safely. Each package should be scoped to a focused implementation session (roughly 23 minutes where practical); do not sacrifice correctness or split a tightly coupled change merely to meet a timer.

### Part 1 — Independent Peer Evaluation & Access Rules
- Dynamic evaluator → target assignments for 4–10 active players.
- Self-rating prevention, independent submissions, ownership, duplicate prevention, edit window.
- Team-local today enforcement and roster eligibility snapshot.
- Evaluator privacy and recipient access boundary.

### Part 2 — Daily Rating Form & Submission Experience
- Five-player-first UX that also handles up to ten players.
- Eight dimensions, 0–10 anchors, optional evidence and Teammate Feedback.
- Read-only date, validation, save/edit/submit states, responsive behavior.
- Clear separation of core dimensions and any IGL-only criteria.

### Part 3 — Anonymous Aggregation & Score Calculation
- Minimum-three eligibility threshold.
- Anonymous dimension averages and overall /80 calculation.
- No raw ratings, evaluator identity, distributions, or identifying metadata in recipient responses.
- Separate treatment for any approved role-weighted or IGL score.

### Part 4 — Rubric, Role & Historical Snapshot Integration
- Canonical dimension definitions and rating anchors.
- Confirmed player-role and IGL context.
- Versioned rubric/role/weight configuration.
- Immutable per-day report snapshots and compatibility rules.
- Inspect existing active/draft role-weight configuration before changing it; never blindly overwrite production configuration.

### Part 5 — Anonymous Teammate Feedback
- Optional Teammate Feedback capture.
- Safe pooling/summarization, identifying-content suppression, and separation from Automatic Coaching.
- No author identity, slot, timestamp, or response mapping in recipient views.

### Part 6 — My Evolution Dashboard & Daily Detail Pages
- Separate read-only My Evolution navigation.
- Eligible today overview, eight dimensions, coaching/trend overview, and history.
- Separate historical detail pages with snapshots, anonymous feedback, role/IGL context, and previous-report comparison.
- Empty states and role-independent read-only enforcement.

### Part 7 — Automatic Coaching Engine
- 88 curated dimension/score recommendation entries.
- Four required fields per entry, including score-10 maintenance guidance.
- Role/IGL/trend/focus-aware deterministic selection.
- Snapshot recommendations for historical reports.

### Part 8 — Performance Trends & Improvement Goals
- 7-day and 30-day overall/dimension trends.
- Valid comparison logic, gaps, insufficient-history states, and sustained-change analysis.
- Strongest/improved/repeated/stable/focus insights.
- Read-only personal goals and progress display.

### Part 9 — Integration, Verification & Release Readiness
- End-to-end tests across 4-, 5-, and 10-player teams; 5-player remains the primary UX baseline.
- Verify every evaluator-target pair, dynamic expected counts, duplicate/edit rules, roster changes, self-rating rejection, and team-local date enforcement.
- Verify threshold behavior (0–2 hidden; 3+ eligible), aggregation, /80 calculation, missing-data handling, and decimal precision.
- Privacy tests for Owner, Coach, and Member across UI, API, and RPC paths.
- Verify feedback sanitization, immutable history, recommendation snapshots, and trend compatibility.
- Test mobile/tablet/desktop/PWA, no horizontal overflow, and preservation of unrelated app data/features.
- Record actual CI/build/test evidence and remaining limitations. Prepare mergeable changes; merge and production deploy only with explicit approval.


### Part 10 — Daily Evaluation Reminders & Completion Tracking

**Purpose:** Help every evaluator finish their daily N−1 teammate evaluations while making completion status accountable without exposing rating content.

#### 10.1 Reminder settings and ownership
- Add a team-level **Daily Evaluation Reminders** setting, editable only by the actual Team Owner/team creator (respect current ownership-transfer rules).
- Default schedule: **12:00 PM IST, 3:00 PM IST, and 9:00 PM IST**; all three reminder slots enabled by default.
- Show the timezone explicitly as **Indian Standard Time (IST)** in settings, previews, and reminder UI. Persist the timezone as `Asia/Kolkata`.
- Owner can enable/disable each slot and configure the reminder times. Validate and save settings server-side.
- Non-owners may view reminder status but cannot change the schedule.

#### 10.2 Single reminder completion policy — all assigned ratings required
- **Only Option B is supported. There is no Option A and no configurable early-stop policy.**
- Send reminders until that evaluator has submitted every required rating for all other eligible active teammates on that evaluation day.
- Submitting one, two, or any partial number of ratings does **not** stop reminders. At each enabled reminder time, send the reminder if even one required teammate rating remains incomplete.
- Cancel all remaining reminders for that evaluator immediately only after all N−1 required teammate ratings are successfully submitted.
- Examples:
  - 5 active players: each evaluator must submit 4/4 ratings before reminders stop.
  - 10 active players: each evaluator must submit 9/9 ratings before reminders stop.
- Reminder eligibility is calculated per evaluator and per evaluation day from that day's active-roster snapshot. Never assume a fixed four targets.
- The completion rule is fixed to this all-assigned-ratings policy; do not add an Owner setting that changes it to stop after the first or a partial submission.

#### 10.3 Sequential reminder execution
- At each enabled configured time, send a reminder only if the selected policy says the evaluator is still pending.
- A completed evaluator receives no later reminders that day.
- If still pending after the final enabled reminder, mark the evaluator **Not Completed Today**; do not send stale reminders on the next day.
- Use server-side scheduling, idempotent delivery keys/logs, and authoritative completion checks. Avoid duplicate sends caused by retries, overlapping jobs, or repeated CI/deploy runs.
- Use push notifications when permission and platform support are available; provide an in-app reminder/status fallback when push is unavailable or denied. Do not claim push delivery is guaranteed.
- Keep notification copy short with a clear **Rate Teammates** action.

#### 10.4 Daily date and one-time target selection
- Evaluation is allowed only for the current evaluation day; users cannot rate tomorrow in advance or backdate a rating.
- Use `Asia/Kolkata` as the authoritative evaluation-day timezone so the daily evaluation window and IST reminder schedule stay aligned.
- A target disappears from that evaluator's remaining-target selection immediately after a successful submission and returns on the next evaluation day if still eligible.
- Enforce one evaluator → one target → one team → one day submission at the database/API boundary with a unique constraint or equivalent race-safe enforcement. UI filtering alone is insufficient.
- Reject duplicate submissions server-side, including concurrent requests, retries, and altered client payloads. Preserve legitimate edits only where the approved daily edit-window rules allow them; editing must not create a second submission.
- Generate expected evaluator-target assignments from the day's active roster snapshot. Handle joins/leaves without changing historical cohorts.

#### 10.5 Daily Evaluation Activity board and privacy
- Add a team-visible **Daily Evaluation Activity** view for Owner, Coach, and Members.
- Show completion status only: evaluator's progress (for example, 2/4), **Not Started Today**, **In Progress**, **Completed Today**, or **Not Completed Today**.
- Show pending evaluator → target pairs so the team can see who still needs to evaluate whom, as requested.
- Do not expose scores, dimension ratings, evidence, feedback, submission contents, or any mapping from a submitted rating to its score/content. Do not show rating timestamps or submission order.
- Make the privacy trade-off explicit: showing who has/has not evaluated whom reveals participation relationships even though the rating content stays private. Restrict the board to completion metadata only.
- Do not let this board become a route to raw evaluation rows or evaluator-to-rating content through APIs/RPCs.

#### 10.6 Data, operations, and verification
- Store team reminder preferences separately from rating data; keep scheduler execution/delivery logs separate and free of rating content.
- Ensure schedule changes, disabled slots, policy changes, owner changes, roster changes, and timezone boundaries are handled deterministically.
- Verify the single all-assigned-ratings policy (partial submissions continue reminders; 4/4 and 9/9 completion stop them), all three default IST slots, custom/disabled slots, cancellation after completion, final incomplete status, next-day reset, permission fallback, idempotency, duplicate submission rejection, target-list restoration, and privacy across UI/API/RPC.
- Test 4-, 5-, and 10-player rosters, with 5-player as the primary UX case.


## 11. Mandatory start-of-work protocol for every new chat and every part

1. Read this entire file before planning or editing.
2. Inspect the current GitHub repository, default branch, open PRs, relevant branches, and latest commits. Do not trust old chat status.
3. Inspect the current Daily Evolution components, tests, migrations, and related Evolution documents.
4. Inspect the live Supabase schema, constraints, RLS/policies, functions/RPCs, migration history, and relevant aggregate data read-only before proposing database changes. Never assume the blueprint means a migration is already applied.
5. Inspect current production/Vercel deployment state only when deployment status is relevant.
6. Build a concise **implemented / partial / missing / broken** status matrix against this blueprint, with file/commit/DB/CI evidence.
7. Identify the smallest complete, independently mergeable work package. Preserve existing data and unrelated UI.
8. Implement only the approved scope; run targeted tests and full relevant checks. Report what passed, failed, and was not tested.
9. Do not merge or deploy unless the user explicitly asks.


## 13. Mandatory duplicate-build prevention and safe replacement protocol

Before implementing **any** part or sub-part, first establish what already exists. The blueprint is not permission to rebuild functionality that is already present.

1. Inspect the latest code on the target branch and relevant feature branches/PRs; search components, hooks, services, API routes, database migrations, tables, columns, indexes, constraints, RLS policies, RPC/functions, triggers, scheduled jobs, notification handlers, and tests.
2. Audit the **live Supabase production schema and migration history read-only** as well as checked-in migrations. A migration file existing in GitHub does not prove it ran; a live object existing does not prove it is correct or complete.
3. Produce a per-requirement inventory: **already implemented and correct / implemented but incomplete or broken / absent / duplicate or obsolete**. Attach file paths, migration IDs, live DB evidence, and CI/test evidence where available.
4. Reuse correct existing implementation. Extend or repair it in place where safe; do not create parallel tables, columns, RPCs, components, schedulers, or duplicate migrations merely because the current work package names the feature.
5. If an existing implementation is confirmed duplicate, obsolete, or incorrect and must be replaced, first map all code/database dependencies, data ownership, callers, policies, and production usage. Preserve/back up required data and define a rollback path. Only then remove or retire the obsolete artifact in a controlled migration/change, verify dependents are migrated, and build the replacement. **Never blindly delete working code, production tables, user data, or migrations.** Do not rewrite migration history already applied to production; use a new forward migration when database changes are necessary.
6. Before adding a migration, compare it against the live schema and all prior migrations for duplicate object creation, conflicting definitions, unsafe drops, and non-idempotent operations. Make migrations safe for the actual deployment state; do not hide conflicts with broad `IF NOT EXISTS` clauses if that would mask a schema mismatch.
7. CI must include or run duplicate-object/schema-drift checks and relevant regression tests. Check for duplicate tables/columns/indexes/constraints/policies/RPCs/triggers/jobs, duplicate UI workflows, and repeated notification delivery. A CI failure caused by pre-existing objects must trigger diagnosis and reconciliation—not a second copy of the feature.
8. Report what was reused, repaired, retired, newly created, and deliberately left untouched. If safe replacement cannot be proven, stop and ask before destructive changes.

This protocol applies to all ten work packages and all future Daily Evolution additions. Correct existing functionality and historical user data take priority over a clean-slate rebuild.


## 12. Preservation and truthfulness rules

- Never delete or rewrite legacy `daily_scores` or other existing records as part of this work without a separately approved migration and preservation plan.
- Do not claim a feature is implemented, verified, merged, or deployed without current evidence.
- Do not infer live production schema from checked-in migrations alone.
- Do not claim that the 10-player capacity is implemented merely because this blueprint specifies it; verify roster constraints, UI, APIs, and database constraints.
- Keep changes limited to the approved Daily Evolution work package.
- A documentation commit or PR is not an application implementation, production migration, merge, or deployment.
