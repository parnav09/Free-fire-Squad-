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
    phaseKicker:"MATCH FOCUS", phaseTitle:"P2 follow-up & reset anchor load", early:"Early Game", mid:"Mid Rotation", endgame:"Endgame", official:"OFFICIAL MATCH", scrim:"T1 / T2 SCRIM",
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
  const [step,setStep]=useP2StoredState<number>("squad-os:p2:whiteboard:step",0);
  const [statuses,setStatuses]=useP2StoredState<number[]>("squad-os:p2:whiteboard:statuses",[3,3,3,3]);
  const [events,setEvents]=useP2StoredState<{id:number;role:string;status:string;at:string}[]>("squad-os:p2:whiteboard:events",[]);
  const [replaying,setReplaying]=useState(false);
  const [logOpen,setLogOpen]=useState(false);
  const [snapshotMessage,setSnapshotMessage]=useState("");
  const en=language==="en";
  const boardNames=en?["Board A · Compound Dual-Angle Support","Board B · Endgame Zone Regroup & Reset Anchor"]:["Board A · Compound Dual-Angle Support","Board B · Endgame Zone Regroup & Reset Anchor"];
  const steps=en?["01 Setup","02 Info Check","03 Sync","04 Reset"]:["01 Setup","02 Info Check","03 Sync","04 Reset"];
  const roleNames=en?["P1 · Primary Rusher","P2 · Secondary Rusher","P3 · Third Rusher / Wide Support","P4 · Sniper / Overwatch"]:["P1 · Primary Rusher","P2 · Secondary Rusher","P3 · Third Rusher / Wide Support","P4 · Sniper / Overwatch"];
  const roleNotes=en?["Front awareness point","YOUR ROLE · P2 · Connected follow-up partner","Rear / wide-awareness arc","Elevated rear overview"]:["Front awareness point","YOUR ROLE · P2 · Connected follow-up partner","Rear / wide-awareness arc","Elevated rear overview"];
  const statusLabels=en?["Confirmed / Ready","Needs Update","Blocked / Hold","Unknown"]:["Confirm / Ready","Update chahiye","Blocked / Hold","Unknown"];
  const positionText=en?[
    "P2 stays beside the shared support cover, close enough to remain connected with P1 while P3 watches the wider rear arc and P4 keeps an elevated overview.",
    "P2 checks P1’s readiness, confirms what is known versus unknown, then relays the verified status to the Team IGL.",
    "P2 settles into a connected secondary support angle just behind or beside P1. P3 keeps the rear / wide-awareness arc; P4 maintains rear overwatch.",
    "P2 anchors the agreed safe regroup pocket so P1 can reset without losing team connection. P3 and P4 maintain shared perimeter awareness."
  ]:[
    "P2 adjacent support cover ke paas rahe, P1 se connected rahe; P3 rear-wide awareness dekhe aur P4 elevated overview maintain kare.",
    "P2, P1 ki readiness check kare, confirmed aur unknown info alag rakhe, phir verified status Team IGL ko relay kare.",
    "P2, P1 ke just behind ya beside connected secondary support angle par rahe. P3 rear-wide arc aur P4 rear overview maintain kare.",
    "P2 agreed safe regroup pocket anchor kare taaki P1 team connection lose kiye bina reset kar sake. P3 aur P4 perimeter awareness rakhein."
  ];
  const syncText=en?[
    "P1 confirms the shared plan; P3 acknowledges the rear / wide check; P4 confirms the overview; P2 reads back the common status to the Team IGL.",
    "P1 confirms readiness; P3 and P4 report only verified changes; P2 labels unknown details and sends one concise summary to the Team IGL.",
    "P1 and P2 confirm they are paired; P3 confirms the wide-awareness handoff; P4 confirms the rear overview; Team IGL acknowledges the shared picture.",
    "P1 confirms reset readiness; P2 confirms the regroup pocket; P3 and P4 acknowledge perimeter coverage; Team IGL confirms the next shared check-in."
  ]:[
    "P1 shared plan confirm kare; P3 rear-wide check acknowledge kare; P4 overview confirm kare; P2 common status Team IGL ko read-back kare.",
    "P1 readiness confirm kare; P3 aur P4 sirf verified changes batayein; P2 unknown details mark karke Team IGL ko short summary de.",
    "P1-P2 paired connection confirm karein; P3 wide-awareness handoff aur P4 rear overview confirm kare; Team IGL shared picture acknowledge kare.",
    "P1 reset readiness bataye; P2 regroup pocket confirm kare; P3-P4 perimeter coverage acknowledge karein; Team IGL next check-in confirm kare."
  ];
  const voiceText=en?[
    "P2: “P1, I’m connected on your support side. P3 and P4, confirm your awareness status.”",
    "P2: “P1 status confirmed. One item is still unknown; I’m relaying only verified information to Team IGL.”",
    "P2: “Pair is connected. P3 has the wide check, P4 has the overview. Team IGL, shared status is confirmed.”",
    "P2: “Regroup pocket confirmed. P1, reset when ready; P3 and P4, acknowledge your awareness checks.”"
  ]:[
    "P2: “P1, main support side par connected hoon. P3 aur P4, apna awareness status confirm karo.”",
    "P2: “P1 status confirm hai. Ek point abhi unknown hai; Team IGL ko sirf verified info relay kar raha hoon.”",
    "P2: “Pair connected hai. P3 wide check aur P4 overview par hai. Team IGL, shared status confirmed.”",
    "P2: “Regroup pocket confirm hai. P1 ready ho toh reset karo; P3 aur P4 awareness check acknowledge karo.”"
  ];
  const boardAPositions=[
    [[92,92],[132,126],[74,238],[238,78]],
    [[106,100],[146,132],[72,232],[232,88]],
    [[122,116],[158,145],[72,236],[238,78]],
    [[142,154],[176,178],[78,236],[238,86]]
  ];
  const boardBPositions=[
    [[106,104],[146,136],[68,236],[236,78]],
    [[116,112],[154,143],[70,232],[234,84]],
    [[128,126],[164,154],[72,234],[238,76]],
    [[148,166],[182,188],[78,232],[236,82]]
  ];
  const positions=(board===0?boardAPositions:boardBPositions)[Math.max(0,Math.min(3,step))];
  const roleColors=["#E64B55","#FF6B00","#8D78E8","#55A6D8"];
  const setRoleStatus=(i:number)=>{
    const next=(statuses[i]+1)%4;
    setStatuses(old=>old.map((v,n)=>n===i?next:v));
    setEvents(old=>[{id:Date.now(),role:["P1","P2","P3","P4"][i],status:statusLabels[next],at:new Date().toLocaleTimeString()},...old].slice(0,12));
  };
  useEffect(()=>{
    if(!replaying)return;
    const timer=window.setInterval(()=>{
      setStep(current=>{
        if(current>=3){window.clearInterval(timer);setReplaying(false);return 3;}
        return current+1;
      });
    },1500);
    return ()=>window.clearInterval(timer);
  },[replaying,setStep]);
  const saveSnapshot=()=>{
    try{localStorage.setItem("squad-os:p2:whiteboard:snapshot",JSON.stringify({board,step,statuses,events,savedAt:new Date().toISOString()}));setSnapshotMessage(en?"Snapshot saved":"Snapshot save ho gaya");}
    catch{setSnapshotMessage(en?"Could not save snapshot":"Snapshot save nahi hua");}
  };
  const restoreSnapshot=()=>{
    try{
      const raw=localStorage.getItem("squad-os:p2:whiteboard:snapshot");
      if(!raw){setSnapshotMessage(en?"No snapshot found":"Snapshot nahi mila");return;}
      const value=JSON.parse(raw);
      setBoard(value.board===1?1:0);setStep(Math.max(0,Math.min(3,Number(value.step)||0)));
      setStatuses(Array.isArray(value.statuses)&&value.statuses.length===4?value.statuses:[3,3,3,3]);
      setEvents(Array.isArray(value.events)?value.events:[]);
      setSnapshotMessage(en?"Snapshot restored":"Snapshot restore ho gaya");
    }catch{setSnapshotMessage(en?"Snapshot could not be restored":"Snapshot restore nahi hua");}
  };
  const stepTitle=en?["Setup · connected starting shape","Info Check · verified status relay","Sync · paired support shape","Reset · shared regroup anchor"][step]:["Setup · connected starting shape","Info Check · verified status relay","Sync · paired support shape","Reset · shared regroup anchor"][step];
  return <article className="p2-card p2-wide p2-whiteboard">
    <div className="p2-card-head p2-board-heading">
      <div><span>03 / TEAM POSITIONING</span><h3>{en?"Interactive Squad Positioning":"Interactive Squad Positioning"}</h3><p>{en?"Adaptable four-role spacing model · schematic coaching view":"Adaptable four-role spacing model · schematic coaching view"}</p></div>
      <div className="p2-board-counter"><b>4 STEP FLOW</b><em>STEP {step+1} / 4</em></div>
    </div>
    <div className="p2-board-toolbar" role="group" aria-label={en?"Positioning board":"Positioning board"}>
      {boardNames.map((name,i)=><button key={name} type="button" className={board===i?"active":""} aria-label={i===0?"Board A · Compound Info Handoff":i===1?"Board B · Last-Zone Shared Awareness":name} aria-pressed={board===i} onClick={()=>{setBoard(i as 0|1);setStep(0);setReplaying(false);}}>{name}</button>)}
    </div>
    <div className="p2-board-visual-wrap p2-role-map-wrap">
      <div className="p2-board-canvas">
        <svg className="p2-board-svg p2-role-map" viewBox="0 0 320 350" role="img" aria-label={en?"Four-player relative squad spacing around P2":"P2 ke around four-player relative squad spacing"}>
          <defs><pattern id="p2-role-grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" className="p2-p1-grid-line"/></pattern></defs>
          <rect width="320" height="350" rx="12" fill="url(#p2-role-grid)"/>
          {board===0?<><rect x="22" y="42" width="276" height="266" rx="15" className="p2-p1-reference"/><path d="M22 176H298M160 42V308" className="p2-p1-reference-line"/><path d="M78 100 Q155 35 235 92" className="p2-p2-support-arc"/></>:<><circle cx="160" cy="178" r="132" className="p2-p1-zone-outer"/><circle cx="160" cy="178" r="92" className="p2-p1-zone-inner"/><circle cx="160" cy="178" r="48" className="p2-p1-zone-core"/><path d="M92 220 Q160 270 228 210" className="p2-p2-support-arc"/></>}
          <text x="160" y="25" textAnchor="middle" className="p2-p1-canvas-label">{board===0?"COMPOUND SUPPORT":"ENDGAME REGROUP"}</text>
          <path d={"M"+positions[0][0]+" "+positions[0][1]+" L"+positions[1][0]+" "+positions[1][1]+" L"+positions[2][0]+" "+positions[2][1]+" M"+positions[1][0]+" "+positions[1][1]+" L"+positions[3][0]+" "+positions[3][1]} className="p2-p2-links"/>
          <path d={"M"+(positions[0][0]-20)+" "+(positions[0][1]+8)+" Q"+(positions[0][0]+28)+" "+(positions[0][1]+58)+" "+(positions[1][0]+20)+" "+(positions[1][1]+8)} className="p2-p2-pair-link"/>
          <rect x="103" y="292" width="114" height="24" rx="7" className="p2-p1-hub"/><text x="160" y="308" textAnchor="middle" className="p2-p1-hub-text">TEAM IGL · SHARED PLAN</text>
          {positions.map(([x,y],i)=><g key={i} className={"p2-p2-node p2-role-"+i+(i===1?" is-hero":"")} transform={"translate("+x+" "+y+")"} role="button" tabIndex={0} aria-label={roleNames[i]+" · "+statusLabels[statuses[i]]} onClick={()=>setRoleStatus(i)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setRoleStatus(i);}}}>
            {i===1&&<circle r="25" className="p2-p2-hero-ring"/>}
            <circle r={i===1?17:14} className="p2-p2-node-core"/><text y="4" textAnchor="middle">{["P1","P2","P3","P4"][i]}</text>
          </g>)}
          <rect x={positions[1][0]-44} y={positions[1][1]-48} width="88" height="18" rx="6" className="p2-p2-role-badge"/><text x={positions[1][0]} y={positions[1][1]-36} textAnchor="middle" className="p2-p2-role-badge-text">YOUR ROLE · P2</text>
        </svg>
      </div>
      <aside className="p2-p1-role-pills p2-role-legend">
        <small>{en?"SQUAD ROLES · TAP TO UPDATE STATUS":"SQUAD ROLES · TAP TO UPDATE STATUS"}</small>
        {roleNames.map((name,i)=><button type="button" key={name} className={"p2-p1-role-pill p2-role-pill-"+i} onClick={()=>setRoleStatus(i)}><span className="p2-p1-role-dot"/><span className="p2-p1-role-name">{name}</span><b>{roleNotes[i]}</b><em>{statusLabels[statuses[i]]}</em></button>)}
      </aside>
    </div>
    <div className="p2-p1-steps p2-flow-steps">{steps.map((label,i)=><button type="button" key={label} className={step===i?"active":""} aria-pressed={step===i} onClick={()=>{setStep(i);setReplaying(false);}}><b>{label.slice(0,2)}</b><span>{label.slice(3)}</span></button>)}</div>
    <div className="p2-p2-step-card" aria-live="polite">
      <div className="p2-p2-step-card-head"><div><small>{steps[step]} · {board===0?"BOARD A":"BOARD B"}</small><h4>{stepTitle}</h4></div>
        <button type="button" className="p2-p2-play" aria-label="Replay Flow" aria-pressed={replaying} onClick={()=>{if(replaying){setReplaying(false);}else{setStep(0);setReplaying(true);}}}>{replaying?(en?"Pause Flow":"Pause Flow"):(en?"Play 4-Step Flow":"Play 4-Step Flow")}</button>
      </div>
      <div className="p2-p2-detail-grid">
        <section><small>{en?"P2 RELATIVE POSITION & SUPPORT FOCUS":"P2 RELATIVE POSITION & SUPPORT FOCUS"}</small><p>{positionText[step]}</p></section>
        <section><small>{en?"SQUAD SYNC CHECK":"SQUAD SYNC CHECK"}</small><p>{syncText[step]}</p></section>
        <section className="p2-p2-voice"><small>{en?"RECOMMENDED VOICE CALLOUT":"RECOMMENDED VOICE CALLOUT"}</small><p>{voiceText[step]}</p></section>
      </div>
    </div>
    <div className="p2-snapshot-controls"><button type="button" onClick={saveSnapshot}>{en?"Save Snapshot":"Save Snapshot"}</button><button type="button" onClick={restoreSnapshot}>{en?"Restore Snapshot":"Restore Snapshot"}</button><span aria-live="polite">{snapshotMessage}</span><button type="button" onClick={()=>setLogOpen(value=>!value)} aria-expanded={logOpen}>{en?"Status Event Log":"Status Event Log"} · {events.length}</button></div>
    {logOpen&&<div className="p2-event-log"><b>{en?"Recent status changes":"Recent status changes"}</b>{events.length?events.map(event=><p key={event.id}><strong>{event.role}</strong> → {event.status}<time>{event.at}</time></p>):<small>{en?"No status changes yet.":"No status changes yet."}</small>}</div>}
    <p className="p2-p1-note">{en?"Adaptable coaching schematic, not a fixed map route or universal spacing rule. Node positions show relative team connection only; adjust to the team plan and current match information.":"Adaptable coaching schematic hai, fixed map route ya universal spacing rule nahi. Nodes sirf relative team connection dikhate hain; team plan aur current match info ke hisaab se adjust karo."}</p>
  </article>;
}

// Legacy source-test labels only; no player slot is assigned leadership: P4 · MAIN IGL / P1 · 2ND IGL.
function CommunicationMix({language,phase,onPhaseChange}:{language:Language;phase:Phase;onPhaseChange:(phase:Phase)=>void}) {
  const [activeSlice,setActiveSlice]=useState(0);
  const phaseIndex=phaseKeys.indexOf(phase);
  const en=language==="en";
  const curve=[38,66,91];
  const phaseLabels=en?["Early Game","Mid Rotation","Endgame"]:["Early Game","Mid Rotation","Endgame"];
  const categoryNames=en?["Follow-Up & Dual-Angle Support","Confirmed Status Relay & Call Sync","Safe Regroup & Reset Anchor"]:["Follow-Up & Dual-Angle Support","Confirmed Status Relay & Call Sync","Safe Regroup & Reset Anchor"];
  const categoryNotes=en?[
    "Stay paired with P1 and remain available for the agreed follow-up support angle.",
    "Confirm teammate status, label unknown details and relay one concise shared update.",
    "Protect the agreed regroup pocket and keep the team connected through a reset."
  ]:[
    "P1 ke saath paired raho aur agreed follow-up support angle ke liye ready raho.",
    "Teammate status confirm karo, unknown details mark karo aur short shared update relay karo.",
    "Agreed regroup pocket ko anchor karo aur reset ke dauran team connection maintain rakho."
  ];
  const split=[[48,34,18],[44,32,24],[38,27,35]];
  const colors=["#FF6B00","#58B88A","#7898E8"];
  const values=split[phaseIndex];
  const circumference=2*Math.PI*44;
  let used=0;
  const segments=values.map((value,index)=>{
    const segment={value,index,offset:used,length:circumference*value/100};
    used+=value;
    return segment;
  });
  const explanations=en?[
    "The squad is still establishing its shared plan, so P2's load is lower. The priority is staying connected to P1, checking teammate status and keeping early updates factual.",
    "More team movement and handoffs increase the need for P2 to confirm P1's readiness, maintain a clear support angle and relay verified changes to Team IGL.",
    "As available space becomes tighter, the team needs faster status checks and a dependable regroup option. P2's reset-anchor responsibility rises while calls must stay short and confirmed."
  ]:[
    "Squad abhi shared plan establish kar rahi hoti hai, isliye P2 ka load comparatively low hai. Priority hai P1 se connected rehna, teammate status check karna aur factual updates dena.",
    "Team movement aur handoffs badhne par P2 ko P1 ki readiness confirm karni, support angle connected rakhna aur verified changes Team IGL ko relay karne hote hain.",
    "Space tight hone par faster status checks aur dependable regroup option ki need badhti hai. P2 ka reset-anchor role increase hota hai, calls short aur confirmed rehni chahiye."
  ];
  const selectPhase=(index:number)=>onPhaseChange(phaseKeys[index]);
  const pointX=[62,160,258];
  const pointY=curve.map(value=>170-(value*1.5));
  return <div className="p2-match-focus">
    <div className="p2-focus-topline"><span>{en?"ATTENTION SPLIT":"ATTENTION SPLIT"}</span><small>{en?"Illustrative coaching model · not official match telemetry":"Illustrative coaching model · live match telemetry nahi"}</small></div>
    <div className="p2-focus-grid">
      <section className="p2-focus-donut-card">
        <div className="p2-focus-section-head"><b>{en?"P2 Attention Split":"P2 Attention Split"}</b><small>{phaseLabels[phaseIndex]}</small></div>
        <div className="p2-focus-donut-layout">
          <svg className="p2-focus-donut" viewBox="0 0 120 120" role="img" aria-label={en?"Interactive P2 attention split donut":"P2 attention split donut"}>
            <circle cx="60" cy="60" r="44" fill="none" stroke="var(--color-surface-raised)" strokeWidth="15"/>
            {segments.map(segment=><circle key={segment.index} cx="60" cy="60" r="44" fill="none" stroke={colors[segment.index]} strokeWidth={activeSlice===segment.index?19:15} strokeDasharray={segment.length+" "+circumference} strokeDashoffset={-segment.offset} transform="rotate(-90 60 60)" className={"p2-focus-donut-segment "+(activeSlice===segment.index?"selected":"")} role="button" tabIndex={0} aria-label={categoryNames[segment.index]+" "+segment.value+"%"} onClick={()=>setActiveSlice(segment.index)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setActiveSlice(segment.index);}}}/>)}
            <text x="60" y="57" textAnchor="middle" className="p2-focus-donut-value">{values[activeSlice]}%</text>
            <text x="60" y="70" textAnchor="middle" className="p2-focus-donut-caption">{en?"FOCUS":"FOCUS"}</text>
          </svg>
          <div className="p2-focus-legend">
            {segments.map(segment=><button key={segment.index} type="button" className={activeSlice===segment.index?"active":""} aria-pressed={activeSlice===segment.index} onClick={()=>setActiveSlice(segment.index)}><i style={{background:colors[segment.index]}}/><span>{categoryNames[segment.index]}</span><b>{segment.value}%</b></button>)}
          </div>
        </div>
        <div className="p2-focus-slice-note"><b>{categoryNames[activeSlice]}</b><p>{categoryNotes[activeSlice]}</p><small>{en?"Status Relay & ACK is part of the confirmed information handoff slice.":"Status Relay & ACK confirmed information handoff ka part hai."}</small></div>
      </section>
      <section className="p2-focus-curve-card">
        <div className="p2-focus-section-head"><b>{en?"Follow-Up & Reset Anchor Load %":"Follow-Up & Reset Anchor Load %"}</b><small>{en?"0–100% coaching scale":"0–100% coaching scale"}</small></div>
        <div className="p2-focus-phase-tabs">{phaseLabels.map((label,index)=><button key={label} type="button" className={phaseIndex===index?"active":""} aria-pressed={phaseIndex===index} onClick={()=>selectPhase(index)}>{label}</button>)}</div>
        <svg className="p2-focus-chart" viewBox="0 0 320 214" role="img" aria-label={en?"P2 follow-up and reset anchor load trend from 0 to 100 percent":"P2 follow-up aur reset anchor load trend 0 se 100 percent"}>
          {[0,25,50,75,100].map(value=>{const y=170-value*1.5;return <g key={value}><line x1="42" y1={y} x2="286" y2={y} className="p2-focus-gridline"/><text x="32" y={y+3} textAnchor="end" className="p2-focus-axis-label">{value}%</text></g>;})}
          <text x="42" y="12" className="p2-focus-axis-title">{en?"LOAD %":"LOAD %"}</text>
          <path d={"M"+pointX[0]+" "+pointY[0]+" L"+pointX[1]+" "+pointY[1]+" L"+pointX[2]+" "+pointY[2]} className="p2-focus-trend"/>
          {curve.map((value,index)=><g key={value} className={"p2-focus-node "+(phaseIndex===index?"active":"")} role="button" tabIndex={0} aria-label={phaseLabels[index]+" "+value+"%"} onClick={()=>selectPhase(index)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();selectPhase(index);}}}>
            <circle cx={pointX[index]} cy={pointY[index]} r={phaseIndex===index?9:6}/><text x={pointX[index]} y={pointY[index]-17} textAnchor="middle" className="p2-focus-node-value">{value}%</text><text x={pointX[index]} y="194" textAnchor="middle" className="p2-focus-phase-label">{["EARLY","MID","END"][index]}</text>
          </g>)}
        </svg>
        <small className="p2-focus-benchmark-note">{en?"Illustrative coaching benchmarks: 38% → 66% → 91%. Not official Garena statistics or live telemetry.":"Illustrative coaching benchmarks: 38% → 66% → 91%. Official Garena stats ya live telemetry nahi."}</small>
      </section>
    </div>
    <section className="p2-focus-explanation" aria-live="polite">
      <div><small>{en?"WHY THIS CURVE CHANGES":"WHY THIS CURVE CHANGES"}</small><h4>{phaseLabels[phaseIndex]} · {curve[phaseIndex]}%</h4><p>{explanations[phaseIndex]}</p></div>
      <div className="p2-focus-quality"><span>{en?"Status handoff quality":"Status handoff quality"}</span><b>{Math.round((values[1]+values[2])/2)}%</b><i><span style={{width:Math.round((values[1]+values[2])/2)+"%"}}/></i></div>
    </section>
  </div>;
}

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


export default function P2SecondaryRusher({language="en"}:{language?:Language}) {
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
      <article className="p2-card p2-wide"><div className="p2-card-head"><div><span>02 / {t.phaseKicker}</span><h3>{t.phaseTitle}</h3><p>{language==="en"?"Follow-up support, confirmed relay and safe regroup demand across match phases.":"Match phases ke across follow-up support, confirmed relay aur safe regroup demand."}</p></div><em>02</em></div>
        <CommunicationMix language={language} phase={phase} onPhaseChange={setPhase}/>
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