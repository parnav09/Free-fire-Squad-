import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./PeerMyEvolutionDashboard.css";

type Recommendation = {
  dimension_key:string;
  rating_anchor:number;
  what_to_improve:string;
  why_it_matters:string;
  next_match_action:string;
  practice_drill:string;
};
type Report = {
  evaluation_date:string;
  overall_score:number;
  dimension_averages:Record<string,number>;
  role_snapshot:Record<string,unknown>;
  rubric_snapshot:Record<string,unknown>;
  feedback_summary:{themes?:Array<{theme:string}>};
  recommendations:Recommendation[];
};
type Trends = {
  status:"available"|"insufficient_history";
  window_days:number;
  reports:Array<{date:string;overall_score:number;dimension_averages:Record<string,number>}>;
  insights?:{
    strongest_dimension?:string;
    most_improved_dimension?:string;
    repeated_weakness?:string;
    stable_area?:string;
    current_focus?:string;
    overall_change?:number;
  };
  goal?:{current_focus?:string;improvement_target?:number;progress?:number};
};
type Props={client:SupabaseClient|null;teamId:string;userId:string};

const LABELS:Record<string,string>={
  communication:"Communication",
  coordination_trade_support:"Coordination & Trade Support",
  decision_making:"Decision Making",
  positioning:"Positioning",
  map_awareness_rotation:"Map Awareness & Rotation",
  role_execution:"Role Execution",
  adaptability_response:"Adaptability & Response",
  team_discipline_review:"Team Discipline & Review"
};
const label=(key?:string)=>key?LABELS[key]??key:"—";
const messageOf=(error:unknown)=>error&&typeof error==="object"&&"message" in error?String((error as {message:unknown}).message):"My Evolution could not be loaded.";

export default function PeerMyEvolutionDashboard({client,teamId,userId}:Props){
  const [history,setHistory]=useState<Report[]>([]);
  const [today,setToday]=useState<Report|null>(null);
  const [trends,setTrends]=useState<Trends|null>(null);
  const [windowDays,setWindowDays]=useState<7|30>(7);
  const [selectedDate,setSelectedDate]=useState("");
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
      setToday(data?.today??null);
      setHistory(rows);
      setTrends(trendResult.data as Trends);
      setSelectedDate(current=>rows.some(row=>row.evaluation_date===current)?current:(data?.today?.evaluation_date??rows[0]?.evaluation_date??""));
    }catch(e){setError(messageOf(e));}
    finally{setLoading(false);}
  },[client,teamId,userId,windowDays]);

  useEffect(()=>{void load();},[load]);

  const selected=useMemo(()=>history.find(row=>row.evaluation_date===selectedDate)??today,[history,selectedDate,today]);
  const dimensions=selected?.dimension_averages??{};
  const recommendations=Array.isArray(selected?.recommendations)?selected!.recommendations:[];
  const themes=selected?.feedback_summary?.themes??[];

  if(!client||!teamId)return <section className="peer-my-evolution"><p>Select a team to open My Evolution.</p></section>;

  return <section className="peer-my-evolution">
    <header className="peer-my-evolution-header">
      <div><span>PERSONAL DEVELOPMENT</span><h2>My Evolution</h2><p>Your anonymous peer report, coaching actions and compatible performance history.</p></div>
      <button type="button" onClick={()=>void load()} disabled={loading}>Refresh</button>
    </header>
    {error&&<div className="peer-my-evolution-error" role="alert">{error}</div>}
    {loading?<p className="peer-my-evolution-empty">Loading your eligible reports…</p>:history.length===0?
      <div className="peer-my-evolution-empty"><b>No eligible report yet</b><p>Your report appears when at least three teammates have submitted valid ratings for you. Individual ratings and evaluator identities are never shown.</p></div>:
      <>
        {today&&<section className="peer-my-evolution-today">
          <div><small>TODAY'S ELIGIBLE REPORT · {today.evaluation_date}</small><h3>{today.overall_score.toFixed(2)} <i>/80</i></h3><p>Eight dimension averages · anonymous peer report</p></div>
          <span>REPORT READY</span>
        </section>}
        <div className="peer-my-evolution-grid">
          <section className="peer-my-evolution-card peer-my-evolution-trends">
            <div className="peer-my-evolution-card-head"><div><b>PERFORMANCE TRENDS</b><small>Compatible reports only · missing days are not treated as zero</small></div>
              <div className="peer-my-evolution-toggle"><button className={windowDays===7?"active":""} onClick={()=>setWindowDays(7)} type="button">7D</button><button className={windowDays===30?"active":""} onClick={()=>setWindowDays(30)} type="button">30D</button></div>
            </div>
            {!trends||trends.status==="insufficient_history"?<p className="peer-my-evolution-muted">Insufficient History — at least two compatible eligible reports are needed for a trend.</p>:
              <>
                <div className="peer-my-evolution-change"><small>OVERALL CHANGE</small><strong>{(trends.insights?.overall_change??0)>0?"+":""}{(trends.insights?.overall_change??0).toFixed(2)} pts</strong></div>
                <div className="peer-my-evolution-insights">
                  <div><small>STRONGEST</small><b>{label(trends.insights?.strongest_dimension)}</b></div>
                  <div><small>MOST IMPROVED</small><b>{label(trends.insights?.most_improved_dimension)}</b></div>
                  <div><small>REPEATED WEAKNESS</small><b>{label(trends.insights?.repeated_weakness)}</b></div>
                  <div><small>STABLE AREA</small><b>{label(trends.insights?.stable_area)}</b></div>
                </div>
                <div className="peer-my-evolution-series">{trends.reports.map(item=><div key={item.date}><span>{item.date.slice(5)}</span><b>{item.overall_score.toFixed(1)}</b></div>)}</div>
              </>}
          </section>
          <section className="peer-my-evolution-card peer-my-evolution-goal">
            <div className="peer-my-evolution-card-head"><div><b>CURRENT DEVELOPMENT GOAL</b><small>Read-only · derived from eligible reports</small></div></div>
            {trends?.goal?<><small>FOCUS DIMENSION</small><h3>{label(trends.goal.current_focus)}</h3><p>Next improvement target: <b>{trends.goal.improvement_target?.toFixed(1)}/10</b></p><p>Change across this window: <b>{(trends.goal.progress??0)>0?"+":""}{(trends.goal.progress??0).toFixed(2)}</b></p></>:<p className="peer-my-evolution-muted">A development goal appears when compatible trend history is available.</p>}
          </section>
        </div>

        <section className="peer-my-evolution-card">
          <div className="peer-my-evolution-card-head"><div><b>REPORT HISTORY</b><small>Select a date to view your immutable report snapshot</small></div></div>
          <div className="peer-my-evolution-history">{history.map(report=><button type="button" key={report.evaluation_date} className={selectedDate===report.evaluation_date?"active":""} onClick={()=>setSelectedDate(report.evaluation_date)}><span>{report.evaluation_date}</span><b>{report.overall_score.toFixed(2)}/80</b></button>)}</div>
        </section>

        {selected&&<section className="peer-my-evolution-card">
          <div className="peer-my-evolution-card-head"><div><b>REPORT DETAIL · {selected.evaluation_date}</b><small>{String(selected.role_snapshot?.assigned_role??selected.role_snapshot?.base_role_key??"Role snapshot")}</small></div><strong>{selected.overall_score.toFixed(2)}/80</strong></div>
          <div className="peer-my-evolution-dimensions">{Object.entries(dimensions).map(([key,value])=><div key={key}><span>{label(key)}</span><strong>{Number(value).toFixed(2)}/10</strong><i><span style={{width:`${Math.max(0,Math.min(100,Number(value)*10))}%`}}/></i></div>)}</div>
          <div className="peer-my-evolution-themes"><b>SHARED FEEDBACK THEMES</b>{themes.length?themes.map(theme=><span key={theme.theme}>{theme.theme}</span>):<small>No shared feedback theme met the privacy threshold for this report.</small>}</div>
          <div className="peer-my-evolution-coaching"><div className="peer-my-evolution-card-head"><div><b>AUTOMATIC COACHING</b><small>One deterministic recommendation per dimension</small></div></div>
            {recommendations.map(item=><article key={item.dimension_key}><div><b>{label(item.dimension_key)}</b><span>{item.rating_anchor}/10</span></div><p>{item.what_to_improve}</p><small>{item.why_it_matters}</small><p><strong>Next match:</strong> {item.next_match_action}</p><p><strong>Practice drill:</strong> {item.practice_drill}</p></article>)}
          </div>
        </section>}
      </>
    }
  </section>;
}
