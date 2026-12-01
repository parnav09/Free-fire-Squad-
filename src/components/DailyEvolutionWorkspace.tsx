import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRecommendedRubricCriteria, RUBRIC_EDITOR_DIMENSIONS, type RubricEditorRole } from "../lib/rubric-editor";
import "./DailyEvolutionWorkspace.css";

type Member = { id:string; user_id:string; display_name:string; player_number:number|null; assigned_role:string|null; membership_role:string; status:string };
type Row = Record<string, any>;
type Assignment = { team_member_id:string; base_role_key:string; igl_assignment:"none"|"primary"|"secondary"; id:string; confirmed_at?:string|null };
type Criterion = { dimension_key:string; label:string; guidance:string; anchors:Record<string,string>; role_guidance?:string; weight_basis_points:number };
type Rating = { dimension_key:string; rating:number; evidence_notes:string };
const IGL_CRITERIA = [
  {key:"call_quality",label:"IGL Communication & Call Quality",hint:"Calls are clear, timely, actionable and acknowledged."},
  {key:"tactical_direction",label:"Tactical Direction & Decision Ownership",hint:"Directions connect the squad's information, timing and objective."},
  {key:"accountability",label:"Leadership & Accountability",hint:"The IGL reviews decisions constructively and owns follow-up actions."},
] as const;
const todayFor=(timezone:string)=>{let parts:Intl.DateTimeFormatPart[];try{parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());}catch{parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());}const v=(k:string)=>parts.find(p=>p.type===k)?.value??"01";return v("year")+"-"+v("month")+"-"+v("day");};
const roleKey=(base:string|null|undefined):RubricEditorRole=>{const v=(base||"").toLowerCase();if(v==="sniper")return "sniper_igl";if(["primary_rusher","secondary_rusher","third_rusher_flanker","substitute_flex","other"].includes(v))return v as RubricEditorRole;if(v.includes("primary"))return "primary_rusher";if(v.includes("secondary"))return "secondary_rusher";if(v.includes("third"))return "third_rusher_flanker";if(v.includes("sniper"))return "sniper_igl";if(v.includes("substitute"))return "substitute_flex";return "other";};
const messageOf=(e:unknown)=>e&&typeof e==="object"&&"message" in e?String((e as {message:unknown}).message):"Daily Evolution request failed.";
const isRecord=(value:unknown):value is Row=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const normalizeSnapshotCriteria=(snapshot:unknown):Criterion[]=>{
 let criteria:unknown=isRecord(snapshot)?snapshot.criteria:null;
 if(typeof criteria==="string"){try{criteria=JSON.parse(criteria) as unknown;}catch{return [];}}
 if(!Array.isArray(criteria))return [];
 return criteria.filter(isRecord).map((item:Row)=>({
  dimension_key:typeof item.dimension_key==="string"?item.dimension_key:"",
  label:typeof item.label==="string"?item.label:"",
  guidance:typeof item.guidance==="string"?item.guidance:"",
  anchors:isRecord(item.anchors)?item.anchors:{},
  role_guidance:typeof item.role_guidance==="string"?item.role_guidance:"",
  weight_basis_points:Number.isFinite(Number(item.weight_basis_points))?Number(item.weight_basis_points):0
 })).filter(item=>!!item.dimension_key);
};
const normalizeLiveCriteria=(rows:unknown):Row[]=>{
 if(!Array.isArray(rows))return [];
 return rows.filter(isRecord).map((item:Row)=>({
  dimension_key:typeof item.dimension_key==="string"?item.dimension_key:"",
  label:typeof item.dimension_key==="string"?(RUBRIC_EDITOR_DIMENSIONS.find(d=>d.key===item.dimension_key)?.label??item.dimension_key):"Performance dimension",
  guidance:typeof item.criteria_guidance==="string"?item.criteria_guidance:"",
  anchors:isRecord(item.rating_anchors)?item.rating_anchors:{},
  role_guidance:typeof item.role_guidance==="string"?item.role_guidance:"",
  weight_basis_points:0
 })).filter(item=>!!item.dimension_key);
};
const labelForRole=(key:string)=>({primary_rusher:"Primary Rusher",secondary_rusher:"Secondary Rusher",third_rusher_flanker:"Third Rusher / Flanker",sniper:"Sniper",sniper_igl:"Sniper",substitute_flex:"Substitute / Flex",other:"Other"} as Record<string,string>)[key]??key;

export default function DailyEvolutionWorkspace({client,teamId,members,userId,membershipRole,timezone="Asia/Kolkata",onOpenRubric}:{client:SupabaseClient|null;teamId:string;members:Member[];userId:string;membershipRole:string;timezone?:string;onOpenRubric:()=>void}){
 const activeMembers=useMemo(()=>Array.isArray(members)?members.filter(m=>!!m&&m.status==="active"):[],[members]);
 const [date,setDate]=useState(()=>todayFor(timezone));
 const [selectedMemberId,setSelectedMemberId]=useState("");
 const [assignments,setAssignments]=useState<Assignment[]>([]);
 const [evaluations,setEvaluations]=useState<Row[]>([]);
 const [activeVersion,setActiveVersion]=useState<Row|null>(null);
 const [criteria,setCriteria]=useState<Row[]>([]);
 const [weightSets,setWeightSets]=useState<Row[]>([]);
 const [weightsBySet,setWeightsBySet]=useState<Record<string,Record<string,number>>>({});
 const [ratings,setRatings]=useState<Record<string,string>>({});
 const [evidence,setEvidence]=useState<Record<string,string>>({});
 const [iglRatings,setIglRatings]=useState<Record<string,string>>({});
 const [summary,setSummary]=useState({strengths:"",improvement:"",next_action:""});
 const [reviews,setReviews]=useState<Row[]>([]);
 const [history,setHistory]=useState<Row[]>([]);
 const [reviewNotes,setReviewNotes]=useState("");
 const [reviewDecision,setReviewDecision]=useState<"reviewed"|"needs_follow_up">("reviewed");
 const [loading,setLoading]=useState(true);
 const [detailLoading,setDetailLoading]=useState(false);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");

 const assignmentByMember=useMemo(()=>new Map((Array.isArray(assignments)?assignments:[]).filter(Boolean).map(a=>[a.team_member_id,a])),[assignments]);
 const evaluationByPlayer=useMemo(()=>new Map((Array.isArray(evaluations)?evaluations:[]).filter(Boolean).map(e=>[e.player_member_id,e])),[evaluations]);
 const canReview=membershipRole==="owner"||membershipRole==="coach"||assignments.some(a=>a.team_member_id===members.find(m=>m.user_id===userId)?.id&&a.igl_assignment!=="none");
 const visibleMembers=useMemo(()=>canReview?activeMembers:activeMembers.filter(m=>m.user_id===userId),[canReview,activeMembers,userId]);
 const selectedMember=visibleMembers.find(m=>m.id===selectedMemberId)??visibleMembers[0]??null;
 const selectedAssignment=selectedMember?assignmentByMember.get(selectedMember.id):undefined;
 const selectedEvaluation=selectedMember?evaluationByPlayer.get(selectedMember.id)??null:null;
 const selectedRole=roleKey(selectedEvaluation?.role_snapshot?.rubric_role_key??selectedAssignment?.base_role_key??selectedMember?.assigned_role);
 const selectedIgl=selectedEvaluation?.role_snapshot?.igl_assignment??selectedAssignment?.igl_assignment??(String(selectedMember?.assigned_role||"").toLowerCase()==="sniper + igl"?"primary":"none");
 const selectedSnapshotCriteria=useMemo(()=>normalizeSnapshotCriteria(selectedEvaluation?.rubric_snapshot),[selectedEvaluation?.rubric_snapshot]);
 const roleWeightSet=weightSets.find(s=>s.role_key===selectedRole&&s.rubric_version_id===activeVersion?.id&&s.lifecycle_status==="active");
 const selectedWeights=roleWeightSet?weightsBySet[roleWeightSet.id]??{}:{};
 // Keep the eight canonical dimensions visible even when a team has not yet published
 // its rubric criteria/role weights or a read query is temporarily unavailable.
 const fallbackCriteria=useMemo(()=>createRecommendedRubricCriteria().map(c=>({
  dimension_key:c.dimensionKey,
  label:RUBRIC_EDITOR_DIMENSIONS.find(d=>d.key===c.dimensionKey)?.label??c.dimensionKey,
  guidance:c.guidance,
  anchors:c.anchors,
  role_guidance:c.roleGuidance[selectedRole]??"",
  weight_basis_points:0
 })),[selectedRole]);
 const currentCriteria:Criterion[]=selectedEvaluation?(selectedSnapshotCriteria.length===8?selectedSnapshotCriteria:fallbackCriteria):(criteria.length?criteria.map(c=>({...c,weight_basis_points:selectedWeights[c.dimension_key]??0})):fallbackCriteria);
 const isCompleted=selectedEvaluation?.status==="completed";
 const canEditDraft=!selectedEvaluation||selectedEvaluation.status==="draft"&&selectedEvaluation.created_by===userId;
 const hasConfig=selectedEvaluation?.status==="draft"&&currentCriteria.length===8||!!activeVersion&&!!roleWeightSet&&currentCriteria.length===8;
 const ratedCount=currentCriteria.filter(c=>!!c?.dimension_key&&ratings[c.dimension_key]!==undefined&&ratings[c.dimension_key]!=="").length;
 const simpleAverage=useMemo(()=>{const values=Object.values(ratings).filter(v=>v!=="").map(Number);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;},[ratings]);
 const weightedAverage=useMemo(()=>{let total=0,den=0;currentCriteria.forEach(c=>{if(!c?.dimension_key)return;const v=ratings[c.dimension_key];const w=Number(c.weight_basis_points??selectedWeights[c.dimension_key]??0);if(v!==undefined&&v!==""&&w>0){total+=Number(v)*w;den+=w;}});return den?total/den:null;},[ratings,currentCriteria,selectedWeights]);
 const iglScore=useMemo(()=>{const vals=IGL_CRITERIA.map(c=>iglRatings[c.key]).filter(v=>v!==undefined&&v!=="").map(Number);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;},[iglRatings]);
 const evaluatedCount=evaluations.filter(e=>e.status==="completed").length;
 const pendingCount=Math.max(0,visibleMembers.length-evaluatedCount);

 const load=useCallback(async()=>{
  if(!client||!teamId){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const [a,e,v,w]=await Promise.all([
    client.from("team_player_role_assignments").select("id,team_member_id,base_role_key,igl_assignment,confirmed_at").eq("team_id",teamId),
    client.from("daily_evolution_evaluations").select("*").eq("team_id",teamId).eq("evaluation_date",date).order("created_at",{ascending:false}),
    client.from("rubric_editor_versions").select("*").eq("team_id",teamId).eq("lifecycle_status","active").order("version_number",{ascending:false}).limit(1),
    client.from("rubric_editor_role_weight_sets").select("*").eq("team_id",teamId).eq("lifecycle_status","active")
   ]);
   if(a.error)throw a.error;if(e.error)throw e.error;if(v.error)throw v.error;if(w.error)throw w.error;
   setAssignments((Array.isArray(a.data)?a.data:[]) as Assignment[]);setEvaluations(Array.isArray(e.data)?e.data:[]);
   const version=v.data?.[0]??null;setActiveVersion(version);setWeightSets(w.data??[]);
   if(version){
    const [c,allWeights]=await Promise.all([
     client.from("rubric_editor_criteria").select("dimension_key,dimension_definition_version,criteria_guidance,rating_anchors,role_guidance,sort_order").eq("team_id",teamId).eq("rubric_version_id",version.id).order("sort_order"),
     client.from("rubric_editor_role_weights").select("weight_set_id,dimension_key,weight_basis_points").eq("team_id",teamId)
    ]);
    if(c.error)throw c.error;if(allWeights.error)throw allWeights.error;
    const labels=new Map(RUBRIC_EDITOR_DIMENSIONS.map(d=>[d.key,d.label]));
    setCriteria(normalizeLiveCriteria(c.data));
    const grouped:Record<string,Record<string,number>>={};(allWeights.data??[]).forEach((x:Row)=>{grouped[x.weight_set_id]??={};grouped[x.weight_set_id][x.dimension_key]=Number(x.weight_basis_points);});setWeightsBySet(grouped);
   }else{setCriteria([]);setWeightsBySet({});}
  }catch(e){setError(messageOf(e));}finally{setLoading(false);}
 },[client,teamId,date]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!visibleMembers.length){if(selectedMemberId)setSelectedMemberId("");return;}
  if(!selectedMemberId||!visibleMembers.some(m=>m.id===selectedMemberId))setSelectedMemberId(visibleMembers[0].id);
 },[visibleMembers,selectedMemberId]);

 useEffect(()=>{
  let cancelled=false;
  if(!client||!selectedMember){
   setRatings({});setEvidence({});setIglRatings({});setSummary({strengths:"",improvement:"",next_action:""});setReviews([]);setHistory([]);
   return;
  }
  setDetailLoading(true);
  void (async()=>{
   try{
    const historyRequest=client.from("daily_evolution_evaluations")
     .select("id,evaluation_date,status,score_weighted,score_average,completion_percent,igl_score")
     .eq("team_id",teamId).eq("player_user_id",selectedMember.user_id)
     .order("evaluation_date",{ascending:false}).limit(12);
    if(!selectedEvaluation){
     const h=await historyRequest;
     if(h.error)throw h.error;
     if(cancelled)return;
     setRatings({});setEvidence({});setIglRatings({});
     setSummary({strengths:"",improvement:"",next_action:""});
     setReviews([]);setHistory(h.data??[]);
     return;
    }
    const [r,rv,h]=await Promise.all([
     client.from("daily_evolution_ratings").select("dimension_key,rating,evidence_notes").eq("evaluation_id",selectedEvaluation.id),
     client.from("daily_evolution_reviews").select("*").eq("evaluation_id",selectedEvaluation.id).order("created_at",{ascending:false}),
     historyRequest
    ]);
    if(r.error)throw r.error;if(rv.error)throw rv.error;if(h.error)throw h.error;if(cancelled)return;
    setRatings(Object.fromEntries((r.data??[]).map((x:Row)=>[x.dimension_key,String(x.rating)])));
    setEvidence(Object.fromEntries((r.data??[]).map((x:Row)=>[x.dimension_key,x.evidence_notes??""])));
    setIglRatings(Object.fromEntries(Object.entries(selectedEvaluation.igl_ratings??{}).map(([k,v])=>[k,String(v)])));
    setSummary({strengths:selectedEvaluation.summary_notes?.strengths??"",improvement:selectedEvaluation.summary_notes?.improvement??"",next_action:selectedEvaluation.summary_notes?.next_action??""});
    setReviews(rv.data??[]);setHistory(h.data??[]);
   }catch(e){if(!cancelled)setError(messageOf(e));}finally{if(!cancelled)setDetailLoading(false);}
  })();
  return()=>{cancelled=true;};
 },[client,teamId,selectedMember?.id,selectedMember?.user_id,selectedEvaluation?.id]);

 const choosePlayer=(id:string)=>{setSelectedMemberId(id);setError("");setNotice("");};
 const save=async(status:"draft"|"completed")=>{
  if(!client||!selectedMember||!canReview)return;
  if(!hasConfig&&selectedEvaluation?.status!=="draft"){setError("Publish an active rubric and this player's role weight set in Rubric Studio before starting an evaluation.");return;}
  if(status==="completed"&&(ratedCount!==8||(selectedIgl!=="none"&&IGL_CRITERIA.some(c=>!iglRatings[c.key])))){setError("Complete all 8 dimensions and all 3 IGL criteria (when assigned) before finalizing.");return;}
  setBusy(status);setError("");setNotice("");
  const payload:Rating[]=Object.entries(ratings).filter(([,v])=>v!=="").map(([dimension_key,v])=>({dimension_key,rating:Number(v),evidence_notes:evidence[dimension_key]??""}));
  try{
   const q=await client.rpc("save_daily_evolution_evaluation",{p_team_id:teamId,p_player_member_id:selectedMember.id,p_evaluation_date:date,p_ratings:payload,p_igl_ratings:selectedIgl==="none"?{}:Object.fromEntries(IGL_CRITERIA.filter(c=>iglRatings[c.key]!==undefined&&iglRatings[c.key]!=="").map(c=>[c.key,Number(iglRatings[c.key])])),p_summary_notes:summary,p_status:status});
   if(q.error)throw q.error;
   setNotice(status==="completed"?"Daily Evolution saved. The evaluation is now immutable.":"Draft saved. You can continue editing it.");
   await load();
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const submitReview=async()=>{
  if(!client||!selectedEvaluation||!canReview||selectedEvaluation.status!=="completed")return;
  setBusy("review");setError("");setNotice("");
  try{const q=await client.rpc("review_daily_evolution_evaluation",{p_evaluation_id:selectedEvaluation.id,p_decision:reviewDecision,p_notes:reviewNotes.trim()});if(q.error)throw q.error;setReviewNotes("");setNotice("Review recorded.");const r=await client.from("daily_evolution_reviews").select("*").eq("evaluation_id",selectedEvaluation.id).order("created_at",{ascending:false});if(r.error)throw r.error;setReviews(r.data??[]);}catch(e){setError(messageOf(e));}finally{setBusy("");}
 };

 return <section className="dew-shell">
  <header className="dew-header"><div><span className="dew-eyebrow">EVOLUTION · PART 3</span><h2>Daily Evolution</h2><p>Role-aware daily player evaluation, evidence and review history. Rubric configuration stays in its own section.</p></div><div className="dew-date"><label>Evaluation date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div></header>
  <div className="dew-summary">
   <div><small>ACTIVE ROSTER</small><strong>{visibleMembers.length}</strong></div><div><small>COMPLETED</small><strong>{evaluatedCount}</strong></div><div><small>PENDING</small><strong>{pendingCount}</strong></div><div><small>DIMENSIONS</small><strong>8</strong></div>
  </div>
  {!loading&&!activeVersion&&<div className="dew-setup"><b>Rubric setup required</b><p>No Active Rubric Version is published for this team. Drafts are preserved; Daily Evolution will not invent criteria or weights.</p><button type="button" onClick={onOpenRubric}>Open Rubric Studio</button></div>}
  {error&&<div className="dew-error" role="alert"><span>{error}</span><button type="button" className="dew-retry" onClick={()=>void load()} disabled={loading}>Retry load</button></div>}{notice&&<p className="dew-notice" role="status">{notice}</p>}
  {loading?<p className="dew-loading">Loading roster and daily evaluations…</p>:<div className="dew-layout">
   <aside className="dew-roster"><div className="dew-roster-head"><b>TEAM ROSTER</b><span>{visibleMembers.length} players</span></div>
    {visibleMembers.map(m=>{const e=evaluationByPlayer.get(m.id);const selected=m.id===selectedMember?.id;return <button type="button" key={m.id} className={"dew-player "+(selected?"active":"")} onClick={()=>choosePlayer(m.id)}><span className="dew-player-number">P{m.player_number??"—"}</span><span className="dew-player-copy"><b>{m.display_name}</b><small>{labelForRole(assignmentByMember.get(m.id)?.base_role_key??m.assigned_role??"Other")}{assignmentByMember.get(m.id)?.igl_assignment!=="none"&&assignmentByMember.get(m.id)?.igl_assignment?" · IGL":""}</small></span><span className={"dew-status "+(e?.status==="completed"?"done":e?.status==="draft"?"draft":"pending")}>{e?.status==="completed"?"Done":e?.status==="draft"?"Draft":"Pending"}</span></button>})}
   </aside>
   <div className="dew-main">
    {!selectedMember?<div className="dew-empty">No active players are available in this team.</div>:<>
     <div className="dew-player-title"><div><small>PLAYER EVALUATION · {date}</small><h3>{selectedMember.display_name}</h3><p>{labelForRole(selectedRole)}{selectedIgl!=="none"?" · "+selectedIgl.toUpperCase()+" IGL":""}</p></div><span className={"dew-status "+(isCompleted?"done":selectedEvaluation?"draft":"pending")}>{isCompleted?"Completed":selectedEvaluation?"Draft":"Not started"}</span></div>
     {selectedEvaluation&&<div className="dew-score-row"><div><small>ROLE-WEIGHTED SCORE</small><strong>{selectedEvaluation.score_weighted??"—"}<i>/10</i></strong></div><div><small>SIMPLE AVERAGE</small><strong>{selectedEvaluation.score_average??"—"}<i>/10</i></strong></div><div><small>COMPLETION</small><strong>{selectedEvaluation.completion_percent??0}<i>%</i></strong></div>{selectedIgl!=="none"&&<div><small>IGL OVERLAY</small><strong>{selectedEvaluation.igl_score??"—"}<i>/10</i></strong></div>}</div>}
     {!hasConfig&&!selectedEvaluation&&<div className="dew-config-warning">This player's role has no published active weight set. Open Rubric Studio and publish the matching role weightage before evaluation.</div>}
     <div className="dew-section-head"><div><b>CORE PERFORMANCE DIMENSIONS</b><small>Eight dimensions · 0–10 rating · evidence required for useful review</small></div><span>{ratedCount}/8 rated</span></div>
     <div className="dew-dimensions">{currentCriteria.filter(c=>!!c?.dimension_key).map(c=>{const d=RUBRIC_EDITOR_DIMENSIONS.find(x=>x.key===c.dimension_key);return <article className="dew-dimension" key={c.dimension_key}><div className="dew-dimension-top"><div><b>{c.label??d?.label??c.dimension_key}</b><p>{c.guidance??d?.description??""}</p>{c.role_guidance&&<small className="dew-role-hint">{c.role_guidance}</small>}</div><label className="dew-rating">RATING<select disabled={!canReview||!canEditDraft||detailLoading} value={ratings[c.dimension_key]??""} onChange={e=>setRatings(p=>({...p,[c.dimension_key]:e.target.value}))}><option value="">Not rated</option>{Array.from({length:11},(_,i)=><option key={i} value={i}>{i}/10</option>)}</select></label></div><div className="dew-anchor">{ratings[c.dimension_key]!==undefined&&ratings[c.dimension_key]!==""?c.anchors?.[ratings[c.dimension_key]]??"Selected rating": "Select a rating to view its rubric anchor."}</div><label className="dew-evidence">EVIDENCE / OBSERVATION<textarea disabled={!canReview||!canEditDraft||detailLoading} value={evidence[c.dimension_key]??""} maxLength={1200} onChange={e=>setEvidence(p=>({...p,[c.dimension_key]:e.target.value}))} placeholder="What did the player do? Add a concrete match or practice observation."/></label></article>})}</div>
     {selectedIgl!=="none"&&<section className="dew-igl"><div className="dew-section-head"><div><b>IGL LEADERSHIP OVERLAY</b><small>Additional criteria; these do not change the count of 8 core dimensions.</small></div><span>{IGL_CRITERIA.filter(c=>iglRatings[c.key]!==undefined&&iglRatings[c.key]!=="").length}/3 rated</span></div>{IGL_CRITERIA.map(c=><label key={c.key} className="dew-igl-item"><span><b>{c.label}</b><small>{c.hint}</small></span><select disabled={!canReview||!canEditDraft||detailLoading} value={iglRatings[c.key]??""} onChange={e=>setIglRatings(p=>({...p,[c.key]:e.target.value}))}><option value="">Not rated</option>{Array.from({length:11},(_,i)=><option key={i} value={i}>{i}/10</option>)}</select></label>)}<div className="dew-igl-score">IGL overlay average <b>{iglScore===null?"—":iglScore.toFixed(2)+"/10"}</b></div></section>}
     <section className="dew-notes"><div className="dew-section-head"><div><b>DAILY REVIEW NOTES</b><small>Keep feedback specific and actionable.</small></div></div><div className="dew-notes-grid"><label>STRENGTHS<textarea disabled={!canReview||!canEditDraft} value={summary.strengths} onChange={e=>setSummary(p=>({...p,strengths:e.target.value}))} maxLength={1200}/></label><label>IMPROVEMENT PRIORITY<textarea disabled={!canReview||!canEditDraft} value={summary.improvement} onChange={e=>setSummary(p=>({...p,improvement:e.target.value}))} maxLength={1200}/></label><label>NEXT PRACTICE ACTION<input disabled={!canReview||!canEditDraft} value={summary.next_action} onChange={e=>setSummary(p=>({...p,next_action:e.target.value}))} maxLength={500}/></label></div></section>
     <div className="dew-score-preview"><span>Live score preview · rated dimensions only</span><b>Weighted {weightedAverage===null?"—":weightedAverage.toFixed(2)+"/10"} · Average {simpleAverage===null?"—":simpleAverage.toFixed(2)+"/10"}</b></div>
     {canReview&&<div className="dew-actions">{canEditDraft&&<><button type="button" className="secondary" disabled={!!busy||(!hasConfig&&selectedEvaluation?.status!=="draft")} onClick={()=>void save("draft")}>{busy==="draft"?"Saving…":"Save Draft"}</button><button type="button" disabled={!!busy||!hasConfig||ratedCount!==8||(selectedIgl!=="none"&&IGL_CRITERIA.some(c=>!iglRatings[c.key]))} onClick={()=>void save("completed")}>{busy==="completed"?"Saving…":"Complete Evaluation"}</button></>}{isCompleted&&<span className="dew-locked">Completed evaluation · immutable snapshot</span>}</div>}
     {isCompleted&&canReview&&<section className="dew-review"><div className="dew-section-head"><div><b>AUTHORIZED REVIEW</b><small>Owner, Coach and assigned IGL can add review records.</small></div></div><label>Review decision<select value={reviewDecision} onChange={e=>setReviewDecision(e.target.value as "reviewed"|"needs_follow_up")}><option value="reviewed">Reviewed</option><option value="needs_follow_up">Needs follow-up</option></select></label><label>Review notes<textarea value={reviewNotes} onChange={e=>setReviewNotes(e.target.value)} maxLength={1600} placeholder="Add feedback, corrections or follow-up actions."/></label><button type="button" disabled={!!busy} onClick={()=>void submitReview()}>{busy==="review"?"Saving review…":"Add Review"}</button></section>}
     {reviews.length>0&&<section className="dew-review-history"><b>REVIEW HISTORY</b>{reviews.map(r=><article key={r.id}><span>{String(r.reviewer_role).toUpperCase()} · {r.decision==="needs_follow_up"?"FOLLOW-UP":"REVIEWED"}</span><small>{new Date(r.created_at).toLocaleString()}</small><p>{r.notes||"No additional notes."}</p></article>)}</section>}
     {history.length>0&&<section className="dew-history"><b>PLAYER HISTORY</b>{history.map(h=><div key={h.id}><span>{h.evaluation_date} · {h.status}</span><small>Weighted {h.score_weighted??"—"} · Average {h.score_average??"—"} · {h.completion_percent??0}%</small></div>)}</section>}
    </>}
   </div>
  </div>}
 </section>;
}
