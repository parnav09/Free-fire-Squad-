# Strat Meet v2 backend contract

This migration is the first additive backend slice after the v1 retirement.

## Authority
- Any authenticated user with an active `team_members` row can start or end a meeting.
- Every active team member can append board operations.
- Owner, IGL, controller and presenter roles do not grant extra Strat Meet edit authority.
- Direct table writes are denied; the public RPCs are thin invoker wrappers around private, membership-checked functions.

## Live sync contract
- Each pointer/shape/route-point edit is one durable operation with a client-generated operation ID.
- The server assigns a monotonic per-meeting sequence and returns an acknowledgement.
- Clients render optimistic local changes immediately, then show `Syncing` until the acknowledgement arrives; accepted operations stream to peers through Supabase Realtime Postgres Changes.
- The UI must not reload or remount the map for an operation.
- A 15-second object lease is a presence/conflict hint: the same object can show “currently editing”; unrelated objects remain available. Clients renew while actively editing and release on completion/blur.
- This is not a promise of 10–16 ms end-to-end network latency. Local response is immediate; remote delivery depends on device/network/Realtime latency.

## Client confirmation
Before enabling continuous per-operation sync the UI must show a one-time consent/confirmation explaining that each edit (including each route point) is sent to teammates as it is made. Until confirmed, the member may use Solo Edit; no meeting operations are transmitted.

## Remaining integration
This migration supplies the durable journal and equal-member RPCs. UI integration must still implement optimistic operation queue, Realtime subscription/recovery, per-object lease renewal, consent persistence, and visible Syncing/Synced/Retrying states.
