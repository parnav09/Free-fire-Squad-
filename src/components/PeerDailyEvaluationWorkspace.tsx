import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./PeerDailyEvaluationWorkspace.css";
import PeerDailyEvaluationOperations from "./PeerDailyEvaluationOperations";

type Criterion = {
  dimension_key: string;
  dimension_definition_version: number;
  criteria_guidance: string;
  rating_anchors: Record<string,string>;
  role_guidance: Record<string,string>;
  sort_order: number;
};
type PeerAssignment = {
  assignment_id: string;
  target_member_id: string;
  target_display_name: string;
  target_player_number: number | null;
  status: "not_started" | "draft" | "submitted";
  ratings: Record<string,number>;
  evidence: Record<string,string>;
  teammate_feedback: string;
  submitted_at: string | null;
  rubric_snapshot: { rubric_version_id?:string; version_number?:number; title?:string; criteria?:Criterion[] };
};
type Props = {
  client: SupabaseClient | null;
  teamId: string;
  userId: string;
};

const DIMENSIONS = [
  "communication",
  "coordination_trade_support",
  "decision_making",
  "positioning",
  "map_awareness_rotation",
  "role_execution",
  "adaptability_response",
  "team_discipline_review"
] as const;

const LABELS: Record<string,string> = {
  communication:"Communication",
  coordination_trade_support:"Coordination & Trade Support",
  decision_making:"Decision Making",
  positioning:"Positioning",
  map_awareness_rotation:"Map Awareness & Rotation",
  role_execution:"Role Execution",
  adaptability_response:"Adaptability & Response",
  team_discipline_review:"Team Discipline & Review"
};

const todayIST = () => new Intl.DateTimeFormat("en-IN", {
  timeZone:"Asia/Kolkata", weekday:"short", day:"2-digit", month:"short", year:"numeric"
}).format(new Date());

const messageOf = (error: unknown) =>
  error && typeof error === "object" && "message" in error
    ? String((error as {message:unknown}).message)
    : "Daily Evaluation could not be saved.";

export default function PeerDailyEvaluationWorkspace({client,teamId,userId}:Props) {
  const [assignments,setAssignments] = useState<PeerAssignment[]>([]);
  const [selectedId,setSelectedId] = useState("");
  const [ratings,setRatings] = useState<Record<string,string>>({});
  const [evidence,setEvidence] = useState<Record<string,string>>({});
  const [feedback,setFeedback] = useState("");
  const [busy,setBusy] = useState("");
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const load = useCallback(async () => {
    if (!client || !teamId) { setAssignments([]); setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const result = await client.rpc("peer_evolution_get_my_assignments",{p_team_id:teamId});
      if (result.error) throw result.error;
      const rows = Array.isArray(result.data) ? result.data as PeerAssignment[] : [];
      setAssignments(rows);
      setSelectedId(current => rows.some(row=>row.assignment_id===current) ? current : (rows.find(row=>row.status!=="submitted")?.assignment_id ?? rows[0]?.assignment_id ?? ""));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  },[client,teamId]);

  useEffect(()=>{ void load(); },[load,userId]);

  const selected = assignments.find(row=>row.assignment_id===selectedId) ?? null;
  const criteria = useMemo(()=>{
    const supplied = selected?.rubric_snapshot?.criteria;
    if (!Array.isArray(supplied)) return [];
    const filtered = supplied.filter(item=>item && DIMENSIONS.includes(item.dimension_key as typeof DIMENSIONS[number]));
    return filtered.length===8 ? filtered.sort((a,b)=>a.sort_order-b.sort_order) : [];
  },[selected?.rubric_snapshot]);

  useEffect(()=>{
    if (!selected) { setRatings({}); setEvidence({}); setFeedback(""); return; }
    setRatings(Object.fromEntries(Object.entries(selected.ratings??{}).map(([key,value])=>[key,String(value)])));
    setEvidence(Object.fromEntries(Object.entries(selected.evidence??{}).map(([key,value])=>[key,String(value)])));
    setFeedback(selected.teammate_feedback??"");
    setError("");
    setNotice("");
  },[selectedId,selected?.assignment_id]);

  const pending = assignments.filter(row=>row.status!=="submitted");
  const submitted = assignments.filter(row=>row.status==="submitted");
  const ratedCount = DIMENSIONS.filter(key=>ratings[key]!==undefined && ratings[key]!=="").length;
  const isSubmitted = selected?.status==="submitted";
  const openPendingRating = () => {
    const next = pending[0];
    if (next) setSelectedId(next.assignment_id);
    if (typeof window!=="undefined") window.scrollTo({top:0,behavior:"smooth"});
  };

  const save = async (status:"draft"|"submitted") => {
    if (!client || !selected) return;
    if (status==="submitted" && ratedCount!==8) {
      setError("Rate all eight performance dimensions before submitting.");
      return;
    }
    setBusy(status);
    setError("");
    setNotice("");
    try {
      const payload = Object.fromEntries(Object.entries(ratings).filter(([,value])=>value!=="").map(([key,value])=>[key,Number(value)]));
      const result = await client.rpc("peer_evolution_save_submission",{
        p_assignment_id:selected.assignment_id,
        p_ratings:payload,
        p_evidence:evidence,
        p_teammate_feedback:feedback,
        p_status:status
      });
      if (result.error) throw result.error;
      setNotice(status==="submitted" ? "Rating submitted. This teammate has moved to your completed list." : "Draft saved. You can continue later today.");
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  const choose = (assignment:PeerAssignment) => {
    setSelectedId(assignment.assignment_id);
    setError("");
    setNotice("");
  };

  if (!client || !teamId) {
    return <section className="peer-evolution-shell"><div className="peer-evolution-empty">Select a team to open Daily Evaluation.</div></section>;
  }

  return (
    <section className="peer-evolution-shell">
      <header className="peer-evolution-header">
        <div>
          <span className="peer-evolution-eyebrow">SQUAD DEVELOPMENT</span>
          <h2>Daily Evaluation</h2>
          <p>Give each teammate an independent rating based on today's teamwork.</p>
        </div>
        <div className="peer-evolution-date"><small>EVALUATION DAY · IST</small><strong>{todayIST()}</strong></div>
      </header>

      <div className="peer-evolution-progress">
        <div><small>COMPLETED</small><strong>{submitted.length}/{assignments.length}</strong></div>
        <div><small>REMAINING</small><strong>{pending.length}</strong></div>
        <div className="peer-evolution-progress-track" aria-label={`${submitted.length} of ${assignments.length} teammate ratings completed`}>
          <span style={{width:assignments.length ? `${submitted.length/assignments.length*100}%` : "0%"}}/>
        </div>
      </div>

      {error && <div className="peer-evolution-error" role="alert">{error}<button type="button" onClick={()=>void load()}>Retry</button></div>}
      {notice && <p className="peer-evolution-notice" role="status">{notice}</p>}
      {loading ? <p className="peer-evolution-loading">Loading today's teammate assignments…</p> :
        assignments.length===0 ? <div className="peer-evolution-empty">Daily Evaluation is unavailable until your team has 4–10 active player slots and an active eight-dimension Rubric.</div> :
        <div className="peer-evolution-layout">
          <aside className="peer-evolution-roster">
            <div className="peer-evolution-list-heading"><b>TO RATE</b><span>{pending.length}</span></div>
            {pending.map(row=><button type="button" key={row.assignment_id} className={selectedId===row.assignment_id?"active":""} onClick={()=>choose(row)}>
              <span className="peer-evolution-slot">P{row.target_player_number??"—"}</span>
              <span><b>{row.target_display_name}</b><small>{row.status==="draft"?"Draft saved":"Not started"}</small></span>
            </button>)}
            <div className="peer-evolution-list-heading peer-evolution-completed-heading"><b>COMPLETED</b><span>{submitted.length}</span></div>
            {submitted.map(row=><button type="button" key={row.assignment_id} className={selectedId===row.assignment_id?"active":""} onClick={()=>choose(row)}>
              <span className="peer-evolution-slot">P{row.target_player_number??"—"}</span>
              <span><b>{row.target_display_name}</b><small>Submitted · edit available today</small></span>
              <span className="peer-evolution-check">✓</span>
            </button>)}
          </aside>

          <div className="peer-evolution-form">
            {!selected ? <div className="peer-evolution-empty">Choose a teammate to begin.</div> : <>
              <div className="peer-evolution-target">
                <div><small>YOUR RATING FOR</small><h3>{selected.target_display_name}</h3><p>Use the Rubric anchors and concrete observations from today's team play.</p></div>
                <span className={isSubmitted?"submitted":"pending"}>{isSubmitted?"Submitted":"In progress"}</span>
              </div>
              <div className="peer-evolution-dimension-heading"><b>CORE PERFORMANCE DIMENSIONS</b><span>{ratedCount}/8 rated</span></div>
              {criteria.map(item=><article className="peer-evolution-dimension" key={item.dimension_key}>
                <div className="peer-evolution-dimension-top">
                  <div><b>{LABELS[item.dimension_key]??item.dimension_key}</b><p>{item.criteria_guidance}</p></div>
                  <label>RATING
                    <select value={ratings[item.dimension_key]??""} onChange={e=>setRatings(current=>({...current,[item.dimension_key]:e.target.value}))}>
                      <option value="">Not rated</option>
                      {Array.from({length:11},(_,index)=><option value={index} key={index}>{index}/10</option>)}
                    </select>
                  </label>
                </div>
                <div className="peer-evolution-anchor">{ratings[item.dimension_key]!==undefined && ratings[item.dimension_key]!=="" ? item.rating_anchors?.[ratings[item.dimension_key]]??"Selected rating" : "Choose a rating to view its Rubric anchor."}</div>
                <label className="peer-evolution-evidence">EVIDENCE / OBSERVATION
                  <textarea value={evidence[item.dimension_key]??""} maxLength={1200} onChange={e=>setEvidence(current=>({...current,[item.dimension_key]:e.target.value}))} placeholder="Optional: add a concrete observation from a match or practice."/>
                </label>
              </article>)}
              <label className="peer-evolution-feedback">TEAMMATE FEEDBACK <span>OPTIONAL</span>
                <textarea value={feedback} maxLength={1200} onChange={e=>setFeedback(e.target.value)} placeholder="A constructive suggestion or positive observation for this teammate."/>
              </label>
              <div className="peer-evolution-actions">
                <button type="button" className="secondary" disabled={!!busy} onClick={()=>void save("draft")}>{busy==="draft"?"Saving…":"Save draft"}</button>
                <button type="button" className="primary" disabled={!!busy||ratedCount!==8} onClick={()=>void save("submitted")}>{busy==="submitted"?"Submitting…":isSubmitted?"Update rating":"Submit rating"}</button>
              </div>
              <p className="peer-evolution-privacy">Your individual ratings and feedback are private. Teammates only receive an eligible anonymous report.</p>
            </>}
          </div>
        </div>
      }
      <PeerDailyEvaluationOperations client={client} teamId={teamId} onRateTeammates={openPendingRating}/>
    </section>
  );
}
