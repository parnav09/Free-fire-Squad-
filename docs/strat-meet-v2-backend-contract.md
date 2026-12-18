# Strat Meet v2 backend and client contract

This additive collaboration slice follows the v1 retirement and keeps the v2 meeting model independent from the legacy controller/presenter permissions.

## Authority
- Any authenticated user with an active `team_members` row can start or end a meeting.
- Every active team member can append board operations.
- Owner, IGL, controller and presenter roles do not grant extra Strat Meet v2 edit authority.
- Direct table writes are denied; public RPCs are invoker wrappers around private, membership-checked functions.

## Live sync contract
- Each pointer/shape/route-point edit is a durable operation with a client-generated operation ID.
- The server assigns a monotonic per-meeting sequence and returns an acknowledgement.
- Clients render optimistic local changes immediately, then show `Syncing` until the acknowledgement arrives; accepted operations stream to peers through Supabase Realtime Postgres Changes.
- The map does not reload or remount for an operation.
- Object leases are presence/conflict hints only; unrelated objects remain editable.
- This is not a promise of fixed end-to-end network latency. Local response is immediate; remote delivery depends on device, network and Realtime latency.

## Mobile cursor and settings drawer
- On coarse-pointer devices, selecting a placement/drawing tool and tapping the map opens the touchpad and places its virtual cursor at that map position without committing an accidental first object.
- The touchpad uses relative movement to move a normalized map-space cursor. `Place / Select` dispatches the same board pointer interaction at the virtual cursor location.
- A compact manual Touchpad toggle opens/closes the controller. Hiding the controller restores the tool settings drawer.
- The tool-settings drawer slides out of the map workspace and remains manually accessible from its edge tab; settings state is retained while collapsed.
- Desktop mouse, keyboard and existing touch/pinch camera gestures remain on their existing input path.

## Offline outbox and recovery
- Durable pending edits are stored in IndexedDB, keyed by meeting and operation ID. Queue writes are acknowledged only after the IndexedDB transaction commits.
- Both ordinary annotation changes and route-point draft updates/removals use the same outbox.
- Reconnect replay is ordered, sequential and idempotent. Successful acknowledgements remove their queue rows; retryable network failures retain them.
- The server remains authoritative for membership, active meeting state and explicit live-sync consent. A permission/consent failure pauses replay and retains the pending operations rather than bypassing authorization.
- Realtime resubscription triggers sequence recovery so missed events during a disconnect are fetched before normal live delivery continues.
- Meeting history is reconstructed through sequence-cursor pagination in bounded 500-row pages against a captured board-sequence watermark, preventing a busy live meeting from making the initial recovery loop chase an ever-moving tail. No fixed 1,000-operation ceiling truncates long meetings.

## Client confirmation
Before enabling continuous per-operation sync the UI shows a one-time consent confirmation explaining that each edit (including each route point) is sent to teammates as it is made. Until confirmed, the member remains in Solo Edit and queued replay is paused.

## Verification boundary
The code now includes the mobile touchpad/drawer, durable outbox, reconnect replay, sequence-gap recovery and paginated history hydration. Typecheck/build/CI and physical-device plus multi-user end-to-end QA remain required before production approval. No production deployment is implied by this implementation.
