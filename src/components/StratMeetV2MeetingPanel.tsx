import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase/client";
import { startStratMeetV2, setStratMeetV2LiveSyncConsent, appendStratMeetV2Operation, subscribeToStratMeetV2 } from "../lib/strat-meet-v2/realtime";
import "./StratMeetV2MeetingPanel.css";

type Member = { user_id: string; display_name: string; player_number: number | null };
type Session = { id: string; team_id: string; map_id: string; status: "active" | "ended"; started_by: string; created_at: string };
type Proposal = { id: string; session_id: string; status: "pending" | "passed" | "cancelled"; electorate_size: number; yes_votes: number };
type Props = { teamId: string; mapId: string; userId: string; members: Member[]; onMeetingStateChange?: (active: boolean, sessionId: string | null) => void; placement?: "entry" | "workspace"; autoJoin?: boolean; onOpenMap?: (mapId: string) => void; annotations?: unknown[]; onAnnotationsChange?: (items: unknown[] | ((current: unknown[]) => unknown[])) => void };

export default function StratMeetV2MeetingPanel(props: Props) {
  const { teamId, mapId, userId, members, onMeetingStateChange, placement = "workspace", autoJoin = false, onOpenMap, annotations = [], onAnnotationsChange } = props;
  const [activeMeetings, setActiveMeetings] = useState<Session[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [joined, setJoined] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");\n  const [syncState, setSyncState] = useState("synced");\n  const annotationsRef = useRef<unknown[]>([]);\n  const clientIdRef = useRef(crypto.randomUUID());\n  const clientSequenceRef = useRef(0);\n  const lastSequenceRef = useRef(0);

  const refresh = useCallback(async () => {
    const result = await supabase.from("strat_meet_sessions_v2").select("id,team_id,map_id,status,started_by,created_at").eq("team_id", teamId).eq("status", "active").order("created_at", { ascending: false });
    if (result.error) { setNotice("Meetings are temporarily unavailable."); return; }
    const rows = (result.data ?? []) as Session[];
    setActiveMeetings(rows);
    setSession(rows.find(row => row.map_id === mapId) ?? null);
  }, [teamId, mapId]);

  useEffect(() => { void refresh(); }, [refresh]);\n  useEffect(() => { if (autoJoin && session && !joined) void join(session); }, [autoJoin, session?.id]);

  const memberName = (id: string) => members.find(member => member.user_id === id)?.display_name ?? "Team member";

  const join = async (target: Session) => {
    setBusy(true); setNotice("");
    try {
      const joinedResult = await supabase.rpc("strat_meet_join_v2", { p_session_id: target.id });
      if (joinedResult.error) throw joinedResult.error;
      const consent = await supabase.from("strat_meet_live_sync_consents_v2").select("confirmed_at").eq("session_id", target.id).eq("user_id", userId).maybeSingle();
      if (consent.error) throw consent.error;
      setSession(target); setJoined(true);
      if (!consent.data) setConsentOpen(true);
      else onMeetingStateChange?.(true, target.id);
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
    return active ? <div className="strat-v2-join-card"><div><span>ACTIVE TEAM MEETING</span><strong>{active.map_id}</strong><small>Started by {memberName(active.started_by)}</small></div><button disabled={busy} onClick={() => void join(active)}>Join</button></div> : null;
  }

  return <div className="strat-v2-panel">
    <div className="strat-v2-toolbar">
      <span className={joined ? "strat-v2-live" : "strat-v2-solo"}>{joined ? "Meeting joined" : "Solo edit"}</span>
      {joined ? <div className="strat-v2-actions"><button className="is-quiet" onClick={() => void leave()}>Leave</button><button className="is-end" disabled={busy} onClick={() => void requestEnd()}>End meeting</button></div>
        : <button disabled={busy || !!session} onClick={() => session ? void join(session) : void start()}>{session ? "Join meeting" : "Start meeting"}</button>}
    </div>
    {notice && <p className="strat-v2-notice" role="status">{notice}</p>}\n    {joined && <span className="strat-v2-sync-state">{syncState === "syncing" ? "Syncing" : syncState === "failed" ? "Sync issue" : syncState === "retrying" ? "Reconnecting" : "Synced"}</span>}
    {consentOpen && <div className="strat-v2-backdrop"><section className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-consent-title"><span className="strat-v2-eyebrow">LIVE COLLABORATION</span><h3 id="strat-v2-consent-title">Share edits with your team?</h3><p>Every change, including each route point, will sync to the meeting as you work.</p><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void leave()}>Not now</button><button disabled={busy} onClick={() => void confirmSync()}>Continue</button></div></section></div>}
    {endOpen && proposal && <div className="strat-v2-backdrop"><section className="strat-v2-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-v2-end-title"><span className="strat-v2-eyebrow">TEAM DECISION</span><h3 id="strat-v2-end-title">End this meeting?</h3><p>A majority of joined members must confirm. One cancellation stops the request.</p><div className="strat-v2-votes">{proposal.yes_votes} / {Math.floor(proposal.electorate_size / 2) + 1} confirmations</div><div className="strat-v2-dialog-actions"><button className="is-quiet" disabled={busy} onClick={() => void vote("cancel")}>Cancel request</button><button className="is-end" disabled={busy} onClick={() => void vote("end")}>Confirm end</button></div></section></div>}
  </div>;
}
