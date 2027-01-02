# Production membership schema inspection — Strat Room

## Scope and safety
- Project inspected read-only: FF Squad, project ref `xaixnqvyoswcvvkydrmh`, region `ap-southeast-1`.
- Queries used catalog metadata and function definitions only: information_schema columns/constraints, pg_policies, pg_proc, pg_indexes and pg_constraint.
- No production data was read, updated, or deleted. No migration, policy, publication or project setting was changed.

## Actual membership schema
- `public.teams`: `id uuid NOT NULL PK`, `owner_id uuid NOT NULL REFERENCES auth.users(id)`, plus team metadata.
- `public.team_members`: `id uuid NOT NULL PK`, `team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE`, `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, `membership_role text NOT NULL DEFAULT 'player'`, `status text NOT NULL DEFAULT 'pending'`, `joined_at timestamptz NOT NULL DEFAULT now()`, plus player_number, assigned_role, display_name, character_loadout.
- Unique constraint: `(team_id,user_id)`. Status check permits `pending` and `active`; membership role permits `owner`, `coach`, `player`.
- Indexes include `idx_team_members_user(user_id)`, unique `(team_id,user_id)`, and roster indexes.

## Existing membership helpers — reuse exactly
`public.is_team_member(t uuid)` is STABLE SECURITY DEFINER, search_path public, and returns:
```sql
select exists (
  select 1 from public.team_members
  where team_id = t
    and user_id = auth.uid()
    and status = 'active'
)
```
`public.is_team_owner(t uuid)` additionally requires `membership_role = 'owner'`.
Existing RLS uses `is_team_member(id)` for `teams_select`; `team_members` select uses self OR `is_team_member(team_id)`. Other modules also use `is_team_member`; owner-only operations use `is_team_owner` or explicit active owner/coach membership checks.

## Existing realtime authorization state
Read-only query of `pg_policies` for `realtime.messages` returned no rows. Therefore the inspected production catalog currently has no custom policy there. This is not a request to change the production setting "Allow public access"; that setting was not inspected or modified. Private channels must be used by the client and the project setting must be checked separately at the final authorized release gate.

## Exact intended Strat Room authorization predicates
- All room-table membership checks call the existing `public.is_team_member(team_id)`; no new membership helper/table.
- Room creation: `owner_user_id = auth.uid() AND public.is_team_member(team_id) AND status='active' AND ended_at IS NULL`.
- Room reads: `public.is_team_member(team_id)`.
- Board object reads and writes: parent room exists, `status='active'`, and `public.is_team_member(parent.team_id)`. Writes only through validated RPC.
- Realtime SELECT and INSERT: `extension IN ('broadcast','presence') AND EXISTS (SELECT 1 FROM public.strat_room_rooms r WHERE realtime.topic() = 'strat-room:' || r.id::text AND r.status='active' AND public.is_team_member(r.team_id))`.
- No heartbeat, last_seen, TTL, or time-based membership predicate.

## Migration file
The proposed additive migration is `supabase/migrations/20270102090000_strat_room_authorization.sql`. It is a repository file only. It has not been applied to production. It must pass disposable PostgreSQL execution tests before it can be considered release-ready.
