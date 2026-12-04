import { useEffect, useMemo, useState } from "react";
import "./P2CoordinationInsights.css";

type Lang = "en" | "hinglish";
type Player = "P1" | "P2" | "P3" | "P4";
type Status = "Ready" | "Busy" | "Unavailable" | "Unknown";
type Phase = "Early" | "Mid" | "Endgame";

const copy = {
  en: {
    title: "Coordination intelligence",
    subtitle: "Editable team review · Local progress saved on this device",
    assessment: "P2 SELF-ASSESSMENT",
    assessmentNote: "Set these scores after a review. They are your ratings, not automatic match statistics.",
    dimensions: ["Status communication", "Information accuracy", "Handoff clarity", "Team awareness", "Composure"],
    save: "Assessment history",
    latest: "Current review",
    team: "TEAM STATUS MATRIX",
    teamNote: "Update availability and acknowledge each teammate's latest status.",
    status: ["Ready", "Busy", "Unavailable", "Unknown"],
    acknowledge: "Acknowledge",
    acknowledged: "Acknowledged",
    timeline: "COMMUNICATION TIMELINE",
    timelineNote: "A local review log. It does not send voice or team messages.",
    events: ["Status received", "Information verified", "Handoff acknowledged", "IGL decision read back"],
    add: "Log event",
    phase: "PHASE REVIEW SCORECARD",
    phaseNote: "Rate communication and information quality for each match phase.",
    phases: ["Early", "Mid", "Endgame"],
    criteria: ["Plan clarity", "Information freshness", "Decision acknowledgement"],
    compare: "OFFICIAL VS. T1/T2 REVIEW",
    official: "Official match review",
    scrim: "T1 / T2 scrim review",
    officialItems: ["Rulebook and event format compliance", "Decision quality under placement pressure", "Consistent, verified team updates", "End-of-match review against event scoring"],
    scrimItems: ["Organizer-specific room rules confirmed", "Experiment outcomes recorded separately", "Communication speed and clarity reviewed", "Recurring confusion tagged for the next session"],
    patch: "PATCH REFERENCE INTEGRITY",
    patchNote: "No universal P2 character, pet, or Tactical Market combination is asserted here. Verify every game change against the current official patch notes before recording a team reference.",
    patchLink: "Open Garena patch notes",
    practice: "PERSISTENT PRACTICE TRACKER",
    drills: ["Opening-plan recall", "One-sentence status update", "Confirmed vs. unknown information", "Four-player handoff review", "VOD decision explanation"],
    audit: ["Was every update confirmed?", "Did I label unknown information?", "Were handoffs acknowledged?", "Did I avoid duplicate or conflicting calls?", "Did I review decisions using information available at the time?"],
    done: "complete",
    reset: "Reset local review",
    empty: "No communication events logged yet.",
    saved: "Saved locally",
    phaseLabels: ["Plan clarity", "Info freshness", "Decision acknowledgement"],
    noData: "No historical reviews yet",
    clearConfirm: "Clear this device's P2 review data?",
    source: "Source and version check",
    sourceText: "Character abilities, pets, and Tactical Market options change by patch. Keep team-approved references versioned with a patch number and review date; avoid treating community opinions as official meta."
  },
  hinglish: {
    title: "Team coordination intelligence",
    subtitle: "Editable team review · Progress isi device par save hota hai",
    assessment: "P2 SELF-ASSESSMENT",
    assessmentNote: "Review ke baad scores khud set karo. Ye tumhari rating hai, automatic match stats nahi.",
    dimensions: ["Status communication", "Info accuracy", "Handoff clarity", "Team awareness", "Composure"],
    save: "Assessment history",
    latest: "Current review",
    team: "TEAM STATUS MATRIX",
    teamNote: "Har teammate ki availability update karo aur latest status ka reply mark karo.",
    status: ["Ready", "Busy", "Unavailable", "Unknown"],
    acknowledge: "Acknowledge",
    acknowledged: "Acknowledged",
    timeline: "COMMUNICATION TIMELINE",
    timelineNote: "Ye local review log hai. Isse voice ya team message send nahi hota.",
    events: ["Status received", "Info verify hui", "Handoff acknowledge hua", "IGL decision repeat karke confirm hua"],
    add: "Event log karo",
    phase: "PHASE REVIEW SCORECARD",
    phaseNote: "Har match phase mein communication aur info quality ko rate karo.",
    phases: ["Early", "Mid", "Endgame"],
    criteria: ["Plan clarity", "Info freshness", "Decision acknowledgement"],
    compare: "OFFICIAL VS. T1/T2 REVIEW",
    official: "Official match review",
    scrim: "T1 / T2 scrim review",
    officialItems: ["Rulebook aur event format follow hua?", "Placement pressure mein decision quality", "Consistent aur verified team updates", "Event scoring ke hisaab se match review"],
    scrimItems: ["Organizer ke room rules confirm kiye?", "Experiment ka result alag record hua?", "Comms speed aur clarity review hui?", "Repeat confusion ko next session ke liye tag kiya?"],
    patch: "PATCH REFERENCE CHECK",
    patchNote: "Yahan kisi fixed P2 character, pet ya Tactical Market combo ko universal best nahi bola gaya. Game update ko current official patch notes se verify karke hi team reference banao.",
    patchLink: "Garena patch notes kholo",
    practice: "PERSISTENT PRACTICE TRACKER",
    drills: ["Opening plan yaad karke bolna", "Ek line ka status update", "Confirmed aur unknown info alag karna", "4-player handoff review", "VOD mein decision explain karna"],
    audit: ["Kya har update confirm tha?", "Kya unknown info ko clearly unknown bola?", "Kya handoff ka reply diya?", "Kya duplicate ya conflicting calls avoid ki?", "Kya us waqt available info se decision review kiya?"],
    done: "complete",
    reset: "Local review reset karo",
    empty: "Abhi koi communication event log nahi hua.",
    saved: "Device par saved",
    phaseLabels: ["Plan clarity", "Info freshness", "Decision acknowledgement"],
    noData: "Abhi historical review nahi hai",
    clearConfirm: "Is device ka P2 review data clear karna hai?",
    source: "Source aur version check",
    sourceText: "Character skills, pets aur Tactical Market options patch ke saath change hote hain. Team-approved reference mein patch number aur review date save karo; community opinion ko official meta mat samjho."
  }
} as const;

const KEY = "squad-os:p2-coordination-review:v1";
const players: Player[] = ["P1", "P2", "P3", "P4"];
const defaultStatus: Record<Player, Status> = { P1: "Unknown", P2: "Ready", P3: "Unknown", P4: "Unknown" };
type LogEntry = { id: number; event: number; time: string };

function load<T,>(fallback: T): T {
  try {
    const value = localStorage.getItem(KEY);
    return value ? { ...fallback as object, ...JSON.parse(value) } as T : fallback;
  } catch { return fallback; }
}

export default function P2CoordinationInsights({ language }: { language: Lang }) {
  const t = copy[language];
  const [scores, setScores] = useState<number[]>(() => load({ scores: [3, 3, 3, 3, 3] }).scores);
  const [status, setStatus] = useState<Record<Player, Status>>(() => load({ status: defaultStatus }).status);
  const [acks, setAcks] = useState<Record<Player, boolean>>(() => load({ acks: { P1: false, P2: true, P3: false, P4: false } }).acks);
  const [events, setEvents] = useState<LogEntry[]>(() => load({ events: [] as LogEntry[] }).events);
  const [phaseScores, setPhaseScores] = useState<number[][]>(() => load({ phaseScores: [[3,3,3],[3,3,3],[3,3,3]] }).phaseScores);
  const [drills, setDrills] = useState<boolean[]>(() => load({ drills: [false,false,false,false,false] }).drills);
  const [audit, setAudit] = useState<boolean[]>(() => load({ audit: [false,false,false,false,false] }).audit);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ scores, status, acks, events, phaseScores, drills, audit })); } catch { /* storage may be unavailable */ }
  }, [scores, status, acks, events, phaseScores, drills, audit]);

  const average = useMemo(() => (scores.reduce((a,b)=>a+b,0) / scores.length).toFixed(1), [scores]);
  const addEvent = (event: number) => setEvents(old => [{ id: Date.now(), event, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }, ...old].slice(0, 12));
  const reset = () => {
    if (!window.confirm(t.clearConfirm)) return;
    setScores([3,3,3,3,3]); setStatus(defaultStatus); setAcks({ P1:false, P2:true, P3:false, P4:false });
    setEvents([]); setPhaseScores([[3,3,3],[3,3,3],[3,3,3]]); setDrills([false,false,false,false,false]); setAudit([false,false,false,false,false]);
  };

  return <section className="p2-insights" aria-label={t.title}>
    <header className="p2i-heading"><div><span className="p2i-kicker">06 / {t.title.toUpperCase()}</span><h3>{t.title}</h3><p>{t.subtitle}</p></div><span className="p2i-saved">● {t.saved}</span></header>
    <div className="p2i-grid">
      <article className="p2i-card"><div className="p2i-card-head"><div><small>01 / {t.assessment}</small><h4>{t.latest}</h4></div><b className="p2i-score">{average}<small>/5</small></b></div><p className="p2i-note">{t.assessmentNote}</p>
        <div className="p2i-rubric">{t.dimensions.map((label,i)=><label key={label}><span>{label}</span><input type="range" min="1" max="5" step="1" value={scores[i]} onChange={e=>setScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}/><b>{scores[i]}/5</b></label>)}</div>
      </article>
      <article className="p2i-card"><div className="p2i-card-head"><div><small>02 / {t.team}</small><h4>{t.team}</h4></div><b>{players.filter(p=>acks[p]).length}/4</b></div><p className="p2i-note">{t.teamNote}</p>
        <div className="p2i-team">{players.map(player=><div className="p2i-player" key={player}><b>{player}</b><select value={status[player]} onChange={e=>setStatus(old=>({...old,[player]:e.target.value as Status}))}>{t.status.map((s,i)=><option key={s} value={(["Ready","Busy","Unavailable","Unknown"] as Status[])[i]}>{s}</option>)}</select><button type="button" className={acks[player]?"is-ack":""} onClick={()=>setAcks(old=>({...old,[player]:!old[player]}))}>{acks[player]?t.acknowledged:t.acknowledge}</button></div>)}</div>
      </article>
      <article className="p2i-card"><div className="p2i-card-head"><div><small>03 / {t.timeline}</small><h4>{t.timeline}</h4></div><b>{events.length}/12</b></div><p className="p2i-note">{t.timelineNote}</p>
        <div className="p2i-event-actions">{t.events.map((event,i)=><button type="button" key={event} onClick={()=>addEvent(i)}>{event}</button>)}</div>
        <div className="p2i-timeline">{events.length===0?<p>{t.empty}</p>:events.map(entry=><div key={entry.id}><i/><span>{t.events[entry.event]}</span><time>{entry.time}</time></div>)}</div>
      </article>
      <article className="p2i-card"><div className="p2i-card-head"><div><small>04 / {t.phase}</small><h4>{t.phase}</h4></div></div><p className="p2i-note">{t.phaseNote}</p>
        <div className="p2i-phase-grid">{t.phases.map((phase,i)=><div key={phase}><b>{phase}</b>{t.criteria.map((criterion,j)=><label key={criterion}><span>{criterion}</span><select value={phaseScores[i][j]} onChange={e=>setPhaseScores(old=>old.map((row,r)=>row.map((v,c)=>r===i&&c===j?Number(e.target.value):v)))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>)}</div>)}</div>
      </article>
      <article className="p2i-card p2i-wide"><div className="p2i-card-head"><div><small>05 / {t.compare}</small><h4>{t.compare}</h4></div></div><div className="p2i-compare"><div><h5>{t.official}</h5><ul>{t.officialItems.map(item=><li key={item}>{item}</li>)}</ul></div><div><h5>{t.scrim}</h5><ul>{t.scrimItems.map(item=><li key={item}>{item}</li>)}</ul></div></div></article>
      <article className="p2i-card"><div className="p2i-card-head"><div><small>06 / {t.patch}</small><h4>{t.source}</h4></div></div><p>{t.patchNote}</p><a href="https://ff.garena.com/en/article/" target="_blank" rel="noreferrer">{t.patchLink} ↗</a></article>
      <article className="p2i-card"><div className="p2i-card-head"><div><small>07 / {t.practice}</small><h4>{t.practice}</h4></div></div><div className="p2i-check-group"><b>{t.drills.filter((_,i)=>drills[i]).length}/5</b>{t.drills.map((item,i)=><label key={item}><input type="checkbox" checked={drills[i]} onChange={()=>setDrills(old=>old.map((v,n)=>n===i?!v:v))}/><span>{item}</span></label>)}</div><div className="p2i-check-group"><b>{t.audit.filter((_,i)=>audit[i]).length}/5</b>{t.audit.map((item,i)=><label key={item}><input type="checkbox" checked={audit[i]} onChange={()=>setAudit(old=>old.map((v,n)=>n===i?!v:v))}/><span>{item}</span></label>)}</div><button className="p2i-reset" type="button" onClick={reset}>{t.reset}</button></article>
    </div>
  </section>;
}
