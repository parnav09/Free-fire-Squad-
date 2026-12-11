# Strat Meet ended-board cleanup schedule

The cleanup implementation is split deliberately:

- `strat_meet_expire_ended_boards(20)` atomically scrubs the board journal/snapshots after the 24-hour post-meeting grace period and queues only session-owned uploaded images.
- `strat-meet-storage-cleanup` deletes the queued Storage objects in bounded batches with retries.
- The Edge Function is secret-gated (`STRAT_MEET_STORAGE_CLEANUP_SECRET`) and has JWT verification disabled only because it validates its own constant-time scheduler header. Keep the secret private.

## Deployment configuration

1. Deploy the `strat-meet-storage-cleanup` Edge Function and apply the Strat Meet migrations in the normal release process.
2. Configure the Edge Function secret `STRAT_MEET_STORAGE_CLEANUP_SECRET` with a long random value. Supabase supplies `SUPABASE_URL` and the service-role credential to the function runtime.
3. Add a scheduled `POST` invocation of `/functions/v1/strat-meet-storage-cleanup` every 15 minutes, with header `x-strat-meet-cleanup-secret` set to that secret and an empty JSON body.
4. Confirm the scheduler receives HTTP 200 and the response reports `expiry.expired_sessions`, `completed`, `retried` and `failed` counts. Investigate persistent failures before considering cleanup operational.

The database migration does not create a cron job automatically because the project-specific scheduler URL and secret must be provisioned by the deployment owner. Until the scheduled invocation is configured, ended boards remain queued for expiry processing and must not be described as automatically purged in production.

The 24-hour grace period starts from `strat_meet_sessions.ended_at`. Background reads and cursor traffic do not extend it. A manual Owner Clear remains immediate and uses the same asset-cleanup outbox.