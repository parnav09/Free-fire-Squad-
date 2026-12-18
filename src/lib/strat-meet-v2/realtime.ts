import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export type StratMeetV2Operation = {
  session_id: string;
  operation_sequence: number;
  op_id: string;
  actor_id: string;
  client_id: string;
  client_sequence: number;
  operation_type: "create" | "update" | "move" | "resize" | "rotate" | "delete" | "restore" | "reorder" | "group" | "ungroup" | "lock" | "unlock";
  object_id: string;
  object_revision: number;
  payload: Record<string, unknown>;
  accepted_at: string;
};

export type StratMeetV2Ack = {
  accepted: true;
  duplicate: boolean;
  operation_sequence: number;
  object_revision: number;
  op_id: string;
  accepted_at?: string;
};

export type StratMeetV2LeaseResult =
  | { claimed: true; held_by: string; expires_at: string }
  | { claimed: false; held_by?: string; expires_at?: string; released?: boolean };

export type StratMeetV2SyncStatus = "syncing" | "synced" | "retrying" | "failed";

export type StratMeetV2OperationInput = {
  sessionId: string;
  opId: string;
  clientId: string;
  clientSequence: number;
  operationType: StratMeetV2Operation["operation_type"];
  objectId: string;
  payload: Record<string, unknown>;
};

/**
 * Start or return the active meeting for this team/map. The database enforces
 * one active meeting per map and team and checks active team membership.
 */
export async function startStratMeetV2(
  client: SupabaseClient,
  teamId: string,
  mapId: string,
) {
  const { data, error } = await client.rpc("strat_meet_start_v2", {
    p_team_id: teamId,
    p_map_id: mapId,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("meeting_start_empty_response");
  return data;
}

export async function endStratMeetV2(client: SupabaseClient, sessionId: string) {
  const { data, error } = await client.rpc("strat_meet_end_v2", {
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("meeting_end_empty_response");
  return data;
}

/**
 * The UI must obtain the member's explicit live-sync confirmation before
 * calling this method. Each route point/shape edit is appended independently.
 */
export async function setStratMeetV2LiveSyncConsent(
  client: SupabaseClient,
  sessionId: string,
  confirmed: boolean,
): Promise<void> {
  const { data, error } = await client.rpc("strat_meet_set_live_sync_consent_v2", {
    p_session_id: sessionId,
    p_confirmed: confirmed,
  });
  if (error) throw new Error(error.message);
  if (!data || data.confirmed !== confirmed) {
    throw new Error("live_sync_consent_response_invalid");
  }
}

export async function appendStratMeetV2Operation(
  client: SupabaseClient,
  input: StratMeetV2OperationInput,
  liveSyncConfirmed: boolean,
): Promise<StratMeetV2Ack> {
  if (!liveSyncConfirmed) throw new Error("live_sync_consent_required");
  const { data, error } = await client.rpc("strat_meet_append_operation_v2", {
    p_session_id: input.sessionId,
    p_op_id: input.opId,
    p_client_id: input.clientId,
    p_client_sequence: input.clientSequence,
    p_operation_type: input.operationType,
    p_object_id: input.objectId,
    p_payload: input.payload,
  });
  if (error) throw new Error(error.message);
  if (!data || data.accepted !== true || data.op_id !== input.opId) {
    throw new Error("operation_ack_invalid");
  }
  return data as StratMeetV2Ack;
}

/**
 * Claim/renew an object-scoped edit lease. A false result identifies the
 * teammate currently editing that object; unrelated objects remain editable.
 */
export async function claimStratMeetV2Object(
  client: SupabaseClient,
  sessionId: string,
  objectId: string,
): Promise<StratMeetV2LeaseResult> {
  const { data, error } = await client.rpc("strat_meet_claim_object_v2", {
    p_session_id: sessionId,
    p_object_id: objectId,
    p_release: false,
  });
  if (error) throw new Error(error.message);
  if (!data || typeof data.claimed !== "boolean") {
    throw new Error("object_lease_response_invalid");
  }
  return data as StratMeetV2LeaseResult;
}

export async function releaseStratMeetV2Object(
  client: SupabaseClient,
  sessionId: string,
  objectId: string,
): Promise<void> {
  const { error } = await client.rpc("strat_meet_claim_object_v2", {
    p_session_id: sessionId,
    p_object_id: objectId,
    p_release: true,
  });
  if (error) throw new Error(error.message);
}

/**
 * Subscribe to committed operation rows. The caller should apply only
 * operation_sequence values newer than its last applied sequence and ignore
 * its own op_id if it already applied that optimistic edit locally.
 */
export function subscribeToStratMeetV2(
  client: SupabaseClient,
  sessionId: string,
  handlers: {
    onOperation: (operation: StratMeetV2Operation) => void;
    onLeaseChange?: (lease: Record<string, unknown>) => void;
    onSessionChange?: (session: Record<string, unknown>) => void;
    onStatus?: (status: string) => void;
  },
): RealtimeChannel {
  const channel = client
    .channel(`strat-meet-v2:${sessionId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "strat_meet_operations_v2",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => handlers.onOperation(payload.new as StratMeetV2Operation),
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "strat_meet_object_leases_v2",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => handlers.onLeaseChange?.(payload.new as Record<string, unknown>),
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "strat_meet_sessions_v2",
        filter: `id=eq.${sessionId}`,
      },
      (payload) => handlers.onSessionChange?.(payload.new as Record<string, unknown>),
    )
    .subscribe((status) => handlers.onStatus?.(status));

  return channel;
}
