# Strat Meet private-asset cleanup schedule

The worker first expires ended meeting boards after the blueprint's 24-hour export grace period, then processes exact Storage objects queued by automatic expiry or an Owner-confirmed atomic Clear Board transaction.

- `strat_meet_clear_board` deletes the shared board journal and snapshots in one transaction and enqueues exact board-owned uploaded-image paths.
- `strat-meet-storage-cleanup` deletes those queued Storage objects in bounded batches with retries.
- The Edge Function is secret-gated (`STRAT_MEET_STORAGE_CLEANUP_SECRET`) and validates its scheduler header with a constant-time comparison. Keep the secret private.

## Deployment configuration

1. Deploy the `strat-meet-storage-cleanup` Edge Function and apply all pending Strat Meet migrations in order, including the export sequence, retry retention, queue diagnostics, and handoff-cancellation migrations.
2. Configure the Edge Function secret `STRAT_MEET_STORAGE_CLEANUP_SECRET` with a long random value. Supabase supplies `SUPABASE_URL` and the service-role credential to the function runtime.
3. Add these GitHub Actions repository secrets:
   - `SUPABASE_URL`: the Supabase project HTTPS URL.
   - `STRAT_MEET_STORAGE_CLEANUP_SECRET`: the exact same random value configured in the Edge Function.
4. The `.github/workflows/strat-meet-storage-cleanup.yml` workflow invokes the worker every 15 minutes and can also be run manually with `workflow_dispatch`. Scheduled runs begin only after the workflow is present on the repository's default branch.
5. Confirm the workflow reports `ok: true` and numeric `claimed`, `completed`, `retried` and `failed` values. Investigate persistent failures before considering cleanup operational.

The workflow and worker are implemented in PR #228, but they are not operational until the Edge Function is deployed, its secret is configured, both repository secrets are added, and the workflow is available on the default branch. Ended boards remain exportable to the Team Owner during the 24-hour grace window. After expiry, the worker atomically clears board content and queues only exact board-owned uploaded-image paths. Manual Owner Clear remains immediate and uses the same bounded cleanup path.

The worker never wipes the bucket, map assets, character/pet reference data, or personal drafts.


## Image replacement and deletion lifecycle

Replacing or deleting a shared image records the previous private asset path from server-verified collaborative history into the same cleanup outbox. The worker defers deletion while the path is referenced by the current snapshot, checkpoint, uncheckpointed journal, or an applied/undone history entry. This preserves image assets needed by collaborative Undo/Redo. Once the image is no longer present or restorable, the normal bounded retry worker removes only that exact object. A cancelled upload removes its just-created object after any in-flight storage request settles; a failed upload keeps the prepared image available for retry. Crop position, crop zoom, flip, and locked/unlocked image dimensions are persisted as board-object properties and used by PNG export.


New uploads are registered as cleanup candidates with a 24-hour grace period. If placement never becomes a durable board operation, the worker can reclaim the unattached object; accepted board operations and undoable history keep referenced paths protected.


## Export handoff and cleanup metadata retention

A shared-board Owner must export the current generation, complete the browser share/download handoff, and explicitly attest that the PNG has been saved outside the board before Clear Board is enabled. The export handoff is registered against the exact durable board generation and operation sequence number before rendering. Abandoned handoffs can be explicitly cancelled by the Owner and are also pruned after 30 days. The final Owner confirmation and sequence-checked atomic clear run in one database transaction; any intervening durable edit, changed generation, stale export, wrong owner, or failed clear rejects the transition without clearing the board. The attestation is an explicit Owner confirmation, not a claim that the browser can inspect Gallery or Files.

The cleanup worker also prunes bounded metadata batches: completed outbox rows after 30 days and stale export handoffs after 30 days. Exhausted failed outbox rows are retained until an operator explicitly requeues them; they are never silently pruned while the referenced Storage object may still exist. Failed cleanup rows remain available for operational investigation indefinitely until resolved. The worker reports the pruned row counts and aggregate queue health with its normal claimed/completed/retried/failed summary.


## Exhausted cleanup retry recovery

The worker stops an individual object after eight bounded attempts and keeps its failed outbox row for investigation. An operator can explicitly requeue one inspected failed row with the service-role-only RPC:

```sql
select public.strat_meet_requeue_failed_storage_cleanup('<outbox-item-uuid>');
```

This resets that item's bounded eight-attempt retry cycle and preserves a truncated record of the previous failure in `previous_error`. Up to three explicit recovery cycles are allowed; unresolved failed rows are retained indefinitely and are never automatically pruned. It is deliberately not automatic: persistent permission, bucket, or path problems must be diagnosed before retrying. The Edge Function and GitHub workflow cannot be fully activated from a repository commit alone; Supabase deployment and repository secrets remain required operational actions.


## Queue monitoring

Each successful worker response includes a queue snapshot with pending, processing, failed, completed, total, and oldest-pending/failed timestamps. The workflow prints these aggregate values on every scheduled run. Operators can inspect failed item IDs and their exact paths with the service-role-only `strat_meet_list_failed_storage_cleanup(p_limit)` RPC, then explicitly recover one item with `strat_meet_requeue_failed_storage_cleanup(p_id)`. Failed paths are retained until the object is successfully removed; up to three manual eight-attempt recovery cycles are permitted.


## Abandoned active-session expiry

The scheduled expiry RPC also transitions an abandoned session from `active` to `ended` once its server-managed `expires_at` is reached. The Owner's 24-hour export grace is measured from that expiry timestamp. This prevents a session that silently timed out (without an explicit End Meeting action or a later meeting creation) from keeping its board and private image references indefinitely. Session metadata remains available; board snapshots, operation history, access grants, and queued private assets follow the normal expiry/cleanup lifecycle.


## Session tombstone retention

After a board has passed its 24-hour grace period and its content is scrubbed, the minimal ended-session tombstone remains for 90 days so reconnects, authorization checks, and cleanup retries can settle. The scheduled metadata-prune RPC removes that session metadata only after the 90-day window and only when no pending, processing, or failed Storage cleanup item still references the session. Failed cleanup items therefore keep the minimum session reference alive until resolved. Completed outbox records and export-handoff records have their shorter 30-day retention windows.


## Centrally configurable retention settings

The `public.strat_meet_retention_config` singleton is the source of truth for lifecycle windows. Defaults are a 24-hour Owner export grace, 30-day completed-outbox retention, 30-day export-handoff retention, and 90-day expired-session tombstone retention. The export deadline is persisted on the session when it transitions to ended, so reads and cursor activity do not extend it; the Owner banner and RLS/storage policies use that exact server deadline. The scheduled expiry worker uses the same configured deadline.

Authorized operators can adjust the settings centrally in the Supabase SQL editor, within database-enforced bounds:

```sql
update public.strat_meet_retention_config
set ended_board_grace_hours = 24,
    completed_cleanup_retention_days = 30,
    export_handoff_retention_days = 30,
    session_tombstone_retention_days = 90,
    updated_at = now()
where singleton = true;
```

Expired session metadata is pruned only after its configured tombstone window and only when no pending, processing, or failed cleanup item still references the session. Failed cleanup rows remain until successfully resolved.
