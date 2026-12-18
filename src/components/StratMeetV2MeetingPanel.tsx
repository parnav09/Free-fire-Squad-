import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase/client";
import { STRAT_MEET_MAPS } from "../data/stratMeetMaps";
import { startStratMeetV2, setStratMeetV2LiveSyncConsent, appendStratMeetV2Operation, subscribeToStratMeetV2, claimStratMeetV2Object, releaseStratMeetV2Object } from "../lib/strat-meet-v2/realtime";
import "./StratMeetV2MeetingPanel.css";

type Member = { user_id: string; display_name: string; player_number: number | null };
type Session = { id: string; team_id: string; map_id: string; status: "active" | "ended"; started_by: string; created_at: string };
type Proposal = { id: string; session_id: string; status: "pending" | "passed" | "cancelled"; electorate_size: number; yes_votes: number };
type Props = { teamId: string; mapId: string; userId: string; members: Member[]; onMeetingStateChange?: (active: boolean, sessionId: string | null) => void; placement?: "entry" | "workspace"; autoJoin?: boolean; onOpenMap?: (mapId: string) => void; annotations?: unknown[]; onAnnotationsChange?: (items: unknown[] | ((current: unknown[]) => unknown[])) => void; selectedObjectId?: string | null };

export default function StratMeetV2MeetingPanel(props: Props) {
  const { teamId, mapId, userId, members, onMeetingStateChange, placement = "workspace", autoJoin = false, onOpenMap, annotations = [], onAnnotationsChange, selectedObjectId = null } = props;
  const [activeMeetings, setActiveMeetings] = useState<Session[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [joined, setJoined] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [syncState, setSyncState] = useState("synced");
  const [editingConflict, setEditingConflict] = useState("");
  const annotationsRef = useRef<unknown[]>([]);
  const clientIdRef = useRef(crypto.randomUUID());
  const clientSequenceRef = useRef(0);
  const lastSequenceRef = useRef(0);
  const remoteUpdateRef = useRef(false);

  const refresh = useCallback(async () => {
    const result = await supabase.from("strat_meet_sessions_v2").select("id,team_id,map_id,status,started_by,created_at").eq("team_id", teamId).eq("status", "active").order("created_at", { ascending: false });
    if (result.error) { setNotice("Meetings are temporarily unavailable."); return; }
    const rows = (result.data ?? []) as Session[];
    setActiveMeetings(rows);
    setSession(rows.find(row => row.map_id === mapId) ?? null);
  }, [teamId, mapId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (autoJoin && session && !joined) void join(session); }, [autoJoin, session?.id]);

  const memberName = (id: string) => members.find(member => member.user_id === id)?.display_name ?? "Team member";
  const mapName = (id: string) => STRAT_MEET_MAPS.find(item => item.id === id)?.name ?? id;

  const join = async (target: Session) => {
    setBusy(true); setNotice("");
    try {
      const joinedResult = await supabase.rpc("strat_meet_join_v2", { p_session_id: target.id });
      if (joinedResult.error) throw joinedResult.error;
      const consent = await supabase.from("strat_meet_live_sync_consents_v2").select("confirmed_at").eq("session_id", target.id).eq("user_id", userId).maybeSingle();
      if (consent.error) throw consent.error;
      setSession(target); setJoined(true);
      if (!consent.data) setConsentOpen(true);
      else { onOpenMap?.(target.map_id); onMeetingStateChange?.(true, target.id); }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not join this meeting."); }
    finally { setBusy(false); }
  };

  const start = async () => {
    setBusy(true); setNotice("");
    try {
      const target = await startStratMeetV2(supabase, teamId, mapId) as Session;
      await join(target);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setNotice(message.includes("duplicate") || message.includes("unique") ? "A meeting is already active on this map." : "Could not start the meeting.");
      await refresh();
    } finally { setBusy(false); }
  };

  const confirmSync = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await setStratMeetV2LiveSyncConsent(supabase, session.id, true);
      setConsentOpen(false);
      onOpenMap?.(session.map_id);
      onMeetingStateChange?.(true, session.id);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not enable live collaboration."); }
    finally { setBusy(false); }
  };

  const leave = async () => {
    if (!session) return;
    await supabase.rpc("strat_meet_presence_v2", { p_session_id: session.id, p_leave: true });
    setJoined(false); setConsentOpen(false); onMeetingStateChange?.(false, null);
  };

  const requestEnd = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const result = await supabase.rpc("strat_meet_propose_end_v2", { p_session_id: session.id });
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
      const result = await supabase.rpc("strat_meet_cast_end_vote_v2", { p_proposal_id: proposal.id, p_vote: choice });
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
    if (!session || !joined || !selectedObjectId) { setEditingConflict(""); return; }
    let released = false;
    let acquired = false;
    const claim = async () => {
      try {
        const result = await claimStratMeetV2Object(supabase, session.id, selectedObjectId);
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
      if (acquired) void releaseStratMeetV2Object(supabase, session.id, selectedObjectId);
    };
  }, [joined, selectedObjectId, session?.id]);

  useEffect(() => {
    if (!session || !joined || !onAnnotationsChange) return;
    const channel = subscribeToStratMeetV2(supabase, session.id, {
      onOperation: operation => {
        if (operation.operation_sequence <= lastSequenceRef.current) return;
        lastSequenceRef.current = operation.operation_sequence;
        if (operation.actor_id === userId) return;
        const object = operation.payload.object as Record<string, unknown> | undefined;
        remoteUpdateRef.current = true;
        onAnnotationsChange(current => {
          const rows = Array.isArray(current) ? current.filter(item => item && typeof item === "object") as Record<string, unknown>[] : [];
          if (operation.operation_type === "delete") return rows.filter(item => item.id !== operation.object_id);
          if (!object || typeof object.id !== "string") return current;
          return [...rows.filter(item => item.id !== operation.object_id), object];
        });
      },
      onStatus: status => setSyncState(status === "SUBSCRIBED" ? "synced" : "retrying"),
    });
    void (async () => {
      const { data, error } = await supabase.from("strat_meet_operations_v2")
        .select("session_id,operation_sequence,op_id,actor_id,client_id,client_sequence,operation_type,object_id,object_revision,payload,accepted_at")
        .eq("session_id", session.id).order("operation_sequence", { ascending: true }).limit(1000);
      if (error || !data) return;
      const objects = new Map<string, Record<string, unknown>>();
      for (const operation of data as unknown as Array<{operation_sequence:number;operation_type:string;object_id:string;payload:Record<string,unknown>}>) {
        lastSequenceRef.current = Math.max(lastSequenceRef.current, operation.operation_sequence);
        if (operation.operation_type === "delete") objects.delete(operation.object_id);
        else {
          const object = operation.payload?.object;
          if (object && typeof object === "object") objects.set(operation.object_id, object as Record<string, unknown>);
        }
      }
      remoteUpdateRef.current = true;
      const snapshot = Array.from(objects.values());
      annotationsRef.current = snapshot;
      onAnnotationsChange(snapshot);
    })();
    return () => { void supabase.removeChannel(channel); };
  }, [joined, onAnnotationsChange, session?.id, userId]);

  useEffect(() => {
    if (!session || !joined || !onAnnotationsChange) return;
    const current = Array.isArray(annotations) ? annotations.filter(item => item && typeof item === "object") as Record<string, unknown>[] : [];
    if (remoteUpdateRef.current) { remoteUpdateRef.current = false; annotationsRef.current = current; return; }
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
        try {
          const ack = await appendStratMeetV2Operation(supabase, {
            sessionId: session.id, opId: crypto.randomUUID(), clientId: clientIdRef.current,
            clientSequence: ++clientSequenceRef.current, operationType: change.type,
            objectId: change.id, payload: change.type === "delete" ? {deleted:true} : {object:change.object!},
          }, true);
          lastSequenceRef.current = Math.max(lastSequenceRef.current, ack.operation_sequence);
          setSyncState("synced");
        } catch (error) {
          setSyncState("failed");
          setNotice(error instanceof Error ? error.message : "An edit could not be synced.");
          break;
        }
      }
    })();
  }, [annotations, joined, onAnnotationsChange, session?.id]);

  useEffect(() => {
    if (joined) annotationsRef.current = Array.isArray(annotations) ? annotations : [];
  }, [joined, session?.id]);

  useEffect(() => {
    if (!session || !joined) return;
    const channel = supabase.channel("strat-meet-end-" + session.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "strat_meet_end_proposals_v2", filter: "session_id=eq." + session.id }, payload => {
        const row = payload.new as Proposal;
        if (!row?.id) return;
        setProposal(row); setEndOpen(row.status === "pending");
        if (row.status === "passed" || row.status === "cancelled") {
          setEndOpen(false);
          if (row.status === "passed") { setJoined(false); onMeetingStateChange?.(false, null); }
        }
      }).subscribe();
    const timer = window.setInterval(() => { void supabase.rpc("strat_meet_presence_v2", { p_session_id: session.id, p_leave: false }); }, 12000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [joined, onMeetingStateChange, session]);

  if (placement === "entry") {
    const active = activeMeetings[0];
    return activeMeetings.length ? <div className="strat-v2-entry-list">{activeMeetings.map(meeting => <div className="strat-v2-join-card" key={meeting.id}><div><span>ACTIVE TEAM MEETING</span><strong>{mapName(meeting.map_id)}</strong><small>Started by {memberName(meeting.started_by)}</small></div><button disabled={busy} onClick={() => void join(meeting)}>Join</button></div>)}</div> : null;
  }

  return <div className="strat-v2-panel">
    <div className="strat-v2-toolbar">
      <span className={joined ? "strat-v2-live" : "strat-v2-solo"}>{joined ? (syncState === "syncing" ? "Syncing" : syncState === "failed" ? "Sync issue" : syncState === "retrying" ? "Reconnecting" : "Synced") : "Solo edit"}</span>
      {joined ? <div className="strat-v2-actions"><button className="is-quiet" onClick={() => void leave()}>Leave</button><button className="is-end" disabled={busy} onClick={() => void requestEnd()}>End meeting</button></div>
        : <button disabled={busy || !!session} onClick={() => session ? void join(session) : void start()}>{session ? "Join meeting" : "Start meeting"}</button>}
    </div>
    {notice && <p className="strat-v2-notice" role="status">{notice}</p>}
    {editingConflict && <p className="strat-v2-conflict" role="status">{editingConflict}</p>}
    {joined && <span className="strat-v2-sync-state">{syncState === "syncing" ? "Syncing" : syncState === "failed" ? "Sync issue" : syncState === "retrying" ? "Reconnecting" : "Synced"}</span>}
    {consentOpen && <div className="strat-v2-backdrop"><section className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-consent-title"><span className="strat-v2-eyebrow">LIVE COLLABORATION</span><h3 id="strat-v2-consent-title">Share edits with your team?</h3><p>Every change, including each route point, will sync to the meeting as you work.</p><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void leave()}>Not now</button><button disabled={busy} onClick={() => void confirmSync()}>Continue</button></div></section></div>}
    {endOpen && proposal && <div className="strat-v2-backdrop"><section className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-end-title"><span className="strat-v2-eyebrow">TEAM DECISION</span><h3 id="strat-v2-end-title">End this meeting?</h3><p>A majority of joined members must confirm. One cancellation stops the request.</p><div className="strat-v2-votes">{proposal.yes_votes} / {Math.floor(proposal.electorate_size / 2) + 1} confirmations</div><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void vote("cancel")}>Cancel request</button><button className="is-end" disabled={busy} onClick={() => void vote("end")}>Confirm end</button></div></section></div>}
  </div>;
}
