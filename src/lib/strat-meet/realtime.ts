import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { isValidStratMeetEphemeralChannelEvent } from "./ephemeral.ts";

export type StratMeetSession = {
  id: string;
  team_id: string;
  map_id: string;
  owner_id: string;
  started_by: string;
  assigned_igl_id: string | null;
  current_presenter_id: string;
  status: "active" | "ended";
  presenter_lease_expires_at: string;
  expires_at: string;
  ended_at?: string | null;
  board_expired_at?: string | null;
  board_export_deadline?: string | null;
};

export type StratMeetLiveState = {
  session_id: string;
  snapshot: unknown[];
  sequence_number: number;
  updated_at: string;
  camera?: { zoom: number; x: number; y: number };
  camera_sequence_number?: number;
  focus_state?: StratMeetFocusState;
  focus_sequence_number?: number;
  operation_sequence_number?: number;
  checkpoint_operation_sequence?: number;
  board_generation?: number;
  object_revisions?: Record<string, number>;
  operation_checkpoint_snapshot?: unknown[];
  checkpoint_snapshot_sequence_number?: number;
};
export type StratMeetOperationCursor=Omit<StratMeetLiveState,"snapshot"|"object_revisions"|"operation_checkpoint_snapshot">;

export type StratMeetHandoverRequest = {
  id: string;
  session_id: string;
  requester_id: string;
  target_presenter_id: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "expired";
  created_at: string;
  expires_at?: string;
};

export type StratMeetPresence = {
  user_id: string;
  display_name: string;
  player_number: number | null;
  joined_at: string;
};

export type StratMeetBoardEvent = {
  session_id: string;
  event_id: string;
  actor_id: string;
  sequence_number: number;
  event_type: "snapshot" | "board-cleared";
  snapshot: unknown[];
  sent_at: string;
  camera?: { zoom: number; x: number; y: number };
  camera_sequence_number?: number;
};

export type StratMeetOperation = {
  session_id: string;
  operation_sequence: number;
  op_id: string;
  actor_id: string;
  client_id: string;
  client_sequence: number;
  board_generation: number;
  schema_version: 1;
  operation_type: "create" | "update" | "move" | "resize" | "rotate" | "delete" | "restore" | "reorder" | "group" | "ungroup" | "lock" | "unlock";
  object_id: string;
  base_revision: number;
  object_revision: number;
  payload: Record<string, unknown>;
  accepted_at: string;
  client_created_at: string;
};

export type StratMeetOperationEvent = {
  session_id: string;
  event_id: string;
  actor_id: string;
  event_type: "operation";
  operation: StratMeetOperation;
  sent_at: string;
};

export type StratMeetOperationAck = {
  accepted: boolean;
  duplicate: boolean;
  operation_sequence: number;
  board_generation: number;
  object_revision: number;
  op_id: string;
  accepted_at?:string;
};

export type StratMeetToolAccessGrant = { user_id:string; granted_by:string; granted_at:string };
export type StratMeetEphemeralDraft=Pick<StratMeetEphemeralEvent,"event_type"|"intent"|"x"|"y"|"region"|"object_id"|"label"|"focus_sequence_number"|"points"|"color"|"dash"|"arrowhead"|"variant"|"shape"|"fill"|"opacity"|"width">;
export type StratMeetAccessEvent={session_id:string;actor_id:string;user_id:string;granted:boolean;sent_at:string};
export type StratMeetEphemeralEvent = {
  session_id:string;event_id:string;actor_id:string;user_id:string;display_name:string;
  player_number:number|null;event_type:"cursor"|"focus"|"preview"|"object-preview"|"route-preview"|"shape-preview"|"clear-previews";intent?:"gesture"|"settled-camera";focus_sequence_number?:number;
  x:number;y:number;region?:{x:number;y:number;width:number;height:number};object_id?:string;label?:string;points?:{x:number;y:number}[];color?:string;dash?:"solid"|"dashed"|"dotted"|"dash-dot";arrowhead?:boolean;variant?:"straight"|"curved"|"orthogonal";shape?:"circle"|"ellipse"|"rectangle"|"rounded-rectangle"|"triangle"|"polygon";fill?:string;opacity?:number;width?:number;sent_at:string;expires_at:string;
};
export type StratMeetFocusState={actor_id:string;intent:"settled-camera";region:{x:number;y:number;width:number;height:number};sent_at:string};

export type StratMeetPointerBounds={left:number;top:number;width:number;height:number};
/** Convert a desktop pointer into stable normalized map coordinates using the rendered map bounds. */
export function normalizeStratMeetPointer(clientX:number,clientY:number,bounds:StratMeetPointerBounds):{x:number;y:number}|null{
 if(![clientX,clientY,bounds.left,bounds.top,bounds.width,bounds.height].every(Number.isFinite)||bounds.width<=0||bounds.height<=0)return null;
 return {x:Math.max(0,Math.min(1,(clientX-bounds.left)/bounds.width)),y:Math.max(0,Math.min(1,(clientY-bounds.top)/bounds.height))};
}

const unwrap = <T,>(result: { data: T | null; error: { message: string } | null }): T => {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("Strat Meet returned an empty response.");
  return result.data;
};

export async function loadActiveStratMeet(
  client: SupabaseClient,
  teamId: string,
): Promise<StratMeetSession | null> {
  const { data, error } = await client
    .from("strat_meet_sessions")
    .select("id,team_id,map_id,owner_id,started_by,assigned_igl_id,current_presenter_id,status,presenter_lease_expires_at,expires_at")
    .eq("team_id", teamId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as StratMeetSession | null;
}

export async function loadRecentEndedStratMeet(
  client:SupabaseClient,
  teamId:string,
):Promise<StratMeetSession|null>{
  const {data,error}=await client.from("strat_meet_sessions")
    .select("id,team_id,map_id,owner_id,started_by,assigned_igl_id,current_presenter_id,status,presenter_lease_expires_at,expires_at,ended_at,board_expired_at,board_export_deadline")
    .eq("team_id",teamId).eq("status","ended").is("board_expired_at",null)
    .gt("board_export_deadline",new Date().toISOString()).order("ended_at",{ascending:false}).limit(1).maybeSingle();
  if(error)throw new Error(error.message);
  return data as StratMeetSession|null;
}

export async function loadStratMeetOperationCursor(
  client:SupabaseClient,sessionId:string
):Promise<StratMeetOperationCursor>{
  const {data,error}=await client.from("strat_meet_live_state")
    .select("session_id,sequence_number,updated_at,camera,camera_sequence_number,focus_state,focus_sequence_number,operation_sequence_number,checkpoint_operation_sequence,board_generation,checkpoint_snapshot_sequence_number")
    .eq("session_id",sessionId).single();
  return unwrap({data:data as StratMeetOperationCursor|null,error});
}

export async function loadStratMeetState(
  client: SupabaseClient,
  sessionId: string,
): Promise<StratMeetLiveState> {
  const { data, error } = await client
    .from("strat_meet_live_state")
    .select("session_id,snapshot,sequence_number,updated_at,camera,camera_sequence_number,focus_state,focus_sequence_number,operation_sequence_number,checkpoint_operation_sequence,board_generation,object_revisions,operation_checkpoint_snapshot,checkpoint_snapshot_sequence_number")
    .eq("session_id", sessionId)
    .single();
  return unwrap({ data: data as StratMeetLiveState | null, error });
}

export async function createStratMeet(
  client: SupabaseClient,
  teamId: string,
  mapId: string,
  presenterId?: string,
): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_create_session_selected", {
    p_team_id: teamId,
    p_map_id: mapId,
    p_presenter_id: presenterId ?? null,
  });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function failoverStratMeetToSelf(client: SupabaseClient, sessionId: string): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_failover_to_self", { p_session_id: sessionId });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function commitStratMeetFocus(
  client:SupabaseClient,
  sessionId:string,
  focus:StratMeetFocusState,
  sequence:number,
):Promise<StratMeetLiveState>{
  const {data,error}=await client.rpc("strat_meet_commit_focus",{p_session_id:sessionId,p_focus:focus,p_sequence:sequence});
  return unwrap({data:data as StratMeetLiveState|null,error});
}

export async function clearStratMeetBoard(
  client: SupabaseClient,
  sessionId: string,
  mapId: string,
  expectedGeneration: number,
): Promise<{board_generation:number;sequence_number:number;cleanup_items_queued:number}> {
  const { data, error } = await client.rpc("strat_meet_clear_board", {
    p_session_id: sessionId,
    p_map_id: mapId,
    p_expected_generation: expectedGeneration,
  });
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object" || !("board_generation" in data) || !("sequence_number" in data)) {
    throw new Error("Board clear returned an invalid server acknowledgement.");
  }
  return data as {board_generation:number;sequence_number:number;cleanup_items_queued:number};
}

export async function commitStratMeetCamera(
  client: SupabaseClient,
  sessionId: string,
  camera: { zoom: number; x: number; y: number },
  sequence: number,
): Promise<StratMeetLiveState> {
  const { data, error } = await client.rpc("strat_meet_commit_camera", {
    p_session_id: sessionId,
    p_camera: camera,
    p_sequence: sequence,
  });
  return unwrap({ data: data as StratMeetLiveState | null, error });
}

export async function heartbeatStratMeet(client: SupabaseClient, sessionId: string) {
  const { data, error } = await client.rpc("strat_meet_heartbeat", { p_session_id: sessionId });
  return unwrap({ data: data as string | null, error });
}

export async function commitStratMeetBoard(
  client: SupabaseClient,
  sessionId: string,
  snapshot: unknown[],
  sequence: number,
): Promise<StratMeetLiveState> {
  const { data, error } = await client.rpc("strat_meet_commit_board", {
    p_session_id: sessionId,
    p_snapshot: snapshot,
    p_sequence: sequence,
  });
  return unwrap({ data: data as StratMeetLiveState | null, error });
}

export async function checkpointStratMeetBoard(
  client: SupabaseClient,
  input: { sessionId:string; snapshot:unknown[]; operationSequence:number; boardGeneration:number; objectRevisions:Record<string,number> },
): Promise<StratMeetLiveState> {
  const {data,error}=await client.rpc("strat_meet_checkpoint_board",{
    p_session_id:input.sessionId,p_snapshot:input.snapshot,p_operation_sequence:input.operationSequence,
    p_board_generation:input.boardGeneration,p_object_revisions:input.objectRevisions,
  });
  return unwrap({data:data as StratMeetLiveState|null,error});
}

export async function appendStratMeetOperation(
  client: SupabaseClient,
  input: {
    sessionId: string;
    opId: string;
    clientId: string;
    clientSequence: number;
    boardGeneration: number;
    operationType: StratMeetOperation["operation_type"];
    objectId: string;
    baseRevision: number;
    payload: Record<string, unknown>;
  },
): Promise<StratMeetOperationAck> {
  const { data, error } = await client.rpc("strat_meet_append_operation_v2", {
    p_session_id: input.sessionId,
    p_op_id: input.opId,
    p_client_id: input.clientId,
    p_client_sequence: input.clientSequence,
    p_board_generation: input.boardGeneration,
    p_base_revision: input.baseRevision,
    p_operation_type: input.operationType,
    p_object_id: input.objectId,
    p_payload: input.payload,
  });
  return unwrap({ data: data as StratMeetOperationAck | null, error });
}


export type StratMeetHistoryStatus={can_undo:boolean;undo_op_id:string|null;can_redo:boolean;redo_op_id:string|null};
export async function appendStratMeetOperationWithHistory(client:SupabaseClient,input:{
 sessionId:string;opId:string;clientId:string;clientSequence:number;createdAt:number;boardGeneration:number;
 operationType:StratMeetOperation["operation_type"];objectId:string;baseRevision:number;
 payload:Record<string,unknown>;beforePayload:Record<string,unknown>|null;beforeIndex?:number;
}):Promise<StratMeetOperationAck>{
 const {data,error}=await client.rpc("strat_meet_append_operation_with_history",{
  p_session_id:input.sessionId,p_op_id:input.opId,p_client_id:input.clientId,p_client_sequence:input.clientSequence,
  p_board_generation:input.boardGeneration,p_base_revision:input.baseRevision,p_operation_type:input.operationType,
  p_object_id:input.objectId,p_payload:input.payload,p_before_payload:input.beforePayload,p_before_index:input.beforeIndex??null
 });
 return unwrap({data:data as StratMeetOperationAck|null,error});
}
export type StratMeetBatchOperationInput={
 sessionId:string;opId:string;clientId:string;clientSequence:number;createdAt:number;boardGeneration:number;
 operationType:StratMeetOperation["operation_type"];objectId:string;baseRevision:number;
 payload:Record<string,unknown>;hasHistory:boolean;beforePayload?:Record<string,unknown>|null;beforeIndex?:number;
};
export async function appendStratMeetOperationsBatch(
 client:SupabaseClient,sessionId:string,operations:StratMeetBatchOperationInput[]
):Promise<StratMeetOperationAck[]>{
 if(!operations.length||operations.length>10)throw new Error("operation_batch_limit_exceeded");
 const p_operations=operations.map(input=>({
  session_id:sessionId,op_id:input.opId,client_id:input.clientId,client_sequence:input.clientSequence,
  created_at:new Date(input.createdAt).toISOString(),board_generation:input.boardGeneration,base_revision:input.baseRevision,operation_type:input.operationType,
  object_id:input.objectId,payload:input.payload,
  ...(input.hasHistory?{history_before_payload:input.beforePayload??null,history_before_index:input.beforeIndex??null}:{})
 }));
 const {data,error}=await client.rpc("strat_meet_append_operations_batch",{p_session_id:sessionId,p_operations});
 const acknowledgements=unwrap({data:data as StratMeetOperationAck[]|null,error});
 if(!Array.isArray(acknowledgements)||acknowledgements.length!==operations.length)throw new Error("operation_batch_ack_invalid");
 return acknowledgements;
}

export async function loadStratMeetHistoryStatus(client:SupabaseClient,sessionId:string):Promise<StratMeetHistoryStatus>{
 const {data,error}=await client.rpc("strat_meet_history_status",{p_session_id:sessionId});
 return unwrap({data:data as StratMeetHistoryStatus|null,error});
}
export async function performStratMeetHistoryAction(client:SupabaseClient,input:{
 sessionId:string;action:"undo"|"redo";operationId:string;compensationOperationId:string;
 clientId:string;clientSequence:number;boardGeneration:number;
}):Promise<StratMeetOperationAck>{
 const {data,error}=await client.rpc("strat_meet_history_action",{
  p_session_id:input.sessionId,p_action:input.action,p_op_id:input.operationId,p_compensation_op_id:input.compensationOperationId,
  p_client_id:input.clientId,p_client_sequence:input.clientSequence,p_board_generation:input.boardGeneration
 });
 return unwrap({data:data as StratMeetOperationAck|null,error});
}

export async function loadStratMeetOperations(
  client: SupabaseClient,
  sessionId: string,
  afterSequence: number,
  limit = 250,
  boardGeneration?: number,
): Promise<StratMeetOperation[]> {
  const boundedLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  let query = client
    .from("strat_meet_operations")
    .select("session_id,operation_sequence,op_id,actor_id,client_id,client_sequence,board_generation,schema_version,operation_type,object_id,base_revision,object_revision,payload,accepted_at,client_created_at")
    .eq("session_id", sessionId)
    .gt("operation_sequence", Math.max(0, Math.floor(afterSequence)));
  if (Number.isSafeInteger(boardGeneration)) query = query.eq("board_generation", boardGeneration);
  const { data, error } = await query.order("operation_sequence", { ascending: true }).limit(boundedLimit);
  if (error) throw new Error(error.message);
  return (data ?? []) as StratMeetOperation[];
}

export async function findAcceptedStratMeetOperations(
  client: SupabaseClient,
  sessionId: string,
  operationIds: string[],
): Promise<StratMeetOperation[]> {
  const found:StratMeetOperation[]=[];
  for(let offset=0;offset<operationIds.length;offset+=100){
    const ids=operationIds.slice(offset,offset+100);
    if(!ids.length)continue;
    const {data,error}=await client.from("strat_meet_operations")
      .select("session_id,operation_sequence,op_id,actor_id,client_id,client_sequence,board_generation,schema_version,operation_type,object_id,base_revision,object_revision,payload,accepted_at,client_created_at")
      .eq("session_id",sessionId).in("op_id",ids);
    if(error)throw new Error(error.message);
    found.push(...((data??[]) as StratMeetOperation[]));
  }
  return found;
}

export async function canEditStratMeetBoard(client:SupabaseClient,sessionId:string):Promise<boolean>{
  const {data,error}=await client.rpc("strat_meet_can_edit_board",{p_session_id:sessionId});
  return unwrap({data:data as boolean|null,error});
}
export async function listStratMeetToolAccess(client:SupabaseClient,sessionId:string):Promise<StratMeetToolAccessGrant[]>{
  const {data,error}=await client.rpc("strat_meet_list_tool_access",{p_session_id:sessionId});
  return unwrap({data:data as StratMeetToolAccessGrant[]|null,error});
}
export async function setStratMeetToolAccess(client:SupabaseClient,sessionId:string,userId:string,grant:boolean):Promise<{session_id:string;user_id:string;granted:boolean}>{
  const {data,error}=await client.rpc("strat_meet_set_tool_access",{p_session_id:sessionId,p_user_id:userId,p_grant:grant});
  return unwrap({data:data as {session_id:string;user_id:string;granted:boolean}|null,error});
}

export async function requestStratMeetPresenterAccess(client: SupabaseClient, sessionId: string): Promise<StratMeetHandoverRequest> {
  const { data, error } = await client.rpc("strat_meet_request_presenter_access", { p_session_id: sessionId });
  return unwrap({ data: data as StratMeetHandoverRequest | null, error });
}

export async function resolveStratMeetPresenterRequest(client: SupabaseClient, requestId: string, grant: boolean): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_resolve_presenter_request", { p_request_id: requestId, p_grant: grant });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function assignStratMeetPresenter(
  client: SupabaseClient,
  sessionId: string,
  targetPresenterId: string,
): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_assign_presenter", {
    p_session_id: sessionId,
    p_target_presenter_id: targetPresenterId,
  });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function takeoverStratMeet(
  client: SupabaseClient,
  sessionId: string,
): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_takeover", { p_session_id: sessionId });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function requestStratMeetHandover(
  client: SupabaseClient,
  sessionId: string,
): Promise<StratMeetHandoverRequest> {
  const { data, error } = await client.rpc("strat_meet_request_handover", { p_session_id: sessionId });
  return unwrap({ data: data as StratMeetHandoverRequest | null, error });
}

export async function respondStratMeetHandover(
  client: SupabaseClient,
  requestId: string,
  accept: boolean,
): Promise<StratMeetSession> {
  const { data, error } = await client.rpc("strat_meet_respond_handover", {
    p_request_id: requestId,
    p_accept: accept,
  });
  return unwrap({ data: data as StratMeetSession | null, error });
}

export async function endStratMeet(client: SupabaseClient, sessionId: string) {
  const { error } = await client.rpc("strat_meet_end_session", { p_session_id: sessionId });
  if (error) throw new Error(error.message);
}

export function createStratMeetChannel(
  client: SupabaseClient,
  sessionId: string,
  presenceKey: string,
  onBoardEvent: (event: StratMeetBoardEvent) => void,
  onPresenceChange: (presence: StratMeetPresence[]) => void,
  onStatusChange: (status: "online" | "offline" | "reconnecting") => void,
  onOperationEvent?: (event: StratMeetOperationEvent) => void,
  onEphemeralEvent?: (event:StratMeetEphemeralEvent)=>void,
  onAccessChange?: (event:StratMeetAccessEvent)=>void,
): RealtimeChannel {
  const channel = client.channel(`strat-meet:${sessionId}`, {
    config: { private: true, presence: { key: presenceKey } },
  });
  channel.on("broadcast", { event: "board_snapshot" }, ({ payload }) => {
    const event = payload as StratMeetBoardEvent;
    if (event?.session_id === sessionId && event.event_type === "snapshot" && Number.isSafeInteger(event.sequence_number) && Array.isArray(event.snapshot)) onBoardEvent(event);
  });
  channel.on("broadcast", { event: "board_cleared" }, ({ payload }) => {
    const event = payload as StratMeetBoardEvent;
    if (event?.session_id === sessionId && event.event_type === "board-cleared" &&
      Number.isSafeInteger(event.sequence_number) && Array.isArray(event.snapshot) && event.snapshot.length === 0) onBoardEvent(event);
  });
  if (onOperationEvent) channel.on("broadcast", { event: "board_operation" }, ({ payload }) => {
    const event = payload as StratMeetOperationEvent;
    const op = event?.operation;
    if (event?.session_id === sessionId && event.event_type === "operation" &&
      op?.session_id === sessionId && Number.isSafeInteger(op.operation_sequence) &&
      typeof op.op_id === "string" && typeof op.object_id === "string") onOperationEvent(event);
  });
  if(onAccessChange)channel.on("broadcast",{event:"board_access"},({payload})=>{
    const event=payload as StratMeetAccessEvent;
    if(event?.session_id===sessionId&&typeof event.user_id==="string"&&typeof event.granted==="boolean")onAccessChange(event);
  });
  if(onEphemeralEvent){
    for(const channelEvent of ["board_cursor","board_focus","board_preview","board_object_preview","board_route_preview","board_shape_preview"] as const){
      channel.on("broadcast",{event:channelEvent},({payload})=>{
        const event=payload as StratMeetEphemeralEvent;
        if(!isValidStratMeetEphemeralChannelEvent(event,channelEvent,sessionId))return;
        onEphemeralEvent(event);
      });
    }
  }
  channel.on("presence", { event: "sync" }, () => {
    const state = channel.presenceState<StratMeetPresence>();
    onPresenceChange(Object.values(state).flat());
  });
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") onStatusChange("online");
    else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      onStatusChange(status === "CLOSED" ? "offline" : "reconnecting");
    }
  });
  return channel;
}

export async function trackStratMeetPresence(
  channel: RealtimeChannel,
  presence: StratMeetPresence,
) {
  const status = await channel.track(presence);
  if (status !== "ok") throw new Error("Could not publish team presence.");
}

export async function broadcastStratMeetBoard(
  channel: RealtimeChannel,
  event: StratMeetBoardEvent,
) {
  const status = await channel.send({ type: "broadcast", event: "board_snapshot", payload: event });
  if (status !== "ok") throw new Error("Live update could not be sent.");
}

export async function broadcastStratMeetBoardCleared(
  channel: RealtimeChannel,
  event: Omit<StratMeetBoardEvent, "event_type"> & { event_type: "board-cleared" },
) {
  const status = await channel.send({ type: "broadcast", event: "board_cleared", payload: event });
  if (status !== "ok") throw new Error("Board-cleared event could not be sent.");
}

export async function broadcastStratMeetOperation(
  channel: RealtimeChannel,
  event: StratMeetOperationEvent,
) {
  const status = await channel.send({ type: "broadcast", event: "board_operation", payload: event });
  if (status !== "ok") throw new Error("Live operation could not be sent.");
}

export async function broadcastStratMeetAccessChange(channel:RealtimeChannel,event:StratMeetAccessEvent){
  const status=await channel.send({type:"broadcast",event:"board_access",payload:event});
  if(status!=="ok")throw new Error("Tool Access change notification could not be sent.");
}
export async function broadcastStratMeetEphemeral(channel:RealtimeChannel,event:StratMeetEphemeralEvent){
  const channelEvent=event.event_type==="cursor"?"board_cursor":event.event_type==="focus"?"board_focus":event.event_type==="object-preview"?"board_object_preview":event.event_type==="route-preview"?"board_route_preview":event.event_type==="shape-preview"?"board_shape_preview":"board_preview";
  const status=await channel.send({type:"broadcast",event:channelEvent,payload:event});
  if(status!=="ok")throw new Error("Live collaboration signal could not be sent.");
}
