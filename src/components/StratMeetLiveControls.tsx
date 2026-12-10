import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase/client";
import {
  broadcastStratMeetBoard, commitStratMeetBoard, createStratMeet, createStratMeetChannel,
  endStratMeet, heartbeatStratMeet, loadActiveStratMeet, loadStratMeetState,
  requestStratMeetHandover, respondStratMeetHandover, takeoverStratMeet,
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
  onPresenterStateChange: (active: boolean, presenter: boolean) => void;
  mapId: string;
  members: Member[];
  annotations: unknown[];
  onAnnotationsChange: (items: unknown[]) => void;
};

export default function StratMeetLiveControls(props: Props) {
  const { teamId,userId,displayName,isOwner,assignedIglId,canPresent,onPresenterStateChange,mapId,members,annotations,onAnnotationsChange }=props;
  const [session,setSession]=useState<StratMeetSession|null>(null);
  const [presence,setPresence]=useState<StratMeetPresence[]>([]);
  const [connection,setConnection]=useState<"online"|"offline"|"reconnecting">("offline");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState<StratMeetHandoverRequest|null>(null);
  const [hydrated,setHydrated]=useState(false);
  const channelRef=useRef<ReturnType<typeof createStratMeetChannel>|null>(null);
  const sequenceRef=useRef(0);
  const lastRemoteRef=useRef("");
  const commitTimerRef=useRef<number|undefined>(undefined);
  const commitBusyRef=useRef(false);
  const queuedSnapshotRef=useRef<unknown[]|null>(null);

  const isPresenter=session?.current_presenter_id===userId;
  useEffect(()=>{onPresenterStateChange(!!session,!!session&&isPresenter);},[session?.id,session?.current_presenter_id,isPresenter,onPresenterStateChange]);
  const canRequestHandover=!!session && canPresent && !isPresenter &&
    (userId===session.owner_id || userId===session.assigned_igl_id);
  const presenterName=useMemo(()=>members.find(m=>m.user_id===session?.current_presenter_id)?.display_name ??
    (session?.current_presenter_id===userId?displayName:"Team Presenter"),[members,session?.current_presenter_id,userId,displayName]);

  const refreshPending=useCallback(async()=>{
    if(!supabase||!session||!isPresenter)return;
    const {data,error}=await supabase.from("strat_meet_handover_requests")
      .select("id,session_id,requester_id,target_presenter_id,status,created_at")
      .eq("session_id",session.id).eq("target_presenter_id",userId).eq("status","pending")
      .order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(!error)setPending(data as StratMeetHandoverRequest|null);
  },[session,isPresenter,userId]);

  useEffect(()=>{
    let cancelled=false;
    if(!supabase||!teamId){setSession(null);return;}
    const refresh=()=>void loadActiveStratMeet(supabase,teamId).then(active=>{
      if(cancelled)return;
      if(active?.map_id===mapId)setSession(current=>current?.id===active.id&&current.current_presenter_id===active.current_presenter_id?current:active);
      else if(active)setNotice("A meeting is already active on another map. End it before starting a new one.");
      else setSession(null);
    }).catch(e=>{if(!cancelled)setNotice(e instanceof Error?e.message:"Could not check active meeting.");});
    refresh();
    const timer=window.setInterval(refresh,4000);
    return()=>{cancelled=true;window.clearInterval(timer);};
  },[teamId,mapId]);

  useEffect(()=>{
    if(!supabase||!session)return;
    let disposed=false;
    setHydrated(false);setConnection("reconnecting");
    void loadStratMeetState(supabase,session.id).then(state=>{
      if(disposed)return;
      sequenceRef.current=Number(state.sequence_number)||0;
      lastRemoteRef.current=JSON.stringify(state.snapshot??[]);
      onAnnotationsChange(Array.isArray(state.snapshot)?state.snapshot:[]);
      setHydrated(true);
    }).catch(e=>{if(!disposed)setNotice(e instanceof Error?e.message:"Could not load the live board.");});
    const channel=createStratMeetChannel(supabase,session.id,(event:StratMeetBoardEvent)=>{
      if(event.sequence_number<=sequenceRef.current)return;
      sequenceRef.current=event.sequence_number;
      lastRemoteRef.current=JSON.stringify(event.snapshot);
      onAnnotationsChange(event.snapshot);
    },setPresence,setConnection);
    channelRef.current=channel;
    return()=>{
      disposed=true;
      if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
      channelRef.current=null;
      void supabase?.removeChannel(channel);
    };
  },[session?.id]);

  useEffect(()=>{
    if(!session||connection!=="online"||!channelRef.current)return;
    void trackStratMeetPresence(channelRef.current,{
      user_id:userId,display_name:displayName,
      player_number:members.find(m=>m.user_id===userId)?.player_number??null,
      joined_at:new Date().toISOString(),
    }).catch(e=>setNotice(e instanceof Error?e.message:"Presence could not be published."));
  },[session?.id,connection,userId,displayName,members]);

  useEffect(()=>{
    if(!session||!isPresenter||!supabase)return;
    const timer=window.setInterval(()=>{void heartbeatStratMeet(supabase,session.id).catch(e=>{
      setNotice(e instanceof Error?e.message:"Presenter connection needs to be restored.");
      setConnection("reconnecting");
    });},20000);
    return()=>window.clearInterval(timer);
  },[session?.id,isPresenter]);

  const flushSnapshot=useCallback(async()=>{
    if(!supabase||!session||!isPresenter||!hydrated||commitBusyRef.current)return;
    const next=queuedSnapshotRef.current;
    if(!next)return;
    queuedSnapshotRef.current=null;commitBusyRef.current=true;
    const nextSequence=sequenceRef.current+1;
    try{
      const state=await commitStratMeetBoard(supabase,session.id,next,nextSequence);
      sequenceRef.current=Number(state.sequence_number);
      const event:StratMeetBoardEvent={
        session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,
        sequence_number:sequenceRef.current,event_type:"snapshot",snapshot:next,sent_at:new Date().toISOString(),
      };
      if(channelRef.current)await broadcastStratMeetBoard(channelRef.current,event);
      lastRemoteRef.current=JSON.stringify(next);
    }catch(e){setNotice(e instanceof Error?e.message:"Live update failed. Reconnect to sync.");}
    finally{
      commitBusyRef.current=false;
      if(queuedSnapshotRef.current)void flushSnapshot();
    }
  },[session?.id,isPresenter,hydrated,userId]);

  useEffect(()=>{
    if(!session||!isPresenter||!hydrated)return;
    const serialized=JSON.stringify(annotations);
    if(serialized===lastRemoteRef.current)return;
    queuedSnapshotRef.current=annotations;
    if(commitTimerRef.current)window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current=window.setTimeout(()=>void flushSnapshot(),180);
  },[annotations,session?.id,isPresenter,hydrated,flushSnapshot]);

  useEffect(()=>{
    if(!session||!isPresenter)return;
    void refreshPending();
    const timer=window.setInterval(()=>void refreshPending(),3500);
    return()=>window.clearInterval(timer);
  },[session?.id,isPresenter,refreshPending]);

  const run=async(action:()=>Promise<unknown>,success:string)=>{
    if(busy)return;setBusy(true);setNotice("");
    try{await action();setNotice(success);if(supabase){const latest=await loadActiveStratMeet(supabase,teamId);setSession(latest);}}
    catch(e){setNotice(e instanceof Error?e.message:"Action could not be completed.");}
    finally{setBusy(false);}
  };

  const start=()=>run(async()=>{
    if(!supabase)throw new Error("Supabase is not configured.");
    const created=await createStratMeet(supabase,teamId,mapId);setSession(created);
  },"Meeting created. Team members can now join.");
  const takeover=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");setSession(await takeoverStratMeet(supabase,session.id));},"Owner control transferred.");
  const request=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");await requestStratMeetHandover(supabase,session.id);},"Handover request sent to the current Presenter.");
  const respond=(accept:boolean)=>run(async()=>{if(!supabase||!pending)throw new Error("No pending request.");setSession(await respondStratMeetHandover(supabase,pending.id,accept));setPending(null);},accept?"Handover accepted. You are now Presenter.":"Handover request declined.");
  const end=()=>run(async()=>{if(!supabase||!session)throw new Error("Meeting is unavailable.");await endStratMeet(supabase,session.id);setSession(null);setPresence([]);setConnection("offline");},"Meeting ended.");

  return <section className="strat-live-controls" aria-label="Live meeting controls">
    <div className="strat-live-main">
      <span className={`strat-live-indicator ${connection}`}><i/>{session?(connection==="online"?"LIVE":connection==="reconnecting"?"RECONNECTING":"OFFLINE"):"NO MEETING"}</span>
      {session&&<span className="strat-live-presenter">Presenter · <strong>{presenterName}</strong></span>}
      {session&&<span className="strat-live-presence">{presence.length} online</span>}{!session&&isOwner&&!assignedIglId&&<span className="strat-live-presence">No IGL assigned · Owner can host</span>}
    </div>
    <div className="strat-live-actions">
      {!session&&canPresent&&<button type="button" disabled={busy} onClick={start}>Create Meeting</button>}
      {session&&!isPresenter&&canRequestHandover&&<button type="button" disabled={busy} onClick={request}>Request Handover</button>}
      {session&&isOwner&&!isPresenter&&<button type="button" disabled={busy} onClick={takeover}>Take Over</button>}
      {session&&isPresenter&&<button type="button" disabled={busy} onClick={end}>End Meeting</button>}
    </div>
    {pending&&isPresenter&&<div className="strat-handover-prompt">
      <span><strong>{members.find(m=>m.user_id===pending.requester_id)?.display_name??"A team host"}</strong> requests Presenter control.</span>
      <button type="button" disabled={busy} onClick={()=>respond(true)}>Accept</button>
      <button type="button" disabled={busy} onClick={()=>respond(false)}>Decline</button>
    </div>}
    {session&&<div className="strat-live-roster" aria-label="Connected team members">
      {presence.map(p=><span key={p.user_id} title={p.display_name} className="strat-live-avatar">{(p.display_name||"P").slice(0,1).toUpperCase()}</span>)}
    </div>}
    {notice&&<p className="strat-live-notice" role="status">{notice}</p>}
  </section>;
}
