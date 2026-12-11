# Strat Meet private-asset cleanup schedule

The worker processes only Storage objects already queued by an Owner-confirmed atomic Clear Board transaction.

- `strat_meet_clear_board` deletes the shared board journal and snapshots in one transaction and enqueues exact board-owned uploaded-image paths.
- `strat-meet-storage-cleanup` deletes those queued Storage objects in bounded batches with retries.
- The Edge Function is secret-gated (`STRAT_MEET_STORAGE_CLEANUP_SECRET`) and validates its scheduler header with a constant-time comparison. Keep the secret private.

## Deployment configuration

1. Deploy the `strat-meet-storage-cleanup` Edge Function and apply the existing Clear Board/outbox migration in the normal release process.
2. Configure the Edge Function secret `STRAT_MEET_STORAGE_CLEANUP_SECRET` with a long random value. Supabase supplies `SUPABASE_URL` and the service-role credential to the function runtime.
3. Add these GitHub Actions repository secrets:
   - `SUPABASE_URL`: the Supabase project HTTPS URL.
   - `STRAT_MEET_STORAGE_CLEANUP_SECRET`: the exact same random value configured in the Edge Function.
4. The `.github/workflows/strat-meet-storage-cleanup.yml` workflow invokes the worker every 15 minutes and can also be run manually with `workflow_dispatch`. Scheduled runs begin only after the workflow is present on the repository's default branch.
5. Confirm the workflow reports `ok: true` and numeric `claimed`, `completed`, `retried` and `failed` values. Investigate persistent failures before considering cleanup operational.

The workflow and worker are implemented in PR #228, but they are not operational until the Edge Function is deployed, its secret is configured, both repository secrets are added, and the workflow is available on the default branch. This scheduler does **not** expire ended meetings or introduce a board-retention window. Automatic ended-board expiry is intentionally not enabled pending the Owner's explicit retention-policy approval. Manual Owner Clear remains immediate; only its exact queued private assets are processed by this worker.

The worker never wipes the bucket, map assets, character/pet reference data, or personal drafts.
