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


function P2InteractiveWhiteboard({language}:{language:Language}) {
  const [board,setBoard]=useState<0|1>(0);
  const [step,setStep]=useState(0);
  const t=language==="en"?{
    kicker:"03 / TEAM POSITIONING",title:"Interactive 2D Whiteboard",badge:"+ STEP REVIEW",
    boards:["Board A · Compound Info Handoff","Board B · Shared Zone Awareness"],
    steps:["01 Setup","02 Info check","03 Sync","04 Reset"],
    labels:["COMPOUND REFERENCE","ZONE REFERENCE"],hub:"SHARED TEAM INFO",
    roles:["P1 · Primary update","P2 · Support handoff","P3 · Support update","P4 · Awareness update"],
    status:[["Plan pending","Ready to relay","Update pending","Awaiting update"],["Update verified","Handoff checked","Details checked","Info confirmed"],["Acknowledged","Handoff synced","Support synced","Awareness synced"],["Next check-in set","Loop closed","Follow-up set","Review noted"]],
    descriptions:[
      ["Set the shared update owners","Separate confirmed details from unknown items","Acknowledge each role update and align the shared summary","Record open items and agree on the next check-in"],
      ["Start a shared team-status review","Mark changes, gaps and unconfirmed information","Confirm that every role has the same current summary","Close resolved items and note what needs review"]
    ],
    captions:[
      ["Confirm who owns each update and who needs to receive it.","Mark each detail as confirmed, pending or unknown before sharing.","Each role acknowledges the same verified team summary.","Record unresolved items and the next communication check-in."],
      ["Start with each role's current availability and update status.","Identify mismatched, missing or unconfirmed team information.","Read back the shared summary and confirm common understanding.","Record what is resolved and what should be checked next."]
    ],
    note:"Abstract role-and-information canvas only. Node coordinates do not represent an in-game map or player positions."
  }:{
    kicker:"03 / TEAM POSITIONING",title:"Interactive 2D Whiteboard",badge:"+ STEP REVIEW",
    boards:["Board A · Compound Info Handoff","Board B · Shared Zone Awareness"],
    steps:["01 Setup","02 Info check","03 Sync","04 Reset"],
    labels:["COMPOUND REFERENCE","ZONE REFERENCE"],hub:"TEAM KI SHARED INFO",
    roles:["P1 · Primary update","P2 · Support handoff","P3 · Support update","P4 · Awareness update"],
    status:[["Plan pending","Relay ke liye ready","Update pending","Update ka wait"],["Update verified","Handoff checked","Details checked","Info confirm"],["Acknowledged","Handoff synced","Support synced","Awareness synced"],["Next check-in set","Loop close","Follow-up set","Review noted"]],
    descriptions:[
      ["Shared update owners set karo","Confirmed info aur unknown points alag rakho","Har role update acknowledge karke shared summary sync karo","Open points note karo aur next check-in decide karo"],
      ["Team status ka shared review start karo","Changes, gaps aur unconfirmed info mark karo","Confirm karo ki sabke paas same current summary hai","Resolved points close karo aur next review note karo"]
    ],
    captions:[
      ["Confirm karo kaun update dega aur kisko receive karna hai.","Share karne se pehle har detail ko confirmed, pending ya unknown mark karo.","Har role same verified team summary acknowledge kare.","Pending points aur next communication check-in record karo."],
      ["Har role ki current availability aur update status se start karo.","Missing, mismatch ya unconfirmed team info identify karo.","Shared summary read-back karke common understanding confirm karo.","Resolved points aur next check-in mein kya dekhna hai note karo."]
    ],
    note:"Ye sirf role aur information canvas hai. Nodes ki coordinates in-game map ya player positions nahi dikhati."
  };
  const colors=["p1","p2","p3","p4"];
  const points=board===0
    ? [[[104,84],[310,72],[516,84],[310,236]],[[126,104],[310,88],[494,104],[310,218]],[[150,116],[310,104],[470,116],[310,198]],[[126,104],[310,88],[494,104],[310,218]]]
    : [[[112,82],[508,82],[112,226],[508,226]],[[150,90],[470,90],[150,218],[470,218]],[[184,112],[436,112],[184,196],[436,196]],[[150,90],[470,90],[150,218],[470,218]]];
  const nodes=points[step];
  const linkPairs=board===0?[[0,1],[1,2],[1,3],[0,3]]:[[0,1],[1,3],[3,2],[2,0],[0,3]];
  const path=linkPairs.map(([a,b])=>"M"+nodes[a][0]+" "+nodes[a][1]+" L"+nodes[b][0]+" "+nodes[b][1]).join(" ");
  return <article className="p2-card p2-wide p2-whiteboard">
    <div className="p2-card-head p2-board-heading"><div><span>{t.kicker}</span><h3>{t.title}</h3></div><div className="p2-board-counter"><b>{t.badge}</b><em>STEP {step+1} / 4</em></div></div>
    <div className="p2-board-toolbar">{t.boards.map((label,i)=><button key={label} type="button" className={board===i?"active":""} aria-pressed={board===i} onClick={()=>{setBoard(i as 0|1);setStep(0);}}>{label}</button>)}</div>
    <div className="p2-board-visual-wrap">
      <div className="p2-board-canvas">
        <svg className="p2-board-svg" viewBox="0 0 620 310" role="img" aria-label={t.labels[board]+" abstract team information canvas"}>
          <defs><pattern id="p2-p1-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" className="p2-p1-grid-line"/></pattern></defs>
          <rect width="620" height="310" rx="12" fill="url(#p2-p1-grid)"/>
          {board===0?<><rect x="218" y="34" width="184" height="238" rx="10" className="p2-p1-reference"/><path d="M218 112H402M310 34V272" className="p2-p1-reference-line"/></>:<><circle cx="310" cy="155" r="124" className="p2-p1-zone-outer"/><circle cx="310" cy="155" r="78" className="p2-p1-zone-inner"/><circle cx="310" cy="155" r="34" className="p2-p1-zone-core"/></>}
          <text x="310" y="22" textAnchor="middle" className="p2-p1-canvas-label">{t.labels[board]}</text>
          <path d={path} className="p2-p1-links"/>
          {nodes.map(([x,y],i)=><g key={i} className={"p2-p1-node "+colors[i]} style={{transform:"translate("+x+"px, "+y+"px)"}}><circle r={i===1?19:15}/><text y="4" textAnchor="middle">{["P1","P2","P3","P4"][i]}</text></g>)}
          <rect x="225" y="282" width="170" height="20" rx="7" className="p2-p1-hub"/><text x="310" y="295" textAnchor="middle" className="p2-p1-hub-text">{t.hub}</text>
        </svg>
      </div>
      <aside className="p2-p1-role-pills"><small>LIVE ROLE STATUS</small>{t.roles.map((role,i)=><div key={role} className={"p2-p1-role-pill "+colors[i]}><span className="p2-p1-role-dot"/><span className="p2-p1-role-name">{role}</span><b>{t.status[step][i]}</b></div>)}</aside>
    </div>
    <div className="p2-p1-steps">{t.steps.map((label,i)=><button type="button" key={label} className={step===i?"active":""} aria-pressed={step===i} onClick={()=>setStep(i)}><b>{label.slice(0,2)}</b><span>{label.slice(3)}</span></button>)}</div>
    <div className="p2-p1-caption" key={board+"-"+step}><div><small>{t.steps[step]}</small><p>{t.captions[board][step]}</p></div><div className="p2-p1-step-arrows"><button type="button" disabled={step===0} onClick={()=>setStep(v=>Math.max(0,v-1))}>Previous</button><button type="button" disabled={step===3} onClick={()=>setStep(v=>Math.min(3,v+1))}>Next</button></div></div>
    <p className="p2-p1-note">{t.note}</p>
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
      <P2InteractiveWhiteboard language={language}/>
      <article className="p2-card p2-wide"><div className="p2-card-head"><div><span>04 / {t.assessmentKicker}</span><h3>{t.assessmentTitle}</h3><p>{t.assessmentNote}</p></div><em>03</em></div>
        <div className="p2-assessment-row"><div className="p2-self-ratings">{t.dimensions.map((label,i)=><label key={label}><span>{label}</span><input type="range" min="1" max="5" step="1" value={scores[i]} onChange={e=>setScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}/><b>{scores[i]}{t.outOfFive}</b></label>)}</div>
          <div className="p2-scorecard"><b>{t.scorecard}</b><small>{t.scorecardNote}</small>{t.phases.map((label,i)=><label key={label}><span>{label}</span><select value={phaseScores[i]} onChange={e=>setPhaseScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>)}</div>
        </div>
      </article>
      <article className="p2-card"><div className="p2-card-head"><div><span>05 / {t.commsKicker}</span><h3>{recipients[recipientIndex]}</h3></div><em>04</em></div>
        <div className="p2-recipient-tabs">{(["p1","p3","p4","igl"] as Recipient[]).map((id,i)=><button key={id} type="button" className={recipient===id?"active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{["P1","P3","P4","IGL"][i]}</button>)}</div>
        <p className="p2-trigger">{t.triggers[recipientIndex]}</p><div className="p2-callouts">{t.calls[recipientIndex].map(line=><div key={line}><p>“{line}”</p><button type="button" onClick={()=>copyCall(line)}>{copied===line?t.copied:t.copy}</button></div>)}</div>
        <div className="p2-radio"><small>{t.radio}</small><p>{t.radioText}</p></div>
      </article>
      <article className="p2-card"><div className="p2-card-head"><div><span>06 / {t.dailyKicker}</span><h3>{t.dailyTitle}</h3></div><em>05</em></div>
        <div className="p2-completion"><span>{t.drillsTitle}</span><b>{drills.filter(Boolean).length}/5</b><i><span style={{width:completion+"%"}}/></i></div>
        <div className="p2-checks">{t.drills.map((item,i)=><label key={item} className={drills[i]?"is-checked":""}><input type="checkbox" checked={drills[i]} onChange={()=>setDrills(old=>old.map((v,n)=>n===i?!v:v))}/><span>{item}</span></label>)}</div>
        <div className="p2-audit"><small>{t.auditTitle}</small>{t.audits.map((item,i)=><label key={item} className={audit[i]?"is-checked":""}><input type="checkbox" checked={audit[i]} onChange={()=>setAudit(old=>old.map((v,n)=>n===i?!v:v))}/><span>{item}</span></label>)}</div>
      </article>
    </div>
  </section>;
}