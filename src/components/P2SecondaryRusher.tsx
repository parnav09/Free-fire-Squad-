import { useMemo, useState } from "react";
import "./P2SecondaryRusher.css";

type Language = "en" | "hinglish";
type Phase = "early" | "mid" | "endgame";
type Recipient = "p1" | "p3" | "p4" | "igl";

const copy = {
  en: {
    eyebrow:"P2 / SECONDARY RUSHER", title:"Secondary Rusher", subtitle:"Follow-up support · Team connection · Late-zone continuity", status:"ROLE WORKSPACE ACTIVE",
    mission:"CORE MISSION", missionText:"Stay connected with P1, keep team information reliable, and protect squad continuity.", partner:"PRIMARY PARTNER", partnerText:"P1 · Primary Rusher", command:"COMMAND LINE", commandText:"IGL owns the final team decision",
    radarKicker:"ROLE DNA", radarTitle:"P2 Personal Performance Profile", radarNote:"Editable coaching targets · Not live player statistics",
    axes:["Follow-up Readiness","10–15m Spacing Discipline","Dual-Angle Support","Gloo-Cover & Revive Timing","Late-Zone Composure"],
    axisNotes:["Responds to P1's confirmed status and stays ready to support the shared team plan.","Maintains clear spacing and avoids crowding a teammate or losing communication.","Keeps partner awareness and communicates when support is available.","Communicates cover and revive availability clearly; confirms status before committing.","Keeps updates calm, concise and reliable as the match reaches its final phase."],
    phaseKicker:"MATCH PHASE REVIEW", phaseTitle:"P2 phase responsibilities", early:"Early Game", mid:"Mid Rotation", endgame:"Endgame", official:"OFFICIAL MATCH", scrim:"T1 / T2 SCRIM",
    priorities:["Opening clarity","Information continuity","Calm final-phase comms"],
    officialText:["Confirm the opening plan, teammate status and each player's responsibility. Keep updates factual and concise.","Share verified changes, acknowledge handoffs and keep the IGL's team picture current.","Prioritise clear availability updates, calm communication and acknowledgement of the IGL's final call."],
    scrimText:["Review whether the opening plan and communication responsibilities were understood by everyone.","Check update quality, handoff acknowledgement and how quickly confusion was clarified.","Review composure, concise calls and whether the team understood the final decision."],
    assessmentKicker:"P2 SELF-ASSESSMENT", assessmentTitle:"Personal rating", assessmentNote:"Rate your own performance after reviewing the match. These are editable self-ratings.",
    dimensions:["Follow-up readiness","Spacing discipline","Partner support","Cover & revive timing","Late-zone composure"], scorecard:"PHASE REVIEW SCORECARD", scorecardNote:"Record one overall self-rating for each phase.", phases:["Early","Mid","Endgame"],
    commsKicker:"1:1 COMMS SWITCHBOARD", toP1:"TO P1 · PRIMARY RUSHER", toP3:"TO P3 · SUPPORT", toP4:"TO P4 · SNIPER", toIgl:"TO IGL",
    triggers:["When P1's status changes or a confirmation is needed.","When P3 has a support update or needs a clear handoff.","When P4 has a visibility update or needs the shared status confirmed.","When information conflicts or the IGL needs a concise status summary."],
    calls:[["P1, status received. I’m connected and ready to support.","Confirm your current status before the next team update.","I’ve got the update. I’ll pass any confirmed change to the IGL."],["P3, what is confirmed and what is still unknown?","Your update is received. Please confirm the handoff.","I’ll relay the verified summary to the IGL."],["P4, confirm your current visibility and status.","Please repeat the key detail if anything has changed.","Received. I’ll include the confirmed detail in the team update."],["P2 status: connected and available.","One detail is unconfirmed; I’m checking before reporting it.","Status summary is ready. Awaiting your final team call."]],
    radio:"VOICE COMMS RULE", radioText:"One call = status + confirmed information + what is needed. Avoid repeated, overlapping or speculative updates.",
    dailyKicker:"DAILY P2 DRILLS & POST-MATCH VOD AUDIT", dailyTitle:"Practice & review", drillsTitle:"PRACTICE DRILLS", auditTitle:"POST-MATCH VOD SELF-AUDIT",
    drills:["Opening-plan recall · 5 min","One-sentence status calls · 5 min","Confirmed vs. unknown information · 8 min","Clear teammate handoff review · 8 min","Explain one decision from VOD · 10 min"],
    audits:["Did I confirm P1's status before relaying it?","Were my updates short and fact-checked?","Did I acknowledge P3 and P4 handoffs?","Did I label unknown information instead of guessing?","Did I follow and acknowledge the IGL's final call?"],
    completed:"completed", copy:"Copy", copied:"Copied", outOfFive:"/5"
  },
  hinglish: {
    eyebrow:"P2 / SECONDARY RUSHER", title:"Secondary Rusher", subtitle:"Follow-up support · Team connection · Late-zone continuity", status:"ROLE WORKSPACE ACTIVE",
    mission:"MAIN KAAM", missionText:"P1 ke saath connected raho, team ki info sahi rakho aur squad coordination maintain karo.", partner:"MAIN PARTNER", partnerText:"P1 · Primary Rusher", command:"COMMAND LINE", commandText:"Final team decision IGL ka hoga",
    radarKicker:"ROLE DNA", radarTitle:"P2 Personal Performance Profile", radarNote:"Editable coaching targets · Live player stats nahi",
    axes:["Follow-up Readiness","10–15m Spacing Discipline","Dual-Angle Support","Gloo-Cover & Revive Timing","Late-Zone Composure"],
    axisNotes:["P1 ka confirmed status milte hi ready raho aur team plan ke saath connected raho.","Spacing clear rakho; teammate ke saath unnecessary crowding aur communication gap avoid karo.","Partner ki situation samjho aur support available ho toh clearly communicate karo.","Cover aur revive availability clear bolo; commit karne se pehle status confirm karo.","Final phase mein bhi calls calm, short aur reliable rakho."],
    phaseKicker:"MATCH PHASE REVIEW", phaseTitle:"P2 ki phase responsibilities", early:"Early Game", mid:"Mid Rotation", endgame:"Endgame", official:"OFFICIAL MATCH", scrim:"T1 / T2 SCRIM",
    priorities:["Opening clear rakho","Info updated rakho","Final phase mein calm comms"],
    officialText:["Opening plan, teammate status aur har player ki responsibility confirm karo. Calls factual aur short rakho.","Verified changes share karo, handoff ka reply do aur IGL ko updated team picture do.","Availability clearly batao, calm comms rakho aur IGL ki final call acknowledge karo."],
    scrimText:["Review karo ki opening plan aur communication responsibility sabko samajh aayi thi.","Update quality, handoff reply aur confusion kitni jaldi clear hui, check karo.","Composure, short calls aur final decision sabko clear tha ya nahi, review karo."],
    assessmentKicker:"P2 SELF-ASSESSMENT", assessmentTitle:"Apni rating", assessmentNote:"Match review ke baad apni performance rate karo. Ye editable self-ratings hain.",
    dimensions:["Follow-up readiness","Spacing discipline","Partner support","Cover & revive timing","Late-zone composure"], scorecard:"PHASE REVIEW SCORECARD", scorecardNote:"Har phase ke liye ek overall self-rating record karo.", phases:["Early","Mid","Endgame"],
    commsKicker:"1:1 COMMS SWITCHBOARD", toP1:"P1 KO · PRIMARY RUSHER", toP3:"P3 KO · SUPPORT", toP4:"P4 KO · SNIPER", toIgl:"IGL KO",
    triggers:["Jab P1 ka status badle ya confirmation chahiye ho.","Jab P3 ke paas support update ho ya handoff clear karna ho.","Jab P4 ke paas visibility update ho ya shared status confirm karna ho.","Jab info match na kare ya IGL ko short status summary chahiye ho."],
    calls:[["P1, status mil gaya. Main connected hoon aur support ke liye ready hoon.","Next team update se pehle apna current status confirm kar.","Update mil gayi. Confirmed change IGL ko pass kar dunga."],["P3, kya confirm hai aur kya abhi unknown hai?","Teri update mil gayi. Handoff confirm kar de.","Verified summary IGL ko bata dunga."],["P4, apni current visibility aur status confirm kar.","Koi change hua hai toh key detail repeat kar de.","Samajh gaya. Confirmed detail team update mein add kar dunga."],["P2 status: connected hoon aur available hoon.","Ek detail confirm nahi hai; report se pehle check kar raha hoon.","Status summary ready hai. IGL ki final team call ka wait hai."]],
    radio:"VOICE COMMS RULE", radioText:"Ek call = status + confirmed info + kya chahiye. Repeat, overlap ya guess wali calls avoid karo.",
    dailyKicker:"DAILY P2 DRILLS & POST-MATCH VOD AUDIT", dailyTitle:"Practice & review", drillsTitle:"PRACTICE DRILLS", auditTitle:"POST-MATCH VOD SELF-AUDIT",
    drills:["Opening plan recall · 5 min","Ek line mein status call · 5 min","Confirmed vs unknown info · 8 min","Teammate handoff review · 8 min","VOD se ek decision explain karo · 10 min"],
    audits:["Kya P1 ka status relay karne se pehle confirm kiya?","Kya meri calls short aur verified thi?","Kya P3 aur P4 ke handoff ka reply diya?","Kya guess karne ke bajaye unknown bola?","Kya IGL ki final call follow aur acknowledge ki?"],
    completed:"complete", copy:"Copy", copied:"Copied", outOfFive:"/5"
  }
} as const;

const phaseKeys: Phase[] = ["early","mid","endgame"];
const axisScores = [84,78,82,91,86];

function Radar({language}:{language:Language}) {
  const t=copy[language], [active,setActive]=useState(0), cx=150, cy=132, radius=82;
  const point=(i:number,score:number)=>{const angle=-Math.PI/2+i*Math.PI*2/5,r=radius*score/100;return [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r];};
  const polygon=axisScores.map((score,i)=>point(i,score).join(",")).join(" ");
  const short=["Follow-up","Spacing","Support","Cover","Composure"];
  return <div className="p2-radar">
    <svg viewBox="0 0 300 250" role="img" aria-label={t.radarTitle}>
      {[25,50,75,100].map(level=><polygon key={level} points={t.axes.map((_,i)=>point(i,level).join(",")).join(" ")} className="p2-radar-grid"/>)}
      {t.axes.map((axis,i)=>{const p=point(i,100);return <line key={axis} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="p2-axis"/>;})}
      <polygon points={polygon} className="p2-area"/>
      {t.axes.map((axis,i)=>{const p=point(i,axisScores[i]);return <circle key={axis} cx={p[0]} cy={p[1]} r={active===i?6:4} className="p2-dot"/>;})}
      {short.map((label,i)=>{const p=point(i,128);return <text key={label} x={p[0]} y={p[1]} textAnchor="middle" className="p2-axis-label">{label}</text>;})}
    </svg>
    <div className="p2-radar-detail"><strong>{axisScores[active]}<small>/100</small></strong><div><b>{t.axes[active]}</b><p>{t.axisNotes[active]}</p></div></div>
    <div className="p2-pills">{t.axes.map((axis,i)=><button key={axis} type="button" className={active===i?"active":""} aria-pressed={active===i} onClick={()=>setActive(i)}>{axis}</button>)}</div>
    <small className="p2-note">{t.radarNote}</small>
  </div>;
}


type FieldResourcesProps = {
  language: Language;
  drills: string[];
  audits: string[];
  drillDone: boolean[];
  auditDone: boolean[];
  onToggleDrill: (index: number) => void;
  onToggleAudit: (index: number) => void;
};

const fieldCopy = {
  en: {
    kicker:"05 / FIELD RESOURCES", title:"Meta & Development", tabs:["Meta Notes","Do / Avoid","Practice"],
    metaTitle:"Prepare to be the team's reliable second voice",
    metaCards:[
      ["Role readiness","Know your primary responsibility, backup communication duty and the team's agreed review routine before each session."],
      ["Flexible support mindset","Stay familiar with the team's approved role options and shared inventory checklist. Report availability clearly; avoid assuming a teammate has an item or task covered."],
      ["Resource accountability","Track team supplies at a high level, report shortages early and keep the shared status accurate. The IGL owns final team decisions."]
    ],
    doTitle:"Clear updates beat extra noise",
    dos:["Keep teammate-status updates short, specific and verified.","Acknowledge handoffs so the sender knows the message landed.","Separate confirmed facts from estimates or unknown details.","Keep the shared team checklist current.","Review official matches and custom scrims against their own rules."],
    avoids:["Avoid duplicate or overlapping calls.","Avoid presenting guesses as confirmed information.","Avoid silent handoffs or assumed responsibilities.","Avoid letting an outdated status remain uncorrected.","Avoid treating a custom-room experiment as an official rule."],
    practiceTitle:"Daily drills", auditTitle:"Post-match VOD audit", completed:"completed", outOfFive:"/5"
  },
  hinglish: {
    kicker:"05 / FIELD RESOURCES", title:"Meta & Development", tabs:["Meta Notes","Do / Avoid","Practice"],
    metaTitle:"Team ki reliable second voice bano",
    metaCards:[
      ["Role readiness","Har session se pehle apni main responsibility, backup communication duty aur team ka review routine clear rakho."],
      ["Flexible support mindset","Team ke approved role options aur shared inventory checklist se updated raho. Availability clearly batao; assume mat karo ki kisi teammate ne item ya task handle kar liya."],
      ["Resource accountability","Team supplies ka high-level status track karo, shortage jaldi report karo aur shared info updated rakho. Final team decision IGL ka hoga."]
    ],
    doTitle:"Clear updates do, extra noise nahi",
    dos:["Teammate-status update short, specific aur verified rakho.","Handoff acknowledge karo taaki sender ko pata chale message mil gaya.","Confirmed fact ko estimate ya unknown detail se alag rakho.","Team ki shared checklist updated rakho.","Official match aur custom scrim ko unke alag rules ke hisaab se review karo."],
    avoids:["Duplicate ya overlapping calls avoid karo.","Guess ko confirmed info ki tarah mat bolo.","Bina reply ke handoff ya assumed responsibility avoid karo.","Purana status galat ho toh use update karna mat bhoolo.","Custom-room experiment ko official rule mat samjho."],
    practiceTitle:"Daily drills", auditTitle:"Post-match VOD audit", completed:"complete", outOfFive:"/5"
  }
} as const;

function FieldResources({language,drills,audits,drillDone,auditDone,onToggleDrill,onToggleAudit}:FieldResourcesProps) {
  const t=copy[language], f=fieldCopy[language];
  const [tab,setTab]=useState(0);
  const done=drillDone.filter(Boolean).length;
  return <article className="p2-card p2-field-card">
    <div className="p2-card-head"><div><span>{f.kicker}</span><h3>{f.title}</h3></div><em>05</em></div>
    <div className="p2-field-tabs" role="tablist" aria-label={f.title}>
      {f.tabs.map((label,i)=><button key={label} type="button" role="tab" aria-selected={tab===i} className={tab===i?"active":""} onClick={()=>setTab(i)}>{label}</button>)}
    </div>
    <div className="p2-field-content" key={tab}>
      {tab===0&&<div className="p2-field-meta"><small>ROLE PREPARATION</small><h4>{f.metaTitle}</h4><div className="p2-field-meta-grid">{f.metaCards.map((item,i)=><section key={item[0]}><b>0{i+1}</b><h5>{item[0]}</h5><p>{item[1]}</p></section>)}</div></div>}
      {tab===1&&<div className="p2-field-do"><small>COMMUNICATION STANDARD</small><h4>{f.doTitle}</h4><div className="p2-field-do-grid"><section><h5><i>+</i> DO</h5>{f.dos.map(item=><p key={item}><b>✓</b><span>{item}</span></p>)}</section><section><h5><i>−</i> AVOID</h5>{f.avoids.map(item=><p key={item}><b>—</b><span>{item}</span></p>)}</section></div></div>}
      {tab===2&&<div className="p2-field-practice">
        <div className="p2-completion"><span>{f.practiceTitle}</span><b>{done}{f.outOfFive}</b><i><span style={{width:(done/5*100)+"%"}}/></i></div>
        <div className="p2-checks">{drills.map((item,i)=><label key={item} className={drillDone[i]?"is-checked":""}><input type="checkbox" checked={drillDone[i]} onChange={()=>onToggleDrill(i)}/><span>{item}</span></label>)}</div>
        <div className="p2-audit"><small>{f.auditTitle}</small>{audits.map((item,i)=><label key={item} className={auditDone[i]?"is-checked":""}><input type="checkbox" checked={auditDone[i]} onChange={()=>onToggleAudit(i)}/><span>{item}</span></label>)}</div>
      </div>}
    </div>
  </article>;
}

function TeamCoordinationWhiteboard({language}:{language:Language}) {
  const [board,setBoard]=useState(0), [step,setStep]=useState(0);
  const [status,setStatus]=useState([0,0,0,0]);
  const t=language==="en"?{
    kicker:"03 / TEAM POSITIONING",title:"Interactive 2D Coordination Whiteboard",sub:"A shared team-status canvas for role clarity and verified information handoffs.",
    boards:["Board A · Dual-Channel Support Handoff","Board B · Team Reset & Shared Awareness"],
    steps:["01 Setup","02 Info Check","03 Sync","04 Reset"],badge:"STEP",
    roles:["P1 · Primary update","P2 · Handoff owner","P3 · Support update","P4 · Awareness update"],
    legend:["Ready","Needs update","Unconfirmed"],hub:"SHARED TEAM PICTURE",
    descriptions:[
      [["Set the communication roles","Confirm who owns each update, who receives it and which details need acknowledgement."],["Check what is confirmed","Separate verified updates from missing or conflicting information before sharing a summary."],["Acknowledge the handoff","P2 repeats the key status; each teammate confirms or corrects their own update."],["Close the loop","Record the shared understanding and flag any item that still needs a follow-up."]],
      [["Start a team reset","Each role reports availability and the status of its agreed responsibility."],["Review the shared picture","Check that updates are current, consistent and clearly marked when uncertain."],["Confirm the common summary","P2 relays the concise summary; teammates acknowledge it and the IGL retains final decision ownership."],["Refresh the next check-in","Mark what is resolved and note what should be reviewed at the next team check-in."]]
    ],
    note:"Illustrative role-and-information diagram; node placement does not represent an in-game map.",
    prev:"Previous",next:"Next"
  }:{
    kicker:"03 / TEAM POSITIONING",title:"Interactive 2D Coordination Whiteboard",sub:"Role clarity aur verified information handoff ke liye shared team-status canvas.",
    boards:["Board A · Dual-Channel Support Handoff","Board B · Team Reset & Shared Awareness"],
    steps:["01 Setup","02 Info Check","03 Sync","04 Reset"],badge:"STEP",
    roles:["P1 · Main status update","P2 · Handoff owner","P3 · Support update","P4 · Awareness update"],
    legend:["Ready","Update chahiye","Confirm nahi"],hub:"TEAM KI SHARED INFO",
    descriptions:[
      [["Communication roles set karo","Confirm karo kaun update dega, kaun receive karega aur kis detail ka acknowledgement chahiye."],["Kya confirm hai check karo","Summary share karne se pehle verified update ko missing ya mismatch info se alag rakho."],["Handoff acknowledge karo","P2 key status repeat kare; har teammate apna update confirm ya correct kare."],["Loop close karo","Shared understanding record karo aur jo point pending hai uska follow-up mark karo."]],
      [["Team reset start karo","Har role apni availability aur agreed responsibility ka status bataye."],["Shared picture review karo","Check karo ki updates current, consistent aur uncertainty ke saath clearly marked hain."],["Common summary confirm karo","P2 short summary relay kare; teammates acknowledge karein aur final decision IGL ka rahe."],["Next check-in refresh karo","Resolved points mark karo aur next team check-in mein kya review karna hai note karo."]]
    ],
    note:"Ye role aur information diagram hai; nodes ki position in-game map ko represent nahi karti.",
    prev:"Peeche",next:"Aage"
  };
  const colors=["p1","p2","p3","p4"];
  return <article className="p2-card p2-wide p2-whiteboard">
    <div className="p2-card-head"><div><span>{t.kicker}</span><h3>{t.title}</h3><p>{t.sub}</p></div><em>{t.badge} {step+1} / 4</em></div>
    <div className="p2-board-switch">{t.boards.map((label,i)=><button key={label} type="button" className={board===i?"active":""} aria-pressed={board===i} onClick={()=>{setBoard(i);setStep(0);}}>{label}</button>)}</div>
    <div className="p2-board-layout">
      <div className="p2-board-visual">
        <svg className="p2-board-svg" viewBox="0 0 620 310" role="img" aria-label={t.hub}>
          <defs><pattern id="p2-grid-pattern" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="1"/></pattern></defs>
          <rect x="1" y="1" width="618" height="308" rx="14" fill="url(#p2-grid-pattern)"/>
          <path className="p2-board-link" d={board===0?"M125 85 L310 155 L495 85 M125 225 L310 155 L495 225 M125 85 L125 225 M495 85 L495 225":"M125 85 L310 155 L495 85 M125 225 L310 155 L495 225 M125 85 L495 225 M495 85 L125 225"}/>
          <circle cx="310" cy="155" r="60" className="p2-board-halo"/><rect x="252" y="128" width="116" height="54" rx="12" className="p2-board-hub"/><text x="310" y="149" textAnchor="middle" className="p2-board-hub-small">{t.hub}</text><text x="310" y="166" textAnchor="middle" className="p2-board-hub-label">{t.steps[step]}</text>
          {[[125,85],[495,85],[125,225],[495,225]].map(([x,y],i)=><g key={i} className={"p2-board-player "+colors[i]}><rect x={x-47} y={y-29} width="94" height="58" rx="11"/><text x={x} y={y-5} textAnchor="middle" className="p2-board-player-name">{["P1","P2","P3","P4"][i]}</text><text x={x} y={y+12} textAnchor="middle" className="p2-board-player-status">{t.legend[status[i]]}</text></g>)}
        </svg>
        <div className="p2-board-statuses">{["P1","P2","P3","P4"].map((name,i)=><label key={name}><b>{name}</b><select value={status[i]} onChange={e=>setStatus(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}>{t.legend.map((v,n)=><option key={v} value={n}>{v}</option>)}</select></label>)}</div>
      </div>
      <aside className="p2-board-legend"><small>ROLE LEGEND</small>{t.roles.map((role,i)=><div key={role} className={"p2-legend-pill "+colors[i]}><i/>{role}</div>)}</aside>
    </div>
    <div className="p2-board-steps">{t.steps.map((label,i)=><button type="button" key={label} className={step===i?"active":""} aria-pressed={step===i} onClick={()=>setStep(i)}><small>0{i+1}</small><b>{label.slice(3)}</b></button>)}</div>
    <div className="p2-board-detail" key={board+"-"+step}><div><small>{t.steps[step]}</small><h4>{t.descriptions[board][step][0]}</h4><p>{t.descriptions[board][step][1]}</p></div><div className="p2-board-controls"><button type="button" disabled={step===0} onClick={()=>setStep(s=>Math.max(0,s-1))}>{t.prev}</button><button type="button" disabled={step===3} onClick={()=>setStep(s=>Math.min(3,s+1))}>{t.next}</button></div></div>
    <p className="p2-board-note">{t.note}</p>
  </article>;
}

export default function P2SecondaryRusher({language="en"}:{language?:Language}) {
  const t=copy[language], [phase,setPhase]=useState<Phase>("early"), [recipient,setRecipient]=useState<Recipient>("p1");
  const [scores,setScores]=useState<number[]>([3,3,3,3,3]), [phaseScores,setPhaseScores]=useState<number[]>([3,3,3]);
  const [drills,setDrills]=useState<boolean[]>([false,false,false,false,false]), [audit,setAudit]=useState<boolean[]>([false,false,false,false,false]), [copied,setCopied]=useState("");
  const phaseIndex=phaseKeys.indexOf(phase), recipientIndex=(["p1","p3","p4","igl"] as Recipient[]).indexOf(recipient);
  const completion=useMemo(()=>Math.round(drills.filter(Boolean).length/5*100),[drills]);
  const copyCall=(value:string)=>{if(navigator.clipboard?.writeText) void navigator.clipboard.writeText(value).then(()=>setCopied(value));};
  const recipients=[t.toP1,t.toP3,t.toP4,t.toIgl];
  return <section className="p2-dashboard" aria-label="P2 Secondary Rusher" data-language={language}>
    <header className="p2-heading"><div><span className="p2-eyebrow">{t.eyebrow}</span><h2>{t.title}</h2><p>{t.subtitle}</p></div><span className="p2-status"><i/>{t.status}</span></header>
    <div className="p2-kpis">
      <article><small>{t.mission}</small><b>{t.missionText}</b></article><article><small>{t.partner}</small><b>{t.partnerText}</b></article><article><small>{t.command}</small><b>{t.commandText}</b></article>
    </div>
    <div className="p2-grid">
      <article className="p2-card"><div className="p2-card-head"><div><span>01 / {t.radarKicker}</span><h3>{t.radarTitle}</h3></div><em>01</em></div><Radar language={language}/></article>
      <article className="p2-card"><div className="p2-card-head"><div><span>02 / {t.phaseKicker}</span><h3>{t.phaseTitle}</h3></div><em>02</em></div>
        <div className="p2-phase-tabs">{phaseKeys.map((key,i)=><button key={key} type="button" className={phase===key?"active":""} aria-pressed={phase===key} onClick={()=>setPhase(key)}>{[t.early,t.mid,t.endgame][i]}</button>)}</div>
        <div className="p2-phase-graph"><div className="p2-graph-bars">{[58,72,86].map((height,i)=><button type="button" key={i} aria-label={phaseKeys[i]} onClick={()=>setPhase(phaseKeys[i])} className={phaseIndex===i?"selected":""}><i style={{height:height+"%"}}/><span>{["E","M","L"][i]}</span></button>)}</div>
          <div className="p2-phase-copy"><small>{t.official}</small><b>{t.priorities[phaseIndex]}</b><p>{t.officialText[phaseIndex]}</p><small>{t.scrim}</small><p>{t.scrimText[phaseIndex]}</p></div>
        </div>
      </article>
      <TeamCoordinationWhiteboard language={language}/>
      <article className="p2-card p2-wide"><div className="p2-card-head"><div><span>03 / {t.assessmentKicker}</span><h3>{t.assessmentTitle}</h3><p>{t.assessmentNote}</p></div><em>03</em></div>
        <div className="p2-assessment-row"><div className="p2-self-ratings">{t.dimensions.map((label,i)=><label key={label}><span>{label}</span><input type="range" min="1" max="5" step="1" value={scores[i]} onChange={e=>setScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}/><b>{scores[i]}{t.outOfFive}</b></label>)}</div>
          <div className="p2-scorecard"><b>{t.scorecard}</b><small>{t.scorecardNote}</small>{t.phases.map((label,i)=><label key={label}><span>{label}</span><select value={phaseScores[i]} onChange={e=>setPhaseScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>)}</div>
        </div>
      </article>
      <article className="p2-card"><div className="p2-card-head"><div><span>04 / {t.commsKicker}</span><h3>{recipients[recipientIndex]}</h3></div><em>04</em></div>
        <div className="p2-recipient-tabs">{(["p1","p3","p4","igl"] as Recipient[]).map((id,i)=><button key={id} type="button" className={recipient===id?"active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{["P1","P3","P4","IGL"][i]}</button>)}</div>
        <p className="p2-trigger">{t.triggers[recipientIndex]}</p><div className="p2-callouts">{t.calls[recipientIndex].map(line=><div key={line}><p>“{line}”</p><button type="button" onClick={()=>copyCall(line)}>{copied===line?t.copied:t.copy}</button></div>)}</div>
        <div className="p2-radio"><small>{t.radio}</small><p>{t.radioText}</p></div>
      </article>
      <FieldResources language={language} drills={t.drills} audits={t.audits} drillDone={drills} auditDone={audit} onToggleDrill={i=>setDrills(old=>old.map((v,n)=>n===i?!v:v))} onToggleAudit={i=>setAudit(old=>old.map((v,n)=>n===i?!v:v))}/>
    </div>
  </section>;
}