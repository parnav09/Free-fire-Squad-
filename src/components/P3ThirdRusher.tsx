import { useEffect, useMemo, useState } from "react";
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

const COPY: Record<Language, Record<string, string>> = {
  en: {
    title: "Third Rusher", subtitle: "Utility coordination · Team awareness · Rear-guard support",
    role: "UTILITY COORDINATOR", mission: "Keep the squad informed, connected and aware of changing team status.",
    partner: "ROLE PARTNERS", partners: "P1 · P2 · P4 / Main IGL",
    helper: "How to use P3: check your role focus, share confirmed information, then review your practice.",
    roleDna: "P3 Role DNA", fiveAxis: "5 AXIS", illustrative: "Illustrative profile · edit these values during team review",
    utility: "Utility coordination", rear: "Rear-flank awareness", thirdParty: "Third-party information", resources: "Resource coordination", composure: "Endgame composure",
    roleDnaHelp: "How to use: tap an axis to read the responsibility behind it.",
    matchFocus: "Match Focus", phaseFocus: "Attention split", phaseTrend: "Phase attention trend",
    focusHelp: "How to use: select a focus area, then compare how attention changes by phase.",
    teamAwareness: "Team awareness", rearWatch: "Rear-flank & third-party info", support: "Cross-cover & supply coordination",
    early: "Early Game", mid: "Mid Rotation", endgame: "Endgame", focus: "Focus",
    official: "Official Tournament", officialText: "Prioritise reliable information, consistent team status and disciplined communication.",
    scrim: "T1 / T2 Scrim", scrimText: "Review comms speed, role clarity, regroup acknowledgement and repeatable decisions.",
    positioning: "Team Positioning", boardA: "Board A · Compound Awareness & Wide-Flank Status", boardB: "Board B · Endgame Zone Perimeter & Rear Guard",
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
    title: "Third Rusher", subtitle: "Utility coordination · Team awareness · Rear-guard support",
    role: "UTILITY COORDINATOR", mission: "Squad ko updated, connected aur team status ke baare mein aware rakho.",
    partner: "ROLE PARTNERS", partners: "P1 · P2 · P4 / Main IGL",
    helper: "P3 ka use: role focus check karo, confirmed info share karo, phir apni practice review karo.",
    roleDna: "P3 Role DNA", fiveAxis: "5 AXIS", illustrative: "Example profile · team review mein values update karna",
    utility: "Utility coordination", rear: "Rear-flank awareness", thirdParty: "Third-party information", resources: "Resource coordination", composure: "Endgame composure",
    roleDnaHelp: "Kaise use karein: kisi axis par tap karke uski responsibility samjho.",
    matchFocus: "Match Focus", phaseFocus: "Attention split", phaseTrend: "Phase attention trend",
    focusHelp: "Kaise use karein: focus area select karo aur phases ke hisaab se attention compare karo.",
    teamAwareness: "Team awareness", rearWatch: "Rear-flank aur third-party info", support: "Cross-cover aur supply coordination",
    early: "Early Game", mid: "Mid Rotation", endgame: "Endgame", focus: "Focus",
    official: "Official Tournament", officialText: "Reliable info, team status aur disciplined comms ko priority do.",
    scrim: "T1 / T2 Scrim", scrimText: "Comms speed, role clarity, regroup acknowledgement aur repeatable decisions review karo.",
    positioning: "Team Positioning", boardA: "Board A · Compound Awareness & Wide-Flank Status", boardB: "Board B · Endgame Zone Perimeter & Rear Guard",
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
const STEPS: Step[] = [1, 2, 3, 4];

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

function Radar({ language }: { language: Language }) {
  const [active, setActive] = useState(0);
  const values = [78, 72, 68, 82, 76];
  const labels = [COPY[language].utility, COPY[language].rear, COPY[language].thirdParty, COPY[language].resources, COPY[language].composure];
  const points = values.map((value, i) => {
    const angle = (-Math.PI / 2) + (i * Math.PI * 2) / 5;
    const radius = 88 * value / 100;
    return [120 + Math.cos(angle) * radius, 112 + Math.sin(angle) * radius];
  });
  const polygon = points.map(point => point.join(",")).join(" ");
  return <div className="p3-radar-layout">
    <svg className="p3-radar" viewBox="0 0 240 224" role="img" aria-label="P3 five-axis role DNA radar">
      {[25, 50, 75, 100].map(level => <polygon key={level} className="p3-radar-grid" points={Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; return (120 + Math.cos(a) * 88 * level / 100) + "," + (112 + Math.sin(a) * 88 * level / 100); }).join(" ")} />)}
      {points.map((point, i) => <line key={i} className="p3-radar-axis" x1="120" y1="112" x2={120 + Math.cos(-Math.PI / 2 + i * Math.PI * 2 / 5) * 88} y2={112 + Math.sin(-Math.PI / 2 + i * Math.PI * 2 / 5) * 88} />)}
      <polygon className="p3-radar-area" points={polygon} />
      {points.map((point, i) => <circle key={i} className="p3-radar-point" cx={point[0]} cy={point[1]} r="4" />)}
    </svg>
    <div className="p3-axis-list">{labels.map((label, i) => <button type="button" key={label} className={active === i ? "is-active" : ""} onClick={() => setActive(i)}><span>{String(i + 1).padStart(2, "0")}</span>{label}<b>{values[i]}</b></button>)}</div>
    <div className="p3-axis-note"><b>{labels[active]}</b><p>{COPY[language].overviewHelp}</p></div>
  </div>;
}

function PositionBoard({ board, step, language }: { board: BoardId; step: Step; language: Language }) {
  const t = COPY[language];
  const isZone = board === "zone";
  return <div className="p3-board-shell">
    <svg className="p3-board-svg" viewBox="0 0 620 340" role="img" aria-label={isZone ? "Endgame zone awareness board" : "Compound awareness board"}>
      <defs><pattern id="p3-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".11" strokeWidth="1" /></pattern></defs>
      <rect x="8" y="8" width="604" height="324" rx="16" fill="url(#p3-grid)" stroke="currentColor" strokeOpacity=".2" />
      {isZone ? <><circle cx="310" cy="170" r="128" className="p3-zone-outer" /><circle cx="310" cy="170" r="82" className="p3-zone-inner" /><text x="310" y="42" className="p3-map-label" textAnchor="middle">{t.zoneEdge}</text><path d="M70 250 L170 210 L235 230" className="p3-map-link" /><rect x="245" y="112" width="130" height="112" rx="12" className="p3-map-landmark" /><text x="310" y="174" className="p3-map-label" textAnchor="middle">{t.landmark}</text></> :
        <><rect x="190" y="82" width="240" height="174" rx="14" className="p3-map-landmark" /><path d="M310 82V256 M190 169H430" className="p3-map-line" /><text x="310" y="72" className="p3-map-label" textAnchor="middle">{t.landmark}</text><rect x="32" y="34" width="126" height="74" rx="10" className="p3-map-unknown" /><text x="95" y="76" className="p3-map-label" textAnchor="middle">{t.unknown}</text><rect x="462" y="230" width="126" height="70" rx="10" className="p3-map-known" /><text x="525" y="270" className="p3-map-label" textAnchor="middle">{t.known}</text></>}
      <path d={isZone ? "M150 255 Q225 295 300 260" : "M140 270 Q210 300 260 270"} className="p3-map-link" />
      {[[board === "zone" ? 180 : 230, 145, "P1", "p1"], [board === "zone" ? 365 : 390, 190, "P2", "p2"], [board === "zone" ? 265 : 275, 260, "P3", "p3"], [board === "zone" ? 430 : 465, 95, "P4", "p4"]].map(([x, y, label, cls]) => <g key={String(label)}><circle cx={Number(x)} cy={Number(y)} r={label === "P3" ? 19 : 15} className={"p3-player p3-player-" + cls} /><text x={Number(x)} y={Number(y) + 4} textAnchor="middle" className="p3-player-label">{String(label)}</text></g>)}
      <text x="26" y="318" className="p3-map-label">{t.teamArea}</text><text x="594" y="318" textAnchor="end" className="p3-map-label">{t.p3Area}</text>
    </svg>
    <div className="p3-board-legend"><span><i className="p3-dot p3-dot-p3" />P3</span><span><i className="p3-dot p3-dot-team" />Team members</span><span><i className="p3-dot p3-dot-known" />{t.known}</span><span><i className="p3-dot p3-dot-unknown" />{t.unknown}</span></div>
    <p className="p3-board-caption">{t.spacing}</p>
    <div className="p3-step-controls">{STEPS.map((n) => <button type="button" key={n} className={step === n ? "is-active" : ""} aria-pressed={step === n} onClick={() => {}}><b>0{n}</b>{[t.setup, t.info, t.sync, t.reset][n - 1]}</button>)}</div>
    <p className="p3-step-description">{[t.step1, t.step2, t.step3, t.step4][step - 1]}</p>
  </div>;
}

export default function P3ThirdRusher({ language }: { language: Language }) {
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
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify({ drills, audits })); }, [drills, audits]);
  const focusIndex = FOCUS.findIndex(item => item.id === focus);
  const focusValues = FOCUS[focusIndex].values;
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
  return <div className="p3-workspace">
    <header className="p3-overview">
      <div className="p3-overview-copy"><span className="p3-kicker">P3 / ROLE INTELLIGENCE</span><h2>{t.title}<span className="p3-role-pill">{t.role}</span></h2><p>{t.subtitle}</p><p className="p3-mission">{t.mission}</p></div>
      <div className="p3-overview-side"><small>{t.partner}</small><b>{t.partners}</b><span>{t.helper}</span></div>
    </header>
    <section className="p3-top-grid">
      <article className="p3-card"><div className="p3-card-heading"><div><small>01 / ROLE DNA</small><h3>{t.roleDna}</h3></div><b>{t.fiveAxis}</b></div><Radar language={language}/><p className="p3-helper">{t.roleDnaHelp}</p></article>
      <article className="p3-card"><div className="p3-card-heading"><div><small>02 / MATCH FLOW</small><h3>{t.matchFocus}</h3></div><b>{t.phaseFocus}</b></div>
        <div className="p3-focus-layout"><div className="p3-donut" style={{ background: "conic-gradient(#9D00FF 0 36%, #5B7CFA 36% 68%, #25B89A 68% 100%)" }} role="img" aria-label="Illustrative attention split"><span>100%<small>Focus</small></span></div><div className="p3-focus-list">{FOCUS.map((item, i) => <button key={item.id} type="button" className={focus === item.id ? "is-active" : ""} onClick={() => setFocus(item.id)}><i className={"p3-dot p3-dot-" + item.id} />{t[item.key]}<b>{[36, 32, 32][i]}%</b></button>)}</div></div>
        <div className="p3-trend-heading"><b>{t.phaseTrend}</b><div className="p3-phase-tabs">{PHASE_KEYS.map((key, i) => <button key={key} type="button" className={phase === i ? "is-active" : ""} aria-pressed={phase === i} onClick={() => setPhase(i)}>{t[key]}</button>)}</div></div>
        <svg className="p3-trend" viewBox="0 0 360 132" role="img" aria-label="Illustrative phase attention trend"><path d="M22 102H338 M22 68H338 M22 34H338" className="p3-trend-grid" /><polyline points="35,78 180,55 325,34" className="p3-trend-line" /><circle cx={[35,180,325][phase]} cy={[78,55,34][phase]} r="7" className="p3-trend-point" /><text x="35" y="122" className="p3-trend-label">{t.early}</text><text x="180" y="122" textAnchor="middle" className="p3-trend-label">{t.mid}</text><text x="325" y="122" textAnchor="end" className="p3-trend-label">{t.endgame}</text></svg>
        <div className="p3-phase-cards"><div><small>{t.official}</small><p>{t.officialText}</p></div><div><small>{t.scrim}</small><p>{t.scrimText}</p></div></div><p className="p3-helper">{t.focusHelp}</p>
      </article>
    </section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>03 / TEAM POSITIONING</small><h3>{t.positioning}</h3></div><b>2D BOARD</b></div><div className="p3-board-tabs"><button type="button" className={board === "compound" ? "is-active" : ""} aria-pressed={board === "compound"} onClick={() => { setBoard("compound"); setStep(1); }}>{t.boardA}</button><button type="button" className={board === "zone" ? "is-active" : ""} aria-pressed={board === "zone"} onClick={() => { setBoard("zone"); setStep(1); }}>{t.boardB}</button></div>
      <div className="p3-board-shell"><svg className="p3-board-svg" viewBox="0 0 620 340" role="img" aria-label={board === "compound" ? "Compound team awareness board" : "Endgame zone team awareness board"}>
        <defs><pattern id="p3-grid-bg" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".11" /></pattern></defs>
        <rect x="8" y="8" width="604" height="324" rx="16" fill="url(#p3-grid-bg)" stroke="currentColor" strokeOpacity=".2" />
        {board === "zone" ? <><circle cx="310" cy="170" r="128" className="p3-zone-outer"/><circle cx="310" cy="170" r="82" className="p3-zone-inner"/><text x="310" y="42" textAnchor="middle" className="p3-map-label">{t.zoneEdge}</text><rect x="245" y="112" width="130" height="112" rx="12" className="p3-map-landmark"/><text x="310" y="174" textAnchor="middle" className="p3-map-label">{t.landmark}</text></> : <><rect x="190" y="82" width="240" height="174" rx="14" className="p3-map-landmark"/><path d="M310 82V256 M190 169H430" className="p3-map-line"/><text x="310" y="72" textAnchor="middle" className="p3-map-label">{t.landmark}</text><rect x="32" y="34" width="126" height="74" rx="10" className="p3-map-unknown"/><text x="95" y="76" textAnchor="middle" className="p3-map-label">{t.unknown}</text><rect x="462" y="230" width="126" height="70" rx="10" className="p3-map-known"/><text x="525" y="270" textAnchor="middle" className="p3-map-label">{t.known}</text></>}
        <path d="M140 270 Q210 300 260 270" className="p3-map-link"/>
        {[[board === "zone" ? 180 : 230,145,"P1","p1"],[board === "zone" ? 365 : 390,190,"P2","p2"],[board === "zone" ? 265 : 275,260,"P3","p3"],[board === "zone" ? 430 : 465,95,"P4","p4"]].map(([x,y,label,cls])=><g key={String(label)}><circle cx={Number(x)} cy={Number(y)} r={label === "P3" ? 19 : 15} className={"p3-player p3-player-"+cls}/><text x={Number(x)} y={Number(y)+4} textAnchor="middle" className="p3-player-label">{String(label)}</text></g>)}
        <text x="26" y="318" className="p3-map-label">{t.teamArea}</text><text x="594" y="318" textAnchor="end" className="p3-map-label">{t.p3Area}</text>
      </svg><div className="p3-board-legend"><span><i className="p3-dot p3-dot-p3"/>P3</span><span><i className="p3-dot p3-dot-team"/>Team members</span><span><i className="p3-dot p3-dot-known"/>{t.known}</span><span><i className="p3-dot p3-dot-unknown"/>{t.unknown}</span></div></div>
      <div className="p3-step-controls">{STEPS.map(n=><button type="button" key={n} className={step===n?"is-active":""} aria-pressed={step===n} onClick={()=>setStep(n)}><b>0{n}</b>{[t.setup,t.info,t.sync,t.reset][n-1]}</button>)}</div><p className="p3-step-description">{[t.step1,t.step2,t.step3,t.step4][step-1]}</p><p className="p3-helper">{t.boardHelp}</p>
    </section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>04 / RADIO DISCIPLINE</small><h3>{t.comms}</h3></div><b>1:1</b></div><div className="p3-recipient-tabs"><button type="button" className={recipient==="p1"?"is-active":""} onClick={()=>{setRecipient("p1");setCopied("");}}>{t.toP1}</button><button type="button" className={recipient==="p2"?"is-active":""} onClick={()=>{setRecipient("p2");setCopied("");}}>{t.toP2}</button><button type="button" className={recipient==="p4"?"is-active":""} onClick={()=>{setRecipient("p4");setCopied("");}}>{t.toP4}</button></div><div className="p3-call-list">{calls.map((call,i)=><div className="p3-call" key={call}><p>{call}</p><button type="button" onClick={()=>void copyCall(call)}>{copied===call?t.copied:t.copy}</button></div>)}</div><p className="p3-helper">{t.commsHelp}</p></section>
    <section className="p3-card"><div className="p3-card-heading"><div><small>05 / FIELD RESOURCES</small><h3>{t.field}</h3></div></div><div className="p3-resource-tabs"><button type="button" className={resourceTab==="meta"?"is-active":""} onClick={()=>setResourceTab("meta")}>{t.meta}</button><button type="button" className={resourceTab==="habits"?"is-active":""} onClick={()=>setResourceTab("habits")}>{t.habits}</button><button type="button" className={resourceTab==="practice"?"is-active":""} onClick={()=>setResourceTab("practice")}>{t.practice}</button></div>
      {resourceTab==="meta" ? <div className="p3-meta-panel"><h4>{t.metaTitle}</h4><p>{t.metaText}</p><div className="p3-meta-status"><small>{t.metaStatus}</small><b>{t.pending}</b><span>{t.noLoadout}</span></div></div> : null}
      {resourceTab==="habits" ? <div className="p3-habit-grid"><div><h4>{t.doTitle}</h4>{[t.do1,t.do2,t.do3].map(item=><p key={item}>✓ {item}</p>)}</div><div><h4>{t.avoidTitle}</h4>{[t.avoid1,t.avoid2,t.avoid3].map(item=><p key={item}>– {item}</p>)}</div></div> : null}
      {resourceTab==="practice" ? <div className="p3-practice-grid"><div><div className="p3-progress-heading"><h4>{t.daily}</h4><b>{completion(drills)}/5</b></div>{DRILLS.map(([en,hi],i)=><label className="p3-check-row" key={en}><input type="checkbox" checked={drills[i]} onChange={()=>toggle("drills",i)}/><span>{language==="en"?en:hi}</span></label>)}</div><div><div className="p3-progress-heading"><h4>{t.vod}</h4><b>{completion(audits)}/5</b></div>{AUDITS.map(([en,hi],i)=><label className="p3-check-row" key={en}><input type="checkbox" checked={audits[i]} onChange={()=>toggle("audits",i)}/><span>{language==="en"?en:hi}</span></label>)}</div><small className="p3-saved-note">{t.saved}</small></div> : null}
    </section>
  </div>;
}
