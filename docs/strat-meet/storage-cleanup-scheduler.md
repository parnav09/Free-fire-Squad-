# Strat Meet ended-board cleanup schedule

The cleanup implementation is split deliberately:

- `strat_meet_expire_ended_boards(20)` atomically scrubs the board journal/snapshots after the 24-hour post-meeting grace period and queues only session-owned uploaded images.
- `strat-meet-storage-cleanup` deletes the queued Storage objects in bounded batches with retries.
- The Edge Function is secret-gated (`STRAT_MEET_STORAGE_CLEANUP_SECRET`) and has JWT verification disabled only because it validates its own constant-time scheduler header. Keep the secret private.

## Deployment configuration

1. Deploy the `strat-meet-storage-cleanup` Edge Function and apply the Strat Meet migrations in the normal release process.
2. Configure the Edge Function secret `STRAT_MEET_STORAGE_CLEANUP_SECRET` with a long random value. Supabase supplies `SUPABASE_URL` and the service-role credential to the function runtime.
3. Add these GitHub Actions repository secrets:
   - `SUPABASE_URL`: the Supabase project HTTPS URL.
   - `STRAT_MEET_STORAGE_CLEANUP_SECRET`: the exact same random value configured in the Edge Function.
4. The `.github/workflows/strat-meet-storage-cleanup.yml` workflow invokes the function every 15 minutes and can also be run manually with `workflow_dispatch`. Scheduled runs begin only after the workflow is present on the repository's default branch.
5. Confirm the workflow reports `ok: true` and the response includes `expiry`, `claimed`, `completed`, `retried` and `failed`. Investigate persistent failures before considering cleanup operational.

The workflow and worker are implemented in PR #228, but they are not operational until the Edge Function is deployed, its secret is configured, both repository secrets are added, and the workflow is available on the default branch. Until then, ended boards remain queued for expiry processing and must not be described as automatically purged in production.

The 24-hour grace period starts from `strat_meet_sessions.ended_at`. Background reads and cursor traffic do not extend it. A manual Owner Clear remains immediate and uses the same asset-cleanup outbox.