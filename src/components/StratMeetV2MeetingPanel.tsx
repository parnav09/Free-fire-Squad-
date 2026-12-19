import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase/client";
import { STRAT_MEET_MAPS } from "../data/stratMeetMaps";
import { startStratMeetV2, setStratMeetV2LiveSyncConsent, appendStratMeetV2Operation, subscribeToStratMeetV2, claimStratMeetV2Object, releaseStratMeetV2Object } from "../lib/strat-meet-v2/realtime";
import { enqueueStratMeetV2Operation, listStratMeetV2QueuedOperations, removeStratMeetV2QueuedOperation, markStratMeetV2QueuedOperationAttempt, isRetryableStratMeetV2Error } from "../lib/strat-meet-v2/offline-queue";
import type { StratMeetEphemeralDraft, StratMeetEphemeralEvent } from "../lib/strat-meet/realtime";
import { isFreshStratMeetEphemeralEvent, upsertStratMeetEphemeralEvent } from "../lib/strat-meet/ephemeral";
import "./StratMeetV2MeetingPanel.css";

type Member = { user_id: string; display_name: string; player_number: number | null };
type Session = { id: string; team_id: string; map_id: string; status: "active" | "ended"; started_by: string; created_at: string };
type Proposal = { id: string; session_id: string; status: "pending" | "passed" | "cancelled"; electorate_size: number; yes_votes: number };
type SharedCursor = { user_id: string; display_name: string; player_number: number | null; color: string; x: number; y: number; expires_at: number; left?: boolean };
type PlayerState = { actor_id:string; tool:string; zoom:number; region:{x:number;y:number;width:number;height:number}|null; activity:string; sent_at:string };
type Props = { teamId: string; mapId: string; userId: string; members: Member[]; onMeetingStateChange?: (active: boolean, sessionId: string | null) => void; placement?: "entry" | "workspace"; autoJoin?: boolean; onOpenMap?: (mapId: string) => void; annotations?: unknown[]; onAnnotationsChange?: (items: unknown[] | ((current: unknown[]) => unknown[])) => void; selectedObjectId?: string | null; onCursorPublisherReady?: (publish: ((point:{x:number;y:number}|null)=>void) | null) => void; onCursorEvent?: (cursor: SharedCursor) => void; onEphemeralEventsChange?: (events: StratMeetEphemeralEvent[] | ((current:StratMeetEphemeralEvent[])=>StratMeetEphemeralEvent[])) => void; onEphemeralPublisherReady?: (publish: ((event:StratMeetEphemeralDraft)=>void) | null) => void; onJoinedParticipantsChange?: (participants:Member[])=>void; onPlayerStatePublisherReady?: (publish:((state:Omit<PlayerState,"actor_id"|"sent_at">)=>void)|null)=>void; onPlayerStateChange?: (state:PlayerState)=>void; boardGestureActive?: boolean; onBoardClear?: () => void };

export default function StratMeetV2MeetingPanel(props: Props) {
  const { teamId, mapId, userId, members, onMeetingStateChange, placement = "workspace", autoJoin = false, onOpenMap, annotations = [], onAnnotationsChange, selectedObjectId = null, onCursorPublisherReady, onCursorEvent, onEphemeralEventsChange, onEphemeralPublisherReady, onJoinedParticipantsChange, onPlayerStatePublisherReady, onPlayerStateChange, boardGestureActive = false, onBoardClear } = props;
  const onPlayerStateChangeRef=useRef(onPlayerStateChange);onPlayerStateChangeRef.current=onPlayerStateChange;
  const [activeMeetings, setActiveMeetings] = useState<Session[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [realtimeReady, setRealtimeReady] = useState(false);
  const [initializationError, setInitializationError] = useState("");
  const [initializationRetryToken, setInitializationRetryToken] = useState(0);
  const readyNotifiedRef = useRef<string>("");
  const [consentOpen, setConsentOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const dialogRef=useRef<HTMLElement|null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [syncState, setSyncState] = useState("syncing");
  const [editingConflict, setEditingConflict] = useState("");
  const [joinedParticipants, setJoinedParticipants] = useState<Array<{user_id:string;joined_at:string}>>([]);
  const [participantHistory, setParticipantHistory] = useState<Array<{user_id:string;joined_at:string;left_at:string|null;last_seen_at:string}>>([]);
  const [expandedParticipant, setExpandedParticipant] = useState<string | null>(null);
  const joinedParticipantsRef = useRef<Array<{user_id:string;joined_at:string}>>([]);
  const participantHistoryRef = useRef<Array<{user_id:string;joined_at:string;left_at:string|null;last_seen_at:string}>>([]);
  const activeRosterIdsRef = useRef<Set<string> | null>(null);
  const joinAudioContextRef = useRef<AudioContext | null>(null);
  joinedParticipantsRef.current = joinedParticipants;
  participantHistoryRef.current = participantHistory;
  const lastCursorSentAtRef = useRef(0);
  const participantColor = useCallback((id:string) => {
    const ordered = [...participantHistoryRef.current].sort((a,b)=>a.joined_at.localeCompare(b.joined_at)||a.user_id.localeCompare(b.user_id));
    const index = ordered.findIndex(row=>row.user_id===id);
    return `hsl(${((Math.max(0,index))*137.508+18)%360} 78% 62%)`;
  },[]);
  const unlockJoinAudio = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const AudioContextCtor = window.AudioContext;
      if (!AudioContextCtor) return;
      const context = joinAudioContextRef.current ?? new AudioContextCtor();
      joinAudioContextRef.current = context;
      if (context.state === "suspended") void context.resume().catch(() => {});
    } catch { /* Audio is optional; joining must never depend on it. */ }
  }, []);
  const playJoinSound = useCallback(() => {
    const context = joinAudioContextRef.current;
    if (!context || context.state !== "running") return;
    try {
      const now = context.currentTime;
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(0.055, now + 0.018);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      for (const [frequency, offset] of [[740, 0], [988, 0.075]] as const) {
        const oscillator = context.createOscillator();
        const tone = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, now + offset);
        tone.gain.setValueAtTime(0.0001, now + offset);
        tone.gain.exponentialRampToValueAtTime(0.42, now + offset + 0.012);
        tone.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.15);
        oscillator.connect(tone);
        tone.connect(master);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.16);
      }
      master.connect(context.destination);
    } catch { /* Audio is optional; joining must never depend on it. */ }
  }, []);
  const annotationsRef = useRef<unknown[]>([]);
  const clientIdRef = useRef(crypto.randomUUID());
  const clientSequenceRef = useRef(0);
  const lastSequenceRef = useRef(0);
  const replayInProgressRef = useRef(false);
  const recoveryInProgressRef = useRef<Promise<boolean> | null>(null);
  const replayQueuedOperationsRef = useRef<() => void>(() => {});
  const remoteUpdateRef = useRef(false);
  const ephemeralChannelRef = useRef<import("@supabase/supabase-js").RealtimeChannel|null>(null);
  const ephemeralChannelReadyRef = useRef(false);
  const onOperationBroadcastRef = useRef<(operation:import("../lib/strat-meet-v2/realtime").StratMeetV2Operation)=>void>(()=>{});

  const refresh = useCallback(async () => {
    const result = await supabase!.from("strat_meet_sessions_v2").select("id,team_id,map_id,status,started_by,created_at").eq("team_id", teamId).eq("status", "active").order("created_at", { ascending: false });
    if (result.error) { setNotice("Meetings are temporarily unavailable."); return; }
    const rows = (result.data ?? []) as Session[];
    setActiveMeetings(rows);
    setSession(rows.find(row => row.map_id === mapId) ?? null);
  }, [teamId, mapId]);

  useEffect(() => {
    if(!consentOpen&&!endOpen)return;
    const dialog=dialogRef.current;
    if(!dialog)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const getFocusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'));
    const first=getFocusable()[0];
    (first??dialog).focus();
    const trapFocus=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();return;}
      if(event.key!=="Tab")return;
      const items=getFocusable();
      if(!items.length){event.preventDefault();dialog.focus();return;}
      const firstItem=items[0],lastItem=items[items.length-1];
      if(event.shiftKey&&document.activeElement===firstItem){event.preventDefault();lastItem.focus();}
      else if(!event.shiftKey&&document.activeElement===lastItem){event.preventDefault();firstItem.focus();}
    };
    document.addEventListener("keydown",trapFocus);
    return()=>{document.removeEventListener("keydown",trapFocus);previous?.focus();};
  },[consentOpen,endOpen]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (autoJoin && session && !joined) void join(session); }, [autoJoin, session?.id]);
  useEffect(() => {
    if (!session || !joined || consentOpen || !historyReady || !realtimeReady || readyNotifiedRef.current === session.id) return;
    readyNotifiedRef.current = session.id;
    setInitializationError("");
    onOpenMap?.(session.map_id);
    onMeetingStateChange?.(true, session.id);
  }, [session?.id, session?.map_id, joined, consentOpen, historyReady, realtimeReady, onOpenMap, onMeetingStateChange]);

  const memberName = (id: string) => members.find(member => member.user_id === id)?.display_name ?? "Team member";
  const mapName = (id: string) => STRAT_MEET_MAPS.find(item => item.id === id)?.name ?? id;

  const join = async (target: Session) => {
    unlockJoinAudio();
    setBusy(true); setJoining(true); setSyncState("syncing"); setNotice("");
    try {
      const joinedResult = await supabase!.rpc("strat_meet_join_v2", { p_session_id: target.id });
      if (joinedResult.error) throw joinedResult.error;
      const consent = await supabase!.from("strat_meet_live_sync_consents_v2").select("confirmed_at").eq("session_id", target.id).eq("user_id", userId).maybeSingle();
      if (consent.error) throw consent.error;
      setSession(target); setJoined(true);
      setHistoryReady(false); setRealtimeReady(false); setInitializationError("");
      readyNotifiedRef.current = "";
      if (consent.data) playJoinSound();
      if (!consent.data) setConsentOpen(true);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not join this meeting."); }
    finally { setBusy(false); setJoining(false); }
  };

  const start = async () => {
    setBusy(true); setJoining(true); setNotice("");
    try {
      const target = await startStratMeetV2(supabase!, teamId, mapId) as Session;
      await join(target);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setNotice(message.includes("duplicate") || message.includes("unique") ? "A meeting is already active on this map." : "Could not start the meeting.");
      await refresh();
    } finally { setBusy(false); setJoining(false); }
  };

  const confirmSync = async () => {
    if (!session) return;
    unlockJoinAudio();
    setBusy(true);
    try {
      await setStratMeetV2LiveSyncConsent(supabase!, session.id, true);
      setConsentOpen(false);
      setHistoryReady(false); setRealtimeReady(false); setInitializationError("");
      readyNotifiedRef.current = "";
      playJoinSound();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not enable live collaboration."); }
    finally { setBusy(false); }
  };

  const leave = async () => {
    if (!session) return;
    await supabase!.rpc("strat_meet_presence_v2", { p_session_id: session.id, p_leave: true });
    setJoined(false); setConsentOpen(false); setHistoryReady(false); setRealtimeReady(false); readyNotifiedRef.current = ""; onMeetingStateChange?.(false, null);
  };

  const requestEnd = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const result = await supabase!.rpc("strat_meet_propose_end_v2", { p_session_id: session.id });
      if (result.error) throw result.error;
      const value = result.data as { proposal_id: string; status: Proposal["status"]; electorate_size: number; yes_votes: number };
      setProposal({ id: value.proposal_id, session_id: session.id, status: value.status, electorate_size: value.electorate_size, yes_votes: value.yes_votes });
      setEndOpen(value.status === "pending");
      if (value.status === "passed") { setJoined(false); onMeetingStateChange?.(false, null); }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not request meeting end."); }
    finally { setBusy(false); }
  };

  const vote = async (choice: "end" | "cancel") => {
    if (!proposal) return;
    setBusy(true);
    try {
      const result = await supabase!.rpc("strat_meet_cast_end_vote_v2", { p_proposal_id: proposal.id, p_vote: choice });
      if (result.error) throw result.error;
      const value = result.data as { status: Proposal["status"]; yes_votes: number };
      setProposal(current => current ? { ...current, status: value.status, yes_votes: value.yes_votes } : current);
      if (value.status !== "pending") {
        setEndOpen(false);
        if (value.status === "passed") { setJoined(false); onMeetingStateChange?.(false, null); }
        setNotice(value.status === "passed" ? "Meeting ended." : "End request cancelled.");
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Vote could not be recorded."); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!session || !joined || consentOpen || placement !== "workspace") { onCursorPublisherReady?.(null); return; }
    let disposed=false;
    const refreshParticipants=async()=>{
      const {data,error}=await supabase!.from("strat_meet_participants_v2").select("user_id,joined_at,left_at,last_seen_at").eq("session_id",session.id).order("joined_at",{ascending:true});
      if(!disposed&&!error){
        const rows=(data??[]) as Array<{user_id:string;joined_at:string;left_at:string|null;last_seen_at:string}>;
        const activeRows=rows.filter(row=>row.left_at===null&&Date.parse(row.last_seen_at)>Date.now()-45000);
        const nextIds=new Set(activeRows.map(row=>row.user_id));
        const previousIds=activeRosterIdsRef.current;
        if(previousIds!==null){
          for(const id of nextIds) if(!previousIds.has(id)) playJoinSound();
        }
        activeRosterIdsRef.current=nextIds;
        setParticipantHistory(rows);
        setJoinedParticipants(activeRows.map(({user_id,joined_at})=>({user_id,joined_at})));
        onJoinedParticipantsChange?.(activeRows.map(row=>{const member=members.find(item=>item.user_id===row.user_id);return member??{user_id:row.user_id,display_name:"Team member",player_number:null};}));
      }
    };
    void refreshParticipants();
    const roster=supabase!.channel("strat-meet-v2-roster:"+session.id).on("postgres_changes",{event:"*",schema:"public",table:"strat_meet_participants_v2",filter:"session_id=eq."+session.id},()=>{void refreshParticipants();}).subscribe();
    const channel=supabase!.channel("strat-meet-v2-cursors:"+session.id,{config:{private:true}});
    ephemeralChannelRef.current=channel;
    let previewTimer:number|undefined;
    let pendingPreview:StratMeetEphemeralEvent|null=null;
    channel.on("broadcast",{event:"operation"},({payload})=>{
      if(disposed||!payload||typeof payload!=="object")return;
      const operation=payload as import("../lib/strat-meet-v2/realtime").StratMeetV2Operation;
      if(operation.session_id!==session.id||operation.actor_id===userId||!Number.isSafeInteger(operation.operation_sequence)||operation.operation_sequence<1||typeof operation.object_id!=="string"||!["create","update","move","resize","rotate","delete","restore","reorder","group","ungroup","lock","unlock"].includes(operation.operation_type))return;
      onOperationBroadcastRef.current(operation);
    });
    channel.on("broadcast",{event:"cursor"},({payload})=>{
      if(disposed||!payload||typeof payload!=="object")return;
      const value=payload as Record<string,unknown>,actorId=typeof value.actor_id==="string"?value.actor_id:"";
      if(!actorId||actorId===userId)return;
      if(value.left===true){onCursorEvent?.({user_id:actorId,display_name:"",player_number:null,color:"",x:0,y:0,expires_at:Date.now(),left:true});return;}
      const x=Number(value.x),y=Number(value.y);
      if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return;
      if(!joinedParticipantsRef.current.some(row=>row.user_id===actorId))return;
      const member=members.find(row=>row.user_id===actorId);
      onCursorEvent?.({user_id:actorId,display_name:member?.display_name??"Team member",player_number:member?.player_number??null,color:participantColor(actorId),x,y,expires_at:Date.now()+6500});
    });
    for(const eventName of ["focus","preview","object-preview","route-preview","shape-preview","clear-previews"] as const){
      channel.on("broadcast",{event:eventName},({payload})=>{
        if(disposed||!payload||typeof payload!=="object")return;
        const event=payload as StratMeetEphemeralEvent;
        if(event.session_id!==session.id||event.event_type!==eventName||event.actor_id===userId||!joinedParticipantsRef.current.some(row=>row.user_id===event.actor_id)||!isFreshStratMeetEphemeralEvent(event))return;
        if(event.points&&(!Array.isArray(event.points)||event.points.length>100||!event.points.every(point=>Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1)))return;
        if(event.event_type==="clear-previews"){if(previewTimer!==undefined)window.clearTimeout(previewTimer);previewTimer=undefined;pendingPreview=null;onEphemeralEventsChange?.([]);onBoardClear?.();}else onEphemeralEventsChange?.(current=>upsertStratMeetEphemeralEvent(current,event,userId,session.id));
      });
    }
    channel.on("broadcast",{event:"player_state"},({payload})=>{
      if(disposed||!payload||typeof payload!=="object")return;
      const value=payload as Record<string,unknown>,actorId=typeof value.actor_id==="string"?value.actor_id:"";
      const region=value.region as PlayerState["region"];
      if(value.session_id!==session.id||!actorId||actorId===userId||!joinedParticipantsRef.current.some(row=>row.user_id===actorId))return;
      if(typeof value.tool!=="string"||value.tool.length>32||!Number.isFinite(Number(value.zoom))||Number(value.zoom)<1||Number(value.zoom)>5)return;
      if(region&&(![region.x,region.y,region.width,region.height].every(Number.isFinite)||region.x<0||region.y<0||region.width<=0||region.height<=0||region.x+region.width>1.001||region.y+region.height>1.001))return;
      onPlayerStateChangeRef.current?.({actor_id:actorId,tool:value.tool,zoom:Number(value.zoom),region:region??null,activity:typeof value.activity==="string"?value.activity.slice(0,80):"Map view updated",sent_at:typeof value.sent_at==="string"?value.sent_at:new Date().toISOString()});
    });
    channel.on("broadcast",{event:"cursor_leave"},({payload})=>{
      const actorId=payload&&typeof payload==="object"&&typeof (payload as Record<string,unknown>).actor_id==="string"?String((payload as Record<string,unknown>).actor_id):"";
      if(actorId&&actorId!==userId)onCursorEvent?.({user_id:actorId,display_name:"",player_number:null,color:"",x:0,y:0,expires_at:Date.now(),left:true});
    });
    let channelReady=false;
    let lastPoint:{x:number;y:number}|null=null;
    const sendPoint=(point:{x:number;y:number})=>{if(channelReady)void channel.send({type:"broadcast",event:"cursor",payload:{actor_id:userId,x:point.x,y:point.y}});};
    const publish=(point:{x:number;y:number}|null)=>{
      if(disposed)return;
      if(point===null){lastPoint=null;onCursorEvent?.({user_id:userId,display_name:"",player_number:null,color:"",x:0,y:0,expires_at:Date.now(),left:true});void channel.send({type:"broadcast",event:"cursor_leave",payload:{actor_id:userId,left:true}});return;}
      if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return;
      const now=performance.now();if(now-lastCursorSentAtRef.current<33)return;lastCursorSentAtRef.current=now;
      lastPoint={x:Math.max(0,Math.min(1,point.x)),y:Math.max(0,Math.min(1,point.y))};
      const member=members.find(row=>row.user_id===userId);
      onCursorEvent?.({user_id:userId,display_name:member?.display_name??"You",player_number:member?.player_number??null,color:participantColor(userId),x:lastPoint.x,y:lastPoint.y,expires_at:Date.now()+6500});
      sendPoint(lastPoint);
    };
    let lastPreviewSentAt=0;
    const sendPreviewNow=(event:StratMeetEphemeralEvent)=>{if(disposed)return;if(!channelReady){pendingPreview=event;return;}void channel.send({type:"broadcast",event:event.event_type,payload:event});};
    const publishPreview=(draft:StratMeetEphemeralDraft)=>{
      if(disposed||!navigator.onLine)return;
      const now=Date.now(),member=members.find(row=>row.user_id===userId);
      const ttl=draft.event_type==="focus"?4500:draft.event_type==="cursor"?1600:draft.event_type==="object-preview"?700:draft.event_type==="route-preview"?30000:2200;
      const event:StratMeetEphemeralEvent={session_id:session.id,event_id:crypto.randomUUID(),actor_id:userId,user_id:userId,display_name:member?.display_name??"Team member",player_number:member?.player_number??null,event_type:draft.event_type,x:Math.max(0,Math.min(1,draft.x??0)),y:Math.max(0,Math.min(1,draft.y??0)),region:draft.region,object_id:draft.object_id?.slice(0,128),label:draft.label?.slice(0,80),points:draft.points?.slice(0,100),color:draft.color,fill:draft.fill,width:draft.width,opacity:draft.opacity,shape:draft.shape,dash:draft.dash,arrowhead:draft.arrowhead,variant:draft.variant,sent_at:new Date(now).toISOString(),expires_at:new Date(now+ttl).toISOString()};
      const highFrequency=draft.event_type==="preview"||draft.event_type==="object-preview";
      if(!highFrequency){sendPreviewNow(event);return;}
      pendingPreview=event;
      const remaining=20-(performance.now()-lastPreviewSentAt);
      if(remaining<=0){lastPreviewSentAt=performance.now();pendingPreview=null;sendPreviewNow(event);return;}
      if(previewTimer===undefined)previewTimer=window.setTimeout(()=>{previewTimer=undefined;const latest=pendingPreview;pendingPreview=null;if(latest){lastPreviewSentAt=performance.now();sendPreviewNow(latest);}},remaining);
    };
    let pendingPlayerState:Omit<PlayerState,"actor_id"|"sent_at">|null=null;
    let latestPlayerState:Omit<PlayerState,"actor_id"|"sent_at">|null=null;
    const sendPlayerState=(state:Omit<PlayerState,"actor_id"|"sent_at">)=>{
      if(!channelReady||disposed)return;
      void channel.send({type:"broadcast",event:"player_state",payload:{session_id:session.id,actor_id:userId,...state,sent_at:new Date().toISOString()}});
    };
    const publishPlayerState=(state:Omit<PlayerState,"actor_id"|"sent_at">)=>{
      if(disposed||!navigator.onLine)return;
      latestPlayerState=state;
      if(!channelReady){pendingPlayerState=state;return;}
      sendPlayerState(state);
    };
    const heartbeat=window.setInterval(()=>{if(lastPoint)sendPoint(lastPoint);if(latestPlayerState)sendPlayerState(latestPlayerState);},1800);
    channel.subscribe(status=>{channelReady=status==="SUBSCRIBED";ephemeralChannelReadyRef.current=channelReady;if(channelReady){if(lastPoint)sendPoint(lastPoint);if(pendingPreview){const latest=pendingPreview;pendingPreview=null;sendPreviewNow(latest);}if(pendingPlayerState){const latest=pendingPlayerState;pendingPlayerState=null;publishPlayerState(latest);}}});
    onCursorPublisherReady?.(publish);
    onEphemeralPublisherReady?.(publishPreview);
    onPlayerStatePublisherReady?.(publishPlayerState);
    return()=>{disposed=true;window.clearInterval(heartbeat);if(previewTimer!==undefined)window.clearTimeout(previewTimer);pendingPreview=null;pendingPlayerState=null;if(lastPoint)void channel.send({type:"broadcast",event:"cursor_leave",payload:{actor_id:userId,left:true}});onCursorPublisherReady?.(null);onEphemeralPublisherReady?.(null);onPlayerStatePublisherReady?.(null);onJoinedParticipantsChange?.([]);onEphemeralEventsChange?.([]);ephemeralChannelReadyRef.current=false;if(ephemeralChannelRef.current===channel)ephemeralChannelRef.current=null;void supabase!.removeChannel(channel);void supabase!.removeChannel(roster);};
  },[session?.id,joined,consentOpen,placement,userId,members,participantColor,onCursorPublisherReady,onCursorEvent,onEphemeralEventsChange,onEphemeralPublisherReady,onJoinedParticipantsChange,onPlayerStatePublisherReady,onBoardClear,playJoinSound]);

  useEffect(() => {
    if (!session || !joined || !selectedObjectId) { setEditingConflict(""); return; }
    let released = false;
    let acquired = false;
    const claim = async () => {
      try {
        const result = await claimStratMeetV2Object(supabase!, session.id, selectedObjectId);
        if (released) return;
        acquired = result.claimed;
        setEditingConflict(result.claimed || !result.held_by ? "" : memberName(result.held_by) + " is editing this item.");
      } catch { if (!released) setEditingConflict(""); }
    };
    void claim();
    const renewal = window.setInterval(() => { void claim(); }, 8000);
    return () => {
      released = true;
      window.clearInterval(renewal);
      if (acquired) void releaseStratMeetV2Object(supabase!, session.id, selectedObjectId);
    };
  }, [joined, selectedObjectId, session?.id]);

  useEffect(() => {
    if (!session || !joined || consentOpen || !onAnnotationsChange) return;
    let disposed = false;
    let hydrating = true;
    let realtimeSubscribed = false;
    lastSequenceRef.current = 0;
    recoveryInProgressRef.current = null;
    setHistoryReady(false); setRealtimeReady(false); setInitializationError("");
    const buffered: import("../lib/strat-meet-v2/realtime").StratMeetV2Operation[] = [];
    const applyOperation = (operation: import("../lib/strat-meet-v2/realtime").StratMeetV2Operation, objects?: Map<string, Record<string, unknown>>) => {
      if (operation.operation_sequence <= lastSequenceRef.current) return;
      if (operation.operation_sequence > lastSequenceRef.current + 1 && lastSequenceRef.current > 0) {
        buffered.push(operation);
        void recoverMissingOperations();
        return;
      }
      lastSequenceRef.current = operation.operation_sequence;
      if (operation.actor_id === userId) return;
      const object = operation.payload.object as Record<string, unknown> | undefined;
      if (objects) {
        if (operation.operation_type === "delete") objects.delete(operation.object_id);
        else if (object && typeof object.id === "string") objects.set(operation.object_id, object);
        return;
      }
      const baseline = Array.isArray(annotationsRef.current) ? annotationsRef.current.filter(item => item && typeof item === "object") as Record<string, unknown>[] : [];
      annotationsRef.current = operation.operation_type === "delete"
        ? baseline.filter(item => item.id !== operation.object_id)
        : object && typeof object.id === "string" ? [...baseline.filter(item => item.id !== operation.object_id), object] : baseline;
      remoteUpdateRef.current = true;
      onAnnotationsChange(current => {
        const rows = Array.isArray(current) ? current.filter(item => item && typeof item === "object") as Record<string, unknown>[] : [];
        if (operation.operation_type === "delete") return rows.filter(item => item.id !== operation.object_id);
        if (!object || typeof object.id !== "string") return current;
        return [...rows.filter(item => item.id !== operation.object_id), object];
      });
    };
    onOperationBroadcastRef.current=operation=>{if(hydrating)buffered.push(operation);else applyOperation(operation);};
    const fetchAfter = async (sequence: number, objects?: Map<string, Record<string, unknown>>) => {
      const { data: boardState, error: boardStateError } = await supabase!.from("strat_meet_board_state_v2")
        .select("next_sequence").eq("session_id", session.id).maybeSingle();
      if (boardStateError) throw boardStateError;
      const highWaterSequence = Math.max(0, Number(boardState?.next_sequence ?? 1) - 1);
      let cursor = sequence;
      while (!disposed && cursor < highWaterSequence) {
        const { data, error } = await supabase!.from("strat_meet_operations_v2")
          .select("session_id,operation_sequence,op_id,actor_id,client_id,client_sequence,operation_type,object_id,object_revision,payload,accepted_at")
          .eq("session_id", session.id).gt("operation_sequence", cursor).lte("operation_sequence", highWaterSequence)
          .order("operation_sequence", { ascending: true }).range(0, 499);
        if (error) throw error;
        const rows = (data ?? []) as unknown as import("../lib/strat-meet-v2/realtime").StratMeetV2Operation[];
        if (!rows.length) break;
        for (const row of rows) {
          if (objects) {
            if (row.operation_type === "delete") objects.delete(row.object_id);
            else { const value = row.payload?.object; if (value && typeof value === "object") objects.set(row.object_id, value as Record<string, unknown>); }
            lastSequenceRef.current = Math.max(lastSequenceRef.current, row.operation_sequence);
          } else applyOperation(row);
          cursor = Math.max(cursor, row.operation_sequence);
        }
        if (rows.length < 500) break;
      }
      if (!disposed && cursor < highWaterSequence) {
        throw new Error("meeting_history_incomplete");
      }
    };
    const recoverMissingOperations = () => {
      if (recoveryInProgressRef.current) return recoveryInProgressRef.current;
      recoveryInProgressRef.current = fetchAfter(lastSequenceRef.current).then(() => {
        buffered.sort((a,b)=>a.operation_sequence-b.operation_sequence);
        const pending = buffered.splice(0);
        for (const item of pending) applyOperation(item);
        return true;
      }).catch(() => {
        setSyncState("retrying");
        setInitializationError("Meeting history is incomplete. Retry before editing so no shared changes are missed.");
        return false;
      }).finally(() => { recoveryInProgressRef.current = null; });
      return recoveryInProgressRef.current;
    };
    const channel = subscribeToStratMeetV2(supabase!, session.id, {
      onOperation: operation => { if (hydrating) buffered.push(operation); else applyOperation(operation); },
      onStatus: status => {
        realtimeSubscribed = status === "SUBSCRIBED";
        setRealtimeReady(realtimeSubscribed);
        setSyncState(realtimeSubscribed ? (hydrating ? "syncing" : "synced") : "retrying");
        if(!realtimeSubscribed && status !== "CHANNEL_ERROR" && status !== "CLOSED" && status !== "TIMED_OUT") setInitializationError("");
        if(!realtimeSubscribed && (status === "CHANNEL_ERROR" || status === "CLOSED" || status === "TIMED_OUT")) setInitializationError("Live collaboration could not connect. Retry when your connection is available.");
        if(realtimeSubscribed&&!hydrating){void recoverMissingOperations();if(!consentOpen)replayQueuedOperationsRef.current();}
      },
    });
    void (async () => {
      const objects = new Map<string, Record<string, unknown>>();
      try {
        await fetchAfter(0, objects);
        if (disposed) return;
        const snapshot = Array.from(objects.values());
        annotationsRef.current = snapshot;
        remoteUpdateRef.current = true;
        onAnnotationsChange(snapshot);
        hydrating = false;
        buffered.sort((a,b)=>a.operation_sequence-b.operation_sequence);
        for (const operation of buffered.splice(0)) applyOperation(operation);
        if (recoveryInProgressRef.current) {
          const recovered = await recoveryInProgressRef.current;
          if (!recovered) throw new Error("meeting_history_recovery_failed");
        }
        while (!disposed && buffered.length) {
          const recovered = await recoverMissingOperations();
          if (!recovered) throw new Error("meeting_history_recovery_failed");
        }
        if (!disposed) setHistoryReady(true);
      } catch {
        setSyncState("retrying");
        setInitializationError("Meeting history could not be verified. Retry the connection to protect your edits.");
        setNotice("Meeting history is still loading. Reconnecting will resume recovery.");
      }
    })();
    return () => { disposed = true; onOperationBroadcastRef.current=()=>{}; void supabase!.removeChannel(channel); };
  }, [joined, consentOpen, initializationRetryToken, onAnnotationsChange, session?.id, userId]);

  useEffect(() => {
    if (!session || !joined || !onAnnotationsChange) return;
    const current = Array.isArray(annotations) ? annotations.filter(item => item && typeof item === "object") as Record<string, unknown>[] : [];
    if (remoteUpdateRef.current) { remoteUpdateRef.current = false; if(!boardGestureActive)annotationsRef.current = current; return; }
    if(boardGestureActive)return;
    const previous = annotationsRef.current as Record<string, unknown>[];
    const before = new Map(previous.map(item => [String(item.id), item]));
    const after = new Map(current.map(item => [String(item.id), item]));
    const changes: Array<{type:"create"|"update"|"delete";id:string;object?:Record<string,unknown>}> = [];
    for (const [id, object] of after) {
      const old = before.get(id);
      if (!old) changes.push({type:"create",id,object});
      else if (JSON.stringify(old) !== JSON.stringify(object)) changes.push({type:"update",id,object});
    }
    for (const id of before.keys()) if (!after.has(id)) changes.push({type:"delete",id});
    annotationsRef.current = current;
    if (!changes.length) return;
    void (async () => {
      for (const change of changes) {
        setSyncState("syncing");
        const operation = {
          sessionId: session.id, opId: crypto.randomUUID(), clientId: clientIdRef.current,
          clientSequence: ++clientSequenceRef.current, operationType: change.type,
          objectId: change.id, payload: change.type === "delete" ? {deleted:true} : {object:change.object!},
        } as const;
        try {
          const ack = await appendStratMeetV2Operation(supabase!, operation, true);
          lastSequenceRef.current = Math.max(lastSequenceRef.current, ack.operation_sequence);
          const liveChannel=ephemeralChannelRef.current;
          if(liveChannel&&ephemeralChannelReadyRef.current){
            const acceptedOperation:import("../lib/strat-meet-v2/realtime").StratMeetV2Operation={session_id:session.id,operation_sequence:ack.operation_sequence,op_id:ack.op_id,actor_id:userId,client_id:clientIdRef.current,client_sequence:operation.clientSequence,operation_type:operation.operationType,object_id:operation.objectId,object_revision:ack.object_revision,payload:operation.payload,accepted_at:ack.accepted_at??new Date().toISOString()};
            void liveChannel.send({type:"broadcast",event:"operation",payload:acceptedOperation});
          }
          setSyncState("synced");
        } catch (error) {
          if (isRetryableStratMeetV2Error(error)) {
            try {
              await enqueueStratMeetV2Operation(operation);
              setSyncState("retrying");
              setNotice("Connection lost. Your edits are saved on this device and will sync when reconnected.");
              continue;
            } catch {
              setSyncState("failed");
              setNotice("Connection lost and this device could not save the pending edit. Keep this meeting open and reconnect before leaving.");
              break;
            }
          }
          setSyncState("failed");
          setNotice(error instanceof Error ? error.message : "An edit could not be synced.");
          break;
        }
      }
    })();
  }, [annotations, boardGestureActive, joined, onAnnotationsChange, session?.id]);

  useEffect(() => {
    if (!session || !joined || consentOpen) return;
    const replay = async () => {
      if (replayInProgressRef.current || !navigator.onLine) return;
      replayInProgressRef.current = true;
      try {
        const pending = await listStratMeetV2QueuedOperations(session.id);
        if (!pending.length) return;
        setSyncState("retrying");
        for (const item of pending) {
          await markStratMeetV2QueuedOperationAttempt(session.id, item.opId);
          try {
            const ack = await appendStratMeetV2Operation(supabase!, item, true);
            lastSequenceRef.current = Math.max(lastSequenceRef.current, ack.operation_sequence);
            await removeStratMeetV2QueuedOperation(session.id, item.opId);
          } catch (error) {
            if (isRetryableStratMeetV2Error(error)) { setSyncState("retrying"); return; }
            setSyncState("failed");
            setNotice("Pending edits are paused because meeting access or live-sync consent needs to be verified. The queue remains safely stored on this device.");
            return;
          }
        }
        setSyncState("synced");
        setNotice("All saved offline edits have been synchronized.");
      } catch {
        setSyncState("failed");
        setNotice("Offline edits could not be read from this device.");
      } finally { replayInProgressRef.current = false; }
    };
    replayQueuedOperationsRef.current = () => { void replay(); };
    const onVisible = () => { if (document.visibilityState === "visible") void replay(); };
    window.addEventListener("online", replay);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setTimeout(replay, 250);
    return () => { replayQueuedOperationsRef.current = () => {}; window.removeEventListener("online", replay); document.removeEventListener("visibilitychange", onVisible); window.clearTimeout(timer); };
  }, [joined, session?.id, consentOpen]);

  useEffect(() => {
    if (joined) annotationsRef.current = Array.isArray(annotations) ? annotations : [];
  }, [joined, session?.id]);

  useEffect(() => {
    if (!session || !joined) return;
    const channel = supabase!.channel("strat-meet-end-" + session.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "strat_meet_end_proposals_v2", filter: "session_id=eq." + session.id }, payload => {
        const row = payload.new as Proposal;
        if (!row?.id) return;
        setProposal(row); setEndOpen(row.status === "pending");
        if (row.status === "passed" || row.status === "cancelled") {
          setEndOpen(false);
          if (row.status === "passed") { setJoined(false); onMeetingStateChange?.(false, null); }
        }
      }).subscribe();
    const timer = window.setInterval(() => { void supabase!.rpc("strat_meet_presence_v2", { p_session_id: session.id, p_leave: false }); }, 12000);
    return () => { window.clearInterval(timer); void supabase!.removeChannel(channel); };
  }, [joined, onMeetingStateChange, session]);

  const initializationReady = joined && !consentOpen && historyReady && realtimeReady;
  const initializationStage = joining ? "joining" : !historyReady ? "hydrating" : !realtimeReady ? "connecting" : "ready";
  const initializationVisible = joining || (joined && !consentOpen && !initializationReady);
  const initializationScreen = initializationVisible ? <div className="strat-v2-initializing" role="status" aria-live="polite">
    <div className="strat-v2-init-orbit" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M32 5 54 18v28L32 59 10 46V18L32 5Z"/><path d="M32 17 44 24v16l-12 7-12-7V24l12-7Z"/><path d="M32 25v14M25 32h14"/></svg></div>
    <span className="strat-v2-init-kicker">SQUAD OS · STRAT MEET</span>
    <h2>Preparing your live board</h2>
    <p className="strat-v2-init-stage">{initializationStage === "joining" ? "Joining meeting" : initializationStage === "hydrating" ? "Hydrating tactical board" : "Connecting live collaboration"}</p>
    <div className="strat-v2-init-track" aria-hidden="true"><span className={initializationReady ? "is-complete" : ""}/></div>
    <span className="strat-v2-init-foot">Your editing tools unlock after the shared board is verified.</span>
    {initializationError && <div className="strat-v2-init-error"><span>{initializationError}</span><button type="button" onClick={() => { setHistoryReady(false); setRealtimeReady(false); setInitializationError(""); setSyncState("retrying"); setInitializationRetryToken(value => value + 1); }}>Retry</button></div>}
  </div> : null;

  if (placement === "entry") {
    return <>{activeMeetings.length ? <div className="strat-v2-entry-list">{activeMeetings.map(meeting => <div className="strat-v2-join-card" key={meeting.id}><div><span>ACTIVE TEAM MEETING</span><strong>{mapName(meeting.map_id)}</strong><small>Started by {memberName(meeting.started_by)}</small></div><button disabled={busy} onClick={() => void join(meeting)}>Join</button></div>)}</div> : null}{initializationScreen}</>;
  }

  return <div className="strat-v2-panel">
    <div className="strat-v2-toolbar">
      <span className={joined ? "strat-v2-live" : "strat-v2-solo"}>{joined ? (syncState === "syncing" ? "Syncing" : syncState === "failed" ? "Sync issue" : syncState === "retrying" ? "Reconnecting" : "Synced") : "Solo edit"}</span>
      {joined ? <div className="strat-v2-actions"><button className="is-quiet" onClick={() => void leave()}>Leave</button><button className="is-end" disabled={busy} onClick={() => void requestEnd()}>End meeting</button></div>
        : <button disabled={busy || !!session} onClick={() => session ? void join(session) : void start()}>{session ? "Join meeting" : "Start meeting"}</button>}
    </div>
    {notice && <p className="strat-v2-notice" role="status">{notice}</p>}
    {initializationScreen}
    {editingConflict && <p className="strat-v2-conflict" role="status">{editingConflict}</p>}
    
    {joined && <div className="strat-v2-participants" aria-label="Joined players">{[...joinedParticipants].sort((a,b)=>a.joined_at.localeCompare(b.joined_at)||a.user_id.localeCompare(b.user_id)).map(row=>{const member=members.find(item=>item.user_id===row.user_id),name=member?.display_name??"Team member";return <div className="strat-v2-participant" key={row.user_id}><button type="button" className="strat-v2-avatar" style={{"--participant-color":participantColor(row.user_id)} as import("react").CSSProperties} aria-label={"Show full name: "+name} aria-expanded={expandedParticipant===row.user_id} onClick={()=>setExpandedParticipant(current=>current===row.user_id?null:row.user_id)}>{name.trim().charAt(0).toUpperCase()||"?"}</button>{expandedParticipant===row.user_id&&<span className="strat-v2-participant-name">{name}</span>}</div>})}</div>}
    {consentOpen && <div className="strat-v2-backdrop"><section ref={dialogRef} tabIndex={-1} className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-consent-title"><span className="strat-v2-eyebrow">LIVE COLLABORATION</span><h3 id="strat-v2-consent-title">Share edits with your team?</h3><p>Every change, including each route point, will sync to the meeting as you work.</p><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void leave()}>Not now</button><button disabled={busy} onClick={() => void confirmSync()}>Continue</button></div></section></div>}
    {endOpen && proposal && <div className="strat-v2-backdrop"><section ref={dialogRef} tabIndex={-1} className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-end-title"><span className="strat-v2-eyebrow">TEAM DECISION</span><h3 id="strat-v2-end-title">End this meeting?</h3><p>A majority of joined members must confirm. One cancellation stops the request.</p><div className="strat-v2-votes">{proposal.yes_votes} / {Math.floor(proposal.electorate_size / 2) + 1} confirmations</div><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void vote("cancel")}>Cancel request</button><button className="is-end" disabled={busy} onClick={() => void vote("end")}>Confirm end</button></div></section></div>}
  </div>;
}
