# Strat Meet Phase 2 — Live Collaboration Blueprint

## Approved scope

Implement Option A: Full Command Workspace as an additive layer over the completed Strat Meet Phase 1 map workstation.

### Included

- Owner or the currently assigned, active IGL can create a live meeting for one of the seven canonical maps.
- One active meeting per team; a meeting is bound to its map and expires after inactivity.
- One Presenter at a time, enforced by server-side RPCs and a short renewable Presenter lease.
- The Team Owner can take over Presenter control at any time.
- The Owner and assigned IGL can request a Presenter handover; the current Presenter accepts or declines.
- Authenticated active team members can join as viewers.
- Private Supabase Realtime channels carry Presenter-authorized board snapshots and team presence.
- Board snapshots are persisted server-side with monotonic sequence numbers and bounded payload validation.
- Reconnect recovery hydrates the canonical server snapshot and avoids applying stale/out-of-order broadcasts.
- Viewer mode disables all board mutation controls; only the current Presenter can edit during a live meeting.
- A meeting bound to a different map never hydrates or writes into the currently selected map; the user must open the meeting's map first.
- Owner/Presenter meeting controls include ending the meeting; active meetings on another map can be opened from the workstation.

### Authority and security

- teams.owner_id and team_settings.igl_user_id are the authority sources. Role-label text alone never grants Presenter privileges.
- IGL must be an active member of the same team.
- RLS protects session, state and handover reads.
- Direct table writes are not granted to authenticated clients. Mutations are restricted to SECURITY DEFINER RPCs with fixed search paths and explicit grants.
- Realtime read, presence and broadcast policies are separated. Broadcast writes require the current unexpired Presenter lease.
- No service-role key or other secret is used by the browser.

### Explicit exclusions

- No routes, zones, layers, freehand drawing, undo/redo history, archives, or Drone View.
- No changes to Phase 1 original map bytes, map manifest, map layout, zoom/pan, annotation types, or PNG export behavior beyond the additive live controls and viewer lock.
- No production migration application, merge, or deployment as part of branch implementation.

## Acceptance gates

1. TypeScript check passes.
2. Phase 1 source/map asset regression tests pass.
3. Phase 2 static security and workflow tests pass.
4. The real migration applies cleanly to a disposable PostgreSQL service; RPC, RLS, Realtime and handover integration checks pass.
5. Vite production build passes.
6. Browser smoke and responsive Phase 1 regression passes.
7. Supabase migration is reviewed and committed but is not applied to production from this task.
8. GitHub Actions results are green on the implementation branch.
