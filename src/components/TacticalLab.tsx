import { useEffect, useState } from "react";
import "./TacticalLab.css";
import P2SecondaryRusher from "./P2SecondaryRusher";
import P3ThirdRusher from "./P3ThirdRusher";

type Workspace = "p1"|"p2"|"p3"|"p4"|"igl"|"secondary-igl"|"analysis"|"coach";
type Phase = "early"|"mid"|"endgame";
type BoardStep = 1|2|3|4;
type Recipient = "p2"|"p3"|"p4"|"igl";
const NAV:{id:Workspace;label:string;short:string}[]=[
{id:"p1",label:"P1 · Primary Rusher",short:"P1"},{id:"p2",label:"P2 · Secondary Rusher",short:"P2"},
{id:"p3",label:"P3 · Nader + 3rd Rusher",short:"P3"},{id:"p4",label:"P4 · Sniper",short:"P4"},
{id:"igl",label:"IGL · Shot-Caller",short:"IGL"},{id:"secondary-igl",label:"Secondary IGL",short:"2ND IGL"},
{id:"analysis",label:"Analysis",short:"DATA"},{id:"coach",label:"Coach",short:"COACH"}];
const AXES=[["Communication clarity",85,"Clear, concise updates that teammates can understand and acknowledge."],["Shared awareness",85,"Keeping a common, accurate understanding of team status."],["Composure",80,"Maintaining calm, deliberate communication under pressure."],["Partner coordination",90,"Listening, acknowledging and staying aligned with a teammate."],["Review consistency",85,"Completing reflection and recording useful learning points."]] as const;
const AXIS_CUES=["Did I keep updates short, clear and easy to acknowledge?","Did I confirm that teammates shared the same understanding?","Did I pause, stay composed and communicate deliberately?","Did I listen and acknowledge my partner’s updates?","Did I complete my review and record one learning point?"] as const;
const PHASES:{id:Phase;label:string;benchmark:number;focus:string;why:string;sync:string}[]=[
{id:"early",label:"Early Game",benchmark:42,focus:"Opening awareness & stable spacing",why:"The opening phase is mainly about establishing a reliable team picture. P1’s workload stays measured while positions, resources and known information are confirmed.",sync:"Share a clear position update with P2, report rear/wide status from P3 and confirm the team’s shared picture with the Team IGL."},
{id:"mid",label:"Mid Rotation",benchmark:68,focus:"Information handoffs & flexible spacing",why:"As the match develops, more information changes and the squad must keep its options clear. P1’s coordination load rises because updates, spacing and regroup readiness need more frequent review.",sync:"Confirm the P1–P2 spacing, acknowledge P3’s rear/wide update, check P4’s overview and pass verified changes to the Team IGL."},
{id:"endgame",label:"Endgame",benchmark:90,focus:"Compact awareness & fast team sync",why:"A smaller play area can compress the squad’s available space. The benchmark rises to reflect higher precision in status updates, compact spacing and quick acknowledgement—not a guaranteed gameplay outcome.",sync:"Keep P1 and P2 connected, verify P3’s perimeter awareness, confirm P4’s overview and align the next team decision with the Team IGL."}];
const COMMS:Record<Recipient,{label:string;trigger:string;calls:string[];rule:string}>={
p2:{label:"P2 · Secondary Rusher",trigger:"P1 changes position or needs a coordinated regroup.",calls:["P2, I’m ahead on your right. Keep spacing.","Route is uncertain. Hold for confirmation.","I’m regrouping with you now."],rule:"One location update, one status, then wait for acknowledgement."},
p3:{label:"P3 · Nader + 3rd Rusher",trigger:"An area is unchecked or the squad needs a shared status update.",calls:["P3, upper floor is unchecked. Hold.","I’m at the west side of the compound.","Wait for the IGL’s next movement call."],rule:"Report confirmed information only. Do not turn assumptions into callouts."},
p4:{label:"P4 · Sniper",trigger:"P1 needs to confirm visibility, cover or squad movement status.",calls:["P4, visibility is limited from my position.","Covered route is available from my side.","Confirm your position before we move."],rule:"Keep the update concise and state whether the information is confirmed."},
igl:{label:"Team IGL",trigger:"First contact, changing pressure, route uncertainty or regroup.",calls:["Front area occupied. Two teams visible.","Our current route is uncertain. Recommend holding.","Squad is regrouped and ready for your next call."],rule:"P1 reports the frontline picture; the designated Team IGL owns the shared team decision."}};
const DRILLS=["Clear communication practice · 10 min","Shared awareness check · 10 min","Composure reset practice · 10 min","Partner coordination review · 15 min","VOD reflection · 15 min"];
const AUDIT=["Did I keep my updates clear and concise?","Did I confirm shared understanding?","Did I stay composed under pressure?","Did I acknowledge teammate input?","Did I record one learning point from my VOD?"];
const P1_LANGUAGE_DATA:Record<"en"|"hinglish",Record<string,string>>={en:{},hinglish:{
  "Communication clarity": "Clear communication",
  "Shared awareness": "Squad ki shared samajh",
  "Composure": "Pressure mein calm rehna",
  "Partner coordination": "Partner ke saath coordination",
  "Review consistency": "Regular review",
  "Clear, concise updates that teammates can understand and acknowledge.": "Aisi clear aur chhoti updates jo teammate samajh kar acknowledge kar sake.",
  "Keeping a common, accurate understanding of team status.": "Team ka shared status sabko sahi aur clear pata ho.",
  "Maintaining calm, deliberate communication under pressure.": "Pressure mein bhi calm rehkar soch-samajh kar baat karna.",
  "Listening, acknowledging and staying aligned with a teammate.": "Teammate ki baat sunna, acknowledge karna aur aligned rehna.",
  "Completing reflection and recording useful learning points.": "Review complete karke useful learning points note karna.",
  "Did I keep updates short, clear and easy to acknowledge?": "Kya meri updates chhoti, clear aur acknowledge karne layak thi?",
  "Did I confirm that teammates shared the same understanding?": "Kya maine confirm kiya ki teammates ko same baat samajh aayi?",
  "Did I pause, stay composed and communicate deliberately?": "Kya main ruka, calm raha aur soch kar communicate kiya?",
  "Did I listen and acknowledge my partner’s updates?": "Kya maine partner ki updates suni aur acknowledge ki?",
  "Did I complete my review and record one learning point?": "Kya maine review complete karke ek learning point note kiya?",
  "Clear communication practice · 10 min": "Clear communication practice · 10 min",
  "Shared awareness check · 10 min": "Squad ki shared awareness check · 10 min",
  "Composure reset practice · 10 min": "Calm rehne ki practice · 10 min",
  "Partner coordination review · 15 min": "Partner coordination review · 15 min",
  "VOD reflection · 15 min": "VOD reflection · 15 min",
  "Did I keep my updates clear and concise?": "Kya meri updates clear aur short thi?",
  "Did I confirm shared understanding?": "Kya maine shared understanding confirm ki?",
  "Did I stay composed under pressure?": "Kya main pressure mein calm raha?",
  "Did I acknowledge teammate input?": "Kya maine teammate ki baat acknowledge ki?",
  "Did I record one learning point from my VOD?": "Kya maine VOD se ek learning point note kiya?",
  "Communication": "Clear comms",
  "Awareness": "Shared awareness",
  "Partner sync": "Partner sync",
  "Review": "Review",
  "Target benchmark": "Target benchmark",
  "Practice readiness": "Practice readiness",
  "ROLE IMPACT": "ROLE PAR ASAR",
  "FOCUS CUE": "FOCUS CUE",
  "PRACTICE PROGRESS": "PRACTICE PROGRESS",
  "Based on your saved P1 practice and VOD review checks.": "Aapke saved P1 practice aur VOD review checks par based.",
  "Illustrative target rubric · readiness is completion-based, not a measured skill score.": "Target rubric example hai · readiness sirf completed checks par based hai, skill ka measured score nahi.",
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
  "Team IGL owns the shared team decision": "Bada decision IGL hi lega",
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
  "Team IGL": "Team IGL",
  "P1 changes position or needs a coordinated regroup.": "P1 position badal raha ho ya sabko saath regroup karna ho.",
  "An area is unchecked or the squad needs a shared status update.": "Koi area check nahi hua ya squad ko ek jaisi status update chahiye.",
  "P1 needs to confirm visibility, cover or squad movement status.": "P1 ko visibility, Cover ya squad ki movement confirm karni ho.",
  "First contact, changing pressure, route uncertainty or regroup.": "Pehla contact, badhta pressure, route clear na hona ya regroup.",
  "One location update, one status, then wait for acknowledgement.": "Ek baar location bata, status de aur saamne wale ke reply ka wait kar.",
  "Report confirmed information only. Do not turn assumptions into callouts.": "Sirf pakki info bol. Andaze ko callout mat bana.",
  "Keep the update concise and state whether the information is confirmed.": "Call chhoti rakh aur bata info confirm hai ya nahi.",
  "P1 reports the frontline picture; the designated Team IGL owns the shared team decision.": "P1 saamne ka haal batayega; bade decision designated IGL hi lega.",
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
  "Vanguard awareness → Space clarity → Team continuity": "Vanguard awareness → Team ke liye jagah → Squad connected",
  "P2 · Connected frontline support": "P2 · Paired team support",
  "Vanguard Tempo & Space Load": "Vanguard Tempo & Space Load",
  "Vanguard Tempo & Space Load %": "Vanguard Tempo & Space Load %",
  "0–100% SCALE": "0–100% SCALE",
  "WHY THIS CURVE CHANGES": "YE CURVE KYUN BADALTI HAI",
  "Opening awareness & stable spacing": "Shuruat ki info aur stable spacing",
  "The opening phase is mainly about establishing a reliable team picture. P1’s workload stays measured while positions, resources and known information are confirmed.": "Shuruat mein team ki position aur confirmed info clear rakhni hoti hai. P1 ka workload measured rehta hai jab squad apna shared picture set karti hai.",
  "Share a clear position update with P2, report rear/wide status from P3 and confirm the team’s shared picture with the Team IGL.": "P2 ko apni position batao, P3 se rear/wide status lo aur Team IGL ke saath shared picture confirm karo.",
  "Information handoffs & flexible spacing": "Info handoff aur flexible spacing",
  "As the match develops, more information changes and the squad must keep its options clear. P1’s coordination load rises because updates, spacing and regroup readiness need more frequent review.": "Match aage badhne par info badalti rehti hai. P1 ko updates, spacing aur regroup readiness ko zyada regularly check karna hota hai.",
  "Confirm the P1–P2 spacing, acknowledge P3’s rear/wide update, check P4’s overview and pass verified changes to the Team IGL.": "P1–P2 ka gap confirm karo, P3 ka rear/wide update acknowledge karo, P4 ka overview lo aur verified update Team IGL ko do.",
  "Compact awareness & fast team sync": "Compact awareness aur fast team sync",
  "A smaller play area can compress the squad’s available space. The benchmark rises to reflect higher precision in status updates, compact spacing and quick acknowledgement—not a guaranteed gameplay outcome.": "Chhota play area squad ki available jagah ko compact kar sakta hai. Isliye status update, spacing aur acknowledgement par zyada focus hota hai—ye guaranteed result nahi hai.",
  "Keep P1 and P2 connected, verify P3’s perimeter awareness, confirm P4’s overview and align the next team decision with the Team IGL.": "P1 aur P2 connected rakho, P3 ka perimeter status verify karo, P4 ka overview lo aur next team decision Team IGL ke saath align karo.",
  "Coaching benchmark only · not official Garena statistics or live match telemetry": "Sirf coaching benchmark · official Garena stats ya live match data nahi",
  "Abstract four-player awareness and spacing board": "4-player awareness aur spacing ka schematic board",
  "Board B · Endgame zone regroup": "Board B · Endgame zone regroup",
  "P1 · Vanguard awareness": "P1 · Vanguard awareness",
  "P2 · Paired support": "P2 · Paired support",
  "P3 · Rear / wide awareness": "P3 · Rear / wide awareness",
  "P4 · Elevated overview": "P4 · Elevated overview",
  "Play 4-Step Flow": "Play 4-Step Flow",
  "Stop 4-Step Flow": "Stop 4-Step Flow",
  "Schematic coaching model · positions are illustrative": "Schematic coaching model · positions illustrative hain",
  "STEP DETAILS": "STEP DETAILS",
  "P1 RELATIVE POSITION & VANGUARD FOCUS": "P1 KI POSITION AUR VANGUARD FOCUS",
  "SQUAD SYNC CHECK": "SQUAD SYNC CHECK",
  "RECOMMENDED VOICE CALLOUT": "RECOMMENDED VOICE CALLOUT",
  "P1 checks the shared front-side picture while staying connected to P2. P3 and P4 establish their awareness coverage.": "P1, P2 ke saath connected rehkar saamne ki shared info check karta hai. P3 aur P4 apni awareness coverage set karte hain.",
  "Confirm all four player positions, current status and the Team IGL’s shared plan.": "Chaaro players ki position, current status aur Team IGL ka shared plan confirm karo.",
  "Setup check: P1 and P2 connected; P3 rear status; P4 overview; Team IGL, confirm the team picture.": "Setup check: P1 aur P2 connected; P3 rear status; P4 overview; Team IGL, team picture confirm karo.",
  "P1 verifies what is visible and what remains unknown. P2 stays paired; P3 checks the wide/rear awareness arc; P4 shares the overview.": "P1 visible info aur unknowns alag karta hai. P2 paired rehta hai; P3 wide/rear awareness check karta hai; P4 overview share karta hai.",
  "Separate confirmed information from unknowns and acknowledge each teammate’s update before changing the shared plan.": "Confirmed info aur unknowns alag rakho; shared plan badalne se pehle har teammate ka update acknowledge karo.",
  "Info check: confirmed details only. P2 status? P3 rear clear or unknown? P4 overview? Team IGL, update received.": "Info check: sirf confirmed details. P2 status? P3 rear clear ya unknown? P4 overview? Team IGL, update mil gaya.",
  "P1 and P2 remain the connected front pair. P3 holds the rear/wide-awareness arc and P4 anchors the elevated overview.": "P1 aur P2 connected pair rehte hain. P3 rear/wide-awareness arc sambhalta hai aur P4 elevated overview rakhta hai.",
  "Check spacing and availability across P1–P2, P3’s awareness status, P4’s overview and the Team IGL’s current call.": "P1–P2 spacing aur availability, P3 awareness, P4 overview aur Team IGL ka current call check karo.",
  "Sync check: P1–P2 paired, P3 rear/wide set, P4 overview set. Team IGL, all status updates acknowledged.": "Sync check: P1–P2 paired, P3 rear/wide set, P4 overview set. Team IGL, sab updates acknowledge ho gaye.",
  "P1 returns to the team’s shared spacing with P2. P3 and P4 confirm perimeter awareness while the squad resets its information picture.": "P1, P2 ke saath shared spacing mein laut ta hai. P3 aur P4 perimeter awareness confirm karte hain aur squad info picture reset karti hai.",
  "Confirm all four positions, note any unknowns and wait for the Team IGL’s next team-wide decision.": "Chaaro positions confirm karo, unknowns note karo aur Team IGL ke next team-wide decision ka wait karo.",
  "Reset check: all four positions confirmed; unknowns called out; Team IGL, ready for next plan.": "Reset check: chaaro positions confirm; unknowns share; Team IGL, next plan ke liye ready.",
  "4 STEP FLOW": "4 STEP KA FLOW",
  "P1 Vanguard Awareness Boards": "P1 Vanguard Awareness Boards",
  "TEAM COMMAND": "TEAM COMMAND",
}};
function tx(value:string,language:"en"|"hinglish"){return P1_LANGUAGE_DATA[language][value]??value;}


function Radar({language,drills,audit}:{language:"en"|"hinglish";drills:boolean[];audit:boolean[]}){
 const [active,setActive]=useState(0),cx=160,cy=142,r=88;
 const point=(i:number,v:number)=>{const a=-Math.PI/2+i*Math.PI*2/5,rr=r*v/100;return [cx+Math.cos(a)*rr,cy+Math.sin(a)*rr];};
 const target=AXES.map((a,i)=>point(i,a[1]).join(",")).join(" ");
 const readiness=AXES.map((_,i)=>(drills[i]?50:0)+(audit[i]?50:0));
 const practice=readiness.map((v,i)=>point(i,v).join(",")).join(" ");
 const labels=["Communication","Awareness","Composure","Partner sync","Review"];
 const activeReadiness=readiness[active];
 return <div className="tl-radar-wrap tl-role-dna-radar">
  <div className="tl-radar-legend"><span><i className="tl-legend-benchmark"/> {tx("Target benchmark",language)}</span><span><i className="tl-legend-practice"/> {tx("Practice readiness",language)}</span></div>
  <svg viewBox="0 0 320 286" className="tl-radar-svg tl-role-dna-svg" role="img" aria-label={tx("P1 five-axis benchmark radar",language)}>
   {([20,40,60,80,100] as const).map(n=><polygon key={n} points={AXES.map((_,i)=>point(i,n).join(",")).join(" ")} className="tl-radar-grid"/>)}
   {AXES.map((a,i)=>{const p=point(i,100);return <line key={a[0]} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="tl-radar-axis"/>;})}
   <polygon points={target} className="tl-radar-area tl-radar-target"/>
   <polygon points={practice} className="tl-radar-practice"/>
   {AXES.map((a,i)=>{const p=point(i,a[1]);return <circle key={a[0]} cx={p[0]} cy={p[1]} r={active===i?6:3.5} className="tl-radar-point"/>;})}
   {AXES.map((a,i)=>{const p=point(i,124);return <text key={a[0]} x={p[0]} y={p[1]} textAnchor="middle" className="tl-radar-label">{tx(labels[i],language)}</text>;})}
  </svg>
  <div className="tl-radar-pills">{AXES.map((a,i)=><button key={a[0]} type="button" className={active===i?"is-active":""} aria-pressed={active===i} onClick={()=>setActive(i)}>{tx(a[0],language)}</button>)}</div>
  <div className="tl-radar-detail tl-role-dna-spotlight">
   <div className="tl-spotlight-score"><strong>{AXES[active][1]}<small>/100</small></strong><span>{tx("Target benchmark",language)}</span><strong className="tl-practice-score">{activeReadiness}<small>/100</small></strong><span>{tx("Practice readiness",language)}</span></div>
   <div className="tl-spotlight-copy"><b>{tx(AXES[active][0],language)}</b><small>{tx("ROLE IMPACT",language)}</small><p>{tx(AXES[active][2],language)}</p><small>{tx("FOCUS CUE",language)}</small><p>{tx(AXIS_CUES[active],language)}</p></div>
   <div className="tl-spotlight-meter" role="img" aria-label={tx("Practice readiness",language)+" "+activeReadiness+"%"}><i style={{width:activeReadiness+"%"}}/></div>
  </div>
  <small className="tl-data-note">{tx("Based on your saved P1 practice and VOD review checks.",language)} {tx("Illustrative target rubric · readiness is completion-based, not a measured skill score.",language)}</small>
 </div>;
}
function PhaseChart({phase,onPhase,language}:{phase:Phase;onPhase:(v:Phase)=>void;language:"en"|"hinglish"}){
 const current=PHASES.find(p=>p.id===phase)!;
 const x=[66,180,294], y=(value:number)=>185-value*1.45;
 const line=PHASES.map((p,i)=>x[i]+","+y(p.benchmark)).join(" ");
 return <div className="tl-phase-visual">
  <div className="tl-phase-metric">{tx("Vanguard Tempo & Space Load %",language)}</div>
  <svg viewBox="0 0 340 232" className="tl-phase-svg tl-phase-benchmark" role="img" aria-label={tx("P1 phase benchmark from 42 to 90 percent",language)}>
   {[0,25,50,75,100].map(v=><g key={v}><line x1="48" x2="320" y1={y(v)} y2={y(v)} className="tl-chart-grid"/><text x="38" y={y(v)+3} textAnchor="end" className="tl-chart-label">{v}%</text></g>)}
   <polyline points={line} className="tl-chart-line tl-chart-line-activity"/>
   {PHASES.map((p,i)=><g key={p.id} className="tl-phase-node" role="button" tabIndex={0} aria-label={tx(p.label,language)+" "+p.benchmark+"%"} aria-pressed={phase===p.id} onClick={()=>onPhase(p.id)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onPhase(p.id);}}}>
    <circle cx={x[i]} cy={y(p.benchmark)} r={phase===p.id?10:7} className="tl-chart-point-activity"/>
    <text x={x[i]} y={y(p.benchmark)-17} textAnchor="middle" className="tl-phase-value">{p.benchmark}%</text>
    <text x={x[i]} y="216" textAnchor="middle" className="tl-chart-label">{tx(p.label,language)}</text>
   </g>)}
  </svg>
  <div className="tl-phase-tabs">{PHASES.map(p=><button type="button" key={p.id} className={phase===p.id?"is-active":""} aria-pressed={phase===p.id} onClick={()=>onPhase(p.id)}><span>{tx(p.label,language)}</span><b>{p.benchmark}%</b></button>)}</div>
  <div className="tl-phase-explanation"><span className="tl-card-kicker">{tx("WHY THIS CURVE CHANGES",language)}</span><b>{tx(current.focus,language)}</b><p>{tx(current.why,language)}</p><small>{tx("TEAM SYNC CHECK",language)}</small><p>{tx(current.sync,language)}</p></div>
  <small className="tl-data-note">{tx("Coaching benchmark only · not official Garena statistics or live match telemetry",language)}</small>
 </div>;
}
const BOARD_STEPS:{id:BoardStep;label:string;position:string;sync:string;callout:string}[]=[
{id:1,label:"Setup",position:"P1 checks the shared front-side picture while staying connected to P2. P3 and P4 establish their awareness coverage.",sync:"Confirm all four player positions, current status and the Team IGL’s shared plan.",callout:"Setup check: P1 and P2 connected; P3 rear status; P4 overview; Team IGL, confirm the team picture."},
{id:2,label:"Info check",position:"P1 verifies what is visible and what remains unknown. P2 stays paired; P3 checks the wide/rear awareness arc; P4 shares the overview.",sync:"Separate confirmed information from unknowns and acknowledge each teammate’s update before changing the shared plan.",callout:"Info check: confirmed details only. P2 status? P3 rear clear or unknown? P4 overview? Team IGL, update received."},
{id:3,label:"Sync",position:"P1 and P2 remain the connected front pair. P3 holds the rear/wide-awareness arc and P4 anchors the elevated overview.",sync:"Check spacing and availability across P1–P2, P3’s awareness status, P4’s overview and the Team IGL’s current call.",callout:"Sync check: P1–P2 paired, P3 rear/wide set, P4 overview set. Team IGL, all status updates acknowledged."},
{id:4,label:"Reset",position:"P1 returns to the team’s shared spacing with P2. P3 and P4 confirm perimeter awareness while the squad resets its information picture.",sync:"Confirm all four positions, note any unknowns and wait for the Team IGL’s next team-wide decision.",callout:"Reset check: all four positions confirmed; unknowns called out; Team IGL, ready for next plan."}
];
function Board({scenario,step,language}:{scenario:"compound"|"zone";step:number;language:"en"|"hinglish"}){
 const xs=scenario==="compound"?[[150,132,156,142],[178,174,180,170],[78,72,82,92],[252,250,260,240]]:[[145,130,158,148],[174,170,182,170],[70,65,80,90],[250,252,260,245]];
 const ys=scenario==="compound"?[[245,220,205,220],[258,235,220,236],[300,290,280,275],[90,100,105,115]]:[[240,218,198,220],[250,230,215,235],[210,205,195,205],[85,95,100,110]];
 const p1x=xs[0][step-1],p1y=ys[0][step-1],p2x=xs[1][step-1],p2y=ys[1][step-1],p3x=xs[2][step-1],p3y=ys[2][step-1],p4x=xs[3][step-1],p4y=ys[3][step-1];
 return <svg viewBox="0 0 320 350" className="tl-board-svg" role="img" aria-label={tx("Abstract four-player awareness and spacing board",language)}>
 <defs><pattern id="tl-board-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" className="tl-board-grid-line" fill="none"/></pattern></defs><rect width="320" height="350" fill="url(#tl-board-grid)"/>
 {scenario==="compound"?<><rect x="104" y="70" width="125" height="125" rx="8" className="tl-board-structure"/><path d="M104 130H229M166 70V195" className="tl-board-structure-line"/><text x="166" y="56" textAnchor="middle" className="tl-board-label">{tx("COMPOUND REFERENCE",language)}</text></>:<><circle cx="165" cy="175" r="116" className="tl-zone-outer"/><circle cx="165" cy="175" r="70" className="tl-zone-inner"/><path d="M28 310Q115 245 165 175T280 62" className="tl-board-route"/><text x="165" y="38" textAnchor="middle" className="tl-board-label">{tx("ZONE REFERENCE",language)}</text></>}
 <path d={`M${p1x} ${p1y} L${p2x} ${p2y}`} className="tl-board-connection"/>
 <path d={`M${p3x-28} ${p3y-12} Q${p3x} ${p3y-42} ${p3x+30} ${p3y-12}`} className="tl-board-rear-arc"/>
 <path d={`M${p4x} ${p4y} L${p2x} ${p2y}`} className="tl-board-sightline"/>
 <g className="tl-player-node tl-player-p1" transform={`translate(${p1x} ${p1y})`}><path d="M0 -19 L-32 -78 Q0 -92 32 -78 Z" className="tl-p1-awareness-cone"/><circle r="21" className="tl-p1-hero-ring"/><circle r="15" className="tl-node tl-node-p1"/><text y="4" textAnchor="middle" className="tl-node-text">P1</text><rect x="-38" y="25" width="76" height="16" rx="5" className="tl-p1-badge"/><text x="0" y="36" textAnchor="middle" className="tl-p1-badge-text">{tx("YOUR ROLE · P1",language)}</text></g>
 {[{id:"P2",x:p2x,y:p2y},{id:"P3",x:p3x,y:p3y},{id:"P4",x:p4x,y:p4y}].map(node=><g key={node.id} className="tl-player-node" transform={`translate(${node.x} ${node.y})`}><circle r="15" className={`tl-node tl-node-${node.id.toLowerCase()}`}/><text y="4" textAnchor="middle" className="tl-node-text">{node.id}</text></g>)}
 <text x="12" y="337" className="tl-board-label">{tx("STEP",language)} {step} / 4 · {tx(BOARD_STEPS[step-1].label.toUpperCase(),language)}</text></svg>;
}
function readP1RoleDnaChecks(teamKey:string,kind:"drills"|"audit"):boolean[]{
 try{const raw=window.localStorage.getItem("squad-os:p1:role-dna:"+teamKey+":"+kind);const parsed=raw?JSON.parse(raw):[];return Array.from({length:5},(_,i)=>parsed?.[i]===true);}catch{return Array(5).fill(false);}
}
export default function TacticalLab({teamId,initialLanguage="en",onLanguageChange}:{teamId?:string|null;initialLanguage?:"en"|"hinglish";onLanguageChange?:(language:"en"|"hinglish")=>void}){
 const [workspace,setWorkspace]=useState<Workspace>("p1"),[language,setLanguage]=useState<"en"|"hinglish">(initialLanguage),[phase,setPhase]=useState<Phase>("early"),[scenario,setScenario]=useState<"compound"|"zone">("compound"),[step,setStep]=useState<BoardStep>(1),[autoPlay,setAutoPlay]=useState(false),[recipient,setRecipient]=useState<Recipient>("p2"),[resource,setResource]=useState<"meta"|"execution"|"practice">("meta");
 const teamKey=teamId??"local";
 const [practiceState,setPracticeState]=useState(()=>({teamKey,drills:readP1RoleDnaChecks(teamKey,"drills"),audit:readP1RoleDnaChecks(teamKey,"audit")}));
 const drills=practiceState.teamKey===teamKey?practiceState.drills:readP1RoleDnaChecks(teamKey,"drills");
 const audit=practiceState.teamKey===teamKey?practiceState.audit:readP1RoleDnaChecks(teamKey,"audit");
 const setDrills=(value:boolean[])=>setPracticeState({teamKey,drills:value,audit});
 const setAudit=(value:boolean[])=>setPracticeState({teamKey,drills,audit:value});
 useEffect(()=>{if(practiceState.teamKey!==teamKey)setPracticeState({teamKey,drills:readP1RoleDnaChecks(teamKey,"drills"),audit:readP1RoleDnaChecks(teamKey,"audit")});},[teamKey,practiceState.teamKey]);
 useEffect(()=>{if(practiceState.teamKey!==teamKey)return;try{window.localStorage.setItem("squad-os:p1:role-dna:"+teamKey+":drills",JSON.stringify(drills));window.localStorage.setItem("squad-os:p1:role-dna:"+teamKey+":audit",JSON.stringify(audit));}catch{/* Local persistence is best-effort; controls remain usable. */}},[teamKey,practiceState,drills,audit]);
 const comms=COMMS[recipient],done=drills.filter(Boolean).length,audited=audit.filter(Boolean).length;
 useEffect(()=>{if(!autoPlay)return;const timer=window.setInterval(()=>setStep(current=>(current===4?1:(current+1) as BoardStep)),1350);return()=>window.clearInterval(timer);},[autoPlay]);
 const copy=(value:string)=>{if(navigator.clipboard?.writeText)void navigator.clipboard.writeText(value);};
 const checklist=(items:string[],values:boolean[],setter:(v:boolean[])=>void)=><div className="tl-checklist">{items.map((item,i)=><label className="tl-check-row" key={item}><input type="checkbox" checked={values[i]} onChange={()=>setter(values.map((v,n)=>n===i?!v:v))}/><span>{tx(item,language)}</span></label>)}</div>;
 return <section className="tactical-lab" data-team-id={teamId??undefined} data-language={language} aria-label="Tactical Lab">
 <header className="tl-header"><div className="tl-heading"><span className="tl-eyebrow">{tx("TEAM INTELLIGENCE",language)}</span><h2>Tactical Lab</h2><p>{tx("Role intelligence · Performance workspace",language)}</p></div><div className="tl-language"><button type="button" className={language==="en"?"is-active":""} aria-pressed={language==="en"} onClick={()=>{setLanguage("en");onLanguageChange?.("en");}}>EN</button><button type="button" className={language==="hinglish"?"is-active":""} aria-pressed={language==="hinglish"} onClick={()=>{setLanguage("hinglish");onLanguageChange?.("hinglish");}}>HINGLISH</button></div></header>
 <nav className="tl-workspace-nav" role="tablist" aria-label={tx("Role and command selector",language)}>{NAV.map(item=><button key={item.id} type="button" role="tab" aria-selected={workspace===item.id} className={workspace===item.id?"is-active":""} onClick={()=>{setWorkspace(item.id);setPhase("early");setStep(1);}}><span className="tl-workspace-short">{item.short}</span><span className="tl-workspace-label">{item.label}</span></button>)}</nav>
 {workspace==="p2"?<div className="tl-workspace" role="tabpanel" aria-label="P2 Secondary Rusher"><P2SecondaryRusher language={language} teamId={teamId}/></div>:workspace==="p3"?<div className="tl-workspace" role="tabpanel" aria-label="P3 Third Rusher"><P3ThirdRusher language={language} teamId={teamId}/></div>:workspace!=="p1"?<div className="tl-workspace tl-workspace-empty" role="tabpanel"><span className="tl-eyebrow">{tx("WORKSPACE RESERVED",language)}</span><h3>{NAV.find(n=>n.id===workspace)?.label}</h3><p>{tx("This dedicated tab is reserved for its own playbook. P1 content remains isolated in P1 · Primary Rusher.",language)}</p></div>:<div className="tl-workspace tl-workspace-enter" role="tabpanel" aria-label={tx("P1 Primary Rusher",language)}>
 <div className="tl-workspace-heading"><div><span className="tl-eyebrow">{tx("P1 / ROLE INTELLIGENCE",language)}</span><h3>{tx("Primary Rusher",language)} <span className="tl-heading-tag">{tx("FIRST-CONTACT SPECIALIST",language)}</span></h3></div><span className="tl-ready-indicator"><i/> {tx("P1 blueprint active",language)}</span></div>
 <div className="tl-kpi-strip"><div><small>{tx("CORE MISSION",language)}</small><b>{tx("Vanguard awareness → Space clarity → Team continuity",language)}</b></div><div><small>{tx("ROLE PARTNER",language)}</small><b>{tx("P2 · Connected frontline support",language)}</b></div><div><small>{tx("TEAM COMMAND",language)}</small><b>{tx("Team IGL owns the shared team decision",language)}</b></div></div>
 <div className="tl-layout"><div className="tl-primary-column"><div className="tl-overview-grid">
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("01 / ROLE DNA",language)}</span><h4>{tx("P1 Attribute Radar",language)}</h4></div><span className="tl-card-index">{tx("5 AXIS",language)}</span></div><Radar language={language} drills={drills} audit={audit}/></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("02 / MATCH FLOW",language)}</span><h4>{tx("Vanguard Tempo & Space Load",language)}</h4></div><span className="tl-card-index">{tx("0–100% SCALE",language)}</span></div><PhaseChart phase={phase} onPhase={setPhase} language={language}/></article></div>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("03 / TEAM POSITIONING",language)}</span><h4>{tx("P1 Vanguard Awareness Boards",language)}</h4></div><span className="tl-card-index">{tx("4 STEP FLOW",language)}</span></div>
 <div className="tl-board-toolbar"><div className="tl-toggle-group"><button type="button" className={scenario==="compound"?"is-active":""} onClick={()=>{setScenario("compound");setStep(1);setAutoPlay(false);}}>{tx("Board A · Compound awareness",language)}</button><button type="button" className={scenario==="zone"?"is-active":""} onClick={()=>{setScenario("zone");setStep(1);setAutoPlay(false);}}>{tx("Board B · Endgame zone regroup",language)}</button></div><span>{tx("STEP",language)} {step} / 4</span></div><div className="tl-board-visual"><Board scenario={scenario} step={step} language={language}/><div className="tl-board-legend"><span className="tl-legend-p1">{tx("P1 · Vanguard awareness",language)}</span><span>{tx("P2 · Paired support",language)}</span><span>{tx("P3 · Rear / wide awareness",language)}</span><span>{tx("P4 · Elevated overview",language)}</span></div></div>
 <div className="tl-step-controls">{BOARD_STEPS.map(item=><button type="button" key={item.id} className={step===item.id?"is-active":""} aria-pressed={step===item.id} onClick={()=>{setStep(item.id);setAutoPlay(false);}}><b>0{item.id}</b>{tx(item.label,language)}</button>)}</div>
 <div className="tl-flow-actions"><button type="button" className={autoPlay?"is-playing":""} onClick={()=>setAutoPlay(value=>!value)}>{tx(autoPlay?"Stop 4-Step Flow":"Play 4-Step Flow",language)}</button><span>{tx("Schematic coaching model · positions are illustrative",language)}</span></div>
 <div className="tl-step-details"><span className="tl-card-kicker">{tx("STEP DETAILS",language)} · 0{step}</span><div><small>{tx("P1 RELATIVE POSITION & VANGUARD FOCUS",language)}</small><p>{tx(BOARD_STEPS[step-1].position,language)}</p></div><div><small>{tx("SQUAD SYNC CHECK",language)}</small><p>{tx(BOARD_STEPS[step-1].sync,language)}</p></div><div className="tl-step-callout"><small>{tx("RECOMMENDED VOICE CALLOUT",language)}</small><p>“{tx(BOARD_STEPS[step-1].callout,language)}”</p></div></div></article></div>
 <aside className="tl-secondary-column"><article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("04 / RADIO DISCIPLINE",language)}</span><h4>{tx("P1 Comms Switchboard",language)}</h4></div><span className="tl-card-index">{tx("1:1",language)}</span></div>
 <div className="tl-recipient-switcher">{(["p2","p3","p4","igl"] as Recipient[]).map(id=><button key={id} type="button" className={recipient===id?"is-active":""} aria-pressed={recipient===id} onClick={()=>setRecipient(id)}>{id==="igl"?"Team IGL":id.toUpperCase()}</button>)}</div>
 <div className="tl-comms-detail"><span className="tl-card-kicker">{tx("TO",language)} {tx(comms.label,language).toUpperCase()}</span><b>{tx(comms.trigger,language)}</b>{comms.calls.map(call=><div className="tl-callout" key={tx(call,language)}><p>“{tx(call,language)}”</p><button type="button" onClick={()=>copy(tx(call,language))}>{tx("Copy",language)}</button></div>)}<div className="tl-radio-rule"><small>{tx("RADIO RULE",language)}</small><p>{tx(comms.rule,language)}</p></div></div></article>
 <article className="tl-card"><div className="tl-card-heading"><div><span className="tl-card-kicker">{tx("05 / ROLE RESOURCES",language)}</span><h4>{tx("Meta & Development",language)}</h4></div><span className="tl-card-index">{tx("P1 KIT",language)}</span></div>
 <div className="tl-resource-tabs"><button type="button" className={resource==="meta"?"is-active":""} onClick={()=>setResource("meta")}>{tx("Meta status",language)}</button><button type="button" className={resource==="execution"?"is-active":""} onClick={()=>setResource("execution")}>{tx("Do / Avoid",language)}</button><button type="button" className={resource==="practice"?"is-active":""} onClick={()=>setResource("practice")}>{tx("Practice",language)}</button></div>
 {resource==="meta"&&<div className="tl-meta-grid">{[["Weapon reference","Patch verification pending","No unverified OB combination is presented as current meta."],["Character skills","Verify in current client","Use live skill descriptions and a team-approved build record."],["Pet & utility","Versioned reference","Record choices with patch and review date."],["Tactical Market","Team-configured","Keep the squad-approved preset and availability notes here."]].map(row=><div className="tl-meta-card" key={tx(row[0],language)}><small>{tx(row[0],language)}</small><b>{tx(row[1],language)}</b><p>{tx(row[2],language)}</p></div>)}<div className="tl-meta-warning"><b>{tx("Patch integrity",language)}</b><span>Recommendations stay unpublished until the OB version and official patch source are verified.</span></div></div>}
 {resource==="execution"&&<div className="tl-execution-list">{[["Share position and status","Unannounced movement","Communicate before changing the squad picture."],["Verified information","Unconfirmed callouts","Label unknowns and update the team when confirmed."],["Connected movement","Squad separation","Use a clear regroup acknowledgement."],["Phase awareness","One-speed decisions","Reassess priorities as the match phase changes."],["Own the VOD","Blame-first review","Explain the information available at decision time."]].map(row=><div className="tl-execution-row" key={row[0]}><div><small>{tx("WIN",language)}</small><b>{tx(row[0],language)}</b></div><div><small>{tx("AVOID",language)}</small><b>{tx(row[1],language)}</b></div><p>{tx(row[2],language)}</p></div>)}</div>}
 {resource==="practice"&&<div className="tl-practice"><div className="tl-check-heading"><b>{tx("Daily drills",language)}</b><span>{done}/5</span></div><div className="tl-progress"><i style={{width:(done/5*100)+"%"}}/></div>{checklist(DRILLS,drills,setDrills)}<div className="tl-check-heading tl-audit-heading"><b>{tx("Post-match VOD audit",language)}</b><span>{audited}/5</span></div>{checklist(AUDIT,audit,setAudit)}</div>}</article></aside></div></div>}
 </section>;
}
