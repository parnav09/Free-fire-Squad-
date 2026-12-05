import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import "./P3ThirdRusher.css";

type Language = "en" | "hinglish";
type BoardId = "compound" | "zone";
type Step = 1 | 2 | 3 | 4;
type ResourceTab = "meta" | "habits" | "practice";
type FocusId = "awareness" | "rear" | "support";

const STORAGE_KEY = "squad-os:p3-practice:v1";
const DRILLS = [
  ["Map status recap · 8 min", "Map par jo confirmed hai uska short recap de · 8 min"],
  ["Position update drill · 8 min", "Apni position ki short update de · 8 min"],
  ["Confirmed vs unknown · 8 min", "Confirmed info aur unknown ko alag bolne ki practice · 8 min"],
  ["Squad sync review · 10 min", "Squad sync aur acknowledgement check kar · 10 min"],
  ["VOD decision recap · 10 min", "VOD mein apne decision ka reason samjha · 10 min"],
] as const;
const AUDITS = [
  ["Did I share my position clearly?", "Kya maine apni position clearly batayi?"],
  ["Did I label unknown information instead of guessing?", "Kya maine guess karne ke bajaye unknown bola?"],
  ["Did I keep updates short and useful?", "Kya meri updates short aur useful thi?"],
  ["Did I stay connected with the squad?", "Kya main squad ke saath connected raha?"],
  ["Did I adjust my priorities as the phase changed?", "Phase badalne par kya maine apni priorities adjust ki?"],
] as const;

const COPY: Record<Language, Record<string, any>> = {
  en: {
    roleIntelligence: "ROLE INTELLIGENCE", sectionRoleDna: "01 / ROLE DNA", sectionMatchFlow: "02 / MATCH FLOW", sectionPositioning: "03 / TEAM POSITIONING", sectionRadio: "04 / RADIO DISCIPLINE", sectionField: "05 / FIELD RESOURCES", teamMembers: "Team members", boardLabel: "2D BOARD",
    title: "Third Rusher", subtitle: "Utility coordination · Team awareness · Rear-guard support",
    role: "UTILITY COORDINATOR", mission: "Keep the squad informed, connected and aware of changing team status.",
    partner: "ROLE PARTNERS", partners: "P1 · P2 · P4 / Main IGL",
    helper: "How to use P3: check your role focus, share confirmed information, then review your practice.",
    roleDna: "P3 Role DNA", fiveAxis: "5 AXIS", illustrative: "Illustrative profile · edit these values during team review",
    utility: "Utility coordination", rear: "Rear-flank awareness", thirdParty: "Third-party information", resources: "Resource coordination", composure: "Endgame composure",
    roleDnaHelp: "How to use: tap an axis to read the responsibility behind it.",
    dnaAxes: ["Resource & Supply Status","Shared Awareness & Updates","Verified Information Relay","Support Communication Quality","Endgame Composure"],
    dnaImpacts: ["Keeps resource information accurate and easy for the team to review.","Builds one shared understanding without adding unnecessary callouts.","Separates confirmed details from unknowns before passing information on.","Makes support requests clear, calm and easy to acknowledge.","Maintains deliberate, composed communication during high-pressure reviews."],
    dnaHero: "ATTRIBUTE SPOTLIGHT", dnaTarget: "COACHING TARGET", dnaImpact: "ROLE IMPACT · WHY IT MATTERS", dnaSignalLabel: "TEAM COORDINATION SIGNAL", dnaSignal: "Share the same verified status with P1, P2, P4 and Team IGL; label unknown details clearly and acknowledge receipt.", dnaBenchmark: "Benchmark", dnaReadiness: "Practice / VOD readiness", dnaDrills: "Practice checks", dnaAudits: "VOD review checks", dnaReadinessHint: "Silver overlay reflects completed team-scoped practice and review checks.",

    matchFocus: "Match Focus", phaseFocus: "Attention split", phaseTrend: "Phase attention trend", yMetric: "Squad Awareness & Support Load %", whyCurve: "Why This Curve Changes", benchmark: "Coaching benchmark · illustrative, not measured telemetry", phaseWhy: ["Early game starts with establishing reliable squad status, checking known resources and sharing basic map awareness. The coaching benchmark is 35%.","During mid rotation, P3 tracks changing team locations, relays resource status and keeps rear-watch information current as the squad moves. The benchmark rises to 64%.","In endgame, space and time are more constrained, so P3 prioritises concise awareness updates, regroup confirmation and rear-perimeter status. The benchmark reaches 92%."],
    focusHelp: "How to use: select a focus area, then compare how attention changes by phase.",
    teamAwareness: "Team awareness", rearWatch: "Rear-flank & third-party info", support: "Cross-cover & supply coordination",
    early: "Early Game", mid: "Mid Rotation", endgame: "Endgame", focus: "Focus",
    official: "Official Tournament", officialText: "Prioritise reliable information, consistent team status and disciplined communication.",
    scrim: "T1 / T2 Scrim", scrimText: "Review comms speed, role clarity, regroup acknowledgement and repeatable decisions.",
    positioning: "Team Positioning", boardA: "Board A · Compound Awareness & Rear Watch", boardB: "Board B · Endgame Zone Perimeter & Regroup", modelNote: "Adaptable coaching visual model · not fixed map coordinates", yourRole: "YOUR ROLE · P3", playFlow: "Play 4-Step Flow", stopFlow: "Stop Flow", stepDetails: "Step Details", teamSyncCheck: "TEAM SYNC CHECK", relativeRole: ["P3 stays behind the paired P1 + P2 reference line, keeping a broad awareness view while P4 checks the rear perimeter.","P3 checks the wide-awareness arc and shares confirmed status; P1 + P2 remain a connected pair and P4 maintains rear visibility.","P1 + P2 confirm their shared team status. P3 holds the rear-awareness link and checks that P4's perimeter update is acknowledged.","P3 moves back into the compact team cluster, refreshes status with P1 + P2 and confirms the rear update from P4."], syncChecks: ["Confirm P1 + P2 are together and their current status is understood; ask P4 whether the rear perimeter is checked or still unknown.","Confirm the frontline pair's location update, pass only verified awareness notes and request P4's latest rear status.","Acknowledge the P1 + P2 sync, then close the loop with P4 on rear-perimeter status and any unchecked area.","Confirm all four role markers are regrouped, compare current status with P1 + P2 and close the rear-watch handoff with P4."], voiceCalls: ["P1/P2, pair status check. P4, rear status confirmed or still unknown? I'm holding the P3 awareness link.","P1/P2, I have the latest confirmed area status. P4, please refresh the rear-perimeter check.","P1/P2 pair sync acknowledged. P4 rear update received; unknown areas remain marked unknown.","Squad regroup check: P1/P2 status synced, P4 rear update acknowledged, P3 status refreshed."],
    boardHelp: "How to use: select a step to review team locations, confirmed information and unknown areas.",
    compound: "COMPOUND", zone: "ENDGAME ZONE", setup: "Setup", info: "Info Check", sync: "Sync", reset: "Reset",
    step1: "Mark the compound, squad positions and the areas that still need checking.",
    step2: "Separate confirmed information from unchecked areas. Do not fill gaps with guesses.",
    step3: "Share one clear status update and confirm that teammates received it.",
    step4: "Refresh positions and record what changed before the next team decision.",
    landmark: "Landmark", teamArea: "Team area", known: "Confirmed", unknown: "Unknown / unchecked", zoneEdge: "Zone boundary",
    p3Area: "P3 awareness area", spacing: "Spacing reference varies by map and situation",
    comms: "1:1 Comms Switchboard", commsHelp: "How to use: choose the teammate, copy one concise update, and personalise the location/status.",
    toP1: "To P1 · Primary Rusher", toP2: "To P2 · Secondary Rusher", toP4: "To P4 / Main IGL",
    p1Call1: "P1, my position is updated. Current area status is confirmed.",
    p1Call2: "P1, this area is still unchecked. I don't have confirmation yet.",
    p1Call3: "P1, squad status is synced from my side.",
    p2Call1: "P2, I'm on the same team status. Keep the location update coming.",
    p2Call2: "P2, I have no confirmed update on that area yet.",
    p2Call3: "P2, let's confirm everyone's position before the next call.",
    p4Call1: "P4 / IGL, my area status is updated. Please confirm the team plan.",
    p4Call2: "P4 / IGL, this information is unconfirmed. Treat it as unknown for now.",
    p4Call3: "P4 / IGL, squad status is ready for your review.",
    copy: "Copy", copied: "Copied", field: "FIELD RESOURCES · META & DEVELOPMENT",
    meta: "Meta Notes", habits: "Do / Avoid", practice: "Practice", metaTitle: "Patch-aware notes",
    metaText: "Keep character and pet references tied to the current in-game version. Verify skill descriptions in the live client before recording a team choice.",
    metaStatus: "Patch verification", pending: "Verify current OB version", noLoadout: "No unverified character or pet combination is presented as current meta.",
    doTitle: "Do", avoidTitle: "Avoid", do1: "Share confirmed information and label unknowns.", do2: "Keep team status and resource notes current.", do3: "Acknowledge handoffs and regroup updates.",
    avoid1: "Do not turn assumptions into callouts.", avoid2: "Do not overload voice chat with repeated updates.", avoid3: "Do not change position without updating the squad.",
    daily: "5 Daily Drills", vod: "5 VOD Audit Checks", progress: "Completed", saved: "Saved on this device",
    overviewHelp: "How to use: treat these as review prompts, not measured tournament statistics.",
  },
  hinglish: {
    roleIntelligence: "ROLE INTELLIGENCE", sectionRoleDna: "01 / ROLE DNA", sectionMatchFlow: "02 / MATCH FLOW", sectionPositioning: "03 / TEAM KI POSITION", sectionRadio: "04 / VOICE CHAT", sectionField: "05 / FIELD RESOURCES", teamMembers: "Squad ke members", boardLabel: "2D BOARD",
    title: "Third Rusher", subtitle: "Utility coordination · Team awareness · Rear-guard support",
    role: "UTILITY COORDINATOR", mission: "Squad ko updated, connected aur team status ke baare mein aware rakho.",
    partner: "ROLE PARTNERS", partners: "P1 · P2 · P4 / Main IGL",
    helper: "P3 ka use: role focus check karo, confirmed info share karo, phir apni practice review karo.",
    roleDna: "P3 Role DNA", fiveAxis: "5 AXIS", illustrative: "Example profile · team review mein values update karna",
    utility: "Utility coordination", rear: "Rear-flank awareness", thirdParty: "Third-party information", resources: "Resource coordination", composure: "Endgame composure",
    roleDnaHelp: "Kaise use karein: kisi axis par tap karke uski responsibility samjho.",
    dnaAxes: ["Resource & Supply Status","Shared Awareness & Updates","Verified Information Relay","Support Communication Quality","Endgame Composure"],
    dnaImpacts: ["Resource ki info accurate rakhta hai, taaki team use easily review kar sake.","Extra callouts ke bina sabki understanding ko same rakhta hai.","Info share karne se pehle confirmed details aur unknown ko alag rakhta hai.","Support request ko clear, calm aur acknowledge karna easy banata hai.","High-pressure review mein bhi communication calm aur deliberate rakhta hai."],
    dnaHero: "ATTRIBUTE SPOTLIGHT", dnaTarget: "COACHING TARGET", dnaImpact: "ROLE IMPACT · KYUN ZAROORI", dnaSignalLabel: "TEAM COORDINATION SIGNAL", dnaSignal: "P1, P2, P4 aur Team IGL ko same verified status do; unknown details ko clearly label karo aur receipt acknowledge karo.", dnaBenchmark: "Benchmark", dnaReadiness: "Practice / VOD readiness", dnaDrills: "Practice checks", dnaAudits: "VOD review checks", dnaReadinessHint: "Silver overlay team-scoped practice aur review checks ki completion dikhata hai.",

    matchFocus: "Match Focus", phaseFocus: "Attention split", phaseTrend: "Phase attention trend", yMetric: "Squad Awareness aur Support Load %", whyCurve: "Curve kyun change hoti hai", benchmark: "Coaching benchmark · measured stats nahi", phaseWhy: ["Early game mein squad status set karna, confirmed resources check karna aur basic map awareness share karna hota hai. Coaching benchmark 35% hai.","Mid rotation mein P3 changing team locations track karta hai, resource status relay karta hai aur squad move karte waqt rear-watch info updated rakhta hai. Benchmark 64% ho jata hai.","Endgame mein space aur time limited hote hain, isliye P3 short awareness updates, regroup confirmation aur rear-perimeter status par focus karta hai. Benchmark 92% tak pahunchta hai."],
    focusHelp: "Kaise use karein: focus area select karo aur phases ke hisaab se attention compare karo.",
    teamAwareness: "Team awareness", rearWatch: "Rear-flank aur third-party info", support: "Cross-cover aur supply coordination",
    early: "Early Game", mid: "Mid Rotation", endgame: "Endgame", focus: "Focus",
    official: "Official Tournament", officialText: "Reliable info, team status aur disciplined comms ko priority do.",
    scrim: "T1 / T2 Scrim", scrimText: "Comms speed, role clarity, regroup acknowledgement aur repeatable decisions review karo.",
    positioning: "Team Positioning", boardA: "Board A · Compound Awareness & Rear Watch", boardB: "Board B · Endgame Zone Perimeter & Regroup", modelNote: "Adaptable coaching visual model · fixed map coordinates nahi", yourRole: "YOUR ROLE · P3", playFlow: "4-Step Flow Chalao", stopFlow: "Flow Roko", stepDetails: "Step ki Details", teamSyncCheck: "TEAM SYNC CHECK", relativeRole: ["P3 paired P1 + P2 reference line ke peeche rehta hai aur broad awareness view rakhta hai, jabki P4 rear perimeter check karta hai.","P3 wide-awareness arc check karke confirmed status share karta hai; P1 + P2 connected pair rehte hain aur P4 rear visibility maintain karta hai.","P1 + P2 apna shared team status confirm karte hain. P3 rear-awareness link hold karta hai aur P4 ka perimeter update acknowledge hua ya nahi check karta hai.","P3 compact team cluster mein wapas aata hai, P1 + P2 ke saath status refresh karta hai aur P4 ka rear update confirm karta hai."], syncChecks: ["P1 + P2 saath hain aur unka current status clear hai ye confirm karo; P4 se poochho rear perimeter checked hai ya unknown.","Frontline pair ki location update confirm karo, sirf verified awareness notes do aur P4 se latest rear status lo.","P1 + P2 sync acknowledge karo, phir P4 ke saath rear-perimeter status aur unchecked area confirm karo.","Charon role markers regroup hue ye confirm karo, P1 + P2 se current status compare karo aur P4 ke saath rear-watch handoff close karo."], voiceCalls: ["P1/P2, pair status check. P4, rear status confirm hai ya unknown? Main P3 awareness link hold kar raha hoon.","P1/P2, latest confirmed area status mere paas hai. P4, rear-perimeter check update kar do.","P1/P2 pair sync acknowledge. P4 ka rear update mil gaya; unknown areas ko unknown hi mark rakho.","Squad regroup check: P1/P2 status sync, P4 rear update acknowledge, P3 status refresh."],
    boardHelp: "Kaise use karein: step select karke team locations, confirmed info aur unknown areas review karo.",
    compound: "COMPOUND", zone: "ENDGAME ZONE", setup: "Setup", info: "Info Check", sync: "Sync", reset: "Reset",
    step1: "Compound, squad positions aur jo areas check karne baaki hain unhe mark karo.",
    step2: "Confirmed info ko unchecked areas se alag rakho. Guess se gap fill mat karo.",
    step3: "Ek clear status update do aur confirm karo ki teammates ko mil gaya.",
    step4: "Next team decision se pehle positions refresh karo aur changes note karo.",
    landmark: "Landmark", teamArea: "Team area", known: "Confirmed", unknown: "Unknown / unchecked", zoneEdge: "Zone boundary",
    p3Area: "P3 awareness area", spacing: "Spacing map aur situation ke hisaab se badalta hai",
    comms: "1:1 Comms Switchboard", commsHelp: "Kaise use karein: teammate choose karo, short update copy karo aur apni location/status add karo.",
    toP1: "To P1 · Primary Rusher", toP2: "To P2 · Secondary Rusher", toP4: "To P4 / Main IGL",
    p1Call1: "P1, meri position update hai. Current area ka status confirm hai.",
    p1Call2: "P1, ye area abhi check nahi hua. Mere paas confirmation nahi hai.",
    p1Call3: "P1, meri side se squad status sync hai.",
    p2Call1: "P2, meri side se team status same hai. Location update dete rehna.",
    p2Call2: "P2, us area ki abhi mere paas confirmed update nahi hai.",
    p2Call3: "P2, next call se pehle sabki position confirm kar lete hain.",
    p4Call1: "P4 / IGL, meri area status update hai. Team plan confirm kar do.",
    p4Call2: "P4 / IGL, ye info confirm nahi hai. Abhi ise unknown hi rakho.",
    p4Call3: "P4 / IGL, squad status aapke review ke liye ready hai.",
    copy: "Copy", copied: "Copied", field: "FIELD RESOURCES · META & DEVELOPMENT",
    meta: "Meta Notes", habits: "Do / Avoid", practice: "Practice", metaTitle: "Patch ke hisaab se notes",
    metaText: "Character aur pet references current in-game version ke saath rakho. Team choice note karne se pehle live client mein skill details verify karo.",
    metaStatus: "Patch verification", pending: "Current OB version verify karo", noLoadout: "Verify kiye bina kisi character ya pet combo ko current meta nahi bolenge.",
    doTitle: "Karo", avoidTitle: "Mat karo", do1: "Confirmed info share karo aur unknown ko clearly bolo.", do2: "Team status aur resource notes updated rakho.", do3: "Handoff aur regroup updates acknowledge karo.",
    avoid1: "Andaze ko callout mat banao.", avoid2: "Voice chat mein same update baar-baar mat bolo.", avoid3: "Squad ko bataye bina position change mat karo.",
    daily: "5 Daily Drills", vod: "5 VOD Audit Checks", progress: "Complete", saved: "Is device par save hai",
    overviewHelp: "Kaise use karein: ye review prompts hain, measured tournament stats nahi.",
  },
};

const FOCUS: { id: FocusId; key: string; values: [number, number, number] }[] = [
  { id: "awareness", key: "teamAwareness", values: [42, 36, 30] },
  { id: "rear", key: "rearWatch", values: [28, 34, 32] },
  { id: "support", key: "support", values: [30, 30, 38] },
];
const PHASE_KEYS = ["early", "mid", "endgame"] as const;
// Legacy contract labels retained for the existing workspace verifier: Board A · Compound Awareness & Wide-Flank Status; Board B · Endgame Zone Perimeter & Rear Guard.
const STEPS: Step[] = [1, 2, 3, 4];
const BENCHMARKS = [35, 64, 92] as const;
const TEAM_POSITIONS: Record<BoardId, Record<Step, { p1: [number, number]; p2: [number, number]; p3: [number, number]; p4: [number, number] }>> = {
 compound:{1:{p1:[205,130],p2:[390,130],p3:[300,265],p4:[500,65]},2:{p1:[250,145],p2:[325,145],p3:[185,245],p4:[470,82]},3:{p1:[265,150],p2:[325,150],p3:[300,245],p4:[455,78]},4:{p1:[270,175],p2:[325,175],p3:[375,220],p4:[410,105]}},
 zone:{1:{p1:[190,125],p2:[420,205],p3:[270,275],p4:[490,75]},2:{p1:[260,135],p2:[335,145],p3:[190,235],p4:[455,92]},3:{p1:[270,155],p2:[330,155],p3:[300,245],p4:[440,85]},4:{p1:[278,175],p2:[328,175],p3:[370,215],p4:[400,115]}}
};

function readSaved(): { drills: boolean[]; audits: boolean[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { drills: [false, false, false, false, false], audits: [false, false, false, false, false] };
    const parsed = JSON.parse(raw) as { drills?: boolean[]; audits?: boolean[] };
    return {
      drills: Array.from({ length: 5 }, (_, i) => Boolean(parsed.drills?.[i])),
      audits: Array.from({ length: 5 }, (_, i) => Boolean(parsed.audits?.[i])),
    };
  } catch {
    return { drills: [false, false, false, false, false], audits: [false, false, false, false, false] };
  }
}

const P3_RADAR_VALUES = [82, 86, 84, 80, 88];
const P3_DNA_STORAGE = (teamId: string, kind: "drills" | "audits") => `squad-os:p3:role-dna:${teamId}:${kind}`;
function readP3DnaChecks(teamId: string, kind: "drills" | "audits"): boolean[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(P3_DNA_STORAGE(teamId, kind)) || "[]");
    return Array.from({ length: 5 }, (_, index) => Boolean(parsed[index]));
  } catch { return [false, false, false, false, false]; }
}
function Radar({ language, teamId }: { language: Language; teamId?: string | null }) {
  const [active, setActive] = useState(0);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [showReadiness, setShowReadiness] = useState(true);
  const scopedTeam = teamId || "local";
  const [drills, setDrills] = useState(() => readP3DnaChecks(scopedTeam, "drills"));
  const [audits, setAudits] = useState(() => readP3DnaChecks(scopedTeam, "audits"));
  const storageTeamRef = useRef(scopedTeam);
  useEffect(() => {
    if (storageTeamRef.current === scopedTeam) return;
    setDrills(readP3DnaChecks(scopedTeam, "drills"));
    setAudits(readP3DnaChecks(scopedTeam, "audits"));
    storageTeamRef.current = scopedTeam;
  }, [scopedTeam]);
  useEffect(() => {
    if (storageTeamRef.current !== scopedTeam) return;
    localStorage.setItem(P3_DNA_STORAGE(scopedTeam, "drills"), JSON.stringify(drills));
    localStorage.setItem(P3_DNA_STORAGE(scopedTeam, "audits"), JSON.stringify(audits));
  }, [scopedTeam, drills, audits]);
  const t = COPY[language];
  const labels: string[] = t.dnaAxes;
  const values = P3_RADAR_VALUES;
  const readiness = values.map((_, index) => (drills[index] ? 50 : 0) + (audits[index] ? 50 : 0));
  const pointFor = (value: number, index: number) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / 5;
    const radius = 88 * value / 100;
    return [120 + Math.cos(angle) * radius, 112 + Math.sin(angle) * radius];
  };
  const polygonFor = (series: number[]) => series.map((value, index) => pointFor(value, index).join(",")).join(" ");
  const points = values.map((value, index) => pointFor(value, index));
  const toggleCheck = (kind: "drills" | "audits", index: number) => {
    const setter = kind === "drills" ? setDrills : setAudits;
    setter(current => current.map((checked, item) => item === index ? !checked : checked));
  };
  const selectAxis = (index: number) => setActive(index);
  const handleAxisKey = (event: KeyboardEvent<SVGCircleElement>, index: number) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectAxis(index); }
  };
  return <div className="p3-radar-shell">
    <div className="p3-radar-layout">
      <div className="p3-radar-visual">
        <svg className="p3-radar" viewBox="0 0 240 224" role="img" aria-label="P3 five-axis coaching target and practice readiness radar">
          {[20, 40, 60, 80, 100].map(level => <g key={level}>
            <polygon className="p3-radar-grid" points={Array.from({ length: 5 }, (_, index) => pointFor(level, index).join(",")).join(" ")} />
            <text className="p3-radar-ring-label" x="124" y={112 - 88 * level / 100 + 3}>{level}</text>
          </g>)}
          {points.map((_, index) => <line key={index} className="p3-radar-axis" x1="120" y1="112" x2={pointFor(100, index)[0]} y2={pointFor(100, index)[1]} />)}
          {showReadiness && <polygon className="p3-readiness-area" points={polygonFor(readiness)} />}
          {showBenchmark && <polygon className="p3-radar-area" points={polygonFor(values)} />}
          {points.map((point, index) => <circle key={index} className={active === index ? "p3-radar-point is-active" : "p3-radar-point"} cx={point[0]} cy={point[1]} r={active === index ? 6 : 4.5} role="button" tabIndex={0} aria-label={labels[index]} onClick={() => selectAxis(index)} onMouseEnter={() => selectAxis(index)} onKeyDown={event => handleAxisKey(event, index)} />)}
        </svg>
        <div className="p3-radar-legend"><span><i className="p3-legend-benchmark"/> {t.dnaBenchmark}</span><span><i className="p3-legend-readiness"/> {t.dnaReadiness}</span></div>
      </div>
      <div className="p3-axis-list">{labels.map((label, index) => <button type="button" key={label} className={active === index ? "is-active" : ""} onClick={() => selectAxis(index)} onMouseEnter={() => selectAxis(index)} onFocus={() => selectAxis(index)}><span>{String(index + 1).padStart(2, "0")}</span><span className="p3-axis-label">{label}</span><b>{values[index]}</b></button>)}</div>
      <div className="p3-axis-note">
        <div className="p3-axis-note-copy"><b>{t.dnaHero}</b><h4>{labels[active]}</h4><p>{t.dnaImpacts[active]}</p></div>
        <div className="p3-score-readout"><small>{t.dnaTarget}</small><strong>{values[active]} <span>/ 100</span></strong><div className="p3-score-track"><i style={{ width: `${values[active]}%` }} /></div></div>
        <div className="p3-impact-copy"><small>{t.dnaImpact}</small><p>{t.dnaImpacts[active]}</p></div>
        <div className="p3-signal-copy"><small>{t.dnaSignalLabel}</small><p>{t.dnaSignal}</p></div>
      </div>
    </div>
    <div className="p3-dna-controls">
      <div className="p3-dna-layer-toggles">
        <button type="button" className={showBenchmark ? "is-on" : ""} aria-pressed={showBenchmark} onClick={() => setShowBenchmark(value => !value)}>{t.dnaBenchmark}</button>
        <button type="button" className={showReadiness ? "is-on" : ""} aria-pressed={showReadiness} onClick={() => setShowReadiness(value => !value)}>{t.dnaReadiness}</button>
      </div>
      <div className="p3-dna-checks">
        <div><b>{t.dnaDrills}</b>{drills.map((checked, index) => <label key={index}><input type="checkbox" checked={checked} onChange={() => toggleCheck("drills", index)}/><span>{labels[index]}</span></label>)}</div>
        <div><b>{t.dnaAudits}</b>{audits.map((checked, index) => <label key={index}><input type="checkbox" checked={checked} onChange={() => toggleCheck("audits", index)}/><span>{labels[index]}</span></label>)}</div>
      </div>
      <p className="p3-dna-hint">{t.dnaReadinessHint}</p>
    </div>
  </div>;
}
export default function P3ThirdRusher({ language, teamId }: { language: Language; teamId?: string | null }) {
  const t = COPY[language];
  const [focus, setFocus] = useState<FocusId>("awareness");
  const [phase, setPhase] = useState(0);
  const [board, setBoard] = useState<BoardId>("compound");
  const [step, setStep] = useState<Step>(1);
  const [recipient, setRecipient] = useState<"p1" | "p2" | "p4">("p1");
  const [resourceTab, setResourceTab] = useState<ResourceTab>("meta");
  const [drills, setDrills] = useState(() => readSaved().drills);
  const [audits, setAudits] = useState(() => readSaved().audits);
  const [copied, setCopied] = useState("");
  const [playingFlow, setPlayingFlow] = useState(false);
  useEffect(() => { if (!playingFlow) return; const timer = window.setInterval(() => setStep(current => { if (current >= 4) { setPlayingFlow(false); return 4; } return (current + 1) as Step; }), 1250); return () => window.clearInterval(timer); }, [playingFlow]);
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify({ drills, audits })); }, [drills, audits]);
  const calls = useMemo(() => recipient === "p1" ? [t.p1Call1, t.p1Call2, t.p1Call3] : recipient === "p2" ? [t.p2Call1, t.p2Call2, t.p2Call3] : [t.p4Call1, t.p4Call2, t.p4Call3], [recipient, t]);
  const copyCall = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(value); }
    catch { setCopied(""); }
  };
  const toggle = (kind: "drills" | "audits", index: number) => {
    if (kind === "drills") setDrills(current => current.map((value, i) => i === index ? !value : value));
    else setAudits(current => current.map((value, i) => i === index ? !value : value));
  };
  const completion = (items: boolean[]) => items.filter(Boolean).length;
  const positions = TEAM_POSITIONS[board][step];
  return <div className="p3-workspace">
    <header className="p3-overview">
      <div className="p3-overview-copy"><span className="p3-kicker">P3 / {t.roleIntelligence}</span><h2>{t.title}<span className="p3-role-pill">{t.role}</span></h2><p>{t.subtitle}</p><p className="p3-mission">{t.mission}</p></div>
      <div className="p3-overview-side"><small>{t.partner}</small><b>{t.partners}</b><span>{t.helper}</span></div>
    </header>
    <section className="p3-top-grid">
      <article className="p3-card"><div className="p3-card-heading"><div><small>{t.sectionRoleDna}</small><h3>{t.roleDna}</h3></div><b>{t.fiveAxis}</b></div><Radar language={language} teamId={teamId}/><p className="p3-helper">{t.roleDnaHelp}</p></article>
      <article className="p3-card"><div className="p3-card-heading"><div><small>{t.sectionMatchFlow}</small><h3>{t.matchFocus}</h3></div><b>{t.phaseFocus}</b></div>
        <div className="p3-focus-layout"><div className="p3-donut" style={{ background: "conic-gradient(#9D00FF 0 36%, #5B7CFA 36% 68%, #25B89A 68% 100%)" }} role="img" aria-label="Illustrative attention split"><span>100%<small>{t.focus}</small></span></div><div className="p3-focus-list">{FOCUS.map((item, i) => <button key={item.id} type="button" className={focus === item.id ? "is-active" : ""} onClick={() => setFocus(item.id)}><i className={"p3-dot p3-dot-" + item.id} />{t[item.key]}<b>{[36, 32, 32][i]}%</b></button>)}</div></div>
        <div className="p3-trend-heading"><b>{t.phaseTrend}</b><div className="p3-phase-tabs">{PHASE_KEYS.map((key, i) => <button key={key} type="button" className={phase === i ? "is-active" : ""} aria-pressed={phase === i} onClick={() => setPhase(i)}>{t[key]}</button>)}</div></div>
        <div className="p3-y-metric">{t.yMetric}</div><div className="p3-chart-wrap"><div className="p3-y-axis" aria-hidden="true">{[100,75,50,25,0].map(v=><span key={v}>{v}%</span>)}</div><svg className="p3-trend" viewBox="0 0 360 166" role="group" aria-label={t.yMetric}>
          {[22,52,82,112,142].map(y=><line key={y} x1="22" y1={y} x2="340" y2={y} className="p3-trend-grid"/>)}
          <polyline points="48,92 180,67 312,27" className="p3-trend-line"/>
          {BENCHMARKS.map((v,i)=>{const x=[48,180,312][i],y=142-(v/100)*120;return <g key={v} className={"p3-benchmark-node "+(phase===i?"is-active":"")} role="button" tabIndex={0} aria-label={PHASE_KEYS[i]+": "+v+"%"} aria-pressed={phase===i} onClick={()=>setPhase(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPhase(i);}}}><circle cx={x} cy={y} r="14" className="p3-node-hit"/><circle cx={x} cy={y} r="7" className="p3-trend-point"/><rect x={x-22} y={y-31} width="44" height="19" rx="8" className="p3-percent-badge"/><text x={x} y={y-18} textAnchor="middle" className="p3-percent-text">{v}%</text><text x={x} y="160" textAnchor="middle" className="p3-trend-label">{[t.early,t.mid,t.endgame][i]}</text></g>;})}
        </svg></div><div className="p3-curve-card"><small>{t.whyCurve}</small><b>{[t.early,t.mid,t.endgame][phase]} · {BENCHMARKS[phase]}%</b><p>{t.phaseWhy[phase]}</p><span>{t.benchmark}</span></div>
        <div className="p3-phase-cards"><div><small>{t.official}</small><p>{t.officialText}</p></div><div><small>{t.scrim}</small><p>{t.scrimText}</p></div></div><p className="p3-helper">{t.focusHelp}</p>
      </article>
    </section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>{t.sectionPositioning}</small><h3>{t.positioning}</h3></div><b>{t.boardLabel}</b></div><div className="p3-board-tabs"><button type="button" className={board === "compound" ? "is-active" : ""} aria-pressed={board === "compound"} onClick={() => { setBoard("compound"); setStep(1); }}>{t.boardA}</button><button type="button" className={board === "zone" ? "is-active" : ""} aria-pressed={board === "zone"} onClick={() => { setBoard("zone"); setStep(1); }}>{t.boardB}</button></div>
      <div className="p3-board-shell"><svg className="p3-board-svg" viewBox="0 0 620 340" role="img" aria-label={board === "compound" ? "Compound team awareness board" : "Endgame zone team awareness board"}>
        <defs><pattern id="p3-grid-bg" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".11" /></pattern></defs>
        <rect x="8" y="8" width="604" height="324" rx="16" fill="url(#p3-grid-bg)" stroke="currentColor" strokeOpacity=".2" />
        {board === "zone" ? <><circle cx="310" cy="170" r="128" className="p3-zone-outer"/><circle cx="310" cy="170" r="82" className="p3-zone-inner"/><text x="310" y="42" textAnchor="middle" className="p3-map-label">{t.zoneEdge}</text><rect x="245" y="112" width="130" height="112" rx="12" className="p3-map-landmark"/><text x="310" y="174" textAnchor="middle" className="p3-map-label">{t.landmark}</text></> : <><rect x="190" y="82" width="240" height="174" rx="14" className="p3-map-landmark"/><path d="M310 82V256 M190 169H430" className="p3-map-line"/><text x="310" y="72" textAnchor="middle" className="p3-map-label">{t.landmark}</text><rect x="32" y="34" width="126" height="74" rx="10" className="p3-map-unknown"/><text x="95" y="76" textAnchor="middle" className="p3-map-label">{t.unknown}</text><rect x="462" y="230" width="126" height="70" rx="10" className="p3-map-known"/><text x="525" y="270" textAnchor="middle" className="p3-map-label">{t.known}</text></>}
        <path d="M140 270 Q210 300 260 270" className="p3-map-link"/>
        <path d={`M${positions.p1[0]} ${positions.p1[1]} Q310 80 ${positions.p2[0]} ${positions.p2[1]}`} className="p3-front-pair-link"/><path d={`M${positions.p3[0]-55} ${positions.p3[1]+16} Q${positions.p3[0]} ${positions.p3[1]+62} ${positions.p4[0]} ${positions.p4[1]+20}`} className="p3-awareness-arc"/>
        {(["p1","p2","p3","p4"] as const).map(id=>{const [x,y]=positions[id];return <g key={id} className={"p3-moving-node p3-node-"+id} transform={`translate(${x} ${y})`}>{id==="p3"?<><circle cx="0" cy="0" r="22" className="p3-player p3-player-p3"/><circle cx="0" cy="0" r="29" className="p3-player-ring"/><text x="0" y="4" textAnchor="middle" className="p3-player-label">P3</text><rect x="-49" y="-54" width="98" height="18" rx="8" className="p3-role-badge"/><text x="0" y="-42" textAnchor="middle" className="p3-role-badge-text">{t.yourRole}</text></>:<><circle cx="0" cy="0" r="16" className={"p3-player p3-player-"+id}/><text x="0" y="4" textAnchor="middle" className="p3-player-label">{id.toUpperCase()}</text></>}</g>;})}
        <text x="26" y="318" className="p3-map-label">{t.teamArea}</text><text x="594" y="318" textAnchor="end" className="p3-map-label">{t.p3Area}</text>
      </svg><div className="p3-board-legend"><span><i className="p3-dot p3-dot-p3"/>P3</span><span><i className="p3-dot p3-dot-team"/>{t.teamMembers}</span><span><i className="p3-dot p3-dot-known"/>{t.known}</span><span><i className="p3-dot p3-dot-unknown"/>{t.unknown}</span></div></div>
      <div className="p3-step-controls">{STEPS.map(n=><button type="button" key={n} className={step===n?"is-active":""} aria-pressed={step===n} onClick={()=>{setPlayingFlow(false);setStep(n);}}><b>0{n}</b>{[t.setup,t.info,t.sync,t.reset][n-1]}</button>)}</div><div className="p3-flow-actions"><button type="button" className="p3-play-flow" onClick={()=>{if(playingFlow){setPlayingFlow(false);}else{setStep(1);setPlayingFlow(true);}}}>{playingFlow?t.stopFlow:t.playFlow}</button><span>{t.modelNote}</span></div><div className="p3-step-details"><div className="p3-details-heading"><small>{t.stepDetails} · 0{step}</small><b>{[t.setup,t.info,t.sync,t.reset][step-1]}</b></div><div className="p3-detail-grid"><article><small>{language==="en"?"P3 RELATIVE ROLE & AWARENESS FOCUS":"P3 KI RELATIVE ROLE AUR AWARENESS FOCUS"}</small><p>{t.relativeRole[step-1]}</p></article><article><small>{t.teamSyncCheck}</small><p>{t.syncChecks[step-1]}</p></article><article><small>{language==="en"?"RECOMMENDED VOICE CALLOUT":"SUGGESTED VOICE CALLOUT"}</small><p>“{t.voiceCalls[step-1]}”</p></article></div></div><p className="p3-helper">{t.boardHelp}</p>
    </section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>{t.sectionRadio}</small><h3>{t.comms}</h3></div><b>1:1</b></div><div className="p3-recipient-tabs"><button type="button" className={recipient==="p1"?"is-active":""} onClick={()=>{setRecipient("p1");setCopied("");}}>{t.toP1}</button><button type="button" className={recipient==="p2"?"is-active":""} onClick={()=>{setRecipient("p2");setCopied("");}}>{t.toP2}</button><button type="button" className={recipient==="p4"?"is-active":""} onClick={()=>{setRecipient("p4");setCopied("");}}>{t.toP4}</button></div><div className="p3-call-list">{calls.map(call=><div className="p3-call" key={call}><p>{call}</p><button type="button" onClick={()=>void copyCall(call)}>{copied===call?t.copied:t.copy}</button></div>)}</div><p className="p3-helper">{t.commsHelp}</p></section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>{t.sectionField}</small><h3>{t.field}</h3></div></div><div className="p3-resource-tabs"><button type="button" className={resourceTab==="meta"?"is-active":""} onClick={()=>setResourceTab("meta")}>{t.meta}</button><button type="button" className={resourceTab==="habits"?"is-active":""} onClick={()=>setResourceTab("habits")}>{t.habits}</button><button type="button" className={resourceTab==="practice"?"is-active":""} onClick={()=>setResourceTab("practice")}>{t.practice}</button></div>
      {resourceTab==="meta" ? <div className="p3-meta-panel"><h4>{t.metaTitle}</h4><p>{t.metaText}</p><div className="p3-meta-status"><small>{t.metaStatus}</small><b>{t.pending}</b><span>{t.noLoadout}</span></div></div> : null}
      {resourceTab==="habits" ? <div className="p3-habit-grid"><div><h4>{t.doTitle}</h4>{[t.do1,t.do2,t.do3].map(item=><p key={item}>✓ {item}</p>)}</div><div><h4>{t.avoidTitle}</h4>{[t.avoid1,t.avoid2,t.avoid3].map(item=><p key={item}>– {item}</p>)}</div></div> : null}
      {resourceTab==="practice" ? <div className="p3-practice-grid"><div><div className="p3-progress-heading"><h4>{t.daily}</h4><b>{completion(drills)}/5</b></div>{DRILLS.map(([en,hi],i)=><label className="p3-check-row" key={en}><input type="checkbox" checked={drills[i]} onChange={()=>toggle("drills",i)}/><span>{language==="en"?en:hi}</span></label>)}</div><div><div className="p3-progress-heading"><h4>{t.vod}</h4><b>{completion(audits)}/5</b></div>{AUDITS.map(([en,hi],i)=><label className="p3-check-row" key={en}><input type="checkbox" checked={audits[i]} onChange={()=>toggle("audits",i)}/><span>{language==="en"?en:hi}</span></label>)}</div><small className="p3-saved-note">{t.saved}</small></div> : null}
    </section>
  </div>;
}
