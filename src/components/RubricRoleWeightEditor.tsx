import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RUBRIC_EDITOR_DIMENSIONS, RUBRIC_EDITOR_ROLES, createRecommendedRubricCriteria, getRecommendedRoleWeights, validateRubricEditorCriteria, type RubricEditorRole } from "../lib/rubric-editor";
import "./RubricRoleWeightEditor.css";
import PeerIglRubricStudio from "./PeerIglRubricStudio";

type Row = Record<string, any>;
type Criterion = {dimensionKey:string;definitionVersion:number;guidance:string;anchors:Record<string,string>;roleGuidance:Record<string,string>};
const anchorKeys=Array.from({length:11},(_,i)=>String(i));
const emptyCriteria=():Criterion[]=>createRecommendedRubricCriteria();
const messageOf=(e:unknown)=>e&&typeof e==="object"&&"message"in e?String(e.message):"Configuration request failed.";

export default function RubricRoleWeightEditor({client,teamId,membershipRole}:{client:SupabaseClient|null;teamId:string;membershipRole:string}){
 const canManage=membershipRole==="owner"||membershipRole==="coach";
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [rubric,setRubric]=useState<Row|null>(null),[versions,setVersions]=useState<Row[]>([]),[versionId,setVersionId]=useState("");
 const [criteria,setCriteria]=useState<Criterion[]>(emptyCriteria);
 const [title,setTitle]=useState("Squad Performance Rubric"),[description,setDescription]=useState("Team rubric for structured player-development reviews.");
 const [role,setRole]=useState<RubricEditorRole>("primary_rusher"),[sets,setSets]=useState<Row[]>([]),[setId,setSetId]=useState(""),[weights,setWeights]=useState<Record<string,string>>({});
 const [activePanel,setActivePanel]=useState<"criteria"|"weights">("criteria");
 const selectedVersion=versions.find(v=>v.id===versionId)??null;
 const selectedSet=sets.find(s=>s.id===setId&&s.role_key===role&&s.rubric_version_id===versionId)??null;
 const applicable=useMemo(()=>RUBRIC_EDITOR_DIMENSIONS.filter(d=>d.applicableRoles.includes(role)),[role]);
 const total=applicable.reduce((sum,d)=>sum+(Number(weights[d.key])||0),0);
 const canEditRubric=canManage&&selectedVersion?.lifecycle_status==="draft";
 const canEditWeights=canManage&&selectedSet?.lifecycle_status==="draft";

 const load=useCallback(async()=>{
  if(!client||!teamId){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const identity=await client.from("rubric_editor_rubrics").select("*").eq("team_id",teamId).eq("rubric_key","team_performance").maybeSingle();
   if(identity.error)throw identity.error;
   setRubric(identity.data);
   if(!identity.data){setVersions([]);setVersionId("");setSets([]);setSetId("");setCriteria(emptyCriteria());setWeights({});return;}
   const [v,s]=await Promise.all([
    client.from("rubric_editor_versions").select("*").eq("team_id",teamId).eq("rubric_id",identity.data.id).order("version_number",{ascending:false}),
    client.from("rubric_editor_role_weight_sets").select("*").eq("team_id",teamId).order("created_at",{ascending:false})
   ]);
   if(v.error)throw v.error;if(s.error)throw s.error;
   setVersions(v.data??[]);setSets(s.data??[]);
   const nextId=(v.data??[]).some(x=>x.id===versionId)?versionId:(v.data?.[0]?.id??"");
   setVersionId(nextId);
   const nextSet=(s.data??[]).find(x=>x.id===setId&&x.role_key===role&&x.rubric_version_id===nextId)
    ??(s.data??[]).find(x=>x.role_key===role&&x.rubric_version_id===nextId);
   setSetId(nextSet?.id??"");
   if(nextSet){
    const w=await client.from("rubric_editor_role_weights").select("*").eq("team_id",teamId).eq("weight_set_id",nextSet.id);
    if(w.error)throw w.error;setWeights(Object.fromEntries((w.data??[]).map(x=>[x.dimension_key,String(x.weight_basis_points)])));
   }else setWeights({});
  }catch(e){setError(messageOf(e));}finally{setLoading(false);}
 },[client,teamId]);
 const loadCriteria=useCallback(async(id:string)=>{
  if(!client||!id){setCriteria(emptyCriteria());return;}
  const q=await client.from("rubric_editor_criteria").select("*").eq("team_id",teamId).eq("rubric_version_id",id).order("sort_order");
  if(q.error)throw q.error;
  const rows=q.data??[];
  setCriteria(emptyCriteria().map(base=>{
   const row=rows.find(x=>x.dimension_key===base.dimensionKey);
   return row?{...base,definitionVersion:row.dimension_definition_version,guidance:row.criteria_guidance,anchors:Object.fromEntries(anchorKeys.map(k=>[k,String(row.rating_anchors?.[k]??"")])),roleGuidance:row.role_guidance??{}}:base;
  }));
 },[client,teamId]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(versionId)void loadCriteria(versionId).catch(e=>setError(messageOf(e)));},[versionId,loadCriteria]);

 const userId=async()=>{if(!client)throw new Error("Database client unavailable.");const u=await client.auth.getUser();if(u.error||!u.data.user)throw u.error??new Error("Sign in again.");return u.data.user.id;};
 const createRubricDraft=async()=>{
  if(!client||!canManage)return;
  setBusy("rubric-create");setError("");setNotice("");
  const clone=selectedVersion?criteria.map(c=>({...c,anchors:{...c.anchors},roleGuidance:{...c.roleGuidance}})):emptyCriteria();
  try{
   const uid=await userId();let rubricId=rubric?.id;
   if(!rubricId){const created=await client.from("rubric_editor_rubrics").insert({team_id:teamId,rubric_key:"team_performance",created_by:uid}).select("*").single();if(created.error)throw created.error;rubricId=created.data.id;setRubric(created.data);}
   const n=Math.max(0,...versions.map(v=>Number(v.version_number)))+1;
   const q=await client.from("rubric_editor_versions").insert({rubric_id:rubricId,team_id:teamId,version_number:n,title:title.trim(),description:description.trim(),lifecycle_status:"draft",created_by:uid}).select("*").single();
   if(q.error)throw q.error;
   setVersions(old=>[q.data,...old]);setVersionId(q.data.id);setCriteria(clone);setNotice("Draft rubric v"+n+" created. Save every criterion and all 11 rating anchors.");
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const saveCriteria=async()=>{
  if(!client||!selectedVersion||!canEditRubric)return;
  const invalid=validateRubricEditorCriteria(criteria);if(invalid.length){setError(invalid.slice(0,5).join(" "));return;}
  setBusy("rubric-save");setError("");setNotice("");
  try{const uid=await userId();const rows=criteria.map((c,i)=>({rubric_version_id:versionId,team_id:teamId,dimension_key:c.dimensionKey,dimension_definition_version:c.definitionVersion,criteria_guidance:c.guidance.trim(),rating_anchors:c.anchors,role_guidance:c.roleGuidance,sort_order:i+1,created_by:uid}));
   const q=await client.from("rubric_editor_criteria").upsert(rows,{onConflict:"rubric_version_id,dimension_key"});if(q.error)throw q.error;setNotice("Draft criteria saved. Published rubric versions cannot be edited.");
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const publishRubric=async()=>{
  if(!client||!selectedVersion||!canEditRubric)return;
  const invalid=validateRubricEditorCriteria(criteria);if(invalid.length){setError(invalid.slice(0,5).join(" "));return;}
  setBusy("rubric-publish");setError("");setNotice("");
  try{await saveCriteriaForPublish();const q=await client.from("rubric_editor_versions").update({lifecycle_status:"active",effective_from:new Date().toISOString()}).eq("team_id",teamId).eq("id",versionId).eq("lifecycle_status","draft").select("*").single();if(q.error)throw q.error;setVersions(old=>old.map(v=>v.id===versionId?q.data:v));setNotice("Rubric published and locked. Future changes require a new draft.");}
  catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const saveCriteriaForPublish=async()=>{
  if(!client||!selectedVersion)throw new Error("Select a rubric version.");
  const uid=await userId();const rows=criteria.map((c,i)=>({rubric_version_id:versionId,team_id:teamId,dimension_key:c.dimensionKey,dimension_definition_version:c.definitionVersion,criteria_guidance:c.guidance.trim(),rating_anchors:c.anchors,role_guidance:c.roleGuidance,sort_order:i+1,created_by:uid}));
  const q=await client.from("rubric_editor_criteria").upsert(rows,{onConflict:"rubric_version_id,dimension_key"});if(q.error)throw q.error;
 };
 const createWeightDraft=async()=>{
  if(!client||!canManage||selectedVersion?.lifecycle_status!=="active")return;
  setBusy("weight-create");setError("");setNotice("");
  try{const uid=await userId();const n=Math.max(0,...sets.filter(s=>s.rubric_version_id===versionId&&s.role_key===role).map(s=>Number(s.version_number)))+1;
   const q=await client.from("rubric_editor_role_weight_sets").insert({team_id:teamId,rubric_version_id:versionId,role_key:role,version_number:n,lifecycle_status:"draft",created_by:uid}).select("*").single();if(q.error)throw q.error;
   setSets(old=>[q.data,...old]);setSetId(q.data.id);setWeights(getRecommendedRoleWeights(role));setNotice("Recommended role weights preloaded. Review or adjust them before saving and publishing.");
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const saveWeights=async()=>{
  if(!client||!selectedSet||!canEditWeights)return;
  if(applicable.some(d=>!String(weights[d.key]??"").trim())){setError("Enter a value for every applicable dimension. Use 0 only intentionally.");return;}
  const rows=applicable.map(d=>({weight_set_id:setId,team_id:teamId,dimension_key:d.key,dimension_definition_version:d.definitionVersion,weight_basis_points:Number(weights[d.key]),created_by:""}));
  if(rows.some(x=>!Number.isInteger(x.weight_basis_points)||x.weight_basis_points<0||x.weight_basis_points>10000)){setError("Each weight must be a whole number from 0 to 10,000 basis points.");return;}
  setBusy("weight-save");setError("");setNotice("");
  try{const uid=await userId();const q=await client.from("rubric_editor_role_weights").upsert(rows.map(x=>({...x,created_by:uid})),{onConflict:"weight_set_id,dimension_key"});if(q.error)throw q.error;setNotice("Role-weight draft saved. The total must equal 10,000 basis points before publishing.");}
  catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const publishWeights=async()=>{
  if(!client||!selectedSet||!canEditWeights)return;
  if(applicable.some(d=>!String(weights[d.key]??"").trim())||applicable.some(d=>!Number.isInteger(Number(weights[d.key]))||Number(weights[d.key])<0)||total!==10000){setError("Complete every applicable dimension with integer basis points totaling exactly 10,000.");return;}
  setBusy("weight-publish");setError("");setNotice("");
  try{const uid=await userId();const rows=applicable.map(d=>({weight_set_id:setId,team_id:teamId,dimension_key:d.key,dimension_definition_version:d.definitionVersion,weight_basis_points:Number(weights[d.key]),created_by:uid}));
   const save=await client.from("rubric_editor_role_weights").upsert(rows,{onConflict:"weight_set_id,dimension_key"});if(save.error)throw save.error;
   const q=await client.from("rubric_editor_role_weight_sets").update({lifecycle_status:"active",effective_from:new Date().toISOString()}).eq("team_id",teamId).eq("id",setId).eq("lifecycle_status","draft").select("*").single();if(q.error)throw q.error;setSets(old=>old.map(s=>s.id===setId?q.data:s));setNotice("Role-weight set published and locked. No player score or percentage is calculated here.");
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };
 const retire=async(kind:"rubric"|"weights")=>{
  if(!client||!canManage)return;
  const row=kind==="rubric"?selectedVersion:selectedSet;if(!row||row.lifecycle_status!=="active")return;
  setBusy(kind+"-retire");setError("");setNotice("");
  try{const table=kind==="rubric"?"rubric_editor_versions":"rubric_editor_role_weight_sets";const q=await client.from(table).update({lifecycle_status:"retired"}).eq("team_id",teamId).eq("id",row.id).eq("lifecycle_status","active").select("*").single();if(q.error)throw q.error;
   if(kind==="rubric")setVersions(old=>old.map(v=>v.id===row.id?q.data:v));else setSets(old=>old.map(s=>s.id===row.id?q.data:s));setNotice("Configuration retired. Historical version remains available read-only.");
  }catch(e){setError(messageOf(e));}finally{setBusy("");}
 };

 return <section className="rrwe" aria-labelledby="rrwe-title">
  <header className="rrwe-head"><div><span className="rrwe-eyebrow">TEAM CONFIGURATION · VERSIONED</span><h3 id="rrwe-title">Guided Rubric Studio</h3><p>Start with a complete recommended framework, review each standard, then publish a versioned team rulebook. Daily player reviews remain a separate workflow.</p></div><span className={"rrwe-access "+(canManage?"allowed":"")}>{canManage?"AUTHORIZED EDITOR":"READ ONLY"}</span></header>
  {error&&<p className="rrwe-error" role="alert">{error}</p>}{notice&&<p className="rrwe-notice" role="status">{notice}</p>}<div className="rrwe-guide"><div className="rrwe-guide-step"><b>01</b><span><strong>Review standards</strong><small>8 dimensions · 11 rating anchors each</small></span></div><div className="rrwe-guide-step"><b>02</b><span><strong>Publish rubric</strong><small>Locks this criteria version</small></span></div><div className="rrwe-guide-step"><b>03</b><span><strong>Set role weights</strong><small>Separate configuration per role</small></span></div></div>
  {!canManage&&<p className="rrwe-hint">Only active team owners and coaches can create, edit, publish or retire configurations. Published versions are visible to team members.</p>}
  {loading?<p className="rrwe-hint">Loading team configuration…</p>:<>
   <div className="rrwe-tabs" role="tablist" aria-label="Rubric studio steps"><button type="button" role="tab" aria-selected={activePanel==="criteria"} className={activePanel==="criteria"?"active":""} onClick={()=>setActivePanel("criteria")}>01 · Criteria & anchors</button><button type="button" role="tab" aria-selected={activePanel==="weights"} className={activePanel==="weights"?"active":""} onClick={()=>setActivePanel("weights")}>02 · Role weightage</button></div><div className="rrwe-grid">
    <section className="rrwe-panel" style={{display:activePanel==="criteria"?"grid":"none"}}><span className="rrwe-kicker">01 · RUBRIC VERSIONS</span><h4>Evaluation criteria</h4>
     {!rubric&&canManage&&<div className="rrwe-fields"><label>Rubric title<input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/></label><label>Description<textarea value={description} maxLength={2000} onChange={e=>setDescription(e.target.value)}/></label><button disabled={!!busy||!title.trim()} onClick={()=>void createRubricDraft()}>{busy==="rubric-create"?"Creating…":"Create first rubric draft"}</button></div>}
     {versions.length>0&&<><label className="rrwe-field">Rubric version<select value={versionId} onChange={e=>{setVersionId(e.target.value);setSetId("");setWeights({});}}>{versions.map(v=><option key={v.id} value={v.id}>v{v.version_number} · {v.title} · {v.lifecycle_status.toUpperCase()}</option>)}</select></label>
      {selectedVersion&&<div className="rrwe-meta"><b>{selectedVersion.title}</b><span>{selectedVersion.description}</span><small>{selectedVersion.lifecycle_status.toUpperCase()} · {new Date(selectedVersion.created_at).toLocaleString()}</small></div>}
      {selectedVersion?.lifecycle_status!=="draft"&&canManage&&<button className="rrwe-secondary" disabled={!!busy} onClick={()=>void createRubricDraft()}>Create next version</button>}
      {selectedVersion?.lifecycle_status==="draft"&&<><div className="rrwe-template-note"><b>Recommended framework is preloaded.</b><span>Review the guidance and rating anchors below. You can edit any text before saving; nothing is published until you choose Publish rubric.</span><button type="button" className="rrwe-secondary" disabled={!!busy} onClick={()=>setCriteria(createRecommendedRubricCriteria())}>Restore recommended framework</button></div><div className="rrwe-criteria">{criteria.map(c=>{const d=RUBRIC_EDITOR_DIMENSIONS.find(x=>x.key===c.dimensionKey)!;return <article className="rrwe-criterion" key={c.dimensionKey}><div><b>{d.label}</b><p>{d.description}</p></div><label>Criteria guidance<textarea disabled={!canEditRubric} value={c.guidance} maxLength={2000} onChange={e=>setCriteria(old=>old.map(x=>x.dimensionKey===c.dimensionKey?{...x,guidance:e.target.value}:x))}/></label><details><summary>Rating anchors · 0–10 (11 required)</summary><div className="rrwe-anchors">{anchorKeys.map(k=><label key={k}>{k}<input disabled={!canEditRubric} value={c.anchors[k]??""} maxLength={500} placeholder={"Describe rating "+k} onChange={e=>setCriteria(old=>old.map(x=>x.dimensionKey===c.dimensionKey?{...x,anchors:{...x.anchors,[k]:e.target.value}}:x))}/></label>)}</div></details><details><summary>Optional role-specific guidance</summary><div className="rrwe-role-guidance">{RUBRIC_EDITOR_ROLES.filter(r=>d.applicableRoles.includes(r.key)).map(r=><label key={r.key}>{r.label}<textarea disabled={!canEditRubric} value={c.roleGuidance[r.key]??""} maxLength={1000} onChange={e=>setCriteria(old=>old.map(x=>x.dimensionKey===c.dimensionKey?{...x,roleGuidance:{...x.roleGuidance,[r.key]:e.target.value}}:x))}/></label>)}</div></details></article>})}</div></>}
      {canEditRubric&&<div className="rrwe-actions"><button className="rrwe-secondary" disabled={!!busy} onClick={()=>void saveCriteria()}>{busy==="rubric-save"?"Saving…":"Save rubric draft"}</button><button disabled={!!busy} onClick={()=>void publishRubric()}>{busy==="rubric-publish"?"Publishing…":"Publish rubric"}</button></div>}
      {selectedVersion?.lifecycle_status==="active"&&canManage&&<button className="rrwe-danger" disabled={!!busy} onClick={()=>void retire("rubric")}>Retire rubric version</button>}
     </>}
     {!versions.length&&rubric&&canManage&&<button disabled={!!busy} onClick={()=>void createRubricDraft()}>Create first rubric draft</button>}
    </section>
    <section className="rrwe-panel" style={{display:activePanel==="weights"?"grid":"none"}}><span className="rrwe-kicker">02 · ROLE WEIGHTAGE</span><h4>Role-specific configuration</h4>
     <label className="rrwe-field">Canonical player role<select value={role} onChange={e=>{setRole(e.target.value as RubricEditorRole);setSetId("");setWeights({});}}>{RUBRIC_EDITOR_ROLES.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
     {selectedVersion&&<label className="rrwe-field">Rubric version<select value={versionId} onChange={e=>{setVersionId(e.target.value);setSetId("");setWeights({});}}>{versions.map(v=><option key={v.id} value={v.id}>v{v.version_number} · {v.lifecycle_status}</option>)}</select></label>}
     {sets.some(s=>s.role_key===role&&s.rubric_version_id===versionId)&&<label className="rrwe-field">Weight-set version<select value={setId} onChange={async e=>{const id=e.target.value;setSetId(id);const q=await client!.from("rubric_editor_role_weights").select("*").eq("team_id",teamId).eq("weight_set_id",id);if(q.error)setError(messageOf(q.error));else setWeights(Object.fromEntries((q.data??[]).map(x=>[x.dimension_key,String(x.weight_basis_points)])));}}>{sets.filter(s=>s.role_key===role&&s.rubric_version_id===versionId).map(s=><option key={s.id} value={s.id}>v{s.version_number} · {s.lifecycle_status.toUpperCase()}</option>)}</select></label>}
     {selectedVersion?.lifecycle_status==="active"&&!selectedSet&&canManage&&<button disabled={!!busy} onClick={()=>void createWeightDraft()}>Create role-weight draft</button>}
     {selectedSet&&<><p className="rrwe-hint">{selectedSet.lifecycle_status.toUpperCase()} · Integer basis points · linked to rubric v{selectedVersion?.version_number}. New drafts start with a role-specific recommended preset; review it before publishing.</p><div className="rrwe-weight-list">{applicable.map(d=><label key={d.key}>{d.label}<span><input type="number" min="0" max="10000" step="1" disabled={!canEditWeights} value={weights[d.key]??""} placeholder="Basis points" onChange={e=>setWeights(old=>({...old,[d.key]:e.target.value}))}/><small>bp</small></span></label>)}<div className={"rrwe-total "+(total===10000?"valid":"")}><span>Total basis points</span><b>{total.toLocaleString()} / 10,000</b></div></div></>}
     {canEditWeights&&<div className="rrwe-actions"><button className="rrwe-secondary" disabled={!!busy} onClick={()=>void saveWeights()}>{busy==="weight-save"?"Saving…":"Save weight draft"}</button><button disabled={!!busy||total!==10000} onClick={()=>void publishWeights()}>{busy==="weight-publish"?"Publishing…":"Publish weight set"}</button></div>}
     {selectedSet?.lifecycle_status==="active"&&canManage&&<button className="rrwe-danger" disabled={!!busy} onClick={()=>void retire("weights")}>Retire role-weight set</button>}
     {selectedVersion?.lifecycle_status!=="active"&&<p className="rrwe-hint">Publish an active rubric version before creating its role-weight sets.</p>}
    </section>
   </div>
   <button className="rrwe-refresh" disabled={!!busy} onClick={()=>void load()}>Refresh configuration</button>
  </>}
  <PeerIglRubricStudio client={client} teamId={teamId} membershipRole={membershipRole}/>
 </section>;
}
