import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import "./P2SecondaryRusher.css";

type Language = "en" | "hinglish";
type Phase = "early" | "mid" | "endgame";
type Recipient = "p1" | "p3" | "p4" | "igl";
function useP2StoredState<T>(key:string,initial:T):[T,Dispatch<SetStateAction<T>>]{const [value,setValue]=useState<T>(()=>{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:initial;}catch{return initial;}});useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}},[key,value]);return [value,setValue];}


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


function Radar({language,values}:{language:Language;values:number[]}) {
  const t=copy[language], [active,setActive]=useState(0), [showBenchmark,setShowBenchmark]=useState(false), cx=150, cy=132, radius=82;
  const point=(i:number,score:number)=>{const angle=-Math.PI/2+i*Math.PI*2/5,r=radius*score/100;return [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r];};
  const polygon=values.map((score,i)=>point(i,score).join(",")).join(" ");
  const benchmark=[85,80,85,85,85].map((score,i)=>point(i,score).join(",")).join(" ");
  const short=["Follow-up","Spacing","Support","Cover","Composure"];
  return <div className="p2-radar">
    <svg viewBox="0 0 300 250" role="img" aria-label={t.radarTitle}>
      {[25,50,75,100].map(level=><polygon key={level} points={t.axes.map((_,i)=>point(i,level).join(",")).join(" ")} className="p2-radar-grid"/>)}
      {t.axes.map((axis,i)=>{const p=point(i,100);return <line key={axis} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="p2-axis"/>;})}
      <polygon points={polygon} className="p2-area"/>{showBenchmark&&<polygon points={benchmark} className="p2-benchmark"/>}
      {t.axes.map((axis,i)=>{const p=point(i,values[i]);return <circle key={axis} cx={p[0]} cy={p[1]} r={active===i?6:4} className="p2-dot"/>;})}
      {short.map((label,i)=>{const p=point(i,128);return <text key={label} x={p[0]} y={p[1]} textAnchor="middle" className="p2-axis-label">{label}</text>;})}
    </svg>
    <div className="p2-radar-detail"><strong>{values[active]}<small>/100</small></strong><div><b>{t.axes[active]}</b><p>{t.axisNotes[active]}</p></div></div>
    <button type="button" className="p2-benchmark-toggle" aria-pressed={showBenchmark} onClick={()=>setShowBenchmark(v=>!v)}>{showBenchmark?"Hide":"Compare"} Target Coaching Benchmark</button>
    <div className="p2-pills">{t.axes.map((axis,i)=><button key={axis} type="button" className={active===i?"active":""} aria-pressed={active===i} onClick={()=>setActive(i)}>{axis}</button>)}</div>
    <small className="p2-note">{t.radarNote}</small>
  </div>;
}

type FieldResourcesProps = {
  language: Language;
  drills: readonly string[];
  audits: readonly string[];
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
  const f=fieldCopy[language];
  const [tab,setTab]=useP2StoredState<number>("squad-os:p2:field-tab",0);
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

function P2InteractiveWhiteboard({language}:{language:Language}) {
  const [board,setBoard]=useP2StoredState<0|1>("squad-os:p2:whiteboard:board",0);
  const [step,setStep]=useP2StoredState("squad-os:p2:whiteboard:step",0);
  const [statuses,setStatuses]=useP2StoredState<number[]>("squad-os:p2:whiteboard:statuses",[3,3,3,3]);
  const [events,setEvents]=useP2StoredState<{id:number;role:string;status:string;at:string}[]>("squad-os:p2:whiteboard:events",[]);
  const [replaying,setReplaying]=useState(false);
  const [logOpen,setLogOpen]=useState(false);
  const [snapshotMessage,setSnapshotMessage]=useState("");
  const labels=language==="en"?["Confirmed / Ready","Needs Update","Blocked / Hold","Unknown"]:["Confirm / Ready","Update chahiye","Blocked / Hold","Unknown"];
  const roles=language==="en"?["P1 · Primary update","P2 · Status relay owner","P3 · Support update","P4 · Awareness update"]:["P1 · Main status","P2 · Status relay owner","P3 · Support update","P4 · Awareness update"];
  const steps=language==="en"?["01 Setup","02 Info Check","03 Sync","04 Reset"]:["01 Setup","02 Info Check","03 Sync","04 Reset"];
  const boardNames=language==="en"?["Board A · Compound Info Handoff","Board B · Last-Zone Shared Awareness"]:["Board A · Compound Info Handoff","Board B · Last-Zone Shared Awareness"];
  const descriptions=language==="en"?[
    ["Assign update owners","Separate confirmed information from unknown items","Acknowledge each role update and align the shared summary","Record open items and agree on the next check-in"],
    ["Start a shared status review","Mark changes, gaps and unconfirmed information","Confirm every role has the same current summary","Close resolved items and note what needs review"]
  ]:[
    ["Update owner set karo","Confirmed info aur unknown points alag rakho","Har role update acknowledge karke shared summary sync karo","Open points aur next check-in note karo"],
    ["Shared status review start karo","Changes, gaps aur unconfirmed info mark karo","Confirm karo sabke paas same current summary hai","Resolved points close karo aur next review note karo"]
  ];
  const captions=language==="en"?[
    ["Confirm who owns each update and who needs to receive it.","Mark details as confirmed, pending or unknown before sharing.","Each role acknowledges the same verified team summary.","Record unresolved items and the next communication check-in."],
    ["Start with each role's current availability and update status.","Identify mismatched, missing or unconfirmed team information.","Read back the shared summary and confirm common understanding.","Record what is resolved and what should be checked next."]
  ]:[
    ["Confirm karo kaun update dega aur kisko receive karna hai.","Share karne se pehle details ko confirmed, pending ya unknown mark karo.","Har role same verified team summary acknowledge kare.","Pending points aur next communication check-in record karo."],
    ["Har role ki current availability aur update status se start karo.","Missing, mismatch ya unconfirmed team info identify karo.","Shared summary read-back karke common understanding confirm karo.","Resolved points aur next check-in note karo."]
  ];
  const setRoleStatus=(i:number)=>{const next=(statuses[i]+1)%4;setStatuses(old=>old.map((v,n)=>n===i?next:v));setEvents(old=>[{id:Date.now(),role:["P1","P2","P3","P4"][i],status:labels[next],at:new Date().toLocaleTimeString() },...old].slice(0,12));};
  useEffect(()=>{if(!replaying)return;const timer=window.setInterval(()=>setStep(v=>{if(v>=3){window.clearInterval(timer);setReplaying(false);return 3;}return v+1;}),1450);return()=>window.clearInterval(timer);},[replaying,setStep]);
  const conflict=statuses.includes(0)&&statuses.includes(2);
  const saveSnapshot=()=>{try{localStorage.setItem("squad-os:p2:whiteboard:snapshot",JSON.stringify({board,step,statuses,events,savedAt:new Date().toISOString()}));setSnapshotMessage(language==="en"?"Snapshot saved":"Snapshot save ho gaya");}catch{setSnapshotMessage(language==="en"?"Could not save snapshot":"Snapshot save nahi hua");}};
  const restoreSnapshot=()=>{try{const raw=localStorage.getItem("squad-os:p2:whiteboard:snapshot");if(!raw){setSnapshotMessage(language==="en"?"No snapshot found":"Snapshot nahi mila");return;}const s=JSON.parse(raw);setBoard(s.board===1?1:0);setStep(Math.max(0,Math.min(3,Number(s.step)||0)));setStatuses(Array.isArray(s.statuses)&&s.statuses.length===4?s.statuses:[3,3,3,3]);setEvents(Array.isArray(s.events)?s.events:[]);setSnapshotMessage(language==="en"?"Snapshot restored":"Snapshot restore ho gaya");}catch{setSnapshotMessage(language==="en"?"Snapshot could not be restored":"Snapshot restore nahi hua");}};
  const positions=[[78,100],[242,100],[78,244],[242,244]];
  const colors=["p1","p2","p3","p4"];
  return <article className="p2-card p2-wide p2-whiteboard">
    <div className="p2-card-head p2-board-heading"><div><span>03 / TEAM POSITIONING</span><h3>Interactive 2D Whiteboard</h3><p>{language==="en"?"Abstract role-status and information handoff canvas":"Role status aur information handoff ka abstract canvas"}</p></div><div className="p2-board-counter"><b>4 STEP REVIEW</b><em>STEP {step+1} / 4</em></div></div>
    <div className="p2-board-toolbar">{boardNames.map((name,i)=><button key={name} type="button" className={board===i?"active":""} aria-pressed={board===i} onClick={()=>{setBoard(i as 0|1);setStep(0);}}>{name}</button>)}</div>
    <div className="p2-board-visual-wrap">
      <div className="p2-board-canvas">
        <svg className="p2-board-svg p2-board-compact" viewBox="0 0 320 350" role="img" aria-label="Abstract four-role information handoff board">
          <defs><pattern id="p2-p1-grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" className="p2-p1-grid-line"/></pattern></defs>
          <rect width="320" height="350" rx="12" fill="url(#p2-p1-grid)"/>
          {board===0?<><rect x="24" y="44" width="272" height="260" rx="12" className="p2-p1-reference"/><path d="M24 174H296M160 44V304" className="p2-p1-reference-line"/></>:<><circle cx="160" cy="174" r="132" className="p2-p1-zone-outer"/><circle cx="160" cy="174" r="88" className="p2-p1-zone-inner"/><circle cx="160" cy="174" r="42" className="p2-p1-zone-core"/></>}
          <text x="160" y="27" textAnchor="middle" className="p2-p1-canvas-label">{board===0?"COMPOUND INFO":"SHARED TEAM AWARENESS"}</text>
          <path d="M78 100L242 100L242 244L78 244Z M78 100L160 174L242 100 M78 244L160 174L242 244" className="p2-p1-links"/>
          <rect x="106" y="157" width="108" height="34" rx="8" className="p2-p1-hub"/><text x="160" y="178" textAnchor="middle" className="p2-p1-hub-text">SHARED INFO</text>
          {positions.map(([x,y],i)=><g key={i} className={"p2-p1-node "+colors[i]+" p2-node-clickable status-"+statuses[i]} transform={"translate("+x+" "+y+")"} role="button" tabIndex={0} aria-label={"Change "+["P1","P2","P3","P4"][i]+" status"} onClick={()=>setRoleStatus(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setRoleStatus(i);}}}><circle r={i===1?18:15}/><text y="4" textAnchor="middle">{["P1","P2","P3","P4"][i]}</text></g>)}
          <text x="160" y="330" textAnchor="middle" className="p2-p1-canvas-label">P4 · MAIN IGL  /  P1 · 2ND IGL</text>
        </svg>
      </div>
      <aside className="p2-p1-role-pills"><small>LIVE ROLE STATUS · TAP TO EDIT</small>{roles.map((role,i)=><button type="button" key={role} className={"p2-p1-role-pill "+colors[i]+" status-"+statuses[i]} onClick={()=>setRoleStatus(i)}><span className="p2-p1-role-dot"/><span className="p2-p1-role-name">{role}</span><b>{labels[statuses[i]]}</b>{i===3?<em>P4 · Main IGL</em>:i===0?<em>P1 · 2nd IGL</em>:null}</button>)}</aside>
    </div>
    {conflict&&<div className="p2-conflict" role="alert">NEEDS CONFIRMATION · {language==="en"?"Confirmed and blocked statuses coexist":"Confirmed aur blocked status ek saath hain"}</div>}
    <div className="p2-p1-steps">{steps.map((label,i)=><button type="button" key={label} className={step===i?"active":""} aria-pressed={step===i} onClick={()=>setStep(i)}><b>{label.slice(0,2)}</b><span>{label.slice(3)}</span></button>)}</div>
    <div className="p2-p1-caption"><div><small>{steps[step]}</small><h4>{descriptions[board][step]}</h4><p>{captions[board][step]}</p></div><div className="p2-p1-step-arrows"><button type="button" onClick={()=>setReplaying(v=>!v)}>{replaying?"Pause Replay":"Replay Flow"}</button><button type="button" disabled={step===0} onClick={()=>setStep(v=>Math.max(0,v-1))}>Previous</button><button type="button" disabled={step===3} onClick={()=>setStep(v=>Math.min(3,v+1))}>Next</button></div></div>
    <div className="p2-snapshot-controls"><button type="button" onClick={saveSnapshot}>Save Snapshot</button><button type="button" onClick={restoreSnapshot}>Restore Snapshot</button><span aria-live="polite">{snapshotMessage}</span><button type="button" onClick={()=>setLogOpen(v=>!v)} aria-expanded={logOpen}>Status Event Log · {events.length}</button></div>
    {logOpen&&<div className="p2-event-log"><b>Recent status changes</b>{events.length?events.map(e=><p key={e.id}><strong>{e.role}</strong> → {e.status}<time>{e.at}</time></p>):<small>No status changes yet.</small>}</div>}
    <p className="p2-p1-note">{language==="en"?"Abstract role and information diagram. Node placement is decorative and does not represent player positions, distances or combat instructions.":"Ye abstract role aur information diagram hai. Nodes ki placement decorative hai; ye player position, distance ya combat instruction nahi hai."}</p>
  </article>;
}




function CommunicationMix({language}:{language:Language}){const [phase,setPhase]=useState(0);const data=[[42,33,25],[38,35,27],[34,30,36]];const names=["Status Relay & ACK","Coordination / Hold Calls","IGL Summary / Clarification"];const colors=["#57C785","#E7B84B","#6D9CFF"];const values=data[phase];let offset=0;const segments=values.map((v,i)=>{const start=offset,part=v;offset+=part;return {v,start,part,color:colors[i]};});return <div className="p2-mix"><div className="p2-mix-head"><b>Communication & Handoff Mix</b><small>{language==="en"?"Illustrative coaching balance · not match telemetry":"Example coaching balance · live match data nahi"}</small></div><div className="p2-mix-tabs">{["Early Game","Mid Rotation","Endgame"].map((x,i)=><button type="button" key={x} className={phase===i?"active":""} onClick={()=>setPhase(i)}>{x}</button>)}</div><div className="p2-mix-body"><div className="p2-donut" style={{background:"conic-gradient("+segments.map(s=>s.color+" "+s.start+"% "+(s.start+s.part)+"%").join(",")+")"}}><div><b>100%</b><small>phase mix</small></div></div><div className="p2-mix-legend">{segments.map((s,i)=><div key={names[i]}><i style={{background:s.color}}/><span>{names[i]}</span><b>{s.v}%</b></div>)}</div></div><div className="p2-quality-gauge"><div><span>{language==="en"?"Status handoff quality":"Status handoff quality"}</span><b>{Math.round((values[0]+values[2])/2)}%</b></div><i><span style={{width:Math.round((values[0]+values[2])/2)+"%"}}/></i></div></div>}


function P2CallComposer({language,onCopy}:{language:Language;onCopy:(value:string)=>void}) {
  const [tag,setTag]=useState("STATUS");
  const [recipient,setRecipient]=useState("P1");
  const [message,setMessage]=useState("");
  const [savedCalls,setSavedCalls]=useP2StoredState<{tag:string;recipient:string;message:string;at:string}[]>("squad-os:p2:custom-calls",[]);
  const en=language==="en";
  const labels=["STATUS","CONFIRMED","UNKNOWN","HANDOFF","ACK","CORRECTION","DECISION","CHECK-IN"];
  const definitions=en?["Current status","Verified information","Not yet verified","Transfer update ownership","Message received","Correct earlier update","IGL final call","Next review point"]:["Current status","Verified info","Abhi confirm nahi","Update handoff","Message mil gaya","Pehle update ko correct karo","IGL ki final call","Next check-in"];
  const save=()=>{if(!message.trim())return;setSavedCalls(old=>[{tag,recipient,message:message.trim(),at:new Date().toLocaleTimeString()},...old].slice(0,10));setMessage("");};
  return <div className="p2-call-composer">
    <small>{en?"SMART CALL COMPOSER":"SMART CALL COMPOSER"}</small>
    <div className="p2-composer-fields">
      <select value={tag} onChange={e=>setTag(e.target.value)} aria-label="Call tag">{labels.map(x=><option key={x}>{x}</option>)}</select>
      <select value={recipient} onChange={e=>setRecipient(e.target.value)} aria-label="Call recipient">{["P1","P3","P4","IGL"].map(x=><option key={x}>{x}</option>)}</select>
    </div>
    <textarea rows={2} value={message} onChange={e=>setMessage(e.target.value)} placeholder={en?"Write a short factual update":"Short aur factual update likho"}/>
    <div className="p2-composer-actions"><button type="button" onClick={()=>{if(message.trim())onCopy("["+tag+"] TO "+recipient+": "+message.trim());}}>{en?"Copy Call":"Call Copy karo"}</button><button type="button" onClick={save}>{en?"Save Custom Call":"Custom Call Save karo"}</button></div>
    <details className="p2-call-dictionary"><summary>{en?"Role Boundaries & Call Dictionary":"Role Boundaries aur Call Dictionary"}</summary>
      <p><b>{en?"Owns:":"P2 ki zimmedari:"}</b> {en?"Status relay, confirmation and unknown tagging.":"Status relay, confirmation aur unknown tagging."} <b>{en?"Avoids:":"Avoid:"}</b> {en?"Guessing facts or overriding IGL final calls.":"Guess ko fact bolna ya IGL ki final call override karna."}</p>
      <div>{labels.map((x,i)=><span key={x}><b>{x}</b><small>{definitions[i]}</small></span>)}</div>
    </details>
    {savedCalls.length>0&&<div className="p2-saved-calls"><b>{en?"Saved custom calls":"Saved custom calls"}</b>{savedCalls.slice(0,3).map((x,i)=><button key={x.at+"-"+i} type="button" onClick={()=>onCopy("["+x.tag+"] TO "+x.recipient+": "+x.message)}><span>{x.tag} → {x.recipient}</span><small>{x.message}</small></button>)}</div>}
  </div>;
}

\nexport default function P2SecondaryRusher({language="en"}:{language?:Language}) {
  const t=copy[language], [phase,setPhase]=useP2StoredState<Phase>("squad-os:p2:phase","early"), [recipient,setRecipient]=useP2StoredState<Recipient>("squad-os:p2:recipient","p1");
  const [scores,setScores]=useP2StoredState<number[]>("squad-os:p2:scores",[3,3,3,3,3]), [phaseScores,setPhaseScores]=useP2StoredState<number[]>("squad-os:p2:phase-scores",[3,3,3]);
  const [drills,setDrills]=useP2StoredState<boolean[]>("squad-os:p2:drills",[false,false,false,false,false]), [audit,setAudit]=useP2StoredState<boolean[]>("squad-os:p2:audit",[false,false,false,false,false]), [copied,setCopied]=useState("");
  const phaseIndex=phaseKeys.indexOf(phase), recipientIndex=(["p1","p3","p4","igl"] as Recipient[]).indexOf(recipient);
  const copyCall=(value:string)=>{if(navigator.clipboard?.writeText) void navigator.clipboard.writeText(value).then(()=>setCopied(value));};
  const recipients=[t.toP1,t.toP3,t.toP4,t.toIgl];
  const practiceRate=(drills.filter(Boolean).length+audit.filter(Boolean).length)/10;
  const radarValues=scores.map(score=>Math.round(Math.min(100,Math.max(0,(score/5)*75+(phaseScores.reduce((a,b)=>a+b,0)/15)*15+practiceRate*10))));
  return <section className="p2-dashboard" aria-label="P2 Secondary Rusher" data-language={language}>
    <header className="p2-heading"><div><span className="p2-eyebrow">{t.eyebrow}</span><h2>{t.title}</h2><p>{t.subtitle}</p></div><span className="p2-status"><i/>{t.status}</span></header>
    <div className="p2-kpis">
      <article><small>{t.mission}</small><b>{t.missionText}</b></article><article><small>{t.partner}</small><b>{t.partnerText}</b></article><article><small>{t.command}</small><b>{t.commandText}</b></article>
    </div>
    <div className="p2-grid">
      <article className="p2-card"><div className="p2-card-head"><div><span>01 / {t.radarKicker}</span><h3>{t.radarTitle}</h3></div><em>01</em></div><Radar language={language} values={radarValues}/></article>
      <article className="p2-card"><div className="p2-card-head"><div><span>02 / {t.phaseKicker}</span><h3>{t.phaseTitle}</h3></div><em>02</em></div>
        <div className="p2-phase-tabs">{phaseKeys.map((key,i)=><button key={key} type="button" className={phase===key?"active":""} aria-pressed={phase===key} onClick={()=>setPhase(key)}>{[t.early,t.mid,t.endgame][i]}</button>)}</div>
        <div className="p2-phase-graph"><div className="p2-graph-bars">{[58,72,86].map((height,i)=><button type="button" key={i} aria-label={phaseKeys[i]} onClick={()=>setPhase(phaseKeys[i])} className={phaseIndex===i?"selected":""}><i style={{height:height+"%"}}/><span>{["E","M","L"][i]}</span></button>)}</div>
          <div className="p2-phase-copy"><small>{t.official}</small><b>{t.priorities[phaseIndex]}</b><p>{t.officialText[phaseIndex]}</p><small>{t.scrim}</small><p>{t.scrimText[phaseIndex]}</p></div>
        </div>
        <CommunicationMix language={language}/>
      </article>
      <P2InteractiveWhiteboard language={language}/>
      <article className="p2-card p2-wide"><div className="p2-card-head"><div><span>03 / {t.assessmentKicker}</span><h3>{t.assessmentTitle}</h3><p>{t.assessmentNote}</p></div><em>03</em></div>
        <div className="p2-assessment-row"><div className="p2-self-ratings">{t.dimensions.map((label,i)=><label key={label}><span>{label}</span><input type="range" min="1" max="5" step="1" value={scores[i]} onChange={e=>setScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}/><b>{scores[i]}{t.outOfFive}</b></label>)}</div>
          <div className="p2-scorecard"><b>{t.scorecard}</b><small>{t.scorecardNote}</small>{t.phases.map((label,i)=><label key={label}><span>{label}</span><select value={phaseScores[i]} onChange={e=>setPhaseScores(old=>old.map((v,n)=>n===i?Number(e.target.value):v))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>)}</div>
        </div>
      </article>
      <article className="p2-card"><div className="p2-card-head"><div><span>04 / {t.commsKicker}</span><h3>{recipients[recipientIndex]}</h3></div><em>04</em></div>
        <div className="p2-recipient-tabs">{(["p1","p3","p4","igl"] as Recipient[]).map((id,i)=><button key={id} type="button" className={recipient===id?"active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{["P1","P3","P4","IGL"][i]}</button>)}</div>
        <p className="p2-trigger">{t.triggers[recipientIndex]}</p><div className="p2-callouts">{t.calls[recipientIndex].map(line=><div key={line}><p>“{line}”</p><button type="button" onClick={()=>copyCall(line)}>{copied===line?t.copied:t.copy}</button></div>)}</div>
        <P2CallComposer language={language} onCopy={copyCall}/><div className="p2-radio"><small>{t.radio}</small><p>{t.radioText}</p></div>
      </article>
      <FieldResources language={language} drills={t.drills} audits={t.audits} drillDone={drills} auditDone={audit} onToggleDrill={i=>setDrills(old=>old.map((v,n)=>n===i?!v:v))} onToggleAudit={i=>setAudit(old=>old.map((v,n)=>n===i?!v:v))}/>
    </div>
  </section>;
}