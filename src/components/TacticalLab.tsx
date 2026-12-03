import { useState } from "react";
import "./TacticalLab.css";

type Workspace = "p1"|"p2"|"p3"|"p4"|"igl"|"secondary-igl"|"analysis"|"coach";
type Phase = "early"|"mid"|"endgame";
type Recipient = "p2"|"p3"|"p4"|"igl";
const NAV:{id:Workspace;label:string;short:string}[]=[
{id:"p1",label:"P1 · Primary Rusher",short:"P1"},{id:"p2",label:"P2 · Secondary Rusher",short:"P2"},
{id:"p3",label:"P3 · Nader + 3rd Rusher",short:"P3"},{id:"p4",label:"P4 · Sniper",short:"P4"},
{id:"igl",label:"IGL · Shot-Caller",short:"IGL"},{id:"secondary-igl",label:"Secondary IGL",short:"2ND IGL"},
{id:"analysis",label:"Analysis",short:"DATA"},{id:"coach",label:"Coach",short:"COACH"}];
const AXES=[["Entry awareness",85,"First-contact information quality and timing."],["Space creation",85,"Contribution to usable team positioning."],["CQC composure",80,"Decision stability under close-range pressure."],["Trade synergy",90,"How consistently P1 stays connected to P2."],["Endgame survival",85,"Late-circle continuity and team availability."]] as const;
const PHASES:{id:Phase;label:string;activity:number;risk:number;priority:string;official:string;scrim:string}[]=[
{id:"early",label:"Early Game",activity:62,risk:32,priority:"Landing clarity",official:"Prioritise landing coordination, reliable information and a stable opening position.",scrim:"Test communication speed and role clarity without losing squad connection."},
{id:"mid",label:"Mid Rotation",activity:74,risk:46,priority:"Information advantage",official:"Keep forward information current and protect the squad’s rotation options.",scrim:"Review route calls, spacing and whether the squad responds together."},
{id:"endgame",label:"Endgame",activity:82,risk:61,priority:"Squad continuity",official:"Preserve team availability and report changing space, cover and nearby pressure.",scrim:"Measure composure, regroup discipline and decision quality in compressed zones."}];
const COMMS:Record<Recipient,{label:string;trigger:string;calls:string[];rule:string}>={
p2:{label:"P2 · Secondary Rusher",trigger:"P1 changes position or needs a coordinated regroup.",calls:["P2, I’m ahead on your right. Keep spacing.","Route is uncertain. Hold for confirmation.","I’m regrouping with you now."],rule:"One location update, one status, then wait for acknowledgement."},
p3:{label:"P3 · Nader + 3rd Rusher",trigger:"An area is unchecked or the squad needs a shared status update.",calls:["P3, upper floor is unchecked. Hold.","I’m at the west side of the compound.","Wait for the IGL’s next movement call."],rule:"Report confirmed information only. Do not turn assumptions into callouts."},
p4:{label:"P4 · Sniper",trigger:"P1 needs to confirm visibility, cover or squad movement status.",calls:["P4, visibility is limited from my position.","Covered route is available from my side.","Confirm your position before we move."],rule:"Keep the update concise and state whether the information is confirmed."},
igl:{label:"IGL / Secondary IGL",trigger:"First contact, changing pressure, route uncertainty or regroup.",calls:["Front area occupied. Two teams visible.","Our current route is uncertain. Recommend holding.","Squad is regrouped and ready for your next call."],rule:"P1 reports the frontline picture; the designated IGL retains macro authority."}};
const DRILLS=["Landing coordination review · 10 min","Forward information drill · 10 min","Rotation communication drill · 15 min","Squad synchronization review · 15 min","VOD decision explanation · 15 min"];
const AUDIT=["Did I communicate before changing position?","Were my location reports accurate?","Did I maintain squad connection?","Did I separate confirmed information from assumptions?","Did I adapt as the match phase changed?"];
const P1_LANGUAGE_DATA:Record<"en"|"hinglish",Record<string,string>>={en:{},hinglish:{
  "Entry awareness": "Entry ka dhyaan",
  "Space creation": "Team ke liye aage badhne ki jagah",
  "Contribution to usable team positioning.": "Team ko aage badhne layak jagah dilane mein madad.",
  "CQC composure": "Close fight mein control",
  "Decision stability under close-range pressure.": "Paas ki fight mein pressure ke bawajood sahi faisla lena.",
  "Trade synergy": "P2 ke saath coordination",
  "How consistently P1 stays connected to P2.": "P1 kitni baar P2 ke saath connected rehta hai.",
  "Endgame survival": "Endgame mein tikna",
  "Early Game": "Early Game",
  "Mid Rotation": "Mid Rotation",
  "Landing clarity": "Landing clear rakhna",
  "Information advantage": "Pehle sahi info lena",
  "Squad continuity": "Squad ko saath rakhna",
  "Prioritise landing coordination, reliable information and a stable opening position.": "Landing par sabka plan clear rakho, sahi info do aur shuru mein squad ko bikharnay mat do.",
  "Test communication speed and role clarity without losing squad connection.": "Bina squad se alag hue fast comms aur har bande ka role check karo.",
  "Keep forward information current and protect the squad’s rotation options.": "Aage ki fresh info dete raho aur squad ke Rotation ke options khule rakho.",
  "Review route calls, spacing and whether the squad responds together.": "Route ki calls, team ke beech ka gap aur sab saath move kar rahe hain ya nahi, check karo.",
  "Preserve team availability and report changing space, cover and nearby pressure.": "Team ko ready rakho aur jagah, Cover aur aas-paas ke pressure ki update dete raho.",
  "Measure composure, regroup discipline and decision quality in compressed zones.": "Chhote Zone mein calm rehna, saath regroup karna aur sahi faisle lena check karo.",
  "FIRST-CONTACT SPECIALIST": "SABSE PEHLE INFO LENE WALA",
  "Information → Space → Team continuity": "Info → Team ke liye jagah → Squad saath rahe",
  "P2 · Trade coordination": "P2 · Ek doosre ko support",
  "IGL retains macro authority": "Bada decision IGL hi lega",
  "P1 Attribute Radar": "P1 Skills Radar",
  "5 AXIS": "5 SKILLS",
  "Phase Tempo & Exposure": "Har Phase ka pressure",
  "PHASE FILTER": "PHASE CHUNO",
  "Interactive 2D Whiteboard": "2D Team Board",
  "4 STEP REVIEW": "4 STEP CHECK",
  "Establish each teammate’s current position and known map information.": "Har teammate ki current position aur map ki confirmed info clear karo.",
  "Separate confirmed information from unchecked areas and unknowns.": "Jo info pakki hai use alag rakho; unchecked jagah aur unknown cheez ko guess mat karo.",
  "Review P1–P2 spacing and the squad’s shared status before a decision.": "Faisla lene se pehle P1–P2 ka gap aur poori squad ka status check karo.",
  "Confirm everyone’s status and record the next IGL-led team decision.": "Sabka status confirm karo, phir IGL ke next team call ka wait karo.",
  "Board A · Compound awareness": "Board A · Compound ki info",
  "Board B · Zone regroup": "Board B · Zone mein regroup",
  "RADIO DISCIPLINE": "VOICE CHAT",
  "P1 Comms Switchboard": "P1 Comms Board",
  "1:1": "1:1 COMMS",
  "P2 · Secondary Rusher": "P2 · Secondary Rusher",
  "P3 · Nader + 3rd Rusher": "P3 · Nader + 3rd Rusher",
  "P4 · Sniper": "P4 · Sniper",
  "IGL / Secondary IGL": "IGL / Secondary IGL",
  "P1 changes position or needs a coordinated regroup.": "P1 position badal raha ho ya sabko saath regroup karna ho.",
  "An area is unchecked or the squad needs a shared status update.": "Koi area check nahi hua ya squad ko ek jaisi status update chahiye.",
  "P1 needs to confirm visibility, cover or squad movement status.": "P1 ko visibility, Cover ya squad ki movement confirm karni ho.",
  "First contact, changing pressure, route uncertainty or regroup.": "Pehla contact, badhta pressure, route clear na hona ya regroup.",
  "One location update, one status, then wait for acknowledgement.": "Ek baar location bata, status de aur saamne wale ke reply ka wait kar.",
  "Report confirmed information only. Do not turn assumptions into callouts.": "Sirf pakki info bol. Andaze ko callout mat bana.",
  "Keep the update concise and state whether the information is confirmed.": "Call chhoti rakh aur bata info confirm hai ya nahi.",
  "P1 reports the frontline picture; the designated IGL retains macro authority.": "P1 saamne ka haal batayega; bade decision designated IGL hi lega.",
  "P1 KIT": "P1 LOADOUT",
  "Meta status": "Meta status",
  "Do / Avoid": "Karo / Mat karo",
  "Practice": "Practice",
  "Weapon reference": "Weapon details",
  "Patch verification pending": "Patch verify hona baaki",
  "No unverified OB combination is presented as current meta.": "OB patch confirm kiye bina kisi combo ko current Meta nahi bolenge.",
  "Character skills": "Character skills",
  "Verify in current client": "Game mein check karo",
  "Use live skill descriptions and a team-approved build record.": "Game ke current skill details aur team-approved build ko follow karo.",
  "Pet & utility": "Pet aur utility",
  "Versioned reference": "Version ke saath record",
  "Record choices with patch and review date.": "Choice ke saath patch aur review date bhi likho.",
  "Tactical Market": "Team setup",
  "Team-configured": "Team ke hisaab se",
  "Keep the squad-approved preset and availability notes here.": "Squad ka approved preset aur kya available hai, yahan note karo.",
  "Patch integrity": "Patch ki sahi info",
  "Share position and status": "Apni position aur status batao",
  "Unannounced movement": "Bina bataye move karna",
  "Communicate before changing the squad picture.": "Position badalne se pehle squad ko batao.",
  "Verified information": "Confirm ki hui info",
  "Unconfirmed callouts": "Bina confirm callout",
  "Label unknowns and update the team when confirmed.": "Jo clear nahi hai use unknown bolo; confirm hote hi team ko update do.",
  "Connected movement": "Squad ke saath move",
  "Squad separation": "Squad se alag hona",
  "Use a clear regroup acknowledgement.": "Regroup ka clear reply do.",
  "Phase awareness": "Phase ka dhyaan",
  "One-speed decisions": "Har phase mein same decision",
  "Reassess priorities as the match phase changes.": "Match ka phase badle to priority bhi badlo.",
  "Own the VOD": "Apna VOD review",
  "Blame-first review": "Pehle blame karna",
  "Explain the information available at decision time.": "Us waqt jo info thi, uske hisaab se apna decision samjhao.",
  "Daily drills": "Daily practice",
  "Post-match VOD audit": "Match ke baad VOD check",
  "Landing coordination review · 10 min": "Landing coordination review · 10 min",
  "Forward information drill · 10 min": "Aage ki info dene ki practice · 10 min",
  "Rotation communication drill · 15 min": "Rotation comms practice · 15 min",
  "Squad synchronization review · 15 min": "Squad sync check · 15 min",
  "VOD decision explanation · 15 min": "VOD mein decision samjhao · 15 min",
  "Did I communicate before changing position?": "Kya position badalne se pehle team ko bataya?",
  "Were my location reports accurate?": "Kya meri location call sahi thi?",
  "Did I maintain squad connection?": "Kya main squad ke saath connected raha?",
  "Did I separate confirmed information from assumptions?": "Kya maine pakki info aur andaze ko alag rakha?",
  "Did I adapt as the match phase changed?": "Kya match ka phase badalne par maine apna plan badla?",
  "Illustrative phase tempo graph": "Phase ke hisaab se pressure ka example graph",
  "Activity intensity": "Activity ka level",
  "Exposure risk": "Risk ka level",
  "Step": "Step",
  "P1 five-axis benchmark radar": "P1 ke 5 skills ka radar",
  "Abstract team spacing and route review board": "Squad ke gap aur route ko samajhne ka example board",
  "Illustrative relative values · not tournament telemetry": "Ye example values hain · live tournament data nahi",
  "Provisional rubric targets · not measured player results": "Ye sirf target score hain · player ka actual result nahi",
  "● Activity intensity": "● Activity ka level",
  "● Exposure risk": "● Risk ka level",
  "Early": "Shuruat",
  "Mid": "Beech ka phase",
  "End": "Endgame",
  "COMPOUND REFERENCE": "Compound ka map",
  "ZONE REFERENCE": "Zone ka map",
  "STEP": "STEP",
  "SETUP": "SETUP",
  "INFO CHECK": "INFO CHECK",
  "SYNC": "SQUAD SYNC",
  "RESET": "RESET",
  "P1 · Forward info": "P1 · Aage ki info",
  "P2 · Team link": "P2 · Squad link",
  "P3 · Support info": "P3 · Support info",
  "P4 · Overwatch info": "P4 · Door se nazar",
  "Copy": "Copy",
  "RADIO RULE": "VOICE CHAT RULE",
  "TO": "KISKO",
  "WIN": "KARO",
  "AVOID": "MAT KARO",
  "PRIORITY": "PRIORITY",
  "OFFICIAL MATCH": "OFFICIAL MATCH",
  "T1 / T2 SCRIM": "T1 / T2 SCRIM",
  "01 / ROLE DNA": "01 / ROLE KI PEHCHAAN",
  "02 / MATCH FLOW": "02 / MATCH KA FLOW",
  "03 / TEAM POSITIONING": "03 / TEAM KI POSITION",
  "04 / RADIO DISCIPLINE": "04 / VOICE CHAT",
  "05 / ROLE RESOURCES": "05 / ROLE KI DETAILS",
  "Recommendations stay unpublished until the OB version and official patch source are verified.": "OB version aur official patch source confirm hone tak recommendation final nahi hogi.",
  "Meta & Development": "Meta aur Practice",
  "P1 blueprint active": "P1 playbook active",
  "Primary Rusher": "Primary Rusher",
  "Compound awareness": "Compound ki info",
  "Zone regroup": "Zone mein regroup",
  "Setup": "Shuruat",
  "Info check": "Info check",
  "Sync": "Squad sync",
  "Reset": "Reset",
  "P2, I’m ahead on your right. Keep spacing.": "P2, main tere right aage hoon. Gap bana ke rakh, paas hi rehna.",
  "Route is uncertain. Hold for confirmation.": "Route clear nahi hai. Abhi hold kar, confirm karke batata hoon.",
  "I’m regrouping with you now.": "Main tere paas regroup kar raha hoon, ready reh.",
  "P3, upper floor is unchecked. Hold.": "P3, upper floor check nahi hua. Abhi push mat kar, pehle info lete hain.",
  "I’m at the west side of the compound.": "Main compound ke west side par hoon, meri location note kar.",
  "Wait for the IGL’s next movement call.": "IGL ki next movement call sun, uske baad move karna.",
  "P4, visibility is limited from my position.": "P4, meri side se clear nahi dikh raha. Teri taraf se info de.",
  "Covered route is available from my side.": "Meri side se Cover wala route mil raha hai, confirm kar le.",
  "Confirm your position before we move.": "Move karne se pehle apni position confirm kar de.",
  "Front area occupied. Two teams visible.": "Aage do teams dikh rahi hain, saamne wala area occupied hai.",
  "Our current route is uncertain. Recommend holding.": "Apna route clear nahi hai, abhi hold karte hain. IGL ka call lete hain.",
  "Squad is regrouped and ready for your next call.": "Squad regroup ho gayi hai, sab ready hain. Next call de.",
  "First-contact information quality and timing.": "Sabse pehle saamne ki sahi info aur time par call dena.",
  "Late-circle continuity and team availability.": "Chhote Zone mein squad ke saath bane rehna aur ready rehna.",
  "Space": "Team ki jagah",
  "Entry": "Entry",
  "CQC": "Close fight",
  "Trade": "P2 support",
  "Endgame": "Endgame",
  "CORE MISSION": "MAIN KAAM",
  "ROLE PARTNER": "SAATHI ROLE",
  "COMMAND LINE": "COMMAND",
  "TEAM POSITIONING": "TEAM KI POSITION",
  "MATCH FLOW": "MATCH FLOW",
  "ROLE RESOURCES": "ROLE KI DETAILS",
}};
function tx(value:string,language:"en"|"hinglish"){return P1_LANGUAGE_DATA[language][value]??value;}


function Radar({language}:{language:"en"|"hinglish"}){
 const [active,setActive]=useState(0),cx=150,cy=145,r=98;
 const point=(i:number,v:number)=>{const a=-Math.PI/2+i*Math.PI*2/5,rr=r*v/100;return [cx+Math.cos(a)*rr,cy+Math.sin(a)*rr];};
 const polygon=AXES.map((a,i)=>point(i,a[1]).join(",")).join(" ");
 return <div className="tl-radar-wrap"><svg viewBox="0 0 300 290" className="tl-radar-svg" role="img" aria-label={tx("P1 five-axis benchmark radar",language)}>
 {([25,50,75,100] as const).map(n=><polygon key={n} points={AXES.map((_,i)=>point(i,n).join(",")).join(" ")} className="tl-radar-grid"/> )}
 {AXES.map((a,i)=>{const p=point(i,100);return <line key={tx(a[0],language)} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="tl-radar-axis"/>;})}
 <polygon points={polygon} className="tl-radar-area"/>
 {AXES.map((a,i)=>{const p=point(i,a[1]);return <circle key={tx(a[0],language)} cx={p[0]} cy={p[1]} r={active===i?7:4} className="tl-radar-point"/>;})}
 {AXES.map((a,i)=>{const p=point(i,130);return <text key={tx(a[0],language)} x={p[0]} y={p[1]} textAnchor="middle" className="tl-radar-label">{tx(["Entry","Space","CQC","Trade","Endgame"][i],language)}</text>;})}
 </svg><div className="tl-radar-detail"><strong>{AXES[active][1]}<small>/100</small></strong><div><b>{tx(AXES[active][0],language)}</b><p>{tx(AXES[active][2],language)}</p></div></div>
 <div className="tl-radar-pills">{AXES.map((a,i)=><button key={tx(a[0],language)} type="button" className={active===i?"is-active":""} aria-pressed={active===i} onClick={()=>setActive(i)}>{tx(a[0],language)}</button>)}</div>
 <small className="tl-data-note">{tx("Provisional rubric targets · not measured player results",language)}</small></div>;
}
function PhaseChart({phase,onPhase,language}:{phase:Phase;onPhase:(v:Phase)=>void;language:"en"|"hinglish"}){
 const current=PHASES.find(p=>p.id===phase)!;
 const coords=(key:"activity"|"risk")=>PHASES.map((p,i)=>(24+i*104)+","+(124-p[key]*.85)).join(" ");
 return <div className="tl-phase-visual"><div className="tl-chart-legend"><span>{tx("● Activity intensity",language)}</span><span>{tx("● Exposure risk",language)}</span></div>
 <svg viewBox="0 0 256 150" className="tl-phase-svg" role="img" aria-label={tx("Illustrative phase tempo graph",language)}>{[30,70,110].map(y=><line key={y} x1="18" x2="240" y1={y} y2={y} className="tl-chart-grid"/>)}<polyline points={coords("activity")} className="tl-chart-line tl-chart-line-activity"/><polyline points={coords("risk")} className="tl-chart-line tl-chart-line-risk"/>
 {PHASES.map((p,i)=><g key={p.id} onClick={()=>onPhase(p.id)}><circle cx={24+i*104} cy={124-p.activity*.85} r={phase===p.id?7:5} className="tl-chart-point-activity"/><circle cx={24+i*104} cy={124-p.risk*.85} r={phase===p.id?6:4} className="tl-chart-point-risk"/></g>)}
 {PHASES.map((p,i)=><text key={p.id} x={24+i*104} y="145" textAnchor="middle" className="tl-chart-label">{tx(["Early","Mid","End"][i],language)}</text>)}</svg>
 <div className="tl-phase-tabs">{PHASES.map(p=><button type="button" key={p.id} className={phase===p.id?"is-active":""} aria-pressed={phase===p.id} onClick={()=>onPhase(p.id)}>{tx(p.label,language)}</button>)}</div>
 <div className="tl-phase-brief"><div className="tl-phase-stat"><small>{tx("PRIORITY",language)}</small><b>{tx(current.priority,language)}</b></div><div className="tl-phase-duty"><small>{tx("OFFICIAL MATCH",language)}</small><p>{tx(current.official,language)}</p></div><div className="tl-phase-duty"><small>{tx("T1 / T2 SCRIM",language)}</small><p>{tx(current.scrim,language)}</p></div></div><small className="tl-data-note">{tx("Illustrative relative values · not tournament telemetry",language)}</small></div>;
}
function Board({scenario,step,language}:{scenario:"compound"|"zone";step:number;language:"en"|"hinglish"}){
 const xs=scenario==="compound"?[[150,165,185,180],[105,112,138,145],[65,75,88,95],[250,250,250,240]]:[[105,130,150,168],[65,80,108,132],[45,58,72,95],[245,235,225,215]];
 const ys=scenario==="compound"?[[250,220,190,180],[270,260,238,220],[315,300,286,270],[85,100,115,125]]:[[270,245,220,195],[300,285,260,235],[210,205,195,185],[105,120,140,155]];
 return <svg viewBox="0 0 320 350" className="tl-board-svg" role="img" aria-label={tx("Abstract team spacing and route review board",language)}><defs><pattern id="tl-board-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" className="tl-board-grid-line" fill="none"/></pattern></defs><rect width="320" height="350" fill="url(#tl-board-grid)"/>
 {scenario==="compound"?<><rect x="104" y="70" width="125" height="125" rx="8" className="tl-board-structure"/><path d="M104 130H229M166 70V195" className="tl-board-structure-line"/><text x="166" y="56" textAnchor="middle" className="tl-board-label">{tx("COMPOUND REFERENCE",language)}</text></>:<><circle cx="165" cy="175" r="116" className="tl-zone-outer"/><circle cx="165" cy="175" r="70" className="tl-zone-inner"/><path d="M28 310Q115 245 165 175T280 62" className="tl-board-route"/><text x="165" y="38" textAnchor="middle" className="tl-board-label">{tx("ZONE REFERENCE",language)}</text></>}
 <path d={"M"+xs[0][step-1]+" "+ys[0][step-1]+" L"+xs[1][step-1]+" "+ys[1][step-1]+" L"+xs[2][step-1]+" "+ys[2][step-1]} className="tl-board-connection"/><path d={"M"+xs[3][step-1]+" "+ys[3][step-1]+" L"+xs[1][step-1]+" "+ys[1][step-1]} className="tl-board-sightline"/>
 {["P1","P2","P3","P4"].map((id,i)=><g key={id} transform={"translate("+xs[i][step-1]+" "+ys[i][step-1]+")"}><circle r="15" className={"tl-node tl-node-"+id.toLowerCase()}/><text y="4" textAnchor="middle" className="tl-node-text">{id}</text></g>)}<text x="12" y="337" className="tl-board-label">{tx("STEP",language)} {step} / 4 · {tx(["SETUP","INFO CHECK","SYNC","RESET"][step-1],language)}</text></svg>;
}

export default function TacticalLab({teamId,initialLanguage="en",onLanguageChange}:{teamId?:string|null;initialLanguage?:"en"|"hinglish";onLanguageChange?:(language:"en"|"hinglish")=>void}){
 const [workspace,setWorkspace]=useState<Workspace>("p1"),[language,setLanguage]=useState<"en"|"hinglish">(initialLanguage),[phase,setPhase]=useState<Phase>("early"),[scenario,setScenario]=useState<"compound"|"zone">("compound"),[step,setStep]=useState(1),[recipient,setRecipient]=useState<Recipient>("p2"),[resource,setResource]=useState<"meta"|"execution"|"practice">("meta"),[drills,setDrills]=useState(DRILLS.map(()=>false)),[audit,setAudit]=useState(AUDIT.map(()=>false));
 const comms=COMMS[recipient],done=drills.filter(Boolean).length,audited=audit.filter(Boolean).length;
 const copy=(value:string)=>{if(navigator.clipboard?.writeText)void navigator.clipboard.writeText(value);};
 const checklist=(items:string[],values:boolean[],setter:(v:boolean[])=>void)=><div className="tl-checklist">{items.map((item,i)=><label className="tl-check-row" key={item}><input type="checkbox" checked={values[i]} onChange={()=>setter(values.map((v,n)=>n===i?!v:v))}/><span>{tx(item,language)}</span></label>)}</div>;
 return <section className="tactical-lab" data-team-id={teamId??undefined} data-language={language} aria-label="Tactical Lab">
 <header className="tl-header"><div className="tl-heading"><span className="tl-eyebrow">{tx("TEAM INTELLIGENCE",language)}</span><h2>Tactical Lab</h2><p>{tx("Role intelligence · Performance workspace",language)}</p></div><div className="tl-language"><button type="button" className={language==="en"?"is-active":""} aria-pressed={language==="en"} onClick={()=>{setLanguage("en");onLanguageChange?.("en");}}>EN</button><button type="button" className={language==="hinglish"?"is-active":""} aria-pressed={language==="hinglish"} onClick={()=>{setLanguage("hinglish");onLanguageChange?.("hinglish");}}>HINGLISH</button></div></header>
 <nav className="tl-workspace-nav" role="tablist" aria-label={tx("Role and command selector",language)}>{NAV.map(item=><button key={item.id} type="button" role="tab" aria-selected={workspace===item.id} className={workspace===item.id?"is-active":""} onClick={()=>{setWorkspace(item.id);setPhase("early");setStep(1);}}><span className="tl-workspace-short">{item.short}</span><span className="tl-workspace-label">{item.label}</span></button>)}</nav>
 {workspace!=="p1"?<div className="tl-workspace tl-workspace-empty" role="tabpanel"><span className="tl-eyebrow">{tx("WORKSPACE RESERVED",language)}</span><h3>{NAV.find(n=>n.id===workspace)?.label}</h3><p>{tx("This dedicated tab is reserved for its own playbook. P1 content remains isolated in P1 · Primary Rusher.",language)}</p></div>:<div className="tl-workspace tl-workspace-enter" role="tabpanel" aria-label={tx("P1 Primary Rusher",language)}>
 <div className="tl-workspace-heading"><div><span className="tl-eyebrow">{tx("P1 / ROLE INTELLIGENCE",language)}</span><h3>{tx("Primary Rusher",language)} <span className="tl-heading-tag">{tx("FIRST-CONTACT SPECIALIST",language)}</span></h3></div><span className="tl-ready-indicator"><i/> {tx("P1 blueprint active",language)}</span></div>
 <div className="tl-kpi-strip"><div><small>{tx("CORE MISSION",language)}</small><b>{tx("Information → Space → Team continuity",language)}</b></div><div><small>{tx("ROLE PARTNER",language)}</small><b>{tx("P2 · Trade coordination",language)}</b></div><div><small>{tx("COMMAND LINE",language)}</small><b>{tx("IGL retains macro authority",language)}</b></div></div>
 <div className="tl-layout"><div className="tl-primary-column"><div className="tl-overview-grid">
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("01 / ROLE DNA",language)}</span><h4>{tx("P1 Attribute Radar",language)}</h4></div><span className="tl-card-index">{tx("5 AXIS",language)}</span></div><Radar language={language}/></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("02 / MATCH FLOW",language)}</span><h4>{tx("Phase Tempo & Exposure",language)}</h4></div><span className="tl-card-index">{tx("PHASE FILTER",language)}</span></div><PhaseChart phase={phase} onPhase={setPhase} language={language}/></article></div>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("03 / TEAM POSITIONING",language)}</span><h4>{tx("Interactive 2D Whiteboard",language)}</h4></div><span className="tl-card-index">{tx("4 STEP REVIEW",language)}</span></div>
 <div className="tl-board-toolbar"><div className="tl-toggle-group"><button type="button" className={scenario==="compound"?"is-active":""} onClick={()=>{setScenario("compound");setStep(1);}}>{tx("Board A · Compound awareness",language)}</button><button type="button" className={scenario==="zone"?"is-active":""} onClick={()=>{setScenario("zone");setStep(1);}}>{tx("Board B · Zone regroup",language)}</button></div><span>{tx("STEP",language)} {step} / 4</span></div><div className="tl-board-visual"><Board scenario={scenario} step={step} language={language}/><div className="tl-board-legend"><span>{tx("P1 · Forward info",language)}</span><span>{tx("P2 · Team link",language)}</span><span>{tx("P3 · Support info",language)}</span><span>{tx("P4 · Overwatch info",language)}</span></div></div>
 <div className="tl-step-controls">{["Setup","Info check","Sync","Reset"].map((label,i)=><button type="button" key={label} className={step===i+1?"is-active":""} aria-pressed={step===i+1} onClick={()=>setStep(i+1)}><b>0{i+1}</b>{tx(label,language)}</button>)}</div><p className="tl-board-caption">{tx(["Establish each teammate’s current position and known map information.","Separate confirmed information from unchecked areas and unknowns.","Review P1–P2 spacing and the squad’s shared status before a decision.","Confirm everyone’s status and record the next IGL-led team decision."][step-1],language)}</p></article></div>
 <aside className="tl-secondary-column"><article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("04 / RADIO DISCIPLINE",language)}</span><h4>{tx("P1 Comms Switchboard",language)}</h4></div><span className="tl-card-index">{tx("1:1",language)}</span></div>
 <div className="tl-recipient-switcher">{(["p2","p3","p4","igl"] as Recipient[]).map(id=><button key={id} type="button" className={recipient===id?"is-active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{id==="igl"?"IGL / 2nd":id.toUpperCase()}</button>)}</div>
 <div className="tl-comms-detail"><span className="tl-card-kicker">{tx("TO",language)} {tx(comms.label,language).toUpperCase()}</span><b>{tx(comms.trigger,language)}</b>{comms.calls.map(call=><div className="tl-callout" key={tx(call,language)}><p>“{tx(call,language)}”</p><button type="button" onClick={()=>copy(tx(call,language))}>{tx("Copy",language)}</button></div>)}<div className="tl-radio-rule"><small>{tx("RADIO RULE",language)}</small><p>{tx(comms.rule,language)}</p></div></div></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("05 / ROLE RESOURCES",language)}</span><h4>{tx("Meta & Development",language)}</h4></div><span className="tl-card-index">{tx("P1 KIT",language)}</span></div>
 <div className="tl-resource-tabs"><button type="button" className={resource==="meta"?"is-active":""} onClick={()=>setResource("meta")}>{tx("Meta status",language)}</button><button type="button" className={resource==="execution"?"is-active":""} onClick={()=>setResource("execution")}>{tx("Do / Avoid",language)}</button><button type="button" className={resource==="practice"?"is-active":""} onClick={()=>setResource("practice")}>{tx("Practice",language)}</button></div>
 {resource==="meta"&&<div className="tl-meta-grid">{[["Weapon reference","Patch verification pending","No unverified OB combination is presented as current meta."],["Character skills","Verify in current client","Use live skill descriptions and a team-approved build record."],["Pet & utility","Versioned reference","Record choices with patch and review date."],["Tactical Market","Team-configured","Keep the squad-approved preset and availability notes here."]].map(row=><div className="tl-meta-card" key={tx(row[0],language)}><small>{tx(row[0],language)}</small><b>{tx(row[1],language)}</b><p>{tx(row[2],language)}</p></div>)}<div className="tl-meta-warning"><b>{tx("Patch integrity",language)}</b><span>Recommendations stay unpublished until the OB version and official patch source are verified.</span></div></div>}
 {resource==="execution"&&<div className="tl-execution-list">{[["Share position and status","Unannounced movement","Communicate before changing the squad picture."],["Verified information","Unconfirmed callouts","Label unknowns and update the team when confirmed."],["Connected movement","Squad separation","Use a clear regroup acknowledgement."],["Phase awareness","One-speed decisions","Reassess priorities as the match phase changes."],["Own the VOD","Blame-first review","Explain the information available at decision time."]].map(row=><div className="tl-execution-row" key={row[0]}><div><small>{tx("WIN",language)}</small><b>{tx(row[0],language)}</b></div><div><small>{tx("AVOID",language)}</small><b>{tx(row[1],language)}</b></div><p>{tx(row[2],language)}</p></div>)}</div>}
 {resource==="practice"&&<div className="tl-practice"><div className="tl-check-heading"><b>{tx("Daily drills",language)}</b><span>{done}/5</span></div><div className="tl-progress"><i style={{width:(done/5*100)+"%"}}/></div>{checklist(DRILLS,drills,setDrills)}<div className="tl-check-heading tl-audit-heading"><b>{tx("Post-match VOD audit",language)}</b><span>{audited}/5</span></div>{checklist(AUDIT,audit,setAudit)}</div>}</article></aside></div></div>}
 </section>;
}
  "Entry": "Entry",
  "Space": "Jagah",
  "CQC": "Close fight",
  "Trade": "P2 sync",
  "Endgame": "Endgame",
  "COMPOUND REFERENCE": "Compound",
  "ZONE REFERENCE": "Zone",
  "STEP": "STEP",
  "SETUP": "SETUP",
  "INFO CHECK": "INFO CHECK",
  "SYNC": "SYNC",
  "RESET": "RESET",
function tx(value:string,language:"en"|"hinglish"){return P1_LANGUAGE_DATA[language][value]??value;}


function Radar({language}:{language:"en"|"hinglish"}){
 const [active,setActive]=useState(0),cx=150,cy=145,r=98;
 const point=(i:number,v:number)=>{const a=-Math.PI/2+i*Math.PI*2/5,rr=r*v/100;return [cx+Math.cos(a)*rr,cy+Math.sin(a)*rr];};
 const polygon=AXES.map((a,i)=>point(i,a[1]).join(",")).join(" ");
 return <div className="tl-radar-wrap"><svg viewBox="0 0 300 290" className="tl-radar-svg" role="img" aria-label={tx("P1 five-axis benchmark radar",language)}>
 {([25,50,75,100] as const).map(n=><polygon key={n} points={AXES.map((_,i)=>point(i,n).join(",")).join(" ")} className="tl-radar-grid"/> )}
 {AXES.map((a,i)=>{const p=point(i,100);return <line key={tx(a[0],language)} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="tl-radar-axis"/>;})}
 <polygon points={polygon} className="tl-radar-area"/>
 {AXES.map((a,i)=>{const p=point(i,a[1]);return <circle key={tx(a[0],language)} cx={p[0]} cy={p[1]} r={active===i?7:4} className="tl-radar-point"/>;})}
 {AXES.map((a,i)=>{const p=point(i,130);return <text key={tx(a[0],language)} x={p[0]} y={p[1]} textAnchor="middle" className="tl-radar-label">{tx(["Entry","Space","CQC","Trade","Endgame"][i],language)}</text>;})}
 </svg><div className="tl-radar-detail"><strong>{AXES[active][1]}<small>/100</small></strong><div><b>{tx(AXES[active][0],language)}</b><p>{tx(AXES[active][2],language)}</p></div></div>
 <div className="tl-radar-pills">{AXES.map((a,i)=><button key={tx(a[0],language)} type="button" className={active===i?"is-active":""} aria-pressed={active===i} onClick={()=>setActive(i)}>{tx(a[0],language)}</button>)}</div>
 <small className="tl-data-note">{tx("Provisional rubric targets · not measured player results",language)}</small></div>;
}
function PhaseChart({phase,onPhase,language}:{phase:Phase;onPhase:(v:Phase)=>void;language:"en"|"hinglish"}){
 const current=PHASES.find(p=>p.id===phase)!;
 const coords=(key:"activity"|"risk")=>PHASES.map((p,i)=>(24+i*104)+","+(124-p[key]*.85)).join(" ");
 return <div className="tl-phase-visual"><div className="tl-chart-legend"><span>{tx("● Activity intensity",language)}</span><span>{tx("● Exposure risk",language)}</span></div>
 <svg viewBox="0 0 256 150" className="tl-phase-svg" role="img" aria-label={tx("Illustrative phase tempo graph",language)}>{[30,70,110].map(y=><line key={y} x1="18" x2="240" y1={y} y2={y} className="tl-chart-grid"/>)}<polyline points={coords("activity")} className="tl-chart-line tl-chart-line-activity"/><polyline points={coords("risk")} className="tl-chart-line tl-chart-line-risk"/>
 {PHASES.map((p,i)=><g key={p.id} onClick={()=>onPhase(p.id)}><circle cx={24+i*104} cy={124-p.activity*.85} r={phase===p.id?7:5} className="tl-chart-point-activity"/><circle cx={24+i*104} cy={124-p.risk*.85} r={phase===p.id?6:4} className="tl-chart-point-risk"/></g>)}
 {PHASES.map((p,i)=><text key={p.id} x={24+i*104} y="145" textAnchor="middle" className="tl-chart-label">{tx(["Early","Mid","End"][i],language)}</text>)}</svg>
 <div className="tl-phase-tabs">{PHASES.map(p=><button type="button" key={p.id} className={phase===p.id?"is-active":""} aria-pressed={phase===p.id} onClick={()=>onPhase(p.id)}>{tx(p.label,language)}</button>)}</div>
 <div className="tl-phase-brief"><div className="tl-phase-stat"><small>{tx("PRIORITY",language)}</small><b>{tx(current.priority,language)}</b></div><div className="tl-phase-duty"><small>{tx("OFFICIAL MATCH",language)}</small><p>{tx(current.official,language)}</p></div><div className="tl-phase-duty"><small>{tx("T1 / T2 SCRIM",language)}</small><p>{tx(current.scrim,language)}</p></div></div><small className="tl-data-note">{tx("Illustrative relative values · not tournament telemetry",language)}</small></div>;
}
function Board({scenario,step,language}:{scenario:"compound"|"zone";step:number;language:"en"|"hinglish"}){
 const xs=scenario==="compound"?[[150,165,185,180],[105,112,138,145],[65,75,88,95],[250,250,250,240]]:[[105,130,150,168],[65,80,108,132],[45,58,72,95],[245,235,225,215]];
 const ys=scenario==="compound"?[[250,220,190,180],[270,260,238,220],[315,300,286,270],[85,100,115,125]]:[[270,245,220,195],[300,285,260,235],[210,205,195,185],[105,120,140,155]];
 return <svg viewBox="0 0 320 350" className="tl-board-svg" role="img" aria-label={tx("Abstract team spacing and route review board",language)}><defs><pattern id="tl-board-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" className="tl-board-grid-line" fill="none"/></pattern></defs><rect width="320" height="350" fill="url(#tl-board-grid)"/>
 {scenario==="compound"?<><rect x="104" y="70" width="125" height="125" rx="8" className="tl-board-structure"/><path d="M104 130H229M166 70V195" className="tl-board-structure-line"/><text x="166" y="56" textAnchor="middle" className="tl-board-label">{tx("COMPOUND REFERENCE",language)}</text></>:<><circle cx="165" cy="175" r="116" className="tl-zone-outer"/><circle cx="165" cy="175" r="70" className="tl-zone-inner"/><path d="M28 310Q115 245 165 175T280 62" className="tl-board-route"/><text x="165" y="38" textAnchor="middle" className="tl-board-label">{tx("ZONE REFERENCE",language)}</text></>}
 <path d={"M"+xs[0][step-1]+" "+ys[0][step-1]+" L"+xs[1][step-1]+" "+ys[1][step-1]+" L"+xs[2][step-1]+" "+ys[2][step-1]} className="tl-board-connection"/><path d={"M"+xs[3][step-1]+" "+ys[3][step-1]+" L"+xs[1][step-1]+" "+ys[1][step-1]} className="tl-board-sightline"/>
 {["P1","P2","P3","P4"].map((id,i)=><g key={id} transform={"translate("+xs[i][step-1]+" "+ys[i][step-1]+")"}><circle r="15" className={"tl-node tl-node-"+id.toLowerCase()}/><text y="4" textAnchor="middle" className="tl-node-text">{id}</text></g>)}<text x="12" y="337" className="tl-board-label">{tx("STEP",language)} {step} / 4 · {tx(["SETUP","INFO CHECK","SYNC","RESET"][step-1],language)}</text></svg>;
}

export default function TacticalLab({teamId,initialLanguage="en",onLanguageChange}:{teamId?:string|null;initialLanguage?:"en"|"hinglish";onLanguageChange?:(language:"en"|"hinglish")=>void}){
 const [workspace,setWorkspace]=useState<Workspace>("p1"),[language,setLanguage]=useState<"en"|"hinglish">(initialLanguage),[phase,setPhase]=useState<Phase>("early"),[scenario,setScenario]=useState<"compound"|"zone">("compound"),[step,setStep]=useState(1),[recipient,setRecipient]=useState<Recipient>("p2"),[resource,setResource]=useState<"meta"|"execution"|"practice">("meta"),[drills,setDrills]=useState(DRILLS.map(()=>false)),[audit,setAudit]=useState(AUDIT.map(()=>false));
 const comms=COMMS[recipient],done=drills.filter(Boolean).length,audited=audit.filter(Boolean).length;
 const copy=(value:string)=>{if(navigator.clipboard?.writeText)void navigator.clipboard.writeText(value);};
 const checklist=(items:string[],values:boolean[],setter:(v:boolean[])=>void)=><div className="tl-checklist">{items.map((item,i)=><label className="tl-check-row" key={item}><input type="checkbox" checked={values[i]} onChange={()=>setter(values.map((v,n)=>n===i?!v:v))}/><span>{tx(item,language)}</span></label>)}</div>;
 return <section className="tactical-lab" data-team-id={teamId??undefined} data-language={language} aria-label="Tactical Lab">
 <header className="tl-header"><div className="tl-heading"><span className="tl-eyebrow">{tx("TEAM INTELLIGENCE",language)}</span><h2>Tactical Lab</h2><p>{tx("Role intelligence · Performance workspace",language)}</p></div><div className="tl-language"><button type="button" className={language==="en"?"is-active":""} aria-pressed={language==="en"} onClick={()=>{setLanguage("en");onLanguageChange?.("en");}}>EN</button><button type="button" className={language==="hinglish"?"is-active":""} aria-pressed={language==="hinglish"} onClick={()=>{setLanguage("hinglish");onLanguageChange?.("hinglish");}}>HINGLISH</button></div></header>
 <nav className="tl-workspace-nav" role="tablist" aria-label={tx("Role and command selector",language)}>{NAV.map(item=><button key={item.id} type="button" role="tab" aria-selected={workspace===item.id} className={workspace===item.id?"is-active":""} onClick={()=>{setWorkspace(item.id);setPhase("early");setStep(1);}}><span className="tl-workspace-short">{item.short}</span><span className="tl-workspace-label">{item.label}</span></button>)}</nav>
 {workspace!=="p1"?<div className="tl-workspace tl-workspace-empty" role="tabpanel"><span className="tl-eyebrow">{tx("WORKSPACE RESERVED",language)}</span><h3>{NAV.find(n=>n.id===workspace)?.label}</h3><p>{tx("This dedicated tab is reserved for its own playbook. P1 content remains isolated in P1 · Primary Rusher.",language)}</p></div>:<div className="tl-workspace tl-workspace-enter" role="tabpanel" aria-label={tx("P1 Primary Rusher",language)}>
 <div className="tl-workspace-heading"><div><span className="tl-eyebrow">{tx("P1 / ROLE INTELLIGENCE",language)}</span><h3>{tx("Primary Rusher",language)} <span className="tl-heading-tag">{tx("FIRST-CONTACT SPECIALIST",language)}</span></h3></div><span className="tl-ready-indicator"><i/> {tx("P1 blueprint active",language)}</span></div>
 <div className="tl-kpi-strip"><div><small>{tx("CORE MISSION",language)}</small><b>{tx("Information → Space → Team continuity",language)}</b></div><div><small>{tx("ROLE PARTNER",language)}</small><b>{tx("P2 · Trade coordination",language)}</b></div><div><small>{tx("COMMAND LINE",language)}</small><b>{tx("IGL retains macro authority",language)}</b></div></div>
 <div className="tl-layout"><div className="tl-primary-column"><div className="tl-overview-grid">
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("01 / ROLE DNA",language)}</span><h4>{tx("P1 Attribute Radar",language)}</h4></div><span className="tl-card-index">{tx("5 AXIS",language)}</span></div><Radar language={language}/></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("02 / MATCH FLOW",language)}</span><h4>{tx("Phase Tempo & Exposure",language)}</h4></div><span className="tl-card-index">{tx("PHASE FILTER",language)}</span></div><PhaseChart phase={phase} onPhase={setPhase} language={language}/></article></div>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("03 / TEAM POSITIONING",language)}</span><h4>{tx("Interactive 2D Whiteboard",language)}</h4></div><span className="tl-card-index">{tx("4 STEP REVIEW",language)}</span></div>
 <div className="tl-board-toolbar"><div className="tl-toggle-group"><button type="button" className={scenario==="compound"?"is-active":""} onClick={()=>{setScenario("compound");setStep(1);}}>{tx("Board A · Compound awareness",language)}</button><button type="button" className={scenario==="zone"?"is-active":""} onClick={()=>{setScenario("zone");setStep(1);}}>{tx("Board B · Zone regroup",language)}</button></div><span>{tx("STEP",language)} {step} / 4</span></div><div className="tl-board-visual"><Board scenario={scenario} step={step} language={language}/><div className="tl-board-legend"><span>{tx("P1 · Forward info",language)}</span><span>{tx("P2 · Team link",language)}</span><span>{tx("P3 · Support info",language)}</span><span>{tx("P4 · Overwatch info",language)}</span></div></div>
 <div className="tl-step-controls">{["Setup","Info check","Sync","Reset"].map((label,i)=><button type="button" key={label} className={step===i+1?"is-active":""} aria-pressed={step===i+1} onClick={()=>setStep(i+1)}><b>0{i+1}</b>{tx(label,language)}</button>)}</div><p className="tl-board-caption">{tx(["Establish each teammate’s current position and known map information.","Separate confirmed information from unchecked areas and unknowns.","Review P1–P2 spacing and the squad’s shared status before a decision.","Confirm everyone’s status and record the next IGL-led team decision."][step-1],language)}</p></article></div>
 <aside className="tl-secondary-column"><article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("04 / RADIO DISCIPLINE",language)}</span><h4>{tx("P1 Comms Switchboard",language)}</h4></div><span className="tl-card-index">{tx("1:1",language)}</span></div>
 <div className="tl-recipient-switcher">{(["p2","p3","p4","igl"] as Recipient[]).map(id=><button key={id} type="button" className={recipient===id?"is-active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{id==="igl"?"IGL / 2nd":id.toUpperCase()}</button>)}</div>
 <div className="tl-comms-detail"><span className="tl-card-kicker">{tx("TO",language)} {tx(comms.label,language).toUpperCase()}</span><b>{tx(comms.trigger,language)}</b>{comms.calls.map(call=><div className="tl-callout" key={tx(call,language)}><p>“{tx(call,language)}”</p><button type="button" onClick={()=>copy(tx(call,language))}>{tx("Copy",language)}</button></div>)}<div className="tl-radio-rule"><small>{tx("RADIO RULE",language)}</small><p>{tx(comms.rule,language)}</p></div></div></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("05 / ROLE RESOURCES",language)}</span><h4>{tx("Meta & Development",language)}</h4></div><span className="tl-card-index">{tx("P1 KIT",language)}</span></div>
 <div className="tl-resource-tabs"><button type="button" className={resource==="meta"?"is-active":""} onClick={()=>setResource("meta")}>{tx("Meta status",language)}</button><button type="button" className={resource==="execution"?"is-active":""} onClick={()=>setResource("execution")}>{tx("Do / Avoid",language)}</button><button type="button" className={resource==="practice"?"is-active":""} onClick={()=>setResource("practice")}>{tx("Practice",language)}</button></div>
 {resource==="meta"&&<div className="tl-meta-grid">{[["Weapon reference","Patch verification pending","No unverified OB combination is presented as current meta."],["Character skills","Verify in current client","Use live skill descriptions and a team-approved build record."],["Pet & utility","Versioned reference","Record choices with patch and review date."],["Tactical Market","Team-configured","Keep the squad-approved preset and availability notes here."]].map(row=><div className="tl-meta-card" key={tx(row[0],language)}><small>{tx(row[0],language)}</small><b>{tx(row[1],language)}</b><p>{tx(row[2],language)}</p></div>)}<div className="tl-meta-warning"><b>{tx("Patch integrity",language)}</b><span>Recommendations stay unpublished until the OB version and official patch source are verified.</span></div></div>}
 {resource==="execution"&&<div className="tl-execution-list">{[["Share position and status","Unannounced movement","Communicate before changing the squad picture."],["Verified information","Unconfirmed callouts","Label unknowns and update the team when confirmed."],["Connected movement","Squad separation","Use a clear regroup acknowledgement."],["Phase awareness","One-speed decisions","Reassess priorities as the match phase changes."],["Own the VOD","Blame-first review","Explain the information available at decision time."]].map(row=><div className="tl-execution-row" key={row[0]}><div><small>{tx("WIN",language)}</small><b>{tx(row[0],language)}</b></div><div><small>{tx("AVOID",language)}</small><b>{tx(row[1],language)}</b></div><p>{tx(row[2],language)}</p></div>)}</div>}
 {resource==="practice"&&<div className="tl-practice"><div className="tl-check-heading"><b>{tx("Daily drills",language)}</b><span>{done}/5</span></div><div className="tl-progress"><i style={{width:(done/5*100)+"%"}}/></div>{checklist(DRILLS,drills,setDrills)}<div className="tl-check-heading tl-audit-heading"><b>{tx("Post-match VOD audit",language)}</b><span>{audited}/5</span></div>{checklist(AUDIT,audit,setAudit)}</div>}</article></aside></div></div>}
 </section>;
}
  "Entry": "Entry",
  "Space": "Jagah",
  "CQC": "Close fight",
  "Trade": "P2 sync",
  "Endgame": "Endgame",
  "COMPOUND REFERENCE": "Compound",
  "ZONE REFERENCE": "Zone",
  "STEP": "STEP",
  "SETUP": "SETUP",
  "INFO CHECK": "INFO CHECK",
  "SYNC": "SYNC",
  "RESET": "RESET",
