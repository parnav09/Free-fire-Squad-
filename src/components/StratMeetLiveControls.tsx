import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase/client";
import {
  broadcastStratMeetBoard, commitStratMeetBoard, commitStratMeetCamera, createStratMeet, createStratMeetChannel,
  endStratMeet, failoverStratMeetToSelf, heartbeatStratMeet, loadActiveStratMeet, loadStratMeetState,
  requestStratMeetHandover, respondStratMeetHandover, takeoverStratMeet, assignStratMeetPresenter, requestStratMeetPresenterAccess, resolveStratMeetPresenterRequest,
  trackStratMeetPresence, type StratMeetBoardEvent, type StratMeetHandoverRequest,
  type StratMeetPresence, type StratMeetSession,
} from "../lib/strat-meet/realtime";
import "./StratMeetLiveControls.css";

type Member = { user_id: string; display_name: string; player_number: number | null };
type Props = {
  teamId: string;
  userId: string;
  displayName: string;
  isOwner: boolean;
  assignedIglId: string | null;
  canPresent: boolean;
  onPresenterStateChange: (active: boolean, presenter: boolean, mapMatches: boolean) => void;
  onOpenMap: (mapId: string) => void;
  mapId: string;
  members: Member[];
  annotations: unknown[];
  onAnnotationsChange: (items: unknown[]) => void;
  camera: { zoom: number; x: number; y: number };
  onCameraChange: (camera: { zoom: number; x: number; y: number }) => void;
};

export default function StratMeetLiveControls(props: Props) {
  const { teamId,userId,displayName,isOwner,assignedIglId,canPresent,onPresenterStateChange,onOpenMap,mapId,members,annotations,onAnnotationsChange,camera,onCameraChange }=props;
  const [session,setSession]=useState<StratMeetSession|null>(null);
  const [presence,setPresence]=useState<StratMeetPresence[]>([]);
  const [connection,setConnection]=useState<"online"|"offline"|"reconnecting">("offline");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState<StratMeetHandoverRequest|null>(null);
  const [hydrated,setHydrated]=useState(false);
  const [clockNow,setClockNow]=useState(Date.now());
  const [selectedPresenterId,setSelectedPresenterId]=useState(userId);
  const cameraSequenceRef=useRef(0);
  const lastRemoteCameraRef=useRef("");
  const channelRef=useRef<ReturnType<typeof createStratMeetChannel>|null>(null);
  const sequenceRef=useRef(0);
  const lastRemoteRef=useRef("");
  const commitTimerRef=useRef<number|undefined>(undefined);
  const commitBusyRef=useRef(false);
  const queuedSnapshotRef=useRef<unknown[]|null>(null);

  const isPresenter=session?.current_presenter_id===userId;
  const isController=isOwner||userId===assignedIglId;
  const presenterLeaseExpired=!!session&&new Date(session.presenter_lease_expires_at).getTime()<=clockNow;
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{if(session&&!isPresenter){queuedSnapshotRef.current=null;if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);}},[session?.id,session?.current_presenter_id,isPresenter]);
  useEffect(()=>{onPresenterStateChange(!!session,!!session&&isPresenter,!!session&&session.map_id===mapId);},[session?.id,session?.current_presenter_id,session?.map_id,mapId,isPresenter,onPresenterStateChange]);
  const canRequestPresenter=!!session && session.map_id===mapId && canPresent && !isPresenter && !isController;
  const presenterName=useMemo(()=>members.find(m=>m.user_id===session?.current_presenter_id)?.display_name ??
    (session?.current_presenter_id===userId?displayName:"Team Presenter"),[members,session?.current_presenter_id,userId,displayName]);

  const refreshPending=useCallback(async()=>{
    if(!supabase||!session||session.map_id!==mapId||!isController)return;
    const {data,error}=await supabase.from("strat_meet_handover_requests")
      .select("id,session_id,requester_id,target_presenter_id,status,created_at,expires_at")
      .gt("expires_at",new Date().toISOString())
      .eq("session_id",session.id).eq("target_presenter_id",userId).eq("status","pending")
      .order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(!error)setPending(data as StratMeetHandoverRequest|null);
  },[session,isController,userId,mapId]);

  useEffect(()=>{
    let cancelled=false;
    if(!supabase||!teamId){setSession(null);return;}
    const client=supabase;
    const refresh=()=>void loadActiveStratMeet(client,teamId).then(active=>{
      if(cancelled)return;
      if(active){setSession(current=>current?.id===active.id&&current.current_presenter_id===active.current_presenter_id&&current.presenter_lease_expires_at===active.presenter_lease_expires_at?current:active);if(active.map_id!==mapId){setNotice("Opening the active meeting map…");onOpenMap(active.map_id);}else setNotice("");}
      else setSession(null);
    }).catch(e=>{if(!cancelled)setNotice(e instanceof Error?e.message:"Could not check active meeting.");});
    refresh();
    const timer=window.setInterval(refresh,4000);
    return()=>{cancelled=true;window.clearInterval(timer);};
  },[teamId,mapId,onOpenMap]);

  useEffect(()=>{
    if(!supabase||!session||session.map_id!==mapId){setHydrated(false);setPresence([]);setConnection("offline");return;}
    const client=supabase;
    let disposed=false;
    let hydratedOnce=false;
    let bufferedEvent:StratMeetBoardEvent|null=null;
    setHydrated(false);setConnection("reconnecting");
    const channel=createStratMeetChannel(client,session.id,userId,(event:StratMeetBoardEvent)=>{
      if(!hydratedOnce){if(!bufferedEvent||event.sequence_number>bufferedEvent.sequence_number||(event.camera_sequence_number??0)>(bufferedEvent.camera_sequence_number??0))bufferedEvent=event;return;}
      if(event.camera && Number.isSafeInteger(event.camera_sequence_number) && (event.camera_sequence_number as number)>cameraSequenceRef.current){
        cameraSequenceRef.current=event.camera_sequence_number as number;
        lastRemoteCameraRef.current=JSON.stringify(event.camera);
        onCameraChange(event.camera);
      }
      if(event.sequence_number<=sequenceRef.current)return;
      sequenceRef.current=event.sequence_number;
      lastRemoteRef.current=JSON.stringify(event.snapshot);
      onAnnotationsChange(event.snapshot);
    },setPresence,(status)=>{
      setConnection(status);
      if(status==="online")void loadStratMeetState(client,session.id).then(state=>{
        if(disposed)return;
        const nextSequence=Number(state.sequence_number)||0;
        if(nextSequence>sequenceRef.current){
          sequenceRef.current=nextSequence;
          const snapshot=Array.isArray(state.snapshot)?state.snapshot:[];
          lastRemoteRef.current=JSON.stringify(snapshot);
          onAnnotationsChange(snapshot);
        }
        if(state.camera && (Number(state.camera_sequence_number)||0)>=cameraSequenceRef.current){
          cameraSequenceRef.current=Number(state.camera_sequence_number)||0;
          lastRemoteCameraRef.current=JSON.stringify(state.camera);
          onCameraChange(state.camera);
        }
        hydratedOnce=true;
        setHydrated(true);
      }).catch(e=>{if(!disposed)setNotice(e instanceof Error?e.message:"Reconnect sync could not be completed.");});
    });
    channelRef.current=channel;
    void loadStratMeetState(client,session.id).then(state=>{
      if(disposed)return;
      let snapshot=Array.isArray(state.snapshot)?state.snapshot:[];
      let sequence=Number(state.sequence_number)||0;
      if(sequence<sequenceRef.current){sequence=sequenceRef.current;try{snapshot=JSON.parse(lastRemoteRef.current) as unknown[];}catch{snapshot=[];}}
      if(bufferedEvent&&bufferedEvent.sequence_number>sequence){snapshot=bufferedEvent.snapshot;sequence=bufferedEvent.sequence_number;}
      sequenceRef.current=sequence;
      lastRemoteRef.current=JSON.stringify(snapshot);
      onAnnotationsChange(snapshot);
      if(state.camera){cameraSequenceRef.current=Number(state.camera_sequence_number)||0;lastRemoteCameraRef.current=JSON.stringify(state.camera);onCameraChange(state.camera);}
      hydratedOnce=true;
      setHydrated(true);
    }).catch(e=>{if(!disposed)setNotice(e instanceof Error?e.message:"Could not load the live board.");});
    return()=>{
      disposed=true;
      if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
      channelRef.current=null;
      void client.removeChannel(channel);
    };
  },[session?.id,session?.current_presenter_id,session?.map_id,mapId,onCameraChange]);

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

  const flushSnapshot=useCallback(async()=>{
    if(!supabase||!session||session.map_id!==mapId||!isPresenter||!hydrated||commitBusyRef.current)return;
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
        onAnnotationsChange(canonical);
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
        try{const latest=await loadStratMeetState(supabase,session.id);sequenceRef.current=Number(latest.sequence_number)||0;const snapshot=Array.isArray(latest.snapshot)?latest.snapshot:[];lastRemoteRef.current=JSON.stringify(snapshot);onAnnotationsChange(snapshot);queuedSnapshotRef.current=null;}
        catch{queuedSnapshotRef.current=next;}
      }else{queuedSnapshotRef.current=next;}
      setNotice(message);setConnection("reconnecting");
    }
    finally{
      commitBusyRef.current=false;
      if(retryQueued&&queuedSnapshotRef.current)void flushSnapshot();
    }
  },[session?.id,session?.map_id,mapId,isPresenter,hydrated,userId,connection,onAnnotationsChange]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||!isPresenter||!hydrated||!supabase)return;
    const serialized=JSON.stringify(camera);
    if(serialized===lastRemoteCameraRef.current)return;
    const client=supabase;
    const nextSequence=cameraSequenceRef.current+1;
    const timer=window.setTimeout(async()=>{
      try{
        const state=await commitStratMeetCamera(client,session.id,camera,nextSequence);
        cameraSequenceRef.current=Number(state.camera_sequence_number)||nextSequence;
        lastRemoteCameraRef.current=JSON.stringify(camera);
        if(channelRef.current&&connection==="online"){
          await broadcastStratMeetBoard(channelRef.current,{
            session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,
            sequence_number:sequenceRef.current,event_type:"snapshot",
            snapshot:annotations,sent_at:new Date().toISOString(),
            camera,camera_sequence_number:cameraSequenceRef.current,
          });
        }
      }catch(e){setNotice(e instanceof Error?e.message:"Shared map view could not be synchronized.");}
    },90);
    return()=>window.clearTimeout(timer);
  },[camera.zoom,camera.x,camera.y,session?.id,session?.map_id,mapId,isPresenter,hydrated,connection,userId,annotations]);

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
    if(!session||session.map_id!==mapId||!isPresenter||!hydrated)return;
    const serialized=JSON.stringify(annotations);
    if(serialized===lastRemoteRef.current)return;
    queuedSnapshotRef.current=annotations;
    if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current=window.setTimeout(()=>void flushSnapshot(),180);
  },[annotations,session?.id,session?.map_id,mapId,isPresenter,hydrated,flushSnapshot]);

  useEffect(()=>{
    if(!session||session.map_id!==mapId||!isPresenter)return;
    void refreshPending();
    const timer=window.setInterval(()=>void refreshPending(),3500);
    return()=>window.clearInterval(timer);
  },[session?.id,session?.map_id,mapId,isPresenter,refreshPending]);

  useEffect(()=>{if(connection==="online"&&session?.map_id===mapId&&queuedSnapshotRef.current&&isPresenter)void flushSnapshot();},[connection,isPresenter,session?.map_id,mapId,flushSnapshot]);

  const run=async(action:()=>Promise<unknown>,success:string)=>{
    if(busy)return;setBusy(true);setNotice("");
    try{await action();setNotice(success);if(supabase){const latest=await loadActiveStratMeet(supabase,teamId);setSession(latest);}}
    catch(e){setNotice(e instanceof Error?e.message:"Action could not be completed.");}
    finally{setBusy(false);}
  };

  const start=()=>run(async()=>{
    if(!supabase)throw new Error("Supabase is not configured.");
    const presenterId=isOwner?selectedPresenterId:userId;
    const created=await createStratMeet(supabase,teamId,mapId,presenterId);setSession(created);
  },"Meeting created. Team members can now join.");
  const takeover=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");setSession(await takeoverStratMeet(supabase,session.id));},"Owner control transferred.");
  const request=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");await requestStratMeetPresenterAccess(supabase,session.id);},"Presenter request sent to the meeting controller.");
  const respond=(accept:boolean)=>run(async()=>{if(!supabase||!pending)throw new Error("No pending request.");setSession(await resolveStratMeetPresenterRequest(supabase,pending.id,accept));setPending(null);},accept?"Presenter access granted.":"Presenter request declined.");
  const assign=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");if(!selectedPresenterId)throw new Error("Choose a team member first.");setSession(await assignStratMeetPresenter(supabase,session.id,selectedPresenterId));},"Presenter permission updated. The previous Presenter is now view-only.");
  const end=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");await endStratMeet(supabase,session.id);setSession(null);setPresence([]);setConnection("offline");},"Meeting ended.");

  return <section className="strat-live-controls" aria-label="Live meeting controls">
    <div className="strat-live-main">
      <span className={`strat-live-indicator ${connection} ${presenterLeaseExpired?"paused":""}`}><i/>{session?(presenterLeaseExpired?"PAUSED · WAITING FOR PRESENTER":connection==="online"?"LIVE":connection==="reconnecting"?"RECONNECTING":"OFFLINE"):"NO MEETING"}</span>
      {session&&<span className="strat-live-presenter">Presenter · <strong>{presenterName}</strong></span>}
      {session&&<span className="strat-live-presence">{presence.length} online</span>}{!session&&isOwner&&!assignedIglId&&<span className="strat-live-presence">No IGL assigned · Owner can host</span>}
    </div>
    <div className="strat-live-actions">
      {!session&&canPresent&&<>{isOwner&&assignedIglId&&assignedIglId!==userId&&<label className="strat-presenter-select">Presenter<select value={selectedPresenterId} onChange={event=>setSelectedPresenterId(event.target.value)}><option value={userId}>Owner · You</option><option value={assignedIglId}>Assigned IGL</option></select></label>}<button type="button" disabled={busy} onClick={start}>Create Meeting</button></>}
      {session&&isController&&<label className="strat-presenter-select">Give Presenter access<select value={selectedPresenterId} onChange={event=>setSelectedPresenterId(event.target.value)}><option value={userId}>You · {displayName}</option>{members.filter(m=>m.user_id!==userId).map(m=><option key={m.user_id} value={m.user_id}>{m.player_number ? "P"+m.player_number+" · " : ""}{m.display_name}</option>)}</select></label>}
      {session&&isController&&selectedPresenterId!==session.current_presenter_id&&<button type="button" disabled={busy} onClick={assign}>Grant Presenter access</button>}
      {session&&canRequestPresenter&&<button type="button" disabled={busy} onClick={request}>Request to Present</button>}
      {session&&isOwner&&!isPresenter&&<button type="button" disabled={busy} onClick={takeover}>Take Over</button>}
      {session&&isController&&<button type="button" disabled={busy} onClick={end}>End Meeting</button>}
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
    {notice&&<p className="strat-live-notice" role="status">{notice}</p>}
    {session&&isPresenter&&queuedSnapshotRef.current&&<button type="button" className="strat-live-retry" disabled={busy} onClick={()=>void flushSnapshot()}>Retry Sync</button>}
  </section>;
}
