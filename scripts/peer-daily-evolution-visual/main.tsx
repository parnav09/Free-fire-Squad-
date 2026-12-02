import React from "react";
import ReactDOM from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles.css";
import "../../src/styles/foundation.css";
import PeerDailyEvaluationWorkspace from "../../src/components/PeerDailyEvaluationWorkspace";
import PeerMyEvolutionDashboard from "../../src/components/PeerMyEvolutionDashboard";
import PeerIglRubricStudio from "../../src/components/PeerIglRubricStudio";
import PeerDailyEvaluationOperations from "../../src/components/PeerDailyEvaluationOperations";

const teamId="10000000-0000-4000-8000-000000000001";
const userId="20000000-0000-4000-8000-000000000001";
const rosterSize=Math.max(4,Math.min(10,Number(new URLSearchParams(window.location.search).get("roster")??5)));
const keys=["communication","coordination_trade_support","decision_making","positioning","map_awareness_rotation","role_execution","adaptability_response","team_discipline_review"];
const labels=["Communication","Coordination & Trade Support","Decision Making","Positioning","Map Awareness & Rotation","Role Execution","Adaptability & Response","Team Discipline & Review"];
const criteria=keys.map((key,index)=>({dimension_key:key,dimension_definition_version:1,criteria_guidance:"Evaluate today's observable teamwork behaviour and apply the saved Rubric anchor.",rating_anchors:Object.fromEntries(Array.from({length:11},(_,n)=>[String(n),`Anchor ${n}: observed performance description.`])),role_guidance:{primary_rusher:"Entry timing and trade discipline."},sort_order:index+1}));
let assignments:any[]=Array.from({length:rosterSize-1},(_,index)=>{const n=index+1;return {assignment_id:`assignment-${n}`,target_member_id:`member-${n+1}`,target_display_name:["Ravi","Aman","Neel","Kabir","Dev","Arjun","Karan","Rohit","Sahil"][index]??`Teammate ${n+1}`,target_player_number:n+1,status:"not_started",ratings:{},evidence:{},teammate_feedback:"",submitted_at:null,rubric_snapshot:{rubric_version_id:"rubric-v1",version_number:1,title:"Squad Core Rubric",criteria}};});
let reminderSettings:any={timezone:"Asia/Kolkata",can_edit:new URLSearchParams(window.location.search).get("role")!=="member",slots:[{key:"slot_1",time:"12:00",enabled:true},{key:"slot_2",time:"15:00",enabled:true},{key:"slot_3",time:"21:00",enabled:true}]};
const activity:any={evaluation_date:"2026-12-02",total_evaluators:rosterSize-1,completed_evaluators:0,in_progress_evaluators:0,not_started_evaluators:0,not_completed_evaluators:rosterSize-1,total_required_ratings:(rosterSize-1)*3,completed_ratings:1,pending_ratings:(rosterSize-1)*3-1,status:"Not Completed Today"};
const recommendations=keys.map((key,index)=>({dimension_key:key,rating_anchor:7,what_to_improve:"Use earlier information and clearer teammate coordination.",why_it_matters:"This helps the squad make a consistent decision.",next_match_action:"Call the plan before the first engagement.",practice_drill:"Run a short communication and trade-support drill.",role_guidance:"Keep role-specific responsibilities clear.",igl_assignment:"primary",previous_focus:index===2}));
const today:any={evaluation_date:"2026-12-02",overall_score:57.25,dimension_averages:Object.fromEntries(keys.map((k,i)=>[k,6.5+(i%3)*.5])),role_snapshot:{base_role_key:"primary_rusher",assigned_role:"Primary Rusher",igl_assignment:"primary"},rubric_snapshot:{rubric_version_id:"rubric-v1",title:"Squad Core Rubric",version_number:1,criteria},feedback_summary:{themes:[{theme:"Communication clarity"},{theme:"Rotation timing"}]},recommendations};
const history=[today,{...today,evaluation_date:"2026-12-01",overall_score:55.5},{...today,evaluation_date:"2026-11-30",overall_score:54.25}];
const trends:any={status:"available",window_days:7,reports:history.slice().reverse().map(r=>({date:r.evaluation_date,overall_score:r.overall_score,dimension_averages:r.dimension_averages})),insights:{strongest_dimension:"role_execution",most_improved_dimension:"communication",repeated_weakness:"positioning",stable_area:"team_discipline_review",current_focus:"positioning",sustained_change:"sustained_improvement",overall_change:3},goal:{current_focus:"positioning",improvement_target:8,progress:1}};
const calls:any[]=[];
const client:any={rpc:async(name:string,args:any={})=>{
 calls.push({name,args});
 if(name==="peer_evolution_get_my_assignments")return {data:assignments.map(row=>({...row})),error:null};
 if(name==="peer_evolution_save_submission"){
  const row=assignments.find(item=>item.assignment_id===args.p_assignment_id);
  if(row){row.status=args.p_status;row.ratings=args.p_ratings;row.evidence=args.p_evidence;row.teammate_feedback=args.p_teammate_feedback;row.submitted_at=args.p_status==="submitted"?new Date().toISOString():null;}
  return {data:{ok:true},error:null};
 }
 if(name==="peer_evolution_get_reminder_settings")return {data:reminderSettings,error:null};
 if(name==="peer_evolution_update_reminder_settings"){reminderSettings={...reminderSettings,slots:args.p_slots??reminderSettings.slots};return {data:reminderSettings,error:null};}
 if(name==="peer_evolution_get_activity")return {data:activity,error:null};
 if(name==="peer_evolution_get_my_notifications")return {data:[{id:"notification-1",title:"Daily Evaluation reminder",message:"You still have teammate ratings to complete today.",action_key:"rate_teammates",created_at:new Date().toISOString(),read_at:null}],error:null};
 if(name==="peer_evolution_mark_notification_read")return {data:true,error:null};
 if(name==="peer_evolution_get_my_evolution")return {data:{today,history},error:null};
 if(name==="peer_evolution_get_my_trends")return {data:{...trends,window_days:args.p_window_days},error:null};
 return {data:null,error:null};
}};
(window as any).__peerCalls=calls;
(window as any).__peerRemoveDimension=(key:string)=>{delete today.dimension_averages[key];for(const report of history)delete report.dimension_averages[key];for(const report of trends.reports)delete report.dimension_averages[key];};
document.body.style.cssText="margin:0;background:#05060b;color:#e7edf0;font-family:Inter,system-ui,sans-serif";
const root=ReactDOM.createRoot(document.getElementById("root")!);
const showIglStudio=new URLSearchParams(window.location.search).get("igl")==="1";
const showOperations=new URLSearchParams(window.location.search).get("ops")==="1";
if(showOperations){
 root.render(<React.StrictMode><main style={{display:"grid",gap:20,padding:16,minWidth:0}}><PeerDailyEvaluationOperations client={client} teamId={teamId}/></main></React.StrictMode>);
}else if(showIglStudio){
 const iglVersion={id:"igl-version-1",rubric_id:"igl-rubric-1",version_number:1,title:"IGL Performance Criteria",description:"Versioned peer-evaluation standards for confirmed Primary and Secondary IGLs.",lifecycle_status:"active",created_at:"2026-12-02T00:00:00.000Z"};
 const iglCriteria=["call_quality","tactical_direction","accountability_review"].map((key,index)=>({criterion_key:key,title:["Call Quality","Tactical Direction","Accountability & Review"][index],description:["Clarity, timing, brevity and usefulness of calls; communicates information teammates can act on.","Quality of rotation, positioning, engagement and disengagement direction; adapts plans to zone, resources and opponent pressure.","Owns decisions and outcomes, reviews calls honestly, accepts feedback and converts lessons into clear next-match adjustments."][index],rating_anchors:Object.fromEntries(Array.from({length:11},(_,n)=>[String(n),`Anchor ${n}: ${["No usable evidence; the behaviour was absent or actively disrupted the team.","Very rarely demonstrated; calls or actions were usually unclear or mistimed.","Inconsistent and frequently incomplete; teammates often lacked usable direction.","Below the expected standard; important information or follow-through was often missing.","Developing; some useful moments, but reliability and timing remain inconsistent.","Meets a basic standard in routine situations; harder situations still expose gaps.","Usually effective; information and decisions are clear in most situations.","Strong and dependable; adapts well and helps teammates act with confidence.","Very strong; consistently improves team coordination under pressure.","Excellent; precise, timely and adaptable performance across difficult situations.","Exceptional; consistently sets the team standard and creates clear positive impact."][n]}.`])),sort_order:index+1}));
 const iglClient:any={auth:{getUser:async()=>({data:{user:{id:userId}},error:null})},from:(table:string)=>{
  const q:any={select:()=>q,eq:()=>q,order:async()=>({data:table==="peer_evolution_igl_rubric_versions"?[iglVersion]:table==="peer_evolution_igl_criteria"?iglCriteria:null,error:null}),maybeSingle:async()=>({data:table==="peer_evolution_igl_rubrics"?{id:"igl-rubric-1"}:null,error:null})};
  return q;
 }};
 root.render(<React.StrictMode><main style={{display:"grid",gap:20,padding:16,minWidth:0}}><PeerIglRubricStudio client={iglClient} teamId={teamId} membershipRole="owner"/></main></React.StrictMode>);
}else{
 root.render(<React.StrictMode><main style={{display:"grid",gap:20,padding:16,minWidth:0}}><PeerDailyEvaluationWorkspace client={client} teamId={teamId} userId={userId}/><PeerMyEvolutionDashboard client={client} teamId={teamId} userId={userId}/></main></React.StrictMode>);
}
