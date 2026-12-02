import { useCallback,useEffect,useMemo,useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./PeerMyEvolutionDashboard.css";

type Recommendation={dimension_key:string;rating_anchor:number;what_to_improve:string;why_it_matters:string;next_match_action:string;practice_drill:string;role_guidance?:string|null;igl_assignment?:string;previous_focus?:boolean};
type Criterion={dimension_key:string;criteria_guidance?:string;role_guidance?:Record<string,string>;rating_anchors?:Record<string,string>};
type Report={
 evaluation_date:string;overall_score:number;dimension_averages:Record<string,number>;
 role_snapshot:Record<string,unknown>;rubric_snapshot:Record<string,unknown>;
 feedback_summary:{themes?:Array<{theme:string}>};recommendations:Recommendation[];
};
type Trends={
 status:"available"|"insufficient_history";window_days:number;
 reports:Array<{date:string;overall_score:number;dimension_averages:Record<string,number>}>;
 insights?:{strongest_dimension?:string;most_improved_dimension?:string;repeated_weakness?:string;stable_area?:string;current_focus?:string;sustained_change?:string;overall_change?:number};
 goal?:{current_focus?:string;improvement_target?:number;progress?:number};
};
type Props={client:SupabaseClient|null;teamId:string;userId:string};
const DIMENSIONS=["communication","coordination_trade_support","decision_making","positioning","map_awareness_rotation","role_execution","adaptability_response","team_discipline_review"] as const;
const LABELS:Record<string,string>={communication:"Communication",coordination_trade_support:"Coordination & Trade Support",decision_making:"Decision Making",positioning:"Positioning",map_awareness_rotation:"Map Awareness & Rotation",role_execution:"Role Execution",adaptability_response:"Adaptability & Response",team_discipline_review:"Team Discipline & Review"};
const label=(key?:string)=>key?LABELS[key]??key:"—";
const messageOf=(error:unknown)=>error&&typeof error==="object"&&"message" in error?String((error as {message:unknown}).message):"My Evolution could not be loaded.";
const rubricId=(r:Report)=>String(r.rubric_snapshot?.rubric_version_id??"");
const roleKey=(r:Report)=>String(r.role_snapshot?.base_role_key??"");
const iglKey=(r:Report)=>String(r.role_snapshot?.igl_assignment??"none");
const dimensionValue=(report:Report|undefined|null,key:string):number|null=>{const value=report?.dimension_averages?.[key];return typeof value==="number"&&Number.isFinite(value)?value:null;};
const signedValue=(value:number|null|undefined)=>typeof value==="number"&&Number.isFinite(value)?`${value>0?"+":""}${value.toFixed(2)}`:"—";

export default function PeerMyEvolutionDashboard({client,teamId,userId}:Props){
 const [history,setHistory]=useState<Report[]>([]);
 const [today,setToday]=useState<Report|null>(null);
 const [trends,setTrends]=useState<Trends|null>(null);
 const [windowDays,setWindowDays]=useState<7|30>(7);
 const [selectedDate,setSelectedDate]=useState("");
 const [showDetail,setShowDetail]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 const load=useCallback(async()=>{
  if(!client||!teamId){setHistory([]);setToday(null);setTrends(null);setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const [reportResult,trendResult]=await Promise.all([
    client.rpc("peer_evolution_get_my_evolution",{p_team_id:teamId}),
    client.rpc("peer_evolution_get_my_trends",{p_team_id:teamId,p_window_days:windowDays})
   ]);
   if(reportResult.error)throw reportResult.error;
   if(trendResult.error)throw trendResult.error;
   const data=reportResult.data as {today:Report|null;history:Report[]}|null;
   const rows=Array.isArray(data?.history)?data!.history:[];
   setToday(data?.today??null);setHistory(rows);setTrends(trendResult.data as Trends);
   setSelectedDate(current=>rows.some(row=>row.evaluation_date===current)?current:(data?.today?.evaluation_date??rows[0]?.evaluation_date??""));
  }catch(e){setError(messageOf(e));}
  finally{setLoading(false);}
 },[client,teamId,userId,windowDays]);
 useEffect(()=>{void load();},[load]);

 const selected=useMemo(()=>history.find(row=>row.evaluation_date===selectedDate)??(today?.evaluation_date===selectedDate?today:null),[history,selectedDate,today]);
 const previous=useMemo(()=>selected?history.find(row=>
  row.evaluation_date<selected.evaluation_date&&rubricId(row)===rubricId(selected)&&roleKey(row)===roleKey(selected)&&iglKey(row)===iglKey(selected)
 ):undefined,[history,selected]);
 const criteria=Array.isArray(selected?.rubric_snapshot?.criteria)?selected!.rubric_snapshot.criteria as Criterion[]:[];
 const criteriaByKey=Object.fromEntries(criteria.map(item=>[item.dimension_key,item]));
 const themes=selected?.feedback_summary?.themes??[];
 const recommendations=selected?.recommendations??[];
 const trendFirst=trends?.reports?.[0];
 const trendLast=trends?.reports?.[trends.reports.length-1];
 const trendPlot=useMemo(()=>{const rows=trends?.reports??[];if(rows.length<2)return [];const values=rows.map(row=>row.overall_score).filter(value=>Number.isFinite(value));if(values.length<2)return [];const low=Math.min(...values),range=Math.max(Math.max(...values)-low,1);return rows.map((row,index)=>({x:24+(index/(rows.length-1))*592,y:132-((row.overall_score-low)/range)*108}));},[trends]);
 const currentRecommendations=today?.recommendations??[];
 const goalRecommendation=trends?.goal?.current_focus?currentRecommendations.find(item=>item.dimension_key===trends.goal?.current_focus):undefined;
 const openReport=(date:string)=>{setSelectedDate(date);setShowDetail(true);};

 if(!client||!teamId)return <section className="peer-my-evolution"><p>Select a team to open My Evolution.</p></section>;

 if(showDetail&&selected)return <section className="peer-my-evolution peer-my-evolution-detail-page">
  <header className="peer-my-evolution-header">
   <div><button className="peer-my-evolution-back" type="button" onClick={()=>setShowDetail(false)}>← Back to My Evolution</button><span>HISTORICAL PERFORMANCE</span><h2>{selected.evaluation_date}</h2><p>Your saved report, rubric and role context from this evaluation day.</p></div>
   <strong className="peer-my-evolution-detail-score">{selected.overall_score.toFixed(2)}/80</strong>
  </header>
  <section className="peer-my-evolution-card">
   <div className="peer-my-evolution-card-head"><div><b>PERFORMANCE DIMENSIONS</b><small>Each value is based on your eligible report</small></div></div>
   <div className="peer-my-evolution-dimensions">{DIMENSIONS.map(key=>{const value=dimensionValue(selected,key);const previousValue=previous?dimensionValue(previous,key):null;const criterion=criteriaByKey[key];const delta=value!==null&&previousValue!==null?value-previousValue:null;return <div key={key}><span>{label(key)}</span><strong>{value===null?"—":`${value.toFixed(2)}/10`}</strong>{value===null?<small>Insufficient data for this dimension.</small>:<i><span style={{width:`${Math.max(0,Math.min(100,value*10))}%`}}/></i>}<small>{criterion?.criteria_guidance??"Rubric guidance from this report is not available."}</small></div>;})}</div>
   {previous&&<div className="peer-my-evolution-comparison"><b>PREVIOUS COMPARABLE REPORT · {previous.evaluation_date}</b><strong>{selected.overall_score-previous.overall_score>0?"+":""}{(selected.overall_score-previous.overall_score).toFixed(2)} overall points</strong><div>{DIMENSIONS.map(key=>{const currentValue=dimensionValue(selected,key);const previousValue=dimensionValue(previous,key);const delta=currentValue!==null&&previousValue!==null?currentValue-previousValue:null;return <span key={key}>{label(key)} <b>{signedValue(delta)}</b></span>;})}</div></div>}
  </section>
  <section className="peer-my-evolution-card">
   <div className="peer-my-evolution-card-head"><div><b>ROLE & RUBRIC SNAPSHOT</b><small>Configuration preserved for this report</small></div></div>
   <div className="peer-my-evolution-snapshot"><div><small>CONFIRMED ROLE</small><b>{String(selected.role_snapshot?.assigned_role??selected.role_snapshot?.base_role_key??"Not recorded")}</b></div><div><small>IGL ASSIGNMENT</small><b>{String(selected.role_snapshot?.igl_assignment??"none")}</b></div><div><small>RUBRIC VERSION</small><b>{String(selected.rubric_snapshot?.title??"Rubric snapshot")} · v{String(selected.rubric_snapshot?.version_number??"—")}</b></div></div>
  </section>
  <section className="peer-my-evolution-card">
   <div className="peer-my-evolution-themes"><b>SHARED TEAM FEEDBACK</b>{themes.length?themes.map(theme=><span key={theme.theme}>{theme.theme}</span>):<small>No shared feedback theme is available for this report.</small>}</div>
   <div className="peer-my-evolution-coaching"><div className="peer-my-evolution-card-head"><div><b>AUTOMATIC COACHING</b><small>Saved recommendations for this date</small></div></div>
    {recommendations.map(item=><article key={item.dimension_key}><div><b>{label(item.dimension_key)}</b><span>{item.rating_anchor}/10</span></div>{item.previous_focus&&<small>CONTINUED FOCUS FROM PREVIOUS COMPATIBLE REPORT</small>}<p>{item.what_to_improve}</p>{item.role_guidance&&<p><strong>Role guidance:</strong> {item.role_guidance}</p>}<small>{item.why_it_matters}</small><p><strong>Next match:</strong> {item.next_match_action}</p><p><strong>Practice drill:</strong> {item.practice_drill}</p></article>)}
   </div>
  </section>
 </section>;

 return <section className="peer-my-evolution">
  <header className="peer-my-evolution-header"><div><span>PERSONAL DEVELOPMENT</span><h2>My Evolution</h2><p>Your private performance history, coaching and development trends.</p></div><button type="button" onClick={()=>void load()} disabled={loading}>Refresh</button></header>
  {error&&<div className="peer-my-evolution-error" role="alert">{error}</div>}
  {loading?<p className="peer-my-evolution-empty">Loading your reports…</p>:<>
   {today?<section className="peer-my-evolution-today">
    <div><small>TODAY'S REPORT · {today.evaluation_date}</small><h3>{today.overall_score.toFixed(2)} <i>/80</i></h3><p>Current eligible performance report</p></div>
    <button type="button" onClick={()=>openReport(today.evaluation_date)}>View today's report →</button>
   </section>:<div className="peer-my-evolution-empty"><b>Today's report is not ready yet</b><p>Your report will appear here when enough eligible teammate feedback has been received. Individual ratings and evaluator identities are never shown.</p></div>}
   {today&&<section className="peer-my-evolution-card"><div className="peer-my-evolution-card-head"><div><b>TODAY'S PERFORMANCE</b><small>Your current dimension results</small></div></div><div className="peer-my-evolution-dimensions">{DIMENSIONS.map(key=>{const value=dimensionValue(today,key);return <div key={key}><span>{label(key)}</span><strong>{value===null?"—":`${value.toFixed(2)}/10`}</strong>{value===null?<small>Insufficient data</small>:<i><span style={{width:`${Math.max(0,Math.min(100,value*10))}%`}}/></i>}</div>;})}</div></section>}
   <div className="peer-my-evolution-grid">
    <section className="peer-my-evolution-card peer-my-evolution-trends">
     <div className="peer-my-evolution-card-head"><div><b>PERFORMANCE TRENDS</b><small>Comparable reports · missing days remain gaps</small></div><div className="peer-my-evolution-toggle"><button className={windowDays===7?"active":""} onClick={()=>setWindowDays(7)} type="button">7D</button><button className={windowDays===30?"active":""} onClick={()=>setWindowDays(30)} type="button">30D</button></div></div>
     {!trends||trends.status==="insufficient_history"?<p className="peer-my-evolution-muted">Insufficient History</p>:<>
      <div className="peer-my-evolution-change"><small>OVERALL CHANGE</small><strong>{signedValue(trends.insights?.overall_change)} pts</strong></div>
      <div className="peer-my-evolution-insights"><div><small>STRONGEST</small><b>{label(trends.insights?.strongest_dimension)}</b></div><div><small>MOST IMPROVED</small><b>{label(trends.insights?.most_improved_dimension)}</b></div><div><small>REPEATED WEAKNESS</small><b>{label(trends.insights?.repeated_weakness)}</b></div><div><small>STABLE AREA</small><b>{label(trends.insights?.stable_area)}</b></div><div><small>TREND SIGNAL</small><b>{trends.insights?.sustained_change==="sustained_improvement"?"Sustained improvement":trends.insights?.sustained_change==="sustained_decline"?"Sustained decline":trends.insights?.sustained_change==="mixed_or_fluctuating"?"Mixed / fluctuating":"Insufficient history"}</b></div></div>
      <div className="peer-my-evolution-chart"><svg viewBox="0 0 640 156" role="img" aria-label={`Overall performance trend over ${windowDays} days`} preserveAspectRatio="none"><line x1="24" y1="24" x2="616" y2="24" className="peer-trend-gridline"/><line x1="24" y1="78" x2="616" y2="78" className="peer-trend-gridline"/><line x1="24" y1="132" x2="616" y2="132" className="peer-trend-gridline"/><polyline points={trendPlot.map(point=>`${point.x},${point.y}`).join(" ")} className="peer-trend-line"/>{trendPlot.map((point,index)=><circle key={index} cx={point.x} cy={point.y} r="4.5" className="peer-trend-point"/>)}</svg><div className="peer-my-evolution-chart-scale"><span>{trendFirst?.date??"—"}</span><span>{trendLast?.date??"—"}</span></div></div>
      {trendFirst&&trendLast&&<div className="peer-my-evolution-dimension-trends"><b>DIMENSION TRENDS</b>{DIMENSIONS.map(key=>{const lastValue=dimensionValue({dimension_averages:trendLast.dimension_averages} as Report,key);const firstValue=dimensionValue({dimension_averages:trendFirst.dimension_averages} as Report,key);const delta=lastValue!==null&&firstValue!==null?lastValue-firstValue:null;return <div key={key}><span>{label(key)}</span><strong>{signedValue(delta)}</strong></div>;})}</div>}
     </>}
    </section>
    <section className="peer-my-evolution-card peer-my-evolution-goal"><div className="peer-my-evolution-card-head"><div><b>CURRENT DEVELOPMENT GOAL</b><small>Read-only · derived from eligible reports</small></div></div>
     {trends?.goal?<><small>FOCUS DIMENSION</small><h3>{label(trends.goal.current_focus)}</h3><p>Next improvement target: <b>{trends.goal.improvement_target==null?"—":`${trends.goal.improvement_target.toFixed(1)}/10`}</b></p><p>Change across this window: <b>{signedValue(trends.goal.progress)}</b></p>{goalRecommendation&&<p>Suggested drill: <b>{goalRecommendation.practice_drill}</b></p>}</>:<p className="peer-my-evolution-muted">A development goal appears when compatible trend history is available.</p>}
    </section>
   </div>
   <section className="peer-my-evolution-card"><div className="peer-my-evolution-card-head"><div><b>DAILY PERFORMANCE HISTORY</b><small>Open a date to view its saved report</small></div></div>
    {!history.length?<p className="peer-my-evolution-muted">No previous eligible reports yet.</p>:<div className="peer-my-evolution-history">{history.map(report=><button type="button" key={report.evaluation_date} onClick={()=>openReport(report.evaluation_date)}><span>{report.evaluation_date}</span><b>{report.overall_score.toFixed(2)}/80</b><small>View report →</small></button>)}</div>}
   </section>
   {currentRecommendations.length>0&&<section className="peer-my-evolution-card"><div className="peer-my-evolution-card-head"><div><b>COACHING OVERVIEW</b><small>Current focus recommendations</small></div></div><div className="peer-my-evolution-coaching-overview">{currentRecommendations.slice(0,2).map(item=><article key={item.dimension_key}><b>{label(item.dimension_key)}</b><p>{item.what_to_improve}</p><small>{item.next_match_action}</small></article>)}</div></section>}
  </>}
 </section>;
}
