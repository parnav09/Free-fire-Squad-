import { useMemo, useState } from "react";
import "./P2SecondaryRusher.css";
import P2CoordinationInsights from "./P2CoordinationInsights";
import P2TeamCoordinationModels from "./P2TeamCoordinationModels";
import P2CoordinationExtensions from "./P2CoordinationExtensions";

type Language = "en" | "hinglish";
type Phase = "early" | "mid" | "endgame";
type Recipient = "p1" | "p3" | "p4" | "igl";

const copy = {
  en: {
    eyebrow: "P2 / TEAM COORDINATION",
    title: "Secondary Rusher",
    subtitle: "Follow-up support · Team connection · Late-zone continuity",
    status: "ROLE WORKSPACE ACTIVE",
    mission: "CORE MISSION",
    missionText: "Keep P1 connected, keep team information reliable, and protect squad continuity.",
    partner: "PRIMARY PARTNER",
    partnerText: "P1 · Primary Rusher",
    command: "COMMAND LINE",
    commandText: "IGL owns the final macro call",
    dna: "ROLE DNA",
    dnaTitle: "P2 Coordination Profile",
    benchmark: "COACHING RUBRIC · NOT LIVE PLAYER DATA",
    axes: ["Follow-up readiness", "Team spacing awareness", "Support timing", "Comms clarity", "Late-zone composure"],
    descriptions: [
      "Responds to teammate status updates without losing the wider squad picture.",
      "Maintains clear separation of responsibilities and avoids crowding teammates.",
      "Shares availability before a teammate commits to a team decision.",
      "Uses short, confirmed, actionable voice updates.",
      "Keeps the squad informed and composed as safe space becomes limited."
    ],
    phases: "MATCH PHASE REVIEW",
    phaseTitle: "Phase priorities",
    early: "Early Game",
    mid: "Mid Rotation",
    endgame: "Endgame",
    official: "OFFICIAL MATCH",
    scrim: "T1 / T2 SCRIM REVIEW",
    priorities: ["Landing clarity", "Shared map picture", "Squad continuity"],
    officialText: [
      "Confirm teammate status, landing plan and initial responsibilities. Avoid duplicate assumptions.",
      "Keep route information current, report unknowns clearly and maintain a shared team picture.",
      "Prioritise squad availability, calm updates and clear acknowledgement of the IGL’s call."
    ],
    scrimText: [
      "Review whether every player understood the opening plan and their communication partner.",
      "Measure update quality, regroup acknowledgement and how quickly the team corrects confusion.",
      "Review composure, concise comms and whether everyone understood the next team decision."
    ],
    flow: "TEAM STATUS BOARD",
    flowTitle: "Four-player information loop",
    flowCaption: "A communication model, not a combat or movement instruction.",
    steps: ["Setup", "Status check", "Shared picture", "Reset"],
    stepText: [
      "Each player reports current status and confirms their assigned responsibility.",
      "P2 checks whether P1, P3 and P4 have the same confirmed information.",
      "Pass unknowns to the IGL and wait for one clear team decision.",
      "Acknowledge the call, update status and review what changed."
    ],
    p1: "P1 · Frontline update",
    p2: "P2 · Team connection",
    p3: "P3 · Support status",
    p4: "P4 · Visibility update",
    comms: "1:1 COMMS SWITCHBOARD",
    toP1: "TO P1 · PRIMARY RUSHER",
    toP3: "TO P3 · SUPPORT",
    toP4: "TO P4 · SNIPER",
    toIgl: "TO IGL / 2ND IGL",
    triggers: [
      "When P1 changes status, needs confirmation or is temporarily unavailable.",
      "When P3 has new support information or needs a clear handoff.",
      "When P4 has a visibility update or needs the squad status confirmed.",
      "When team status changes, information conflicts or a regroup decision is needed."
    ],
    calls: [
      ["P1, I’m connected. Share your status before the next team call.", "I’m temporarily unavailable; give me a moment to confirm.", "Status received. I’ll relay any change to the IGL."],
      ["P3, confirm what is checked and what is still unknown.", "I have your update. Keep the IGL looped in.", "Please acknowledge the handoff so we don’t duplicate work."],
      ["P4, confirm your current visibility and status.", "Our shared picture is incomplete; send only confirmed details.", "Received. I’ll include it in the team update."],
      ["P2 status: connected and available.", "One detail is unconfirmed; I’m checking before reporting it.", "All four status updates received. Ready for your decision."]
    ],
    radio: "RADIO DISCIPLINE",
    radioText: "One call = location or status + confirmed information + requested action. Avoid repeated, overlapping or speculative updates.",
    practice: "DAILY PRACTICE",
    practiceTitle: "Coordination drills",
    audit: "POST-MATCH VOD AUDIT",
    drills: [
      "Opening-plan recall · 5 min",
      "One-sentence status calls · 5 min",
      "Confirmed vs. unknown information · 8 min",
      "Four-player handoff review · 8 min",
      "VOD decision explanation · 10 min"
    ],
    audits: [
      "Did I confirm P1’s status before speaking for them?",
      "Were my updates short and fact-checked?",
      "Did I acknowledge P3 and P4 handoffs?",
      "Did I report unknowns instead of guessing?",
      "Did I follow the IGL’s final team call?"
    ],
    progress: "COMPLETION",
    done: "done",
    sources: "RESEARCH NOTES",
    sourceText: "Official rulebooks define squad size, match format and scoring; they do not prescribe a universal P2 job title, spacing distance or response-time threshold. P2 responsibilities here are a coaching framework, not publisher statistics.",
    disclaimer: "All profile values are editable coaching targets, not measured player performance.",
    enOnly: "EN",
    hinglishOnly: "HINGLISH",
    active: "ACTIVE",
    copy: "Copy",
    copied: "Copied",
    prev: "Previous",
    next: "Next"
  },
  hinglish: {
    eyebrow: "P2 / TEAM COORDINATION",
    title: "Secondary Rusher",
    subtitle: "Follow-up support · Team connection · Late-zone continuity",
    status: "ROLE WORKSPACE ACTIVE",
    mission: "MAIN KAAM",
    missionText: "P1 ke saath connected raho, team ki info sahi rakho aur squad ko saath banaye rakho.",
    partner: "MAIN PARTNER",
    partnerText: "P1 · Primary Rusher",
    command: "COMMAND LINE",
    commandText: "Final team call IGL ka hoga",
    dna: "ROLE DNA",
    dnaTitle: "P2 Coordination Profile",
    benchmark: "COACHING RUBRIC · LIVE PLAYER DATA NAHI",
    axes: ["Follow-up readiness", "Team spacing awareness", "Support timing", "Comms clarity", "Late-zone composure"],
    descriptions: [
      "Teammate ka status milte hi reply do aur poori squad ki info ka dhyaan rakho.",
      "Har player ki responsibility clear rakho; bina wajah ek jagah crowd mat ho.",
      "Team decision se pehle apni availability bata do.",
      "Voice chat mein chhoti, confirm ki hui aur clear call do.",
      "Zone chhota hone par bhi squad ko calm aur updated rakho."
    ],
    phases: "MATCH PHASE REVIEW",
    phaseTitle: "Har phase ki priority",
    early: "Early Game",
    mid: "Mid Rotation",
    endgame: "Endgame",
    official: "OFFICIAL MATCH",
    scrim: "T1 / T2 SCRIM REVIEW",
    priorities: ["Landing clear rakho", "Sabki info same rakho", "Squad saath rakho"],
    officialText: [
      "Landing plan aur har player ka role confirm karo. Andaze ko fact mat samjho.",
      "Route ki fresh info do, jo clear nahi hai use unknown bolo aur team ko updated rakho.",
      "Squad ki availability, calm comms aur IGL ki call ka clear reply priority rakho."
    ],
    scrimText: [
      "Check karo ki opening plan aur communication partner sabko samajh aaya tha.",
      "Comms, regroup reply aur confusion ko team kitni jaldi clear karti hai, review karo.",
      "Calm comms aur next team decision sabko clear tha ya nahi, check karo."
    ],
    flow: "TEAM STATUS BOARD",
    flowTitle: "4-player information loop",
    flowCaption: "Ye communication model hai, combat ya movement instruction nahi.",
    steps: ["Setup", "Status check", "Shared picture", "Reset"],
    stepText: [
      "Har player apna current status aur assigned responsibility confirm kare.",
      "P2 check kare ki P1, P3 aur P4 ke paas same confirmed info hai.",
      "Jo info clear nahi hai IGL ko batao aur ek clear team decision ka wait karo.",
      "Call ka reply do, status update karo aur dekho kya change hua."
    ],
    p1: "P1 · Frontline update",
    p2: "P2 · Team connection",
    p3: "P3 · Support status",
    p4: "P4 · Visibility update",
    comms: "1:1 COMMS SWITCHBOARD",
    toP1: "P1 KO · PRIMARY RUSHER",
    toP3: "P3 KO · SUPPORT",
    toP4: "P4 KO · SNIPER",
    toIgl: "IGL / 2ND IGL KO",
    triggers: [
      "Jab P1 ka status badle, confirmation chahiye ho ya woh thodi der unavailable ho.",
      "Jab P3 ke paas nayi support info ho ya handoff clear karna ho.",
      "Jab P4 ke paas visibility update ho ya squad ka status confirm karna ho.",
      "Jab team status badle, info match na kare ya regroup decision chahiye ho."
    ],
    calls: [
      ["P1, main connected hoon. Next team call se pehle apna status bata.", "Main thodi der unavailable hoon; confirm karke batata hoon.", "Status mil gaya. Koi change hua toh IGL ko bata dunga."],
      ["P3, confirm kar kya check hua aur kya abhi unknown hai.", "Teri update mil gayi. IGL ko bhi bata de.", "Handoff ka reply de de, taaki same kaam repeat na ho."],
      ["P4, apni current visibility aur status confirm kar.", "Hamari shared info abhi complete nahi hai; sirf confirmed detail bhej.", "Samajh gaya. Team update mein include kar dunga."],
      ["P2 status: connected hoon aur available hoon.", "Ek detail confirm nahi hai; report karne se pehle check kar raha hoon.", "Chaaro ke status mil gaye. Ab IGL ki call ready hai."]
    ],
    radio: "VOICE CHAT RULE",
    radioText: "Ek call mein status + confirmed info + kya chahiye, itna bolo. Baar-baar bolna, ek saath bolna ya guess karna avoid karo.",
    practice: "DAILY PRACTICE",
    practiceTitle: "Coordination drills",
    audit: "MATCH KE BAAD VOD CHECK",
    drills: [
      "Opening plan yaad karke bolna · 5 min",
      "Ek line mein status call · 5 min",
      "Confirmed aur unknown info alag karna · 8 min",
      "4-player handoff review · 8 min",
      "VOD mein decision samjhana · 10 min"
    ],
    audits: [
      "Kya maine P1 ka status confirm kiye bina uski taraf se baat ki?",
      "Kya meri calls chhoti aur verified thi?",
      "Kya maine P3 aur P4 ke handoff ka reply diya?",
      "Kya maine guess karne ke bajaye unknown bola?",
      "Kya maine IGL ki final team call follow ki?"
    ],
    progress: "COMPLETION",
    done: "done",
    sources: "RESEARCH NOTES",
    sourceText: "Official rulebook squad size, match format aur scoring batata hai. Woh P2 ka fixed role, exact spacing ya response time decide nahi karta. Yahan ka P2 framework coaching ke liye hai, publisher ke official stats nahi.",
    disclaimer: "Saare profile values coaching targets hain; player ke actual measured results nahi.",
    enOnly: "EN",
    hinglishOnly: "HINGLISH",
    active: "ACTIVE",
    copy: "Copy",
    copied: "Copied",
    prev: "Previous",
    next: "Next"
  }
} as const;

const phaseKeys: Phase[] = ["early", "mid", "endgame"];
const axisScores = [84, 78, 82, 91, 86];

function Radar({ language }: { language: Language }) {
  const t = copy[language];
  const [active, setActive] = useState(0);
  const cx = 150, cy = 132, radius = 82;
  const point = (index: number, score: number) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / 5;
    const r = radius * score / 100;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };
  const polygon = axisScores.map((score, index) => point(index, score).join(",")).join(" ");
  return <div className="p2-radar">
    <svg viewBox="0 0 300 250" role="img" aria-label={t.dnaTitle}>
      {[25, 50, 75, 100].map(level => <polygon key={level} points={t.axes.map((_, i) => point(i, level).join(",")).join(" ")} className="p2-radar-grid" />)}
      {t.axes.map((axis, i) => { const p = point(i, 100); return <line key={axis} x1={cx} y1={cy} x2={p[0]} y2={p[1]} className="p2-axis" />; })}
      <polygon points={polygon} className="p2-area" />
      {t.axes.map((axis, i) => { const p = point(i, axisScores[i]); return <circle key={axis} cx={p[0]} cy={p[1]} r={active === i ? 6 : 4} className="p2-dot" />; })}
      {t.axes.map((axis, i) => { const p = point(i, 128); return <text key={axis} x={p[0]} y={p[1]} textAnchor="middle" className="p2-axis-label">{axis.split(" ")[0]}</text>; })}
    </svg>
    <div className="p2-radar-detail"><strong>{axisScores[active]}<small>/100</small></strong><div><b>{t.axes[active]}</b><p>{t.descriptions[active]}</p></div></div>
    <div className="p2-pills">{t.axes.map((axis, i) => <button key={axis} type="button" className={active === i ? "active" : ""} aria-pressed={active === i} onClick={() => setActive(i)}>{axis}</button>)}</div>
    <small className="p2-note">{t.benchmark}</small>
  </div>;
}

export default function P2SecondaryRusher({ language = "en" }: { language?: Language }) {
  const t = copy[language];
  const [phase, setPhase] = useState<Phase>("early");
  const [recipient, setRecipient] = useState<Recipient>("p1");
  const [step, setStep] = useState(0);
  const [drills, setDrills] = useState<boolean[]>(t.drills.map(() => false));
  const [audit, setAudit] = useState<boolean[]>(t.audits.map(() => false));
  const [copied, setCopied] = useState("");
  const phaseIndex = phaseKeys.indexOf(phase);
  const recipientIndex = (["p1", "p3", "p4", "igl"] as Recipient[]).indexOf(recipient);
  const completion = useMemo(() => Math.round((drills.filter(Boolean).length / 5) * 100), [drills]);
  const callout = (value: string) => {
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(value).then(() => setCopied(value));
  };
  const labels = [t.toP1, t.toP3, t.toP4, t.toIgl];
  return <section className="p2-dashboard" aria-label="P2 Secondary Rusher" data-language={language}>
    <header className="p2-heading">
      <div><span className="p2-eyebrow">{t.eyebrow}</span><h2>{t.title}</h2><p>{t.subtitle}</p></div>
      <span className="p2-status"><i />{t.status}</span>
    </header>
    <div className="p2-kpis">
      <article><small>{t.mission}</small><b>{t.missionText}</b></article>
      <article><small>{t.partner}</small><b>{t.partnerText}</b></article>
      <article><small>{t.command}</small><b>{t.commandText}</b></article>
    </div>
    <div className="p2-grid">
      <article className="p2-card"><div className="p2-card-head"><div><span>{t.dna}</span><h3>{t.dnaTitle}</h3></div><em>01</em></div><Radar language={language} /></article>
      <article className="p2-card"><div className="p2-card-head"><div><span>{t.phases}</span><h3>{t.phaseTitle}</h3></div><em>02</em></div>
        <div className="p2-phase-tabs">{phaseKeys.map((key, i) => <button key={key} type="button" className={phase === key ? "active" : ""} aria-pressed={phase === key} onClick={() => setPhase(key)}>{[t.early, t.mid, t.endgame][i]}</button>)}</div>
        <div className="p2-phase-graph"><div className="p2-graph-bars">{[58, 72, 86].map((height, i) => <button type="button" key={i} aria-label={phaseKeys[i]} onClick={() => setPhase(phaseKeys[i])} className={phaseIndex === i ? "selected" : ""}><i style={{ height: height + "%" }} /><span>{["E", "M", "L"][i]}</span></button>)}</div><div className="p2-phase-copy"><small>{t.official}</small><b>{t.priorities[phaseIndex]}</b><p>{t.officialText[phaseIndex]}</p><small>{t.scrim}</small><p>{t.scrimText[phaseIndex]}</p></div></div>
      </article>
      <article className="p2-card p2-wide"><div className="p2-card-head"><div><span>{t.flow}</span><h3>{t.flowTitle}</h3><p>{t.flowCaption}</p></div><em>03</em></div>
        <div className="p2-flow"><div className="p2-flow-people"><span>{t.p1}</span><span>{t.p2}</span><span>{t.p3}</span><span>{t.p4}</span></div><div className="p2-flow-track"><i style={{ width: ((step + 1) * 25) + "%" }} /></div><div className="p2-flow-steps">{t.steps.map((label, i) => <button key={label} type="button" className={step === i ? "active" : ""} aria-pressed={step === i} onClick={() => setStep(i)}><small>0{i + 1}</small>{label}</button>)}</div><div className="p2-step-copy"><b>{t.steps[step]}</b><p>{t.stepText[step]}</p><div><button type="button" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>{t.prev}</button><button type="button" onClick={() => setStep(Math.min(3, step + 1))} disabled={step === 3}>{t.next}</button></div></div></div>
      </article>
      <article className="p2-card"><div className="p2-card-head"><div><span>{t.comms}</span><h3>{labels[recipientIndex]}</h3></div><em>04</em></div><div className="p2-recipient-tabs">{(["p1", "p3", "p4", "igl"] as Recipient[]).map((id, i) => <button key={id} type="button" className={recipient === id ? "active" : ""} aria-pressed={recipient === id} onClick={() => setRecipient(id)}>{["P1", "P3", "P4", "IGL"][i]}</button>)}</div><p className="p2-trigger">{t.triggers[recipientIndex]}</p><div className="p2-callouts">{t.calls[recipientIndex].map(line => <div key={line}><p>“{line}”</p><button type="button" onClick={() => callout(line)}>{copied === line ? t.copied : t.copy}</button></div>)}</div><div className="p2-radio"><small>{t.radio}</small><p>{t.radioText}</p></div></article>
      <article className="p2-card"><div className="p2-card-head"><div><span>{t.practice}</span><h3>{t.practiceTitle}</h3></div><em>05</em></div><div className="p2-completion"><span>{t.progress}</span><b>{drills.filter(Boolean).length}/5</b><i><span style={{ width: completion + "%" }} /></i></div><div className="p2-checks">{t.drills.map((item, i) => <label key={item}><input type="checkbox" checked={drills[i]} onChange={() => setDrills(old => old.map((v, n) => n === i ? !v : v))} /><span>{item}</span></label>)}</div><div className="p2-audit"><small>{t.audit}</small>{t.audits.map((item, i) => <label key={item}><input type="checkbox" checked={audit[i]} onChange={() => setAudit(old => old.map((v, n) => n === i ? !v : v))} /><span>{item}</span></label>)}</div></article>
    </div>
    <P2CoordinationExtensions language={language} />
    <P2TeamCoordinationModels language={language} />
    <P2CoordinationInsights language={language} />
    <footer className="p2-research"><b>{t.sources}</b><p>{t.sourceText}</p><small>{t.disclaimer}</small></footer>
  </section>;
}
