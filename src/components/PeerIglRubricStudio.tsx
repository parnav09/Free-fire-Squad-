import { useCallback,useEffect,useMemo,useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./PeerIglRubricStudio.css";

type Version={id:string;rubric_id:string;version_number:number;title:string;description:string;lifecycle_status:"draft"|"active"|"retired";created_at:string};
type Criterion={criterion_key:string;title:string;description:string;rating_anchors:Record<string,string>;sort_order:number};
type Props={client:SupabaseClient|null;teamId:string;membershipRole:string};
const KEYS=["call_quality","tactical_direction","accountability_review"] as const;
const LABELS:Record<string,string>={call_quality:"Call Quality",tactical_direction:"Tactical Direction",accountability_review:"Accountability & Review"};
const anchorText=(key:string,n:number)=>{
 const subject=LABELS[key].toLowerCase();
 const levels=[
  "No usable evidence; the behaviour was absent or actively disrupted the team.",
  "Very rarely demonstrated; calls or actions were usually unclear or mistimed.",
  "Inconsistent and frequently incomplete; teammates often lacked usable direction.",
  "Below the expected standard; important information or follow-through was often missing.",
  "Developing; some useful moments, but reliability and timing remain inconsistent.",
  "Meets a basic standard in routine situations; harder situations still expose gaps.",
  "Usually effective; information and decisions are clear in most situations.",
  "Strong and dependable; adapts well and helps teammates act with confidence.",
  "Very strong; consistently improves team coordination under pressure.",
  "Excellent; precise, timely and adaptable performance across difficult situations.",
  "Exceptional; consistently sets the team standard and creates clear positive impact."
 ];
 return levels[n]??"";
};
const makeDefaults=():Criterion[]=>KEYS.map((key,i)=>({
 criterion_key:key,title:LABELS[key],
 description:key==="call_quality"?"Clarity, timing, brevity and usefulness of calls; communicates information teammates can act on.":key==="tactical_direction"?"Quality of rotation, positioning, engagement and disengagement direction; adapts plans to zone, resources and opponent pressure.":"Owns decisions and outcomes, reviews calls honestly, accepts feedback and converts lessons into clear next-match adjustments.",
 rating_anchors:Object.fromEntries(Array.from({length:11},(_,n)=>[String(n),anchorText(key,n)])),sort_order:i+1
}));
const errorText=(e:unknown)=>e&&typeof e==="object"&&"message" in e?String(e.message):"IGL rubric request failed.";

export default function PeerIglRubricStudio({client,teamId,membershipRole}:Props){
 const canManage=membershipRole==="owner"||membershipRole==="coach";
 const [rubricId,setRubricId]=useState("");
 const [versions,setVersions]=useState<Version[]>([]);
 const [versionId,setVersionId]=useState("");
 const [title,setTitle]=useState("IGL Performance Criteria");
 const [description,setDescription]=useState("Versioned peer-evaluation standards for confirmed Primary and Secondary IGLs.");
 const [criteria,setCriteria]=useState<Criterion[]>(makeDefaults);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const selected=useMemo(()=>versions.find(v=>v.id===versionId)??null,[versions,versionId]);
 const load=useCallback(async()=>{
  if(!client||!teamId){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const identity=await client.from("peer_evolution_igl_rubrics").select("*").eq("team_id",teamId).maybeSingle();
   if(identity.error)throw identity.error;
   setRubricId(identity.data?.id??"");
   if(!identity.data){setVersions([]);setVersionId("");setCriteria(makeDefaults());return;}
   const q=await client.from("peer_evolution_igl_rubric_versions").select("*").eq("team_id",teamId).order("version_number",{ascending:false});
   if(q.error)throw q.error;
   const rows=(q.data??[]) as Version[];setVersions(rows);
   const active=rows.find(v=>v.lifecycle_status==="active");
   const next=active?.id??rows[0]?.id??"";
   setVersionId(next);
   if(next)await loadCriteria(next);
   else setCriteria(makeDefaults());
  }catch(e){setError(errorText(e));}finally{setLoading(false);}
 },[client,teamId]);
 const loadCriteria=useCallback(async(id:string)=>{
  if(!client){return;}
  const q=await client.from("peer_evolution_igl_criteria").select("*").eq("team_id",teamId).eq("version_id",id).order("sort_order");
  if(q.error)throw q.error;
  const rows=q.data??[];
  setCriteria(KEYS.map(key=>rows.find(row=>row.criterion_key===key)??makeDefaults().find(row=>row.criterion_key===key)!));
 },[client,teamId]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(versionId)void loadCriteria(versionId).catch(e=>setError(errorText(e)));},[versionId,loadCriteria]);
 useEffect(()=>{if(selected){setTitle(selected.title);setDescription(selected.description);}},[selected?.id]);
 const userId=async()=>{if(!client)throw new Error("Database client unavailable.");const u=await client.auth.getUser();if(u.error||!u.data.user)throw u.error??new Error("Sign in again.");return u.data.user.id;};
 const createDraft=async()=>{
  if(!client||!canManage)return;
  setBusy(true);setError("");setNotice("");
  try{
   const uid=await userId();let id=rubricId;
   if(!id){const r=await client.from("peer_evolution_igl_rubrics").insert({team_id:teamId,created_by:uid}).select("id").single();if(r.error)throw r.error;id=r.data.id;setRubricId(id);}
   const next=Math.max(0,...versions.map(v=>v.version_number))+1;
   const v=await client.from("peer_evolution_igl_rubric_versions").insert({rubric_id:id,team_id:teamId,version_number:next,title,description,lifecycle_status:"draft",created_by:uid}).select("*").single();
   if(v.error)throw v.error;
   const source=selected?.lifecycle_status==="active"?criteria:makeDefaults();
   const rows=source.map(c=>({...c,version_id:v.data.id,team_id:teamId}));
   const saved=await client.from("peer_evolution_igl_criteria").insert(rows);if(saved.error)throw saved.error;
   setVersions(old=>[v.data,...old]);setVersionId(v.data.id);setCriteria(source.map(c=>({...c,rating_anchors:{...c.rating_anchors}})));
   setNotice("A new draft version was created. Previous versions remain unchanged.");
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const saveDraft=async()=>{
  if(!client||!selected||selected.lifecycle_status!=="draft"||!canManage)return;
  if(criteria.some(c=>!c.title.trim()||!c.description.trim()||Array.from({length:11},(_,n)=>c.rating_anchors[String(n)]).some(v=>!String(v??"").trim()))){setError("Complete each criterion and all 11 rating anchors.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   for(const c of criteria){const q=await client.from("peer_evolution_igl_criteria").upsert({...c,version_id:selected.id,team_id:teamId},{onConflict:"version_id,criterion_key"});if(q.error)throw q.error;}
   const v=await client.from("peer_evolution_igl_rubric_versions").update({title:title.trim(),description:description.trim()}).eq("team_id",teamId).eq("id",selected.id).eq("lifecycle_status","draft");if(v.error)throw v.error;
   setNotice("Draft saved. Publishing locks this version; later edits require a new version.");
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const publish=async()=>{
  if(!client||!selected||selected.lifecycle_status!=="draft"||!canManage)return;
  setBusy(true);setError("");setNotice("");
  try{
   for(const c of criteria){const saved=await client.from("peer_evolution_igl_criteria").upsert({...c,version_id:selected.id,team_id:teamId},{onConflict:"version_id,criterion_key"});if(saved.error)throw saved.error;}
   const meta=await client.from("peer_evolution_igl_rubric_versions").update({title:title.trim(),description:description.trim()}).eq("team_id",teamId).eq("id",selected.id).eq("lifecycle_status","draft");if(meta.error)throw meta.error;
   const q=await client.rpc("peer_evolution_igl_publish_version",{p_team_id:teamId,p_version_id:selected.id});
   if(q.error)throw q.error;
   setNotice("IGL rubric v"+selected.version_number+" is now active. New evaluation days will snapshot this version.");
   await load();
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const updateCriterion=(key:string,patch:Partial<Criterion>)=>setCriteria(old=>old.map(c=>c.criterion_key===key?{...c,...patch}:c));
 const updateAnchor=(key:string,n:number,value:string)=>setCriteria(old=>old.map(c=>c.criterion_key===key?{...c,rating_anchors:{...c.rating_anchors,[String(n)]:value}}:c));
 return <section className="peer-igl-studio" aria-labelledby="peer-igl-studio-title">
  <header><div><span>PEER DAILY EVALUATION · SEPARATE RUBRIC</span><h3 id="peer-igl-studio-title">IGL Criteria Studio</h3><p>Three IGL-only criteria, versioned independently from the eight core dimensions and the legacy Owner/Coach/IGL workflow.</p></div><b>{canManage?"EDITOR":"READ ONLY"}</b></header>
  {error&&<p className="peer-igl-error" role="alert">{error}</p>}{notice&&<p className="peer-igl-notice" role="status">{notice}</p>}
  {loading?<p>Loading IGL rubric versions…</p>:<>
   {versions.length>0&&<label className="peer-igl-version">Version<select value={versionId} onChange={e=>setVersionId(e.target.value)}>{versions.map(v=><option key={v.id} value={v.id}>v{v.version_number} · {v.lifecycle_status.toUpperCase()}</option>)}</select></label>}
   {selected&&<><div className="peer-igl-fields"><label>Rubric title<input disabled={!canManage||selected.lifecycle_status!=="draft"} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Description<textarea disabled={!canManage||selected.lifecycle_status!=="draft"} value={description} onChange={e=>setDescription(e.target.value)}/></label></div>
    <p className="peer-igl-status">Selected version: <b>v{selected.version_number} · {selected.lifecycle_status.toUpperCase()}</b>{selected.lifecycle_status==="active"?" · Used for newly created evaluation days.":selected.lifecycle_status==="retired"?" · Historical only.":" · Editable draft."}</p>
   </>}
   {!selected&&<p className="peer-igl-empty">No IGL rubric exists yet. Create the first draft, then publish it to make it active.</p>}
   {selected&&criteria.map(c=><article className="peer-igl-criterion" key={c.criterion_key}><h4>{LABELS[c.criterion_key]}</h4><label>Criterion title<input disabled={!canManage||selected.lifecycle_status!=="draft"} value={c.title} onChange={e=>updateCriterion(c.criterion_key,{title:e.target.value})}/></label><label>Description<textarea disabled={!canManage||selected.lifecycle_status!=="draft"} value={c.description} onChange={e=>updateCriterion(c.criterion_key,{description:e.target.value})}/></label><details><summary>Rating anchors · 0–10</summary><div className="peer-igl-anchors">{Array.from({length:11},(_,n)=><label key={n}><span>{n}/10</span><textarea disabled={!canManage||selected.lifecycle_status!=="draft"} value={c.rating_anchors[String(n)]??""} onChange={e=>updateAnchor(c.criterion_key,n,e.target.value)}/></label>)}</div></details></article>)}
   <div className="peer-igl-actions">
    {canManage&&selected?.lifecycle_status==="draft"&&<><button type="button" disabled={busy} onClick={()=>void saveDraft()}>{busy?"Saving…":"Save draft"}</button><button type="button" disabled={busy} onClick={()=>void publish()}>{busy?"Publishing…":"Publish / make active"}</button></>}
    {canManage&&(!selected||selected.lifecycle_status!=="draft")&&<button type="button" disabled={busy} onClick={()=>void createDraft()}>{busy?"Creating…":"Create new version"}</button>}
   </div>
  </>}
 </section>;
}
function titleFor(v:Version,current:string){return current==="IGL Performance Criteria"?v.title:current;}
function descriptionFor(v:Version,current:string){return current==="Versioned peer-evaluation standards for confirmed Primary and Secondary IGLs."?v.description:current;}
