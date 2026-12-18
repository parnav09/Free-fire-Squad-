import { useCallback, useEffect as useReactEffect, useMemo, useRef, useState } from "react";

import { supabase } from "../lib/supabase/client";
import {
  appendStratMeetOperationsBatch, broadcastStratMeetBoardCleared, loadStratMeetHistoryStatus, performStratMeetHistoryAction, broadcastStratMeetBoard, broadcastStratMeetOperation, broadcastStratMeetAccessChange, broadcastStratMeetEphemeral, canEditStratMeetBoard, listStratMeetToolAccess, setStratMeetToolAccess, checkpointStratMeetBoard, commitStratMeetBoard, commitStratMeetFocus, createStratMeet, createStratMeetChannel,
  endStratMeet, failoverStratMeetToSelf, heartbeatStratMeet, loadActiveStratMeet, loadRecentEndedStratMeet, loadStratMeetState,
  takeoverStratMeet, assignStratMeetPresenter, requestStratMeetPresenterAccess, resolveStratMeetPresenterRequest,
  findAcceptedStratMeetOperations, loadStratMeetOperations, loadStratMeetOperationCursor, trackStratMeetPresence, type StratMeetAccessEvent, type StratMeetBoardEvent, type StratMeetEphemeralDraft, type StratMeetEphemeralEvent, type StratMeetHandoverRequest, type StratMeetOperation, type StratMeetToolAccessGrant,
  type StratMeetPresence, type StratMeetSession, type StratMeetHistoryStatus, type StratMeetFocusState,
} from "../lib/strat-meet/realtime";
import { applyOptimisticOperations, diffBoardObjects, partitionPendingOperationsBySession, projectionFromSnapshot, readPendingOperationQueue, admitPendingOperations, rebaseBoardObjects, removeAcceptedPendingOperations, replayBoardOperations, retryDelayMs, writePendingOperationQueue, type BoardObject, type BoardOperation, type PendingOperation, type Projection } from "../lib/strat-meet/operations";
import { incrementStratMeetCounter, recordStratMeetMetric } from "../lib/strat-meet/performance";
import { StratMeetAdaptiveRateController } from "../lib/strat-meet/adaptive-rate";
import { acceptStratMeetSharedFocusPreview, createStratMeetEphemeralCoalescer, isFreshStratMeetEphemeralEvent, pruneStratMeetEphemeralEvents, removeStratMeetEphemeralActor, retainPresentStratMeetEphemeralEvents, retainStratMeetEphemeralSession, upsertStratMeetEphemeralEvent } from "../lib/strat-meet/ephemeral";
import "./StratMeetLiveControls.css";

// Build-phase read-only shell: keep hook order but suppress all effects and background work.
const useEffect = (_effect: Parameters<typeof useReactEffect>[0], deps?: Parameters<typeof useReactEffect>[1]) => useReactEffect(() => undefined, deps);
type Member = { user_id: string; display_name: string; player_number: number | null };
type Props = {
  teamId: string;
  initialSession?: StratMeetSession | null;
  userId: string;
  displayName: string;
  isOwner: boolean;
  assignedIglId: string | null;
  canPresent: boolean;
  onBoardAccessStateChange: (active: boolean, editor: boolean, mapMatches: boolean, sessionId:string|null) => void;
  onWorkspaceErrorChange: (message:string|null)=>void;
  onEphemeralEventsChange: (events:StratMeetEphemeralEvent[])=>void;
  onRegisterEphemeralPublisher: (publish:(event:StratMeetEphemeralDraft)=>void)=>void;
  onRegisterSharedFocusPublisher:(publish:((region:{x:number;y:number;width:number;height:number})=>void)|null)=>void;
  onRegisterAssetUploader:(upload:((file:File,signal?:AbortSignal)=>Promise<{asset_path:string;signed_url:string;cleanup?:()=>Promise<void>}>)|null)=>void;
  onRegisterHistoryActions: (actions:{undo:()=>void;redo:()=>void}|null)=>void;
  onRegisterClearBoard: (clear:((action:{type:"register";exportId:string}|{type:"cancel-export";exportId:string}|{type:"clear-without-export"}|{type:"confirm-and-clear";exportId:string;expectedGeneration:number;expectedOperationSequence:number})=>Promise<{generation:number;sequence:number}|void>)|null)=>void;
  getNormalizedViewport:()=>{x:number;y:number;width:number;height:number}|null;
  onFollowFocus:(region:{x:number;y:number;width:number;height:number}|null,intent?:"gesture"|"settled-camera")=>void;
  onOpenMap: (mapId: string) => void;
  mapId: string;
  members: Member[];
  annotations: unknown[];
  onAnnotationsChange: (items: unknown[]) => void;
  camera: { zoom: number; x: number; y: number };
  onCameraChange: (camera: { zoom: number; x: number; y: number }) => void;
  boardGestureActive: boolean;
  endedBoardDismissedId:string|null;
  onEndedBoardAvailable:(session:StratMeetSession,snapshot:unknown[])=>void;
};

function getEphemeralNetworkHints():{effectiveType?:string;saveData?:boolean;rtt?:number;downlink?:number;online?:boolean} {
  const network=(navigator as Navigator & {connection?:{effectiveType?:string;saveData?:boolean;rtt?:number;downlink?:number}}).connection;
  return {effectiveType:network?.effectiveType,saveData:network?.saveData,rtt:network?.rtt,downlink:network?.downlink,online:navigator.onLine};
}


function describeWorkspaceFailure(error:unknown):string {
  const message=error instanceof Error?error.message:String(error??"");
  const normalized=message.toLowerCase();
  if(/does not exist|could not find the function|schema cache|undefined column|42703|pgrst202|pgrst204/.test(normalized))return "The meeting service is missing a required database update. Your saved board data is safe; ask an administrator to apply the pending Strat Meet migrations, then retry.";
  if(/permission denied|not authorized|row-level security|rls|42501/.test(normalized))return "The meeting could not verify your access. Editing is paused until the Owner or assigned IGL permissions can be confirmed.";
  if(/failed to fetch|network|timeout|offline/.test(normalized))return "The connection interrupted workspace loading. Check your connection and retry; local recovery data is preserved.";
  return "The shared workspace could not finish loading. Your saved board data is preserved; retry in a moment.";
}

export default function StratMeetLiveControls(props: Props) {
  const { teamId,initialSession=null,userId,displayName,isOwner,assignedIglId,canPresent,onBoardAccessStateChange,onWorkspaceErrorChange,onEphemeralEventsChange,onRegisterEphemeralPublisher,onRegisterSharedFocusPublisher,onRegisterAssetUploader,onRegisterHistoryActions,onRegisterClearBoard,onFollowFocus,onOpenMap,mapId,members,annotations,onAnnotationsChange,boardGestureActive,endedBoardDismissedId,onEndedBoardAvailable }=props;
  const onAnnotationsChangeRef=useRef(onAnnotationsChange);
  const annotationsRef=useRef(annotations);annotationsRef.current=annotations;
  useEffect(()=>{onAnnotationsChangeRef.current=onAnnotationsChange;},[onAnnotationsChange]);
  const initialSessionRef=useRef<StratMeetSession|null>(initialSession);
  const [session,setSession]=useState<StratMeetSession|null>(initialSession);
  const lastEndedBoardIdRef=useRef("");
  const [presence,setPresence]=useState<StratMeetPresence[]>([]);
  const presenceCountRef=useRef(1);presenceCountRef.current=Math.max(1,presence.length);
  const [connection,setConnection]=useState<"online"|"offline"|"reconnecting">("offline");
  const [notice,setNotice]=useState("");
  const [workspaceLoadError,setWorkspaceLoadError]=useState<string|null>(null);
  const [workspaceRetryToken,setWorkspaceRetryToken]=useState(0);
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState<StratMeetHandoverRequest|null>(null);
  const [hydrated,setHydrated]=useState(false);
  const [operationReady,setOperationReady]=useState(false);
  const [readySessionId,setReadySessionId]=useState("");
  const [pendingOperationCount,setPendingOperationCount]=useState(0);
  const [historyStatus,setHistoryStatus]=useState<StratMeetHistoryStatus>({can_undo:false,undo_op_id:null,can_redo:false,redo_op_id:null});
  const historyStatusRef=useRef(historyStatus);historyStatusRef.current=historyStatus;
  const historyActionRef=useRef<{undo:()=>void;redo:()=>void}|null>(null);
  const [operationConflict,setOperationConflict]=useState(false);
  const operationConflictRef=useRef(false);
  useEffect(()=>{operationConflictRef.current=operationConflict;},[operationConflict]);
  const [clockNow,setClockNow]=useState(Date.now());
  const [selectedPresenterId,setSelectedPresenterId]=useState(userId);
  const [toolAccessGrants,setToolAccessGrants]=useState<StratMeetToolAccessGrant[]>([]);
  const [toolAccessStatus,setToolAccessStatus]=useState<"loading"|"ready"|"error">("loading");
  const [boardEditAllowed,setBoardEditAllowed]=useState(false);
  const [offlineDraftAllowed,setOfflineDraftAllowed]=useState(false);
  const boardEditAllowedRef=useRef(false);
  const permissionRefreshSequenceRef=useRef(0);
  const toolAccessRefreshSequenceRef=useRef(0);
  const [toolAccessBusy,setToolAccessBusy]=useState(false);
  const [ephemeralEvents,setEphemeralEvents]=useState<StratMeetEphemeralEvent[]>([]);
  const lastPreviewPublishRef=useRef(0);
  const lastObjectPreviewPublishRef=useRef(0);
  const adaptiveRateRef=useRef<StratMeetAdaptiveRateController|null>(null);
  if(!adaptiveRateRef.current)adaptiveRateRef.current=new StratMeetAdaptiveRateController();

  const boardGestureActiveRef=useRef(boardGestureActive);
  const focusSequenceRef=useRef(0);
  const focusPreviewTimerRef=useRef<number|undefined>(undefined);
  const focusCommitTimerRef=useRef<number|undefined>(undefined);
  const latestFocusPreviewRef=useRef<{sessionId:string;region:{x:number;y:number;width:number;height:number};requestedAt:number}|null>(null);
  const pendingFocusCommitRef=useRef<{sessionId:string;region:{x:number;y:number;width:number;height:number};client:NonNullable<typeof supabase>;actorId:string}|null>(null);
  const focusCommitBusyRef=useRef(false);
  const activeFocusSessionRef=useRef(session?.id??"");
  const lastRemoteFocusAtRef=useRef(0);
  const lastRemoteFocusSequenceRef=useRef(0);
  const channelRef=useRef<ReturnType<typeof createStratMeetChannel>|null>(null);
  const startInFlightRef=useRef(false);
  const meetingStartStartedAtRef=useRef<number|null>(null);
  const meetingStartSessionIdRef=useRef("");
  const meetingStartReadyRecordedRef=useRef(false);
  const sequenceRef=useRef(0);
  const lastRemoteRef=useRef("");
  const commitTimerRef=useRef<number|undefined>(undefined);
  const commitBusyRef=useRef(false);
  const queuedSnapshotRef=useRef<unknown[]|null>(null);
  const confirmedProjectionRef=useRef<Projection|null>(null);
  const visibleProjectionRef=useRef<Projection|null>(null);
  const pendingOperationsRef=useRef<PendingOperation[]>([]);
  const suppressAnnotationEffectRef=useRef(false);
  const operationSyncBusyRef=useRef(false);
  const operationRetryTimerRef=useRef<number|undefined>(undefined);
  const retryExhaustedRef=useRef(false);
  const operationDebounceTimerRef=useRef<number|undefined>(undefined);
  const clientIdRef=useRef("");
  const clientSequenceRef=useRef(0);
  const boardGenerationRef=useRef(1);
  const checkpointSequenceRef=useRef(0);
  const checkpointSnapshotSequenceRef=useRef(0);
  const legacyOperationStorageKey=useMemo(()=>`squad-os:strat-meet:operations:v1:${teamId}:${userId}:${mapId}`,[teamId,userId,mapId]);
  const operationStorageKey=useMemo(()=>`${legacyOperationStorageKey}:${session?.id??"no-session"}`,[legacyOperationStorageKey,session?.id]);
  const recoveryStorageKey=operationStorageKey+":recovery";
  const drainPendingRef=useRef<()=>void>(()=>{});
  const connectionRef=useRef(connection);
  const reconnectStartedAtRef=useRef<number|null>(null);
  const hasConnectedOnceRef=useRef(false);
  useEffect(()=>{connectionRef.current=connection;},[connection]);
  useEffect(()=>{
    if(!session||meetingStartSessionIdRef.current!==session.id||meetingStartReadyRecordedRef.current)return;
    if(connection==="online"&&hydrated&&operationReady&&boardEditAllowed&&!operationConflict){
      const startedAt=meetingStartStartedAtRef.current;
      if(startedAt!==null){
        recordStratMeetMetric("meeting_start_to_edit_ready_ms",performance.now()-startedAt);
        meetingStartReadyRecordedRef.current=true;
      }
    }
  },[session?.id,connection,hydrated,operationReady,boardEditAllowed,operationConflict]);

  const isPresenter=session?.current_presenter_id===userId;
  // The active session is authoritative for controller identity. The team-settings prop
  // is only a fallback while the session is still being discovered or before it starts.
  const isController=isOwner||userId===assignedIglId;
  // Keep the long-lived workspace channel independent from controller/presenter UI changes.
  // The value is read through a ref inside channel callbacks so role changes do not tear down hydration.
  const isControllerRef=useRef(isController);isControllerRef.current=isController;
  const clearSharedBoard=useCallback(async(action:{type:"register";exportId:string}|{type:"cancel-export";exportId:string}|{type:"clear-without-export"}|{type:"confirm-and-clear";exportId:string;expectedGeneration:number;expectedOperationSequence:number}):Promise<{generation:number;sequence:number}|void>=>{
    if(!supabase||!session||!isOwner)throw new Error("Only the Team Owner can manage the shared-board export and clear lifecycle.");
    if(connectionRef.current!=="online")throw new Error("Reconnect before confirming the shared-board export.");
    if(action.type==="cancel-export"){
      const {error}=await supabase.rpc("strat_meet_cancel_export_handoff",{p_session_id:session.id,p_export_id:action.exportId});
      if(error)throw new Error(error.message);
      return;
    }
    if(action.type==="clear-without-export"){
      if(pendingOperationsRef.current.length||operationSyncBusyRef.current||queuedSnapshotRef.current)throw new Error("Wait for pending edits to sync before clearing the board.");
      const expectedGeneration=boardGenerationRef.current;
      const {data,error}=await supabase.rpc("strat_meet_clear_board",{
        p_session_id:session.id,p_map_id:session.map_id,p_expected_generation:expectedGeneration,
      });
      if(error)throw new Error(error.message);
      if(!data||typeof data!=="object"||!("board_generation" in data))throw new Error("The server did not acknowledge the shared-board clear.");
      const state=await loadStratMeetState(supabase,session.id);
      const generation=Number(state.board_generation)||expectedGeneration+1;
      const checkpoint=Number(state.checkpoint_operation_sequence)||0;
      const projection=projectionFromSnapshot(state.operation_checkpoint_snapshot??state.snapshot,checkpoint,generation,state.object_revisions??{});
      boardGenerationRef.current=generation;checkpointSequenceRef.current=checkpoint;
      checkpointSnapshotSequenceRef.current=Number(state.checkpoint_snapshot_sequence_number)||Number(state.sequence_number)||0;
      sequenceRef.current=Number(state.sequence_number)||sequenceRef.current;
      confirmedProjectionRef.current=projection;visibleProjectionRef.current=projection;
      pendingOperationsRef.current=[];setPendingOperationCount(0);
      operationConflictRef.current=false;setOperationConflict(false);setOperationReady(true);setReadySessionId(session.id);
      lastRemoteRef.current="[]";
      try{window.localStorage.removeItem(operationStorageKey);}catch{}
      onAnnotationsChangeRef.current([]);
      setHistoryStatus({can_undo:false,undo_op_id:null,can_redo:false,redo_op_id:null});
      if(channelRef.current&&connectionRef.current==="online"){
        try{await broadcastStratMeetBoardCleared(channelRef.current,{session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,sequence_number:sequenceRef.current,event_type:"board-cleared",snapshot:[],sent_at:new Date().toISOString()});}
        catch{setNotice("Board cleared on the server. Other participants will receive the new generation when they reconnect.");}
      }
      setNotice("Shared board cleared by Owner without export. Old-generation operations cannot replay.");
      return;
    }
    if(action.type==="register"){
      if(pendingOperationsRef.current.length||operationSyncBusyRef.current||queuedSnapshotRef.current)throw new Error("Wait for pending edits to sync before exporting the shared board.");
      const expectedGeneration=boardGenerationRef.current;
      const {data,error}=await supabase.rpc("strat_meet_register_export_handoff",{
        p_session_id:session.id,p_map_id:session.map_id,p_expected_generation:expectedGeneration,p_export_id:action.exportId,
      });
      if(error)throw new Error(error.message);
      const registeredGeneration=Number((data as {board_generation?:number}|null)?.board_generation);
      const registeredSequence=Number((data as {operation_sequence_number?:number}|null)?.operation_sequence_number);
      if(!Number.isSafeInteger(registeredGeneration)||registeredGeneration!==expectedGeneration||!Number.isSafeInteger(registeredSequence)||registeredSequence<0)throw new Error("The export handoff was not registered against the current board state.");
      return {generation:registeredGeneration,sequence:registeredSequence};
    }
    if(action.expectedGeneration!==boardGenerationRef.current)throw new Error("The board generation changed after this PNG was exported. Export the latest board again before clearing.");
    if(pendingOperationsRef.current.length||operationSyncBusyRef.current||queuedSnapshotRef.current)throw new Error("Wait for pending edits to sync before clearing the board.");
    const {data:clearResult,error:clearError}=await supabase.rpc("strat_meet_confirm_export_and_clear_board",{
      p_session_id:session.id,p_map_id:session.map_id,p_expected_generation:action.expectedGeneration,p_expected_operation_sequence:action.expectedOperationSequence,p_export_id:action.exportId,
    });
    if(clearError)throw new Error(clearError.message);
    if(!clearResult||typeof clearResult!=="object"||!("board_generation" in clearResult))throw new Error("The server did not acknowledge the generation-safe clear.");
    const state=await loadStratMeetState(supabase,session.id);
    const generation=Number(state.board_generation)||action.expectedGeneration+1;
    const checkpoint=Number(state.checkpoint_operation_sequence)||0;
    const projection=projectionFromSnapshot(state.operation_checkpoint_snapshot??state.snapshot,checkpoint,generation,state.object_revisions??{});
    boardGenerationRef.current=generation;checkpointSequenceRef.current=checkpoint;
    checkpointSnapshotSequenceRef.current=Number(state.checkpoint_snapshot_sequence_number)||Number(state.sequence_number)||0;
    sequenceRef.current=Number(state.sequence_number)||sequenceRef.current;
    confirmedProjectionRef.current=projection;visibleProjectionRef.current=projection;
    pendingOperationsRef.current=[];setPendingOperationCount(0);
    operationConflictRef.current=false;setOperationConflict(false);setOperationReady(true);setReadySessionId(session.id);
    lastRemoteRef.current="[]";
    try{window.localStorage.removeItem(operationStorageKey);}catch{}
    onAnnotationsChangeRef.current([]);
    setHistoryStatus({can_undo:false,undo_op_id:null,can_redo:false,redo_op_id:null});
    if(channelRef.current&&connectionRef.current==="online"){
      try{await broadcastStratMeetBoardCleared(channelRef.current,{session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,sequence_number:sequenceRef.current,event_type:"board-cleared",snapshot:[],sent_at:new Date().toISOString()});}
      catch{setNotice("Board cleared on the server. Other participants will receive the new generation when they reconnect.");}
    }
    setNotice("Owner-confirmed PNG save recorded. Shared board cleared; old-generation operations cannot replay.");
  },[session?.id,session?.map_id,isOwner,userId,operationStorageKey,recoveryStorageKey]);
  useEffect(()=>{onRegisterClearBoard(clearSharedBoard);return()=>onRegisterClearBoard(null);},[onRegisterClearBoard,clearSharedBoard]);
  const canEditBoard=!!session&&session.map_id===mapId&&!operationConflict&&(boardEditAllowed||(connection!=="online"&&offlineDraftAllowed));
  // The realtime channel must not be recreated for transient permission-state changes.
  const canEditBoardRef=useRef(canEditBoard);canEditBoardRef.current=canEditBoard;
  const presenterLeaseExpired=!!session&&new Date(session.presenter_lease_expires_at).getTime()<=clockNow;
  useEffect(()=>{
    if(!supabase||!session||session.map_id!==mapId){boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOfflineDraftAllowed(false);setToolAccessGrants([]);setToolAccessStatus("loading");return;}
    let active=true;
    const client=supabase,sessionId=session.id;
    // A new meeting/session starts fail-closed; a previous session's cached grant
    // must never authorize queue replay in this one.
    ++permissionRefreshSequenceRef.current;
    boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOfflineDraftAllowed(false);setOperationReady(false);
    const permissionRequestId=++permissionRefreshSequenceRef.current;
    void canEditStratMeetBoard(client,sessionId).then(allowed=>{
      if(active&&permissionRequestId===permissionRefreshSequenceRef.current){boardEditAllowedRef.current=allowed;setBoardEditAllowed(allowed);if(!allowed)setOperationReady(false);}
    }).catch(error=>{if(active&&permissionRequestId===permissionRefreshSequenceRef.current){boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOperationReady(false);setWorkspaceLoadError(describeWorkspaceFailure(error));}});
    const toolAccessRequestId=++toolAccessRefreshSequenceRef.current;
    if(isController){
      setToolAccessStatus("loading");
      void listStratMeetToolAccess(client,sessionId).then(rows=>{if(active&&toolAccessRequestId===toolAccessRefreshSequenceRef.current){setToolAccessGrants(rows);setToolAccessStatus("ready");}})
        .catch(error=>{if(active&&toolAccessRequestId===toolAccessRefreshSequenceRef.current){setToolAccessStatus("error");setWorkspaceLoadError(describeWorkspaceFailure(error));}});
    }else{setToolAccessGrants([]);setToolAccessStatus("ready");}
    return()=>{active=false;};
  },[session?.id,session?.map_id,mapId,isController]);
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{
    if(session&&!canEditBoard){
      if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
      if(queuedSnapshotRef.current){
        try{window.localStorage.setItem(recoveryStorageKey,JSON.stringify({
          sessionId:session.id,generation:boardGenerationRef.current,
          baseAnnotations:confirmedProjectionRef.current?.objects??[],
          annotations:queuedSnapshotRef.current,
        }));}catch{}
        setNotice("Board access is unavailable. Unsent snapshot edits are preserved locally and will not be submitted.");
      }
    }
  },[session?.id,canEditBoard,recoveryStorageKey]);
  useEffect(()=>{
    const editorReady=canEditBoard&&hydrated&&operationReady&&readySessionId===session?.id&&!operationConflict&&(connection==="online"||offlineDraftAllowed);
    onBoardAccessStateChange(!!session,editorReady,!!session&&session.map_id===mapId,session?.id??null);
  },[session?.id,session?.map_id,mapId,canEditBoard,hydrated,operationReady,readySessionId,operationConflict,connection,offlineDraftAllowed,onBoardAccessStateChange]);
  useEffect(()=>{onWorkspaceErrorChange(workspaceLoadError);return()=>onWorkspaceErrorChange(null);},[workspaceLoadError,onWorkspaceErrorChange]);
  const canRequestPresenter=!!session && session.map_id===mapId && !isPresenter && !isController && members.some(member=>member.user_id===userId);
  const sendEphemeral=useCallback((draft:StratMeetEphemeralDraft)=>{
    const channel=channelRef.current;
    if(!session||!canEditBoard||connection!=="online"||!channel)return;
    const now=Date.now();
    if(draft.event_type==="preview"&&draft.intent!=="settled-camera"&&now-lastPreviewPublishRef.current<(adaptiveRateRef.current?.snapshot().intervalMs??50)){incrementStratMeetCounter("shared_focus_preview_rate_drops");return;}
    if(draft.event_type==="object-preview"&&now-lastObjectPreviewPublishRef.current<(adaptiveRateRef.current?.snapshot().intervalMs??50))return;
    if(draft.event_type==="preview")lastPreviewPublishRef.current=now;
    if(draft.event_type==="object-preview")lastObjectPreviewPublishRef.current=now;
    const member=members.find(row=>row.user_id===userId);
    const event:StratMeetEphemeralEvent={
      session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,user_id:userId,
      display_name:displayName,player_number:member?.player_number??null,
      event_type:draft.event_type,intent:draft.intent,focus_sequence_number:draft.focus_sequence_number,x:draft.x,y:draft.y,region:draft.region,object_id:draft.object_id?.slice(0,128),label:draft.label?.slice(0,80),points:draft.points?.slice(0,100),color:draft.color,fill:draft.fill,width:draft.width,opacity:draft.opacity,shape:draft.shape,dash:draft.dash,arrowhead:draft.arrowhead,variant:draft.variant,
      sent_at:new Date(now).toISOString(),expires_at:new Date(now+(draft.event_type==="route-preview"?300000:draft.event_type==="focus"?4500:draft.event_type==="object-preview"?700:draft.event_type==="cursor"?1600:2200)).toISOString()
    };
    if(draft.event_type==="preview")incrementStratMeetCounter("shared_focus_preview_broadcasts");
    if(draft.event_type==="cursor")incrementStratMeetCounter("cursor_broadcasts_sent");
    incrementStratMeetCounter("ephemeral_broadcasts");
    const payloadBytes=new TextEncoder().encode(JSON.stringify(event)).length;
    incrementStratMeetCounter("ephemeral_payload_bytes",payloadBytes);
    if(draft.event_type==="cursor")incrementStratMeetCounter("cursor_broadcast_payload_bytes",payloadBytes);
    const sendStartedAt=performance.now();
    void broadcastStratMeetEphemeral(channel,event).then(()=>{
      const latency=performance.now()-sendStartedAt;
      recordStratMeetMetric("ephemeral_broadcast_ack_ms",latency);
      adaptiveRateRef.current?.update({sendLatencyMs:latency,sendFailed:false,pendingQueueDepth:pendingOperationsRef.current.length,activePeers:presenceCountRef.current,...getEphemeralNetworkHints()});
    }).catch(()=>{
      incrementStratMeetCounter("ephemeral_broadcast_failures");
      adaptiveRateRef.current?.update({sendFailed:true,pendingQueueDepth:pendingOperationsRef.current.length,activePeers:presenceCountRef.current,...getEphemeralNetworkHints()});
    });
  },[session?.id,canEditBoard,connection,userId,displayName,members]);
  const sendEphemeralRef=useRef(sendEphemeral);sendEphemeralRef.current=sendEphemeral;
  const cursorCoalescerRef=useRef<ReturnType<typeof createStratMeetEphemeralCoalescer<StratMeetEphemeralDraft>>|null>(null);
  if(!cursorCoalescerRef.current)cursorCoalescerRef.current=createStratMeetEphemeralCoalescer(
    draft=>sendEphemeralRef.current(draft),
    draft=>incrementStratMeetCounter(draft.event_type==="cursor"?"cursor_broadcasts_coalesced":"object_preview_broadcasts_coalesced"),
  );
  const publishEphemeral=useCallback((draft:StratMeetEphemeralDraft)=>{
    if(draft.event_type!=="cursor"&&draft.event_type!=="object-preview"){sendEphemeralRef.current(draft);return;}
    cursorCoalescerRef.current?.push(draft,adaptiveRateRef.current?.snapshot().intervalMs??50);
  },[]);
  useEffect(()=>{
    if(session&&canEditBoard&&connection==="online")return;
    cursorCoalescerRef.current?.cancel();
  },[session?.id,canEditBoard,connection]);
  useEffect(()=>()=>cursorCoalescerRef.current?.cancel(),[]);
  useEffect(()=>{
    const connection=(navigator as Navigator & {connection?:EventTarget & {effectiveType?:string;saveData?:boolean;rtt?:number;downlink?:number}}).connection;
    const refresh=()=>adaptiveRateRef.current?.update({...getEphemeralNetworkHints(),pendingQueueDepth:pendingOperationsRef.current.length,activePeers:presenceCountRef.current});
    refresh();
    connection?.addEventListener("change",refresh);
    window.addEventListener("online",refresh);
    window.addEventListener("offline",refresh);
    const pressureTimer=window.setInterval(refresh,5000);
    return ()=>{connection?.removeEventListener("change",refresh);window.removeEventListener("online",refresh);window.removeEventListener("offline",refresh);window.clearInterval(pressureTimer);};
  },[]);
  useEffect(()=>{onRegisterEphemeralPublisher(publishEphemeral);return()=>onRegisterEphemeralPublisher(()=>{});},[publishEphemeral,onRegisterEphemeralPublisher]);
  const uploadBoardAsset=useCallback(async(file:File,signal?:AbortSignal)=>{
    if(!supabase)throw new Error("Supabase is not configured. Shared image upload is unavailable.");
    const client=supabase;
    if(!session||!canEditBoard||connection!=="online")throw new Error("Reconnect and confirm Tool Access before uploading a shared image.");
    if(signal?.aborted)throw new DOMException("Image upload cancelled.","AbortError");
    const extension=file.type==="image/png"?"png":file.type==="image/jpeg"?"jpg":"webp";
    const path="strat-meet/"+session.id+"/"+userId+"/"+crypto.randomUUID()+"."+extension;
    const bucket=client.storage.from("strat-meet-assets");
    const uploadRequest=bucket.upload(path,file,{contentType:file.type,upsert:false});
    const uploadResult=signal?await Promise.race([
      uploadRequest,
      new Promise<never>((_,reject)=>signal.addEventListener("abort",()=>reject(new DOMException("Image upload cancelled.","AbortError")),{once:true}))
    ]).catch(error=>{
      if(signal.aborted)void uploadRequest.then(({error:lateError})=>{if(!lateError)return bucket.remove([path]);}).catch(()=>{});
      throw error;
    }):await uploadRequest;
    if(uploadResult.error)throw new Error(uploadResult.error.message);
    const cleanup=async()=>{const {error}=await bucket.remove([path]);if(error)throw new Error(error.message);};
    if(signal?.aborted){await cleanup();throw new DOMException("Image upload cancelled.","AbortError");}
    const {data,error}=await bucket.createSignedUrl(path,86400);
    if(error||!data?.signedUrl){await cleanup();throw new Error(error?.message??"A secure image preview could not be created.");}
    const {error:registryError}=await client.rpc("strat_meet_register_asset_cleanup_candidate",{p_session_id:session.id,p_object_path:path});
    if(registryError){await cleanup();throw new Error(registryError.message);}
    if(signal?.aborted){await cleanup();throw new DOMException("Image upload cancelled.","AbortError");}
    return {asset_path:path,signed_url:data.signedUrl,cleanup};
  },[session?.id,canEditBoard,connection,userId]);
  useEffect(()=>{onRegisterAssetUploader(uploadBoardAsset);return()=>onRegisterAssetUploader(null);},[uploadBoardAsset,onRegisterAssetUploader]);

  useEffect(()=>{onEphemeralEventsChange(ephemeralEvents);},[ephemeralEvents,onEphemeralEventsChange]);
  useEffect(()=>{
    if(!session){setEphemeralEvents([]);return;}
    setEphemeralEvents(current=>retainStratMeetEphemeralSession(current,session.id));
    const timer=window.setInterval(()=>setEphemeralEvents(current=>pruneStratMeetEphemeralEvents(current)),250);
    return()=>window.clearInterval(timer);
  },[session?.id]);

  const presenterName=useMemo(()=>members.find(m=>m.user_id===session?.current_presenter_id)?.display_name ??
    (session?.current_presenter_id===userId?displayName:"Team Presenter"),[members,session?.current_presenter_id,userId,displayName]);

  const refreshPending=useCallback(async()=>{
    if(!supabase||!session||session.map_id!==mapId||!isController)return;
    const {data,error}=await supabase.from("strat_meet_handover_requests")
      .select("id,session_id,requester_id,target_presenter_id,status,created_at,expires_at")
      .gt("expires_at",new Date().toISOString())
      .eq("session_id",session.id).eq("status","pending")
      .order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(!error)setPending(data as StratMeetHandoverRequest|null);
  },[session,isController,userId,mapId]);

  useEffect(()=>{
    let cancelled=false,refreshing=false,firstRefresh=true;
    if(!supabase||!teamId){setSession(null);return;}
    const client=supabase;
    const refresh=async()=>{
      if(refreshing)return;refreshing=true;
      try{
        // The entry screen already resolved the active meeting. Use that session for
        // the first workspace handoff instead of serially querying the same row again;
        // subsequent polls still refresh server authority and presenter changes.
        const seedSession=initialSessionRef.current;
        const useSeed=firstRefresh&&seedSession?.team_id===teamId&&seedSession.status==="active";
        firstRefresh=false;
        const active=useSeed?seedSession:await loadActiveStratMeet(client,teamId);
        if(cancelled)return;
        if(active){
          lastEndedBoardIdRef.current="";
          setSession(current=>current?.id===active.id&&current.current_presenter_id===active.current_presenter_id&&current.presenter_lease_expires_at===active.presenter_lease_expires_at?current:active);
          if(active.map_id!==mapId){setNotice("Opening the active meeting map…");onOpenMap(active.map_id);}else setNotice("");
          return;
        }
        setSession(null);
        if(!isOwner)return;
        const ended=await loadRecentEndedStratMeet(client,teamId);
        if(cancelled||!ended)return;
        if(ended.id===endedBoardDismissedId){lastEndedBoardIdRef.current=ended.id;return;}
        if(lastEndedBoardIdRef.current===ended.id)return;
        const state=await loadStratMeetState(client,ended.id);
        if(cancelled)return;
        const snapshot=Array.isArray(state.snapshot)?state.snapshot:[];
        lastEndedBoardIdRef.current=ended.id;
        if(!snapshot.length)return;
        if(ended.map_id!==mapId){setNotice("Opening the recently ended meeting map for export…");onOpenMap(ended.map_id);}
        onEndedBoardAvailable(ended,snapshot);
      }catch(e){if(!cancelled)setNotice(e instanceof Error?e.message:"Could not check the active or recently ended meeting.");}
      finally{refreshing=false;}
    };
    // Use the already-resolved session for the first handoff; poll server authority afterward.
    void refresh();
    const timer=window.setInterval(()=>void refresh(),4000);
    return()=>{cancelled=true;window.clearInterval(timer);};
  },[teamId,mapId,onOpenMap,isOwner,endedBoardDismissedId,onEndedBoardAvailable]);

  useEffect(()=>{
    if(!supabase||!session||session.map_id!==mapId){
      if(!session)setWorkspaceLoadError(null);
      setHydrated(false);setOperationReady(false);setReadySessionId("");setPresence([]);setConnection("offline");
      confirmedProjectionRef.current=null;visibleProjectionRef.current=null;return;
    }
    const client=supabase,sessionId=session.id;
    const preserveRecoveryCopy=(annotations:unknown[],requiresManualRecovery=true)=>{
      let previous:{generation?:number;baseAnnotations?:BoardObject[];annotations?:BoardObject[]}|null=null;
      try{const raw=window.localStorage.getItem(recoveryStorageKey);previous=raw?JSON.parse(raw):null;}catch{}
      try{window.localStorage.setItem(recoveryStorageKey,JSON.stringify({
        sessionId,generation:previous?.generation??boardGenerationRef.current,requiresManualRecovery,
        baseAnnotations:Array.isArray(previous?.baseAnnotations)?previous.baseAnnotations:confirmedProjectionRef.current?.objects??[],
        annotations,
      }));}catch{}
    };
    confirmedProjectionRef.current=null;visibleProjectionRef.current=null;pendingOperationsRef.current=[];setPendingOperationCount(0);
    setHydrated(false);setOperationReady(false);setReadySessionId("");operationConflictRef.current=false;setOperationConflict(false);
    let disposed=false,hydratedOnce=false,syncing=false;
    setWorkspaceLoadError(null);
    const hydrationTimeout=window.setTimeout(()=>{if(!disposed&&!hydratedOnce)setWorkspaceLoadError("Workspace loading is taking longer than expected. Your saved board data is safe; retry the connection.");},15000);
    const publish=(projection:Projection)=>{
      visibleProjectionRef.current=projection;suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(projection.objects);
    };
    const rebuild=()=>{
      const confirmed=confirmedProjectionRef.current;if(!confirmed)return;
      const ready=pendingOperationsRef.current.filter(item=>item.operation.board_generation===confirmed.generation);
      try{publish(applyOptimisticOperations(confirmed,ready));}
      catch{
        setOperationConflict(true);
        try{
          const raw=window.localStorage.getItem(recoveryStorageKey);
          const saved=raw?JSON.parse(raw):null;
          if(saved?.generation===confirmed.generation&&Array.isArray(saved.annotations)){
            visibleProjectionRef.current={...confirmed,objects:saved.annotations};
            suppressAnnotationEffectRef.current=true;
            onAnnotationsChangeRef.current(saved.annotations);
          }
        }catch{}
        setNotice("A pending local edit conflicts with the latest board. Your local recovery copy is preserved; editing is paused.");
      }
    };
    const loadThrough=async(base:Projection,target:number)=>{
      const replayStartedAt=performance.now();
      let current=base;
      while(current.lastSequence<target){
        const rows=await loadStratMeetOperations(client,sessionId,current.lastSequence,500,base.generation);
        if(!rows.length)break;
        incrementStratMeetCounter("operation_replay_rows",rows.length);
        const replay=replayBoardOperations(current,rows as BoardOperation[]);
        if(replay.status==="gap")incrementStratMeetCounter("duplicate_or_gap_events");
        if(replay.ignored>0){
          incrementStratMeetCounter("duplicate_or_gap_events");
          // Already-accepted or duplicate journal rows are intentionally excluded from replay.
          incrementStratMeetCounter("dropped_operations",replay.ignored);
        }
        if(replay.status==="generation_mismatch"||replay.status==="revision_conflict")throw new Error(replay.status);
        if(!replay.applied)throw new Error("operation_sequence_gap");
        current=replay.projection;
      }
      if(current.lastSequence<target)throw new Error("operation_sequence_gap");
      recordStratMeetMetric("replay_duration_ms",performance.now()-replayStartedAt);
      return current;
    };
    const sync=async()=>{
      if(disposed)return null;
      while(syncing&&!disposed)await new Promise(resolve=>window.setTimeout(resolve,20));
      if(disposed)return null;
      syncing=true;
       const hydrationStartedAt=performance.now(),wasHydrated=hydratedOnce;
      try{
        // Read only the sequence/camera/focus cursor on ordinary edits. The full
        // board snapshot is fetched only for first hydration, a new generation,
        // legacy snapshot adoption, or when a checkpoint advances past our base.
        const cursorReadStartedAt=performance.now();
        // First hydration always needs both the operation cursor and board snapshot.
        // Fetch them together instead of serializing two network round-trips.
        const needsInitialSnapshot=!confirmedProjectionRef.current;
        const [cursor,initialState]=await Promise.all([
          loadStratMeetOperationCursor(client,sessionId),
          needsInitialSnapshot?loadStratMeetState(client,sessionId):Promise.resolve(null),
        ]);
        recordStratMeetMetric("operation_cursor_read_ms",performance.now()-cursorReadStartedAt);
        if(disposed)return null;
        let state:Awaited<ReturnType<typeof loadStratMeetState>>|null=initialState;
        const cursorGeneration=Number(cursor.board_generation)||1;
        const cursorCheckpoint=Number(cursor.checkpoint_operation_sequence)||0;
        const cursorSnapshotSequence=Number(cursor.checkpoint_snapshot_sequence_number)||0;
        const cursorLegacySnapshotAhead=Number(cursor.sequence_number)>cursorSnapshotSequence;
        let base=confirmedProjectionRef.current;
        if(!base||base.generation!==cursorGeneration||cursorCheckpoint>base.lastSequence||cursorLegacySnapshotAhead){
          if(!state)state=await loadStratMeetState(client,sessionId);
          if(disposed)return null;
        }
        const metadata=state??cursor;
        const generation=Number(metadata.board_generation)||1;
        const checkpoint=Number(metadata.checkpoint_operation_sequence)||0;
        const checkpointSnapshotSequence=Number(metadata.checkpoint_snapshot_sequence_number)||0;
        const operationSequence=Number(metadata.operation_sequence_number)||checkpoint;
        const legacySnapshotAhead=Number(metadata.sequence_number)>checkpointSnapshotSequence;
        if(legacySnapshotAhead){
          if(!state)state=await loadStratMeetState(client,sessionId);
          if(pendingOperationsRef.current.length===0&&operationSequence===checkpoint){
            const legacy=projectionFromSnapshot(state.snapshot,checkpoint,generation,state.object_revisions??{});
            let snapshotVersion=Number(state.checkpoint_snapshot_sequence_number)||0;
            let legacySequence=Number(state.sequence_number)||sequenceRef.current;
            if(canEditBoardRef.current){
              const checkpointed=await checkpointStratMeetBoard(client,{sessionId,snapshot:legacy.objects,operationSequence:checkpoint,boardGeneration:generation,objectRevisions:legacy.revisions});
              snapshotVersion=Number(checkpointed.checkpoint_snapshot_sequence_number)||legacySequence+1;
              legacySequence=Number(checkpointed.sequence_number)||legacySequence;
            }
            confirmedProjectionRef.current=legacy;boardGenerationRef.current=generation;checkpointSequenceRef.current=checkpoint;
            checkpointSnapshotSequenceRef.current=snapshotVersion;sequenceRef.current=legacySequence;
            lastRemoteRef.current=JSON.stringify(legacy.objects);
            visibleProjectionRef.current=legacy;suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(legacy.objects);
            if(!wasHydrated){recordStratMeetMetric("snapshot_hydration_ms",performance.now()-hydrationStartedAt);if(meetingStartSessionIdRef.current===sessionId&&meetingStartStartedAtRef.current!==null)recordStratMeetMetric("meeting_start_to_board_visible_ms",performance.now()-meetingStartStartedAtRef.current);}
             hydratedOnce=true;setHydrated(true);setReadySessionId(sessionId);setOperationReady(canEditBoardRef.current);setOperationConflict(false);
            setNotice(canEditBoardRef.current?"Legacy snapshot safely adopted as the next operation checkpoint.":"Legacy snapshot displayed in read-only compatibility mode.");
            return legacy;
          }
          throw new Error("legacy_snapshot_operation_conflict");
        }
        if(!base||base.generation!==generation||checkpoint>base.lastSequence){
          if(!state)state=await loadStratMeetState(client,sessionId);
          base=projectionFromSnapshot(state.operation_checkpoint_snapshot??state.snapshot,checkpoint,generation,state.object_revisions??{});
        }
        const catchupStartedAt=performance.now();
         const confirmed=await loadThrough(base,operationSequence);
         recordStratMeetMetric("journal_catch_up_ms",performance.now()-catchupStartedAt);
         if(!wasHydrated){recordStratMeetMetric("snapshot_hydration_ms",performance.now()-hydrationStartedAt);if(meetingStartSessionIdRef.current===sessionId&&meetingStartStartedAtRef.current!==null)recordStratMeetMetric("meeting_start_to_board_visible_ms",performance.now()-meetingStartStartedAtRef.current);}
        if(disposed)return null;
        // A clean first join has no local operation IDs to reconcile; avoid
        // issuing an empty IN query on every fresh meeting start.
        const pendingIds=pendingOperationsRef.current.map(item=>item.operation.op_id);
        const acceptedRows=pendingIds.length?await findAcceptedStratMeetOperations(client,sessionId,pendingIds):[];
        const accepted=new Set(acceptedRows.map(row=>row.op_id));
        pendingOperationsRef.current=removeAcceptedPendingOperations(pendingOperationsRef.current,accepted);
        const hasStalePending=pendingOperationsRef.current.some(item=>item.operation.board_generation!==generation);
        if(hasStalePending){
          operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);
          preserveRecoveryCopy(annotationsRef.current,true);
          setNotice("Board generation changed. Old-generation edits remain in local recovery and were not applied. Manual recovery is required before editing.");
        }
        confirmedProjectionRef.current=confirmed;boardGenerationRef.current=generation;checkpointSequenceRef.current=checkpoint;
        sequenceRef.current=Number(metadata.sequence_number)||sequenceRef.current;checkpointSnapshotSequenceRef.current=checkpointSnapshotSequence;
        lastRemoteRef.current=JSON.stringify(confirmed.objects);
        rebuild();setPendingOperationCount(pendingOperationsRef.current.length);
        try{writePendingOperationQueue(window.localStorage,operationStorageKey,pendingOperationsRef.current);}catch{setNotice("Pending edits remain in memory; device storage is unavailable.");}
        if(pendingOperationsRef.current.length===0){try{const raw=window.localStorage.getItem(recoveryStorageKey);const saved=raw?JSON.parse(raw):null;if(saved?.requiresManualRecovery!==true)window.localStorage.removeItem(recoveryStorageKey);}catch{}}
        focusSequenceRef.current=Number(metadata.focus_sequence_number)||0;
        lastRemoteFocusSequenceRef.current=Math.max(lastRemoteFocusSequenceRef.current,Number(metadata.focus_sequence_number)||0);
        const persistedFocusAt=Date.parse(metadata.focus_state?.sent_at??"");
        if(Number.isFinite(persistedFocusAt))lastRemoteFocusAtRef.current=Math.max(lastRemoteFocusAtRef.current,persistedFocusAt);
        // Ignore persisted focus checkpoints; they must not reset a participant's camera.

        hydratedOnce=true;setHydrated(true);setReadySessionId(sessionId);
        void loadStratMeetHistoryStatus(client,sessionId).then(setHistoryStatus).catch(()=>setHistoryStatus({can_undo:false,undo_op_id:null,can_redo:false,redo_op_id:null}));
        if(hasStalePending||operationConflictRef.current)setOperationReady(false);else setOperationReady(true);
        return confirmed;
      }finally{syncing=false;}
    };
    const drain=async()=>{
      if(operationSyncBusyRef.current||disposed||!hydratedOnce||!confirmedProjectionRef.current||!boardEditAllowedRef.current||operationConflictRef.current||retryExhaustedRef.current)return;
      operationSyncBusyRef.current=true;
      let batchesThisPass=0;
      const maxBatchesPerPass=5;
      try{
        while(pendingOperationsRef.current.length&&!disposed&&boardEditAllowedRef.current&&!operationConflictRef.current&&batchesThisPass<maxBatchesPerPass){
          const firstClientId=pendingOperationsRef.current.find(row=>row.operation.board_generation===boardGenerationRef.current)?.operation.client_id;
          const orderedPending=pendingOperationsRef.current
            .filter(row=>row.operation.board_generation===boardGenerationRef.current&&row.operation.client_id===firstClientId)
            .sort((a,b)=>a.operation.client_sequence-b.operation.client_sequence);
          const batchItems:PendingOperation[]=[];
          let batchPayloadBytes=0;
          for(const row of orderedPending){
            const operationBytes=new TextEncoder().encode(JSON.stringify(row.operation)).length;
            if(batchItems.length&&batchPayloadBytes+operationBytes>500000)break;
            batchItems.push(row);batchPayloadBytes+=operationBytes;
            if(batchItems.length===10)break;
          }
          if(!batchItems.length)break;
          const batchIds=new Set(batchItems.map(item=>item.operation.op_id));
          try{
            const rpcStartedAt=performance.now();
            const acknowledgements=await appendStratMeetOperationsBatch(client,sessionId,batchItems.map(item=>({
              sessionId,opId:item.operation.op_id,clientId:item.operation.client_id,clientSequence:item.operation.client_sequence,
              createdAt:item.created_at,boardGeneration:item.operation.board_generation,operationType:item.operation.operation_type,
              objectId:item.operation.object_id,baseRevision:item.operation.base_revision,payload:item.operation.payload,
              hasHistory:Object.prototype.hasOwnProperty.call(item.operation,"history_before_payload"),
              beforePayload:item.operation.history_before_payload??null,beforeIndex:item.operation.history_before_index,
            })));
            const operationAckLatencyMs=performance.now()-rpcStartedAt;
            recordStratMeetMetric("operation_rpc_ms",operationAckLatencyMs);
            recordStratMeetMetric("sender_action_to_server_ack_ms",operationAckLatencyMs);
             recordStratMeetMetric("database_write_rpcs_per_active_user",1/presenceCountRef.current);
             recordStratMeetMetric("database_operation_rows_per_active_user",acknowledgements.filter(ack=>!ack.duplicate).length/presenceCountRef.current);
            recordStratMeetMetric("operations_per_batch",batchItems.length);
            incrementStratMeetCounter("operation_batches");
            for(let index=0;index<batchItems.length;index++){
              const item=batchItems[index],op=item.operation,ack=acknowledgements[index];
              
              if(ack.duplicate)incrementStratMeetCounter("duplicate_or_gap_events");
              else{
                incrementStratMeetCounter("durable_operation_writes");
                incrementStratMeetCounter("durable_operation_payload_bytes",new TextEncoder().encode(JSON.stringify(op.payload)).length);
              }
            }
            // Start durable catch-up and peer broadcast together. The previous order
            // waited for an extra journal read before notifying connected participants.
            const syncPromise=sync();
            const broadcastChannel=channelRef.current;
            if(broadcastChannel&&connectionRef.current==="online"){
              const broadcastEvents=batchItems.flatMap((item,index)=>{
                const op=item.operation,ack=acknowledgements[index];
                if(ack.duplicate)return [];
                const eventOperation:StratMeetOperation={session_id:sessionId,operation_sequence:ack.operation_sequence,op_id:ack.op_id,actor_id:userId,client_id:op.client_id,client_sequence:op.client_sequence,board_generation:ack.board_generation,schema_version:1,operation_type:op.operation_type,object_id:op.object_id,base_revision:op.base_revision,object_revision:ack.object_revision,payload:op.payload,accepted_at:ack.accepted_at??new Date().toISOString(),client_created_at:new Date(item.created_at).toISOString()};
                return [{session_id:sessionId,event_id:crypto.randomUUID(),actor_id:userId,event_type:"operation" as const,operation:eventOperation,sent_at:new Date().toISOString()}];
              });
              const broadcastStartedAt=performance.now();
              try{
                await Promise.all(broadcastEvents.map(event=>broadcastStratMeetOperation(broadcastChannel,event)));
                recordStratMeetMetric("operation_ack_to_broadcast_ms",performance.now()-broadcastStartedAt);
                incrementStratMeetCounter("durable_operation_broadcasts",broadcastEvents.length);
                incrementStratMeetCounter("durable_operation_broadcast_payload_bytes",broadcastEvents.reduce((total,event)=>total+new TextEncoder().encode(JSON.stringify(event)).length,0));
              }catch{setNotice("Edits are saved to the operation journal. A live notice was delayed; connected clients will recover from the durable journal.");}
            }
            const confirmed=await syncPromise;
            void loadStratMeetHistoryStatus(client,sessionId).then(setHistoryStatus).catch(()=>{});
            const lastAcceptedSequence=Math.max(...acknowledgements.map(ack=>ack.operation_sequence));
            if(!confirmed||confirmed.lastSequence<lastAcceptedSequence||pendingOperationsRef.current.some(row=>batchIds.has(row.operation.op_id)))
              throw new Error("operation_ack_not_replayed");
            batchesThisPass++;
          }catch(error){
            const message=error instanceof Error?error.message:"Operation sync failed.";
            if(["object_revision_conflict","board_generation_conflict","operation_ack","board_operation_invalid","board_operation_patch_invalid","board_operation_payload_invalid","board_edit_not_authorized","client_sequence_reuse","operation_id_reuse","meeting_not_active","operation_batch_invalid","operation_batch_limit_exceeded","operation_batch_order_invalid","operation_batch_client_mismatch","operation_history_payload_invalid","operation_history_before_state_mismatch","legacy_checkpoint_required","object_missing_conflict","object_restore_not_allowed","operation_created_at_invalid","meeting_not_active"].some(code=>message.includes(code))){
              incrementStratMeetCounter("operation_conflicts");
              // Preserve the user's exact local board and its authoritative base before
              // refreshing the server projection. A failed batch must never erase the
              // only recoverable copy of a multi-tool edit sequence.
              preserveRecoveryCopy(annotationsRef.current,true);
              try{await sync();}catch{}
              operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);
              if(message.includes("board_edit_not_authorized")||message.includes("meeting_not_active")){
                boardEditAllowedRef.current=false;setBoardEditAllowed(false);
                const localAnnotations=annotationsRef.current;
                queuedSnapshotRef.current=localAnnotations;
                preserveRecoveryCopy(localAnnotations,true);
                setNotice("Board permission changed before sync completed. Editing is now read-only; unsent local work is preserved for recovery.");
              }else{
                setNotice("An edit needs conflict recovery. Your local operations remain queued; editing is paused. You can safely rebase non-conflicting changes.");
              }
              break;
            }
            const attempts=Math.max(...batchItems.map(item=>item.attempts??0))+1;
            incrementStratMeetCounter("operation_retry_attempts");
            pendingOperationsRef.current=pendingOperationsRef.current.map(row=>batchIds.has(row.operation.op_id)?{...row,attempts}:row);
            if(attempts>=8){
              retryExhaustedRef.current=true;incrementStratMeetCounter("operation_retry_exhausted");
              setNotice("Automatic retries paused after 8 attempts. Your queued edits are preserved; use Retry Sync after checking the connection.");
              break;
            }
            setNotice("Operation batch retry scheduled. Local edits remain queued.");
            operationRetryTimerRef.current=window.setTimeout(()=>{operationRetryTimerRef.current=undefined;void drain();},retryDelayMs(attempts));break;
          }
        }
      }finally{
        operationSyncBusyRef.current=false;setPendingOperationCount(pendingOperationsRef.current.length);
        const hasReplayablePending=pendingOperationsRef.current.some(row=>row.operation.board_generation===boardGenerationRef.current);
        if(batchesThisPass>=maxBatchesPerPass&&hasReplayablePending&&!disposed&&!operationConflictRef.current&&!retryExhaustedRef.current&&!operationRetryTimerRef.current){
          operationRetryTimerRef.current=window.setTimeout(()=>{operationRetryTimerRef.current=undefined;void drain();},250+Math.random()*250);
        }
        try{writePendingOperationQueue(window.localStorage,operationStorageKey,pendingOperationsRef.current);}catch{}
        const confirmed=confirmedProjectionRef.current;
        if(confirmed&&!pendingOperationsRef.current.length&&confirmed.lastSequence-checkpointSequenceRef.current>=40){
          const checkpointStartedAt=performance.now();
          void checkpointStratMeetBoard(client,{sessionId,snapshot:confirmed.objects,operationSequence:confirmed.lastSequence,boardGeneration:confirmed.generation,objectRevisions:confirmed.revisions})
            .then(state=>{recordStratMeetMetric("checkpoint_rpc_ms",performance.now()-checkpointStartedAt);incrementStratMeetCounter("checkpoint_writes");checkpointSequenceRef.current=Number(state.checkpoint_operation_sequence)||confirmed.lastSequence;checkpointSnapshotSequenceRef.current=Number(state.checkpoint_snapshot_sequence_number)||checkpointSnapshotSequenceRef.current;sequenceRef.current=Number(state.sequence_number)||sequenceRef.current;})
            .catch(error=>setNotice(error instanceof Error?error.message:"Checkpoint could not be saved."));
        }
      }
    };

    const runHistoryAction=async(action:"undo"|"redo")=>{
      const operationId=action==="undo"?historyStatusRef.current.undo_op_id:historyStatusRef.current.redo_op_id;
      if(!canEditBoardRef.current||!hydratedOnce||!operationId){setNotice(action==="undo"?"No accepted operation is available to undo.":"Redo is available only after a successful undo.");return;}
      if(pendingOperationsRef.current.length||operationSyncBusyRef.current||queuedSnapshotRef.current){setNotice("Wait for pending board edits to sync before using history.");return;}
      try{
        const clientSequence=clientSequenceRef.current+1;clientSequenceRef.current=clientSequence;
        try{window.localStorage.setItem(`squad-os:strat-meet:client-seq:v1:${sessionId}:${clientIdRef.current}`,String(clientSequence));}catch{}
        const ack=await performStratMeetHistoryAction(client,{sessionId,action,operationId,compensationOperationId:crypto.randomUUID(),clientId:clientIdRef.current,clientSequence,boardGeneration:boardGenerationRef.current});
        const confirmed=await sync();if(!confirmed||confirmed.lastSequence<ack.operation_sequence)throw new Error("history_operation_not_replayed");
        const rows=await loadStratMeetOperations(client,sessionId,ack.operation_sequence-1,1,ack.board_generation);
        const operation=rows.find(row=>row.operation_sequence===ack.operation_sequence);
        if(operation&&channelRef.current&&connectionRef.current==="online"){
           const broadcastEvent={session_id:sessionId,event_id:crypto.randomUUID(),actor_id:userId,event_type:"operation" as const,operation,sent_at:new Date().toISOString()};
           await broadcastStratMeetOperation(channelRef.current,broadcastEvent);
           incrementStratMeetCounter("durable_operation_broadcasts");
           incrementStratMeetCounter("durable_operation_broadcast_payload_bytes",new TextEncoder().encode(JSON.stringify(broadcastEvent)).length);
         }
        setHistoryStatus(await loadStratMeetHistoryStatus(client,sessionId));
        setNotice(action==="undo"?"Undo accepted and synced to the shared board.":"Redo accepted and synced to the shared board.");
      }catch(error){
        const message=error instanceof Error?error.message:"Collaborative history action failed.";
        setNotice(message.includes("object_revision_conflict")?"Undo/Redo blocked: this object has a newer edit. Other editors' changes were preserved.":message);
        void loadStratMeetHistoryStatus(client,sessionId).then(setHistoryStatus).catch(()=>{});
      }
    };
    historyActionRef.current={undo:()=>{void runHistoryAction("undo");},redo:()=>{void runHistoryAction("redo");}};
    onRegisterHistoryActions(historyActionRef.current);
    drainPendingRef.current=()=>{void drain();};
    lastRemoteFocusAtRef.current=0;
    lastRemoteFocusSequenceRef.current=0;
    const refreshOwnBoardPermission=async()=>{
      if(disposed)return false;
      const requestId=++permissionRefreshSequenceRef.current;
      const wasAllowed=boardEditAllowedRef.current;
      let allowed=false;
      try{allowed=await canEditStratMeetBoard(client,sessionId);}
      catch{
        if(!disposed&&requestId===permissionRefreshSequenceRef.current){
          boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOfflineDraftAllowed(false);setOperationReady(false);
          setNotice("Permission could not be verified. Editing and pending-operation replay are paused; local work remains preserved.");
        }
        return false;
      }
      if(disposed||requestId!==permissionRefreshSequenceRef.current)return false;
      boardEditAllowedRef.current=allowed;
      setBoardEditAllowed(allowed);
      setOfflineDraftAllowed(false);
      if(!allowed){
        setOperationReady(false);
        const confirmedObjects=confirmedProjectionRef.current?.objects;
        const localAnnotations=annotationsRef.current;
        const hasChangedSnapshot=!!confirmedObjects&&JSON.stringify(localAnnotations)!==JSON.stringify(confirmedObjects);
        const hasLocalWork=pendingOperationsRef.current.length>0||!!queuedSnapshotRef.current||hasChangedSnapshot;
        if(hasLocalWork){
          queuedSnapshotRef.current=localAnnotations;
          preserveRecoveryCopy(localAnnotations,true);
          operationConflictRef.current=true;setOperationConflict(true);
          setNotice(wasAllowed?"Tool Access was revoked. Unsent edits are preserved locally for recovery and will not be replayed.":"Board editing is unavailable. Unsent edits are preserved locally and will not be replayed without access.");
        }else{
          operationConflictRef.current=false;setOperationConflict(false);
          setNotice(wasAllowed?"Tool Access was revoked. The shared board is now read-only.":"The shared board is read-only. Ask the Owner or assigned IGL for Tool Access.");
        }
      }else{
        let requiresManualRecovery=false;
        try{const raw=window.localStorage.getItem(recoveryStorageKey);const saved=raw?JSON.parse(raw):null;requiresManualRecovery=saved?.sessionId===sessionId&&saved?.requiresManualRecovery===true;}catch{}
        if(requiresManualRecovery){
          operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);
          setNotice("Offline edits are preserved for recovery. Review and rebase them deliberately before they can sync.");
        }else if(!operationConflictRef.current){setOperationReady(hydratedOnce);setReadySessionId(sessionId);}
      }
      return allowed;
    };
    const refreshControllerToolAccess=async()=>{
      if(disposed||!isControllerRef.current)return;
      const requestId=++toolAccessRefreshSequenceRef.current;
      try{
        const rows=await listStratMeetToolAccess(client,sessionId);
        if(!disposed&&requestId===toolAccessRefreshSequenceRef.current){setToolAccessGrants(rows);setToolAccessStatus("ready");}
      }catch(error){if(!disposed&&requestId===toolAccessRefreshSequenceRef.current)setToolAccessStatus("error");throw error;}
    };
    let channel:ReturnType<typeof createStratMeetChannel>|null=null;
    let removeResumeRefreshListeners:(()=>void)|null=null;
    let permissionPollTimer:number|undefined;
    let operationPollTimer:number|undefined;
    void (async()=>{
      try{
    const initialPermissionStartedAt=performance.now();
    const initialPermissionPromise=refreshOwnBoardPermission().then(allowed=>{
      recordStratMeetMetric("meeting_permission_check_ms",performance.now()-initialPermissionStartedAt);
      return allowed;
    });
    // Start read-only hydration while the private Realtime channel is joining.
    void sync().catch(error=>{
      if(!disposed)setWorkspaceLoadError(describeWorkspaceFailure(error));
    });
    const realtimeAuthStartedAt=performance.now();
    await client.realtime.setAuth();
    recordStratMeetMetric("meeting_realtime_auth_ms",performance.now()-realtimeAuthStartedAt);
    if(disposed)return;
    const createdChannel=createStratMeetChannel(client,sessionId,userId,(event:StratMeetBoardEvent)=>{
      if(event.event_type==="board-cleared")setEphemeralEvents([]);\n      if(!hydratedOnce&&event.sequence_number>sequenceRef.current)lastRemoteRef.current=JSON.stringify(event.snapshot);
      else if(hydratedOnce&&event.sequence_number>sequenceRef.current){sequenceRef.current=event.sequence_number;void sync().then(()=>void drain()).catch(error=>{setOperationConflict(true);setNotice(error instanceof Error?error.message:"Legacy snapshot conflict; board editing paused.");});}
    },(rows)=>{
      setPresence(rows);
      const activeIds=new Set(rows.map(row=>row.user_id));
      setEphemeralEvents(current=>retainPresentStratMeetEphemeralEvents(current,activeIds,sessionId));
    },status=>{
      if(disposed)return;
      const firstConnection=!hasConnectedOnceRef.current;
      if(status!=="online"){
        const previouslyAuthorized=boardEditAllowedRef.current;
        const canKeepOfflineDraft=previouslyAuthorized&&hydratedOnce;
        setOfflineDraftAllowed(canKeepOfflineDraft);
        ++permissionRefreshSequenceRef.current;
        boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOperationReady(canKeepOfflineDraft);
        // A disconnected/reconnecting channel cannot authoritatively sustain remote pointer or attention state.
        setEphemeralEvents([]);
      }
      if(status==="online"){
        retryExhaustedRef.current=false;
        pendingOperationsRef.current=pendingOperationsRef.current.map(item=>({...item,attempts:0}));
        setOfflineDraftAllowed(false);setOperationReady(false);
        if(hasConnectedOnceRef.current&&reconnectStartedAtRef.current!==null){
          recordStratMeetMetric("realtime_reconnect_ms",performance.now()-reconnectStartedAtRef.current);
          incrementStratMeetCounter("realtime_reconnects");
        }
        hasConnectedOnceRef.current=true;reconnectStartedAtRef.current=null;
      }else if(hasConnectedOnceRef.current&&reconnectStartedAtRef.current===null){
        reconnectStartedAtRef.current=performance.now();
      }
      setConnection(status);
      if(status==="online"){
        if(firstConnection&&meetingStartSessionIdRef.current===sessionId&&meetingStartStartedAtRef.current!==null){
          recordStratMeetMetric("meeting_realtime_ready_ms",performance.now()-meetingStartStartedAtRef.current);
        }
        // Tool Access roster is controller UI metadata; it must not gate board readiness.
        void refreshControllerToolAccess().catch(()=>{});
        void (async()=>{
          // First join reuses the permission check already running in parallel with
          // channel setup. Reconnects still revalidate before queue replay.
          const initialAllowed=firstConnection?await initialPermissionPromise:false;
          const allowed=initialAllowed||await refreshOwnBoardPermission();
          if(!allowed||disposed)return;
          setWorkspaceLoadError(null);
          await sync();
          if(boardEditAllowedRef.current&&!operationConflictRef.current)await drain();
        })().catch(error=>{
          boardEditAllowedRef.current=false;setBoardEditAllowed(false);setOperationReady(false);
          setNotice(error instanceof Error?error.message:"Tool Access could not be refreshed after reconnect.");
        });
      }
    },(event)=>{
      const receivedAt=performance.now();
      incrementStratMeetCounter("realtime_operation_payload_bytes",new TextEncoder().encode(JSON.stringify(event.operation)).length);
      const confirmedSequence=confirmedProjectionRef.current?.lastSequence??0;
      if(event.operation.operation_sequence>confirmedSequence+1)incrementStratMeetCounter("out_of_order_operation_events");
      const acceptedAt=Date.parse(event.operation.accepted_at);
      void sync().then(()=>{
        requestAnimationFrame(()=>{
          recordStratMeetMetric("remote_event_to_projection_ms",performance.now()-receivedAt);
          if(Number.isFinite(acceptedAt))recordStratMeetMetric("server_accepted_to_remote_projection_ms",Math.max(0,Date.now()-acceptedAt));
        });
        void drain();
      }).catch(error=>{setOperationConflict(true);setNotice(error instanceof Error?error.message:"Operation event recovery failed; editing paused until recovery.");});
    },(event:StratMeetEphemeralEvent)=>{
      if(event.actor_id===userId||event.session_id!==sessionId||!isFreshStratMeetEphemeralEvent(event))return;
      if(event.event_type==="cursor"){
        const sentAt=Date.parse(event.sent_at),age=Date.now()-sentAt;
        if(!Number.isFinite(sentAt)||age>1600||age< -500){incrementStratMeetCounter("cursor_stale_events_dropped");return;}
        const receivedAt=performance.now();
        requestAnimationFrame(()=>{
          recordStratMeetMetric("cursor_receive_to_paint_ms",performance.now()-receivedAt);
          if(Number.isFinite(sentAt))recordStratMeetMetric("cursor_sender_to_remote_ms",Math.max(0,Date.now()-sentAt));
        });
      }
      // The private session channel's Realtime INSERT policy enforces the live editor grant.
      // Automatic gesture/camera previews must never move another participant's viewport.
      // Explicit Share Focus is the only follow event; it carries a durable sequence.
      if(event.event_type==="preview"&&event.intent==="settled-camera"&&Number.isSafeInteger(event.focus_sequence_number)&&Number(event.focus_sequence_number)>0&&event.actor_id!==userId&&event.session_id===session?.id){
        const accepted=acceptStratMeetSharedFocusPreview(event,lastRemoteFocusAtRef.current,lastRemoteFocusSequenceRef.current);
        if(accepted){
          lastRemoteFocusAtRef.current=accepted.sentAt;
          if(accepted.sequence!==null)lastRemoteFocusSequenceRef.current=accepted.sequence;
          incrementStratMeetCounter("shared_focus_preview_received");
          recordStratMeetMetric("shared_focus_presenter_to_follower_ms",Math.max(0,Date.now()-accepted.sentAt));
          const receivedAt=performance.now();
          onFollowFocus(accepted.region,"settled-camera");
          requestAnimationFrame(()=>requestAnimationFrame(()=>recordStratMeetMetric("shared_focus_receive_to_frame_ms",performance.now()-receivedAt)));
        }else incrementStratMeetCounter("shared_focus_preview_stale_drops");
      }
      setEphemeralEvents(current=>upsertStratMeetEphemeralEvent(current,event,userId,sessionId));
    },(event:StratMeetAccessEvent)=>{
      if(!event.granted)setEphemeralEvents(current=>removeStratMeetEphemeralActor(current,event.user_id));
      // The changed member rechecks their own server authority; every controller refreshes
      // the authoritative grant list so Owner and IGL never display stale access state.
      if(event.user_id===userId)void refreshOwnBoardPermission().then(async allowed=>{
        if(allowed){await sync();if(boardEditAllowedRef.current&&!operationConflictRef.current)await drain();}
        setNotice(allowed?"Tool Access confirmed. Shared-board editing is enabled.":"Tool Access revoked. The shared board is now read-only.");
      }).catch(error=>setNotice(error instanceof Error?error.message:"Tool Access status could not be refreshed."));
      void refreshControllerToolAccess().catch(error=>{
        if(isController)setNotice(error instanceof Error?error.message:"Tool Access roster could not be refreshed.");
      });
    });
    channel=createdChannel;
    channelRef.current=createdChannel;
    // Mobile browsers can suspend a backgrounded WebSocket without promptly
    // delivering a terminal channel status. Refresh the durable board cursor as
    // soon as the app becomes visible again; the channel remains the authority
    // for the green Connected state and will finish its own resubscription.
    let resumeRefreshInFlight=false,resumeRefreshQueued=false;
    const refreshAfterResume=()=>{
      if(document.visibilityState!=="visible"||disposed)return;
      if(resumeRefreshInFlight){resumeRefreshQueued=true;return;}
      resumeRefreshInFlight=true;
      void sync().then(async()=>{
        if(!disposed&&connectionRef.current==="online"){
          const allowed=await refreshOwnBoardPermission();
          if(allowed&&boardEditAllowedRef.current&&!operationConflictRef.current)await drain();
          await refreshControllerToolAccess();
        }
      }).catch(error=>{
        if(!disposed)setNotice(error instanceof Error?error.message:"The meeting is refreshing after app resume.");
      }).finally(()=>{
        resumeRefreshInFlight=false;
        if(resumeRefreshQueued&&!disposed&&document.visibilityState==="visible"){
          resumeRefreshQueued=false;
          refreshAfterResume();
        }
      });
    };
    removeResumeRefreshListeners=()=>{
      document.removeEventListener("visibilitychange",refreshAfterResume);
      window.removeEventListener("online",refreshAfterResume);
    };
    document.addEventListener("visibilitychange",refreshAfterResume);
    window.addEventListener("online",refreshAfterResume);
    permissionPollTimer=window.setInterval(()=>{
      if(!disposed&&connectionRef.current==="online"){
        void refreshOwnBoardPermission().then(async allowed=>{
          if(allowed){await sync();if(boardEditAllowedRef.current&&!operationConflictRef.current)await drain();}
          await refreshControllerToolAccess();
        }).catch(()=>{});
      }
    },5000);
    operationPollTimer=window.setInterval(()=>{
      if(!disposed&&hydratedOnce&&connectionRef.current==="online")void sync().then(()=>void drain()).catch(error=>{
        if(!disposed){setOperationConflict(true);setNotice(error instanceof Error?error.message:"Operation journal refresh failed; local recovery is preserved.");}
      });
    },8000);
    let hasUnparsedPendingRecovery=false;
    try{
      const clientKey=`squad-os:strat-meet:client:v1:${teamId}:${userId}`;
      clientIdRef.current=window.localStorage.getItem(clientKey)??crypto.randomUUID();window.localStorage.setItem(clientKey,clientIdRef.current);
      const currentQueue=readPendingOperationQueue(window.localStorage,operationStorageKey);
      const savedRecoveryRaw=window.localStorage.getItem(recoveryStorageKey);
      const savedRecovery=savedRecoveryRaw?JSON.parse(savedRecoveryRaw):null;
      if(savedRecovery?.sessionId===sessionId&&savedRecovery?.requiresManualRecovery===true&&Array.isArray(savedRecovery.annotations)){
        queuedSnapshotRef.current=savedRecovery.annotations;
        operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);
        setNotice("Recovered edits need your review. They will not be submitted automatically, even if Tool Access is restored.");
      }
      const legacyQueue=readPendingOperationQueue(window.localStorage,legacyOperationStorageKey);
      const queueRecoveryBackups=[operationStorageKey,legacyOperationStorageKey].flatMap(key=>
        [key+":corrupt",key+":invalid",key+":overflow",key+":needs-manual-recovery",key+":last-known-good:corrupt"].filter(backupKey=>!!window.localStorage.getItem(backupKey)));
      hasUnparsedPendingRecovery=queueRecoveryBackups.length>0;
      if(hasUnparsedPendingRecovery){
        if(savedRecovery?.sessionId===sessionId&&Array.isArray(savedRecovery.annotations)){
          queuedSnapshotRef.current=savedRecovery.annotations;
          try{window.localStorage.setItem(recoveryStorageKey,JSON.stringify({...savedRecovery,requiresManualRecovery:true}));}catch{}
        }
        operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);
        setNotice("Some saved pending edits need manual recovery. The original browser data is preserved; automatic replay is paused. Review and rebase safe edits to continue.");
      }
      const {current:migrated,otherSessions}=partitionPendingOperationsBySession(legacyQueue,sessionId);
      const uniqueQueue=new Map([...currentQueue,...migrated].map(item=>[item.operation.op_id,item]));
      pendingOperationsRef.current=[...uniqueQueue.values()].sort((a,b)=>a.operation.client_sequence-b.operation.client_sequence);
      if(migrated.length)writePendingOperationQueue(window.localStorage,operationStorageKey,pendingOperationsRef.current);
      if(otherSessions.length)writePendingOperationQueue(window.localStorage,legacyOperationStorageKey,otherSessions);
      else if(legacyQueue.length)window.localStorage.removeItem(legacyOperationStorageKey);
      setPendingOperationCount(pendingOperationsRef.current.length);
      const sequenceKey=`squad-os:strat-meet:client-seq:v1:${sessionId}:${clientIdRef.current}`;
      clientSequenceRef.current=Math.max(Number(window.localStorage.getItem(sequenceKey))||0,pendingOperationsRef.current.reduce((max,item)=>Math.max(max,item.operation.client_sequence),0));
    }catch{clientIdRef.current=crypto.randomUUID();}
    setHydrated(false);setReadySessionId("");setOperationReady(false);setConnection("reconnecting");
    void sync().then(()=>{if(hasUnparsedPendingRecovery){operationConflictRef.current=true;setOperationConflict(true);setOperationReady(false);setNotice("Some saved pending edits need manual recovery. The original browser data is preserved; automatic replay is paused.");return;}void drain();}).catch(async error=>{if(!disposed){setNotice("Workspace hydration needs attention.");setWorkspaceLoadError(describeWorkspaceFailure(error));setOperationConflict(true);setOperationReady(false);try{const state=await loadStratMeetState(client,sessionId);const generation=Number(state.board_generation)||1;const checkpoint=Number(state.checkpoint_operation_sequence)||0;const target=Number(state.operation_sequence_number)||checkpoint;if(target===checkpoint){suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(Array.isArray(state.snapshot)?state.snapshot:[]);setHydrated(true);setReadySessionId(sessionId);setOperationConflict(false);setNotice("The operation journal is temporarily unavailable. Opened the compatible saved board in read-only mode.");}else{const raw=window.localStorage.getItem(recoveryStorageKey);const saved=raw?JSON.parse(raw):null;if(saved?.generation===generation&&Array.isArray(saved.annotations)){suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(saved.annotations);}}}catch{if(!disposed)setWorkspaceLoadError(describeWorkspaceFailure(error));}}});
      }catch(error){
        if(!disposed){setWorkspaceLoadError(describeWorkspaceFailure(error));setNotice("The private meeting connection could not be initialized. Retry the workspace connection.");}
      }
    })();
    return()=>{
      disposed=true;removeResumeRefreshListeners?.();window.clearTimeout(hydrationTimeout);if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
      if(operationRetryTimerRef.current)window.clearTimeout(operationRetryTimerRef.current);
      if(operationDebounceTimerRef.current)window.clearTimeout(operationDebounceTimerRef.current);
      if(operationPollTimer!==undefined)window.clearInterval(operationPollTimer);
      if(permissionPollTimer!==undefined)window.clearInterval(permissionPollTimer);
      channelRef.current=null;historyActionRef.current=null;onRegisterHistoryActions(null);if(channel)void client.removeChannel(channel);
    };
  },[session?.id,session?.map_id,mapId,operationStorageKey,recoveryStorageKey,onRegisterHistoryActions,workspaceRetryToken]);
  useEffect(()=>{
    if(!session||session.map_id!==mapId||connection!=="online"||!channelRef.current)return;
    void trackStratMeetPresence(channelRef.current,{
      user_id:userId,display_name:displayName,
      player_number:members.find(m=>m.user_id===userId)?.player_number??null,
      joined_at:new Date().toISOString(),
    }).catch(e=>setNotice(e instanceof Error?e.message:"Presence could not be published."));
  },[session?.id,session?.map_id,mapId,connection,userId,displayName,members]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||!isPresenter||!supabase)return;
    const client=supabase;
    const sessionId=session.id;
    const timer=window.setInterval(()=>{void heartbeatStratMeet(client,sessionId).catch(e=>{
      setNotice(e instanceof Error?e.message:"Presenter connection needs to be restored.");
      setConnection("reconnecting");
    });},20000);
    return()=>window.clearInterval(timer);
  },[session?.id,session?.map_id,mapId,isPresenter]);

  useEffect(()=>{
    const gestureJustEnded=boardGestureActiveRef.current&&!boardGestureActive;
    boardGestureActiveRef.current=boardGestureActive;
    if(boardGestureActive||!operationReady||readySessionId!==session?.id||operationConflict||!session||session.map_id!==mapId||!canEditBoard||!visibleProjectionRef.current)return;
    // A boolean suppression flag can swallow a real pointer-up edit when React batches it
    // with a server projection update. The projection equality check below is the
    // authoritative echo filter; never discard a divergent local annotation state.
    if(suppressAnnotationEffectRef.current)suppressAnnotationEffectRef.current=false;
    const base=visibleProjectionRef.current;
    if(JSON.stringify(base.objects)===JSON.stringify(annotations))return;
    if(operationDebounceTimerRef.current)window.clearTimeout(operationDebounceTimerRef.current);
    const target=annotations;
    operationDebounceTimerRef.current=window.setTimeout(()=>{
      const current=visibleProjectionRef.current;
      if(!current||!session||session.map_id!==mapId)return;
      const drafts=diffBoardObjects(current.objects,target as BoardObject[],current.revisions,{
        sessionId:session.id,actorId:userId,clientId:clientIdRef.current,
        firstClientSequence:clientSequenceRef.current+1,boardGeneration:boardGenerationRef.current,
      });
      if(!drafts.length)return;
      clientSequenceRef.current+=drafts.length;
      try{window.localStorage.setItem(`squad-os:strat-meet:client-seq:v1:${session.id}:${clientIdRef.current}`,String(clientSequenceRef.current));window.localStorage.setItem(recoveryStorageKey,JSON.stringify({sessionId:session.id,generation:boardGenerationRef.current,requiresManualRecovery:connection!=="online",baseAnnotations:confirmedProjectionRef.current?.objects??current.objects,annotations:target}));}catch{}
      const admission=admitPendingOperations(pendingOperationsRef.current,drafts,new Set(operationSyncBusyRef.current?pendingOperationsRef.current.map(item=>item.operation.op_id):[]));
      if(!admission.accepted){
        setOperationConflict(true);setNotice("Pending edit storage limit reached. Existing queued edits and the recovery copy are preserved; sync or recover them before making more edits.");
        suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(current.objects);return;
      }
      const nextQueue=admission.queue;
      try{writePendingOperationQueue(window.localStorage,operationStorageKey,nextQueue);}
      catch{setOperationConflict(true);setNotice("Device storage could not safely save these edits. The previous queue and recovery copy are preserved; editing is paused.");suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(current.objects);return;}
      pendingOperationsRef.current=nextQueue;
      try{
        const optimistic=applyOptimisticOperations(current,drafts);
        visibleProjectionRef.current=optimistic;
      }catch{
        setOperationConflict(true);
        setNotice("This edit could not be safely queued. The local recovery copy is preserved and editing is paused.");
        suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(current.objects);return;
      }
      setPendingOperationCount(pendingOperationsRef.current.length);
      recordStratMeetMetric("pending_queue_depth",pendingOperationsRef.current.length);
      drainPendingRef.current();
    },gestureJustEnded?0:40);
    return()=>{if(operationDebounceTimerRef.current)window.clearTimeout(operationDebounceTimerRef.current);};
  },[annotations,boardGestureActive,operationReady,readySessionId,operationConflict,session?.id,session?.map_id,mapId,canEditBoard,userId,operationStorageKey,recoveryStorageKey]);

  const flushSnapshot=useCallback(async()=>{
    if(!supabase||!session||session.map_id!==mapId||!canEditBoard||connection!=="online"||!hydrated||operationReady||operationConflict||commitBusyRef.current)return;
    const next=queuedSnapshotRef.current;
    if(!next)return;
    queuedSnapshotRef.current=null;commitBusyRef.current=true;
    const nextSequence=sequenceRef.current+1;
    let retryQueued=false;
    try{
      const state=await commitStratMeetBoard(supabase,session.id,next,nextSequence);
      sequenceRef.current=Number(state.sequence_number);
      const canonical=Array.isArray(state.snapshot)?state.snapshot:[];
      lastRemoteRef.current=JSON.stringify(canonical);
      if(JSON.stringify(canonical)!==JSON.stringify(next)){
        onAnnotationsChangeRef.current(canonical);
      }else{
        const event:StratMeetBoardEvent={
          session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,
          sequence_number:sequenceRef.current,event_type:"snapshot",snapshot:canonical,sent_at:new Date().toISOString(),
        };
        if(channelRef.current&&connection==="online")await broadcastStratMeetBoard(channelRef.current,event);
      }
      retryQueued=true;
    }catch(e){
      const message=e instanceof Error?e.message:"Live update failed. Reconnect to sync.";
      if(message.includes("sequence_conflict")){
        try{const latest=await loadStratMeetState(supabase,session.id);sequenceRef.current=Number(latest.sequence_number)||0;const snapshot=Array.isArray(latest.snapshot)?latest.snapshot:[];lastRemoteRef.current=JSON.stringify(snapshot);onAnnotationsChangeRef.current(snapshot);queuedSnapshotRef.current=null;}
        catch{queuedSnapshotRef.current=next;}
      }else{queuedSnapshotRef.current=next;}
      setNotice(message);setConnection("reconnecting");
    }
    finally{
      commitBusyRef.current=false;
      if(retryQueued&&queuedSnapshotRef.current)void flushSnapshot();
    }
  },[session?.id,session?.map_id,mapId,canEditBoard,hydrated,operationReady,operationConflict,userId,connection,onAnnotationsChange]);

  activeFocusSessionRef.current=session?.id??"";
  const publishEphemeralRef=useRef(publishEphemeral);
  publishEphemeralRef.current=publishEphemeral;
  activeFocusSessionRef.current=session?.id??"";

  const queueFocusCommit=useCallback((client:NonNullable<typeof supabase>,sessionId:string,actorId:string,region:{x:number;y:number;width:number;height:number})=>{
    if(pendingFocusCommitRef.current||focusCommitBusyRef.current)incrementStratMeetCounter("shared_focus_commit_coalesced");
    pendingFocusCommitRef.current={sessionId,region,client,actorId};
    if(focusCommitBusyRef.current)return;
    focusCommitBusyRef.current=true;
    void (async()=>{
      try{
        while(pendingFocusCommitRef.current){
          const pending=pendingFocusCommitRef.current;
          pendingFocusCommitRef.current=null;
          // Keep one stable payload across retries so a committed-but-timed-out RPC
          // is recognized as an exact idempotent retry by the server.
          const focus:StratMeetFocusState={actor_id:pending.actorId,intent:"settled-camera",region:pending.region,sent_at:new Date().toISOString()};
          let acceptedState:Awaited<ReturnType<typeof commitStratMeetFocus>>|null=null;
          let failedMessage="";
          let nextSequence=focusSequenceRef.current+1;
          for(let attempt=0;attempt<4&&!acceptedState;attempt++){
            try{
              const commitStartedAt=performance.now();
              const state=await commitStratMeetFocus(pending.client,pending.sessionId,focus,nextSequence);
              recordStratMeetMetric("shared_focus_commit_rpc_ms",performance.now()-commitStartedAt);
              const stateFocus=state.focus_state;
              const samePayload=!!stateFocus&&stateFocus.actor_id===pending.actorId&&stateFocus.sent_at===focus.sent_at
                &&stateFocus.region.x===pending.region.x&&stateFocus.region.y===pending.region.y
                &&stateFocus.region.width===pending.region.width&&stateFocus.region.height===pending.region.height;
              const acceptedSequence=Number(state.focus_sequence_number)||0;
              // The database assigns the next monotonic sequence under the session row lock.
              // A client may have raced another tab; matching the committed payload is the
              // acknowledgement, even when the server sequence differs from our stale guess.
              if(acceptedSequence>0&&samePayload)acceptedState=state;
              else{
                if(activeFocusSessionRef.current!==pending.sessionId)break;
                focusSequenceRef.current=acceptedSequence;
                nextSequence=acceptedSequence+1;
              }
            }catch(error){
              const message=error instanceof Error?error.message:"Shared map focus could not be synchronized.";
              if(!message.includes("focus_sequence_conflict")){failedMessage=message;break;}
              incrementStratMeetCounter("shared_focus_sequence_conflicts");
              let latestState;
              try{latestState=await loadStratMeetState(pending.client,pending.sessionId);}
              catch(loadError){failedMessage=loadError instanceof Error?loadError.message:"Shared focus sequence could not be refreshed.";break;}
              if(activeFocusSessionRef.current!==pending.sessionId)break;
              focusSequenceRef.current=Number(latestState.focus_sequence_number)||0;
              nextSequence=focusSequenceRef.current+1;
              // Multiple tabs/editors may race the same focus sequence. Back off briefly
              // after refreshing the authoritative cursor instead of stampeding the RPC.
              await new Promise(resolve=>window.setTimeout(resolve,Math.min(400,40*2**attempt)+Math.random()*60));
            }
          }
          if(!acceptedState){
            if(activeFocusSessionRef.current===pending.sessionId)setNotice(failedMessage||"Another editor changed shared focus repeatedly. Retry Share Focus.");
            continue;
          }
          if(activeFocusSessionRef.current===pending.sessionId){
            focusSequenceRef.current=Number(acceptedState.focus_sequence_number)||nextSequence;
            incrementStratMeetCounter("shared_focus_durable_commits");
            const centerX=pending.region.x+pending.region.width/2,centerY=pending.region.y+pending.region.height/2;
            publishEphemeralRef.current({event_type:"preview",intent:"settled-camera",focus_sequence_number:Number(acceptedState.focus_sequence_number)||nextSequence,x:centerX,y:centerY,region:pending.region});
          }
        }
      }finally{focusCommitBusyRef.current=false;}
    })();
  },[]);

  const publishSharedFocus=useCallback((region:{x:number;y:number;width:number;height:number})=>{
    const client=supabase;
    if(!client||!session||session.map_id!==mapId||!canEditBoard||connection!=="online"||!hydrated){
      setNotice("Reconnect and confirm Tool Access before sharing a map focus.");
      return;
    }
    queueFocusCommit(client,session.id,userId,region);
  },[session?.id,session?.map_id,mapId,canEditBoard,connection,hydrated,userId,queueFocusCommit]);
  useEffect(()=>{
    onRegisterSharedFocusPublisher(publishSharedFocus);
    return()=>onRegisterSharedFocusPublisher(null);
  },[publishSharedFocus,onRegisterSharedFocusPublisher]);

  // Automatic camera-follow publishing is intentionally disabled. Each participant
  // keeps an independent viewport; explicit Share View / Share Focus actions remain available.


  useEffect(()=>()=> {
    if(focusPreviewTimerRef.current)window.clearTimeout(focusPreviewTimerRef.current);
    if(focusCommitTimerRef.current)window.clearTimeout(focusCommitTimerRef.current);
    focusPreviewTimerRef.current=undefined;focusCommitTimerRef.current=undefined;
    latestFocusPreviewRef.current=null;pendingFocusCommitRef.current=null;
  },[session?.id,session?.map_id,mapId,isPresenter,isOwner,hydrated]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||isPresenter||!supabase)return;
    const client=supabase;
    const timer=window.setInterval(()=>{
      if(new Date(session.presenter_lease_expires_at).getTime()>Date.now())return;
      void failoverStratMeetToSelf(client,session.id).then(setSession).catch(()=>{});
    },5000);
    return()=>window.clearInterval(timer);
  },[session?.id,session?.map_id,session?.presenter_lease_expires_at,mapId,isPresenter]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||!canEditBoard||!hydrated||operationReady||operationConflict)return;
    const serialized=JSON.stringify(annotations);
    if(serialized===lastRemoteRef.current)return;
    queuedSnapshotRef.current=annotations;
    if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current=window.setTimeout(()=>void flushSnapshot(),180);
  },[annotations,session?.id,session?.map_id,mapId,canEditBoard,hydrated,operationReady,operationConflict,flushSnapshot]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||!isController)return;
    void refreshPending();
    const timer=window.setInterval(()=>void refreshPending(),3500);
    return()=>window.clearInterval(timer);
  },[session?.id,session?.map_id,mapId,isController,refreshPending]);

  useEffect(()=>{if(!operationReady&&!operationConflict&&connection==="online"&&session?.map_id===mapId&&queuedSnapshotRef.current&&canEditBoard)void flushSnapshot();},[connection,canEditBoard,operationReady,operationConflict,session?.map_id,mapId,flushSnapshot]);

  const rebaseLocalEdits=async()=>{
    if(!boardEditAllowedRef.current||connectionRef.current!=="online"){setNotice("Reconnect and verify current Tool Access before rebasing recovered work.");return;}
    if(!session||!confirmedProjectionRef.current){setNotice("The latest board is not ready for recovery.");return;}
    let saved:{sessionId?:string;generation?:number;baseAnnotations?:BoardObject[];annotations?:BoardObject[]}|null=null;
    try{const raw=window.localStorage.getItem(recoveryStorageKey);saved=raw?JSON.parse(raw):null;}catch{}
    const confirmed=confirmedProjectionRef.current;
    if(!saved||saved.sessionId!==session.id||!Array.isArray(saved.baseAnnotations)||!Array.isArray(saved.annotations)){
      setNotice("This recovery copy is incomplete or belongs to another meeting. It remains saved for manual recovery.");
      return;
    }
    const generationChanged=saved.generation!==confirmed.generation;
    const result=rebaseBoardObjects(saved.baseAnnotations,saved.annotations,confirmed.objects);
    if(result.conflicts.length){
      const reason=generationChanged?"The board generation changed and some old objects no longer have a safe match. ":"";
      setNotice(reason+"Some objects changed on both sides ("+result.conflicts.slice(0,4).join(", ")+"). The local recovery copy is preserved; conflicting items need manual review.");
      return;
    }
    const drafts=diffBoardObjects(confirmed.objects,result.objects,confirmed.revisions,{
      sessionId:session.id,actorId:userId,clientId:clientIdRef.current,
      firstClientSequence:clientSequenceRef.current+1,boardGeneration:confirmed.generation,
    });
    clientSequenceRef.current+=drafts.length;
    try{
      window.localStorage.setItem(`squad-os:strat-meet:client-seq:v1:${session.id}:${clientIdRef.current}`,String(clientSequenceRef.current));
      if(drafts.length)writePendingOperationQueue(window.localStorage,operationStorageKey,drafts);
      else window.localStorage.removeItem(operationStorageKey);
      window.localStorage.setItem(recoveryStorageKey,JSON.stringify({sessionId:session.id,generation:confirmed.generation,requiresManualRecovery:false,baseAnnotations:confirmed.objects,annotations:result.objects}));
      // The user explicitly completed a safe rebase; quarantine copies are no longer unresolved.
      for(const suffix of [":needs-manual-recovery",":overflow",":corrupt",":invalid",":last-known-good:corrupt"])window.localStorage.removeItem(operationStorageKey+suffix);
    }catch{setNotice("Device storage is unavailable. Keep this meeting open while recovery syncs.");return;}
    pendingOperationsRef.current=drafts;
    queuedSnapshotRef.current=null;
    visibleProjectionRef.current=applyOptimisticOperations(confirmed,drafts);
    suppressAnnotationEffectRef.current=true;onAnnotationsChangeRef.current(result.objects);
    setPendingOperationCount(drafts.length);
    operationConflictRef.current=false;setOperationConflict(false);setOperationReady(true);
    setNotice(drafts.length?"Non-conflicting edits were rebased and queued for sync.":"The latest board already contains your edits; no replay was needed.");
    drainPendingRef.current();
  };

  const run=async(action:()=>Promise<unknown>,success:string)=>{
    if(busy)return;setBusy(true);setNotice("");setWorkspaceLoadError(null);
    try{await action();setNotice(success);if(supabase){const latest=await loadActiveStratMeet(supabase,teamId);setSession(latest);}}
    catch(e){setNotice("Meeting action needs attention.");setWorkspaceLoadError(describeWorkspaceFailure(e));}
    finally{setBusy(false);}
  };
  const retryWorkspaceHydration=()=>{
    setWorkspaceLoadError(null);setNotice("Retrying workspace connection…");setHydrated(false);setOperationReady(false);setReadySessionId("");setWorkspaceRetryToken(value=>value+1);
    if(supabase)void loadActiveStratMeet(supabase,teamId).then(latest=>{setSession(latest);}).catch(error=>setWorkspaceLoadError(describeWorkspaceFailure(error)));
  };

  const start=async()=>{
    // Guard synchronously: rapid taps must not issue duplicate create-session RPCs
    // before React has rendered the disabled button.
    if(startInFlightRef.current||busy)return;
    startInFlightRef.current=true;
    const startClickedAt=performance.now();
    meetingStartStartedAtRef.current=startClickedAt;
    meetingStartSessionIdRef.current="";
    meetingStartReadyRecordedRef.current=false;
    setBusy(true);setNotice("");setWorkspaceLoadError(null);
    try{
      if(!supabase)throw new Error("Supabase is not configured.");
      // Skip a serial preflight SELECT. The database's unique active-session
      // index arbitrates concurrent starts; query the existing session only on conflict.
      const presenterId=isOwner?selectedPresenterId:userId;
      try{
        const createStartedAt=performance.now();
        const created=await createStratMeet(supabase,teamId,mapId,presenterId);
        recordStratMeetMetric("meeting_create_rpc_ms",performance.now()-createStartedAt);
        meetingStartStartedAtRef.current=startClickedAt;
        meetingStartSessionIdRef.current=created.id;
        meetingStartReadyRecordedRef.current=false;
        // The create RPC already returns the authoritative session. Do not block
        // workspace hydration on a redundant second SELECT of the same active row.
        setSession(created);
        setNotice("Meeting created. Connecting workspace…");
      }catch(error){
        // A concurrent start may have won the race. Recover the existing session
        // only on the error path; keep the normal successful path to two requests.
        const latest=await loadActiveStratMeet(supabase,teamId).catch(()=>null);
        if(latest){setSession(latest);setNotice("Active meeting found. Rejoining workspace…");return;}
        throw error;
      }
    }catch(e){
      setNotice("Meeting could not be started.");
      setWorkspaceLoadError(describeWorkspaceFailure(e));
    }finally{
      startInFlightRef.current=false;
      setBusy(false);
    }
  };
  const takeover=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");setSession(await takeoverStratMeet(supabase,session.id));},"Owner control transferred.");
  const request=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");await requestStratMeetPresenterAccess(supabase,session.id);},"Presenter request sent to the meeting controller.");
  const respond=(accept:boolean)=>run(async()=>{if(!supabase||!pending)throw new Error("No pending request.");setSession(await resolveStratMeetPresenterRequest(supabase,pending.id,accept));setPending(null);},accept?"Presenter access granted.":"Presenter request declined.");
  const assign=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");if(!selectedPresenterId)throw new Error("Choose a team member first.");setSession(await assignStratMeetPresenter(supabase,session.id,selectedPresenterId));},"Presenter focus lead updated. Board edit grants remain unchanged.");
  const toggleToolAccess=async(targetUserId:string,grant:boolean)=>{
    if(!supabase||!session||!isController||toolAccessBusy)return;
    setToolAccessBusy(true);
    try{
      await setStratMeetToolAccess(supabase,session.id,targetUserId,grant);
      let rosterRefreshed=true;
      try{
        const requestId=++toolAccessRefreshSequenceRef.current;
        const rows=await listStratMeetToolAccess(supabase,session.id);
        if(requestId===toolAccessRefreshSequenceRef.current){setToolAccessGrants(rows);setToolAccessStatus("ready");}
      }catch{rosterRefreshed=false;}
      let liveNotified=true;
      if(channelRef.current)try{await broadcastStratMeetAccessChange(channelRef.current,{session_id:session.id,actor_id:userId,user_id:targetUserId,granted:grant,sent_at:new Date().toISOString()});}catch{liveNotified=false;}
      if(!rosterRefreshed){setToolAccessStatus("error");setNotice("Permission saved, but the access list could not be refreshed. It will retry automatically.");}
      else if(!liveNotified)setNotice("Permission saved, but the live notification could not be delivered. Connected clients will refresh their server permissions.");
      else setNotice(grant?"Tool Access granted. The player can now edit the shared board.":"Tool Access revoked. Committed work remains; new operations are blocked.");
    }catch(error){setNotice(error instanceof Error?error.message:"Tool Access could not be updated.");}
    finally{setToolAccessBusy(false);}
  };
  const end=async()=>{
    if(busy||!supabase||!session)return;
    const endingSessionId=session.id;
    if(pendingOperationsRef.current.length||operationSyncBusyRef.current||queuedSnapshotRef.current){
      setNotice("Sync all pending board edits before ending the meeting. Your local recovery copy is preserved; the meeting remains active.");
      return;
    }
    setBusy(true);setNotice("");setWorkspaceLoadError(null);
    try{
      await endStratMeet(supabase,endingSessionId);
      // End is terminal for this local workspace: do not let the generic action
      // wrapper immediately reload and resurrect the just-ended active row.
      setSession(null);setPresence([]);setPending(null);setToolAccessGrants([]);
      setToolAccessStatus("loading");setBoardEditAllowed(false);boardEditAllowedRef.current=false;
      setOfflineDraftAllowed(false);setConnection("offline");setHydrated(false);
      setOperationReady(false);setReadySessionId("");setWorkspaceLoadError(null);
      onBoardAccessStateChange(false,false,false,null);
      onWorkspaceErrorChange(null);
      onEphemeralEventsChange([]);
      onRegisterSharedFocusPublisher(null);
      onRegisterEphemeralPublisher(()=>{});
      setNotice("Meeting ended. The shared workspace is now closed.");
      // If a different meeting won a concurrent start, surface that one only.
      const latest=await loadActiveStratMeet(supabase,teamId);
      if(latest&&latest.id!==endingSessionId){
        setSession(latest);
        setNotice("The previous meeting ended. Another active meeting is available.");
        if(latest.map_id!==mapId)onOpenMap(latest.map_id);
      }
    }catch(error){
      setNotice("Meeting could not be ended cleanly.");
      setWorkspaceLoadError(describeWorkspaceFailure(error));
    }finally{setBusy(false);}
  };

  return <section className="strat-live-controls strat-meet-read-only-shell" aria-label="Live meeting controls" inert aria-readonly="true">
    <div className="strat-live-main">
      <span className={`strat-live-indicator ${connection} ${presenterLeaseExpired?"paused":""}`}><i/>{session?(presenterLeaseExpired?"PAUSED · WAITING FOR PRESENTER":operationConflict?"CONFLICT · NEEDS ATTENTION":connection==="online"?(operationReady?(pendingOperationCount>0?"SYNCING · "+pendingOperationCount+" PENDING":"SYNCED"):"SYNCING") :connection==="reconnecting"?(offlineDraftAllowed?"RECONNECTING · LOCAL DRAFT":"SYNCING · RECONNECTING"):(offlineDraftAllowed||pendingOperationCount>0?"OFFLINE · LOCAL DRAFT":"OFFLINE")):"NO MEETING"}</span>
      {session&&<span className="strat-live-presenter">Presenter · <strong>{presenterName}</strong></span>}
      {session&&<span className="strat-live-presence">{presence.length} online</span>}{!session&&isOwner&&!assignedIglId&&<span className="strat-live-presence">No IGL assigned · Owner can host</span>}
    </div>
    <div className="strat-live-actions">
      {!session&&canPresent&&<>{isOwner&&assignedIglId&&assignedIglId!==userId&&<label className="strat-presenter-select">Presenter<select value={selectedPresenterId} onChange={event=>setSelectedPresenterId(event.target.value)}><option value={userId}>Owner · You</option><option value={assignedIglId}>Assigned IGL</option></select></label>}<button type="button" disabled={busy} onClick={start}>Create Meeting</button></>}
      {session&&isController&&<details className="strat-tool-access">
        <summary>Tool Access <span>{toolAccessBusy?"Updating…":toolAccessStatus==="loading"?"Loading…":toolAccessStatus==="error"?"Unavailable":toolAccessGrants.length?toolAccessGrants.length+" granted":"No additional grants"}</span></summary>
        <div className="strat-tool-access-list">
          <label className="strat-tool-access-controller" key={"meeting-starter-"+session.started_by}>
            <input type="checkbox" checked disabled aria-label="Meeting starter always has Tool Access"/>
            <span>{members.find(member=>member.user_id===session.started_by)?.display_name??"Meeting starter"} <small>Meeting starter · Always enabled</small></span>
          </label>
          {session.owner_id!==session.started_by&&<label className="strat-tool-access-controller" key={"team-owner-"+session.owner_id}>
            <input type="checkbox" checked disabled aria-label="Team Owner always has Tool Access"/>
            <span>{members.find(member=>member.user_id===session.owner_id)?.display_name??"Team Owner"} <small>Team Owner · Always enabled</small></span>
          </label>}
          {session.assigned_igl_id&&session.assigned_igl_id!==session.owner_id&&session.assigned_igl_id!==session.started_by&&<label className="strat-tool-access-controller" key={"assigned-igl-"+session.assigned_igl_id}>
            <input type="checkbox" checked disabled aria-label="Assigned IGL always has Tool Access"/>
            <span>{members.find(member=>member.user_id===session.assigned_igl_id)?.display_name??"Assigned IGL"} <small>Assigned IGL · Always enabled</small></span>
          </label>}
          {members.filter(member=>member.user_id!==session.owner_id&&member.user_id!==session.assigned_igl_id&&member.user_id!==session.started_by).map(member=><label key={member.user_id}>
            <input type="checkbox" checked={toolAccessGrants.some(row=>row.user_id===member.user_id)} disabled={toolAccessBusy} onChange={event=>void toggleToolAccess(member.user_id,event.target.checked)}/>
            <span>{member.player_number?"P"+member.player_number+" · ":""}{member.display_name}</span>
          </label>)}
          {!members.some(member=>member.user_id!==session.owner_id&&member.user_id!==session.assigned_igl_id)&&<small>No additional active members are available.</small>}
          <small role="status" aria-live="polite">{toolAccessStatus==="error"?"Access list could not be verified.":toolAccessBusy?"Updating player permissions…":"Owner and assigned IGL always retain edit access. Grants allow multiple players to edit concurrently."}</small>
        </div>
      </details>}
      {session&&isController&&<label className="strat-presenter-select">Presenter / Focus Lead<select value={selectedPresenterId} onChange={event=>setSelectedPresenterId(event.target.value)}><option value={userId}>You · {displayName}</option>{members.filter(m=>m.user_id!==userId).map(m=><option key={m.user_id} value={m.user_id}>{m.player_number ? "P"+m.player_number+" · " : ""}{m.display_name}</option>)}</select></label>}
      {session&&isController&&selectedPresenterId!==session.current_presenter_id&&<button type="button" disabled={busy} onClick={assign}>Assign Presenter</button>}
      {session&&canRequestPresenter&&<button type="button" disabled={busy} onClick={request}>Request to Present</button>}
      {session&&isOwner&&!isPresenter&&<button type="button" disabled={busy} onClick={takeover}>Take Over</button>}
      {session&&isController&&<button type="button" className="strat-live-end-button" disabled={busy||pendingOperationCount>0||operationSyncBusyRef.current||!!queuedSnapshotRef.current} title={pendingOperationCount>0||operationSyncBusyRef.current||!!queuedSnapshotRef.current?"Sync pending board edits before ending the meeting":undefined} onClick={end}>End Meeting</button>}
      {session&&session.map_id!==mapId&&<button type="button" disabled={busy} onClick={()=>onOpenMap(session.map_id)}>Open Active Map</button>}
    </div>
    {pending&&isController&&<div className="strat-handover-prompt">
      <span><strong>{members.find(m=>m.user_id===pending.requester_id)?.display_name??"A team host"}</strong> requests Presenter access.</span>
      <button type="button" disabled={busy} onClick={()=>respond(true)}>Accept</button>
      <button type="button" disabled={busy} onClick={()=>respond(false)}>Decline</button>
    </div>}
    {session&&<div className="strat-live-roster" aria-label="Connected team members">
      {presence.map(p=><span key={p.user_id} title={p.display_name} className="strat-live-avatar">{(p.display_name||"P").slice(0,1).toUpperCase()}</span>)}
    </div>}
    {workspaceLoadError&&<div className="strat-live-error" role="alert"><span className="strat-live-error-mark" aria-hidden="true">!</span><div className="strat-live-error-copy"><strong>Workspace needs attention</strong><span>{workspaceLoadError}</span></div><button type="button" onClick={retryWorkspaceHydration} disabled={busy}>Retry</button></div>}
    {!workspaceLoadError&&notice&&<p className="strat-live-notice" role="status">{notice}</p>}
    {session&&(canEditBoard&&queuedSnapshotRef.current&&!operationReady||canEditBoard&&operationReady||canEditBoard&&operationConflict&&pendingOperationCount>0||operationReady&&pendingOperationCount>0||!canEditBoard&&(pendingOperationCount>0||!!queuedSnapshotRef.current))&&<div className="strat-live-utility-actions" aria-label="Board recovery and history controls">{canEditBoard&&queuedSnapshotRef.current&&!operationReady&&<button type="button" className="strat-live-retry" disabled={busy} onClick={()=>void flushSnapshot()}>Retry Sync</button>}{canEditBoard&&operationReady&&<><button type="button" className="strat-live-history-button" disabled={!historyStatus.can_undo||pendingOperationCount>0||busy} onClick={()=>historyActionRef.current?.undo()}>Undo</button><button type="button" className="strat-live-history-button" disabled={!historyStatus.can_redo||pendingOperationCount>0||busy} onClick={()=>historyActionRef.current?.redo()}>Redo</button></>}{boardEditAllowed&&connection==="online"&&operationConflict&&(pendingOperationCount>0||!!queuedSnapshotRef.current)&&<button type="button" className="strat-live-retry" disabled={busy} onClick={()=>void rebaseLocalEdits()}>Rebase Safe Edits</button>}{canEditBoard&&connection!=="online"&&pendingOperationCount>0&&<span className="strat-live-pending" role="status">{pendingOperationCount} offline edits · saved for recovery, not synced</span>}{!canEditBoard&&pendingOperationCount>0&&<span className="strat-live-pending" role="status">{pendingOperationCount} unsynced local edits · not on shared board</span>}{!canEditBoard&&queuedSnapshotRef.current&&<span className="strat-live-pending" role="status">Unsent local edits · saved for recovery, not synced</span>}{operationReady&&pendingOperationCount>0&&<><span className="strat-live-pending" role="status">{pendingOperationCount} pending board edits</span>{connection==="online"&&<button type="button" className="strat-live-retry" disabled={busy} onClick={()=>{retryExhaustedRef.current=false;pendingOperationsRef.current=pendingOperationsRef.current.map(item=>({...item,attempts:0}));try{writePendingOperationQueue(window.localStorage,operationStorageKey,pendingOperationsRef.current);}catch{}void drainPendingRef.current();}}>Retry Sync</button>}</>}</div>}
  </section>;
}
