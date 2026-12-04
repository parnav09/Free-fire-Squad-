import { useMemo, useState } from "react";
import "./P2TeamCoordinationModels.css";

type Language = "en" | "hinglish";
type Phase = "early" | "mid" | "end";
type Person = "P1" | "P2" | "P3" | "P4";

const content = {
  en: {
    eyebrow: "07 / TEAMWORK MODELS",
    title: "Team communication models",
    subtitle: "A review workspace for information quality, acknowledgement and shared understanding.",
    phaseTitle: "Phase communication curve",
    phaseLabels: ["Early game", "Mid rotation", "Endgame"],
    phaseFocus: [
      ["Confirm the shared plan", "Check that every teammate understands their responsibility", "Mark unknown details instead of guessing"],
      ["Refresh the shared picture", "Pass on verified changes and acknowledge handoffs", "Escalate conflicting information to the IGL"],
      ["Keep updates concise", "Confirm availability before a team decision", "Read back the final call so everyone has the same understanding"]
    ],
    phaseNote: "Illustrative coaching priorities, not official tournament rules or measured telemetry.",
    loopTitle: "Four-player information loop",
    loopLabels: ["Report", "Verify", "Acknowledge", "Review"],
    loopText: [
      "Each player shares a short status update and identifies anything they cannot confirm.",
      "The team separates confirmed information from assumptions or missing details.",
      "The receiver repeats the important part and confirms that the handoff was understood.",
      "After the match, review whether the information was timely, accurate and useful."
    ],
    roles: ["P1 · Primary Rusher", "P2 · Secondary Rusher", "P3 · Support", "P4 · Sniper"],
    matrixTitle: "1:1 communication matrix",
    recipients: ["P1", "P3", "P4", "IGL / 2nd IGL"],
    prompts: [
      ["I received your update. Is anything still unconfirmed?", "I am available to clarify the shared status.", "I may have missed that detail. Please repeat it."],
      ["Your update is noted. What is confirmed versus unknown?", "Please confirm that the handoff is complete.", "I will pass the verified summary to the IGL."],
      ["I have your update. Is the information still current?", "Please repeat the key detail so I can acknowledge it.", "I will mark the remaining detail as unconfirmed."],
      ["P2 status is available. The shared update is ready.", "One detail is unclear; I am checking before repeating it.", "Please confirm the final team decision so I can read it back."]
    ],
    formatTitle: "Competition vs. custom-scrim review",
    official: "Official tournament",
    scrim: "Custom scrim",
    officialRows: ["Use the published event rules and scoring", "Record placement and match result accurately", "Keep the same review standard across matches", "Separate confirmed rules from assumptions"],
    scrimRows: ["Confirm the room settings with the organiser", "Label experiments separately from official results", "Review communication and role clarity", "Carry one measurable learning into the next session"],
    patchTitle: "Patch and reference register",
    patchNote: "Record the client version and review date for team documentation. This panel does not recommend combat builds, weapons, character combinations or item use.",
    version: "Client version",
    date: "Reviewed on",
    save: "Save reference",
    saved: "Reference saved on this device",
    versionPlaceholder: "e.g. OB55",
    datePlaceholder: "YYYY-MM-DD",
    step: "STEP",
    note: "Teamwork benchmark · editable coaching model"
  },
  hinglish: {
    eyebrow: "07 / TEAMWORK MODELS",
    title: "Team communication models",
    subtitle: "Info sahi rakhne, reply confirm karne aur sabki understanding same rakhne ka review panel.",
    phaseTitle: "Phase communication curve",
    phaseLabels: ["Early game", "Mid rotation", "Endgame"],
    phaseFocus: [
      ["Team ka shared plan confirm karo", "Har teammate ko apni responsibility clear honi chahiye", "Jo detail confirm nahi hai, use guess mat karo"],
      ["Team ki shared info update karo", "Verified change share karo aur handoff ka reply do", "Conflicting info ho toh IGL ko clear batao"],
      ["Calls chhoti aur clear rakho", "Team decision se pehle availability confirm karo", "Final call repeat karke confirm karo ki sabko same baat samajh aayi"]
    ],
    phaseNote: "Ye coaching priorities hain; official tournament rules ya measured stats nahi.",
    loopTitle: "4-player information loop",
    loopLabels: ["Report", "Verify", "Acknowledge", "Review"],
    loopText: [
      "Har player short status update de aur jo detail confirm nahi hai use clear bole.",
      "Team confirmed info ko guess ya missing detail se alag rakhe.",
      "Jis player ko update mila hai woh important baat repeat karke confirm kare.",
      "Match ke baad check karo ki info time par, sahi aur useful thi ya nahi."
    ],
    roles: ["P1 · Primary Rusher", "P2 · Secondary Rusher", "P3 · Support", "P4 · Sniper"],
    matrixTitle: "1:1 communication matrix",
    recipients: ["P1", "P3", "P4", "IGL / 2nd IGL"],
    prompts: [
      ["Teri update mil gayi. Koi detail abhi confirm nahi hai?", "Shared status clear karne ke liye main available hoon.", "Ye detail miss ho gayi ho sakti hai. Ek baar repeat kar."],
      ["Teri update note kar li. Kya confirm hai aur kya unknown?", "Handoff complete hua hai toh confirm kar de.", "Verified summary IGL ko pass kar dunga."],
      ["Update mil gayi. Kya ye info abhi bhi current hai?", "Main key detail repeat karun? Confirm kar de.", "Jo detail clear nahi hai use unconfirmed mark karunga."],
      ["P2 status available hai. Shared update ready hai.", "Ek detail clear nahi hai; repeat karne se pehle check kar raha hoon.", "Final team decision confirm kar de, main repeat karke bata dunga."]
    ],
    formatTitle: "Official tournament vs. custom scrim review",
    official: "Official tournament",
    scrim: "Custom scrim",
    officialRows: ["Published event rules aur scoring follow karo", "Placement aur match result sahi record karo", "Har match mein same review standard rakho", "Confirmed rules ko assumptions se alag rakho"],
    scrimRows: ["Organiser se room settings confirm karo", "Experiments ko official results se alag mark karo", "Communication aur role clarity review karo", "Next session ke liye ek measurable learning rakho"],
    patchTitle: "Patch aur reference register",
    patchNote: "Team documentation ke liye client version aur review date record karo. Ye panel combat build, weapons, character combo ya item use recommend nahi karta.",
    version: "Client version",
    date: "Review date",
    save: "Reference save karo",
    saved: "Reference isi device par save hua",
    versionPlaceholder: "Jaise OB55",
    datePlaceholder: "YYYY-MM-DD",
    step: "STEP",
    note: "Teamwork benchmark · editable coaching model"
  }
} as const;

const people: Person[] = ["P1", "P2", "P3", "P4"];
const storageKey = "squad-os:p2-team-models:v1";

function readReference() {
  try { return JSON.parse(localStorage.getItem(storageKey) || "{}") as { version?: string; date?: string }; }
  catch { return {}; }
}

export default function P2TeamCoordinationModels({ language }: { language: Language }) {
  const t = content[language];
  const [phase, setPhase] = useState<Phase>("early");
  const [step, setStep] = useState(0);
  const [recipient, setRecipient] = useState(0);
  const [version, setVersion] = useState(() => readReference().version || "");
  const [date, setDate] = useState(() => readReference().date || "");
  const [saved, setSaved] = useState(false);
  const phaseIndex = (["early", "mid", "end"] as Phase[]).indexOf(phase);
  const phaseValues = useMemo(() => [36, 62, 84], []);
  const saveReference = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version, date }));
      setSaved(true);
    } catch { setSaved(false); }
  };

  return <section className="p2-models" aria-label={t.title}>
    <header className="p2m-heading"><div><span>{t.eyebrow}</span><h3>{t.title}</h3><p>{t.subtitle}</p></div><small>{t.note}</small></header>
    <div className="p2m-grid">
      <article className="p2m-card">
        <div className="p2m-card-head"><div><small>01 / {t.phaseTitle}</small><h4>{t.phaseTitle}</h4></div><b>{phaseValues[phaseIndex]}%</b></div>
        <div className="p2m-phase-tabs">{(["early", "mid", "end"] as Phase[]).map((id, i) => <button key={id} type="button" className={phase === id ? "active" : ""} aria-pressed={phase === id} onClick={() => setPhase(id)}>{t.phaseLabels[i]}</button>)}</div>
        <div className="p2m-curve" role="img" aria-label={t.phaseTitle}>
          <svg viewBox="0 0 320 118" preserveAspectRatio="none"><path d="M18 94 C72 85 86 70 122 64 S208 42 302 18" className="p2m-curve-line"/><path d="M18 94 C72 85 86 70 122 64 S208 42 302 18 L302 112 L18 112Z" className="p2m-curve-fill"/>{[18,122,302].map((x,i)=><circle key={x} cx={x} cy={[94,64,18][i]} r={phaseIndex===i?7:4} className="p2m-curve-dot"/>)}</svg>
          <div><span>{t.phaseLabels[0]}</span><span>{t.phaseLabels[1]}</span><span>{t.phaseLabels[2]}</span></div>
        </div>
        <ul>{t.phaseFocus[phaseIndex].map(item => <li key={item}>{item}</li>)}</ul>
        <p className="p2m-footnote">{t.phaseNote}</p>
      </article>
      <article className="p2m-card">
        <div className="p2m-card-head"><div><small>02 / {t.loopTitle}</small><h4>{t.loopTitle}</h4></div><b>0{step + 1}/04</b></div>
        <div className="p2m-flow-people">{people.map((person, i) => <span key={person} className={"p2m-person p2m-"+person.toLowerCase()}>{t.roles[i]}</span>)}</div>
        <div className="p2m-step-tabs">{t.loopLabels.map((label, i) => <button key={label} type="button" className={step === i ? "active" : ""} aria-pressed={step === i} onClick={() => setStep(i)}><small>0{i + 1}</small>{label}</button>)}</div>
        <p className="p2m-step-copy">{t.loopText[step]}</p>
        <div className="p2m-step-actions"><button type="button" disabled={step === 0} onClick={() => setStep(v => Math.max(0, v - 1))}>Previous</button><button type="button" disabled={step === 3} onClick={() => setStep(v => Math.min(3, v + 1))}>Next</button></div>
      </article>
      <article className="p2m-card">
        <div className="p2m-card-head"><div><small>03 / {t.matrixTitle}</small><h4>{t.matrixTitle}</h4></div><b>1:1</b></div>
        <div className="p2m-recipient-tabs">{t.recipients.map((name, i) => <button key={name} type="button" className={recipient === i ? "active" : ""} aria-pressed={recipient === i} onClick={() => setRecipient(i)}>{name}</button>)}</div>
        <div className="p2m-callouts">{t.prompts[recipient].map(item => <p key={item}>{item}</p>)}</div>
      </article>
      <article className="p2m-card">
        <div className="p2m-card-head"><div><small>04 / {t.formatTitle}</small><h4>{t.formatTitle}</h4></div><b>2 MODES</b></div>
        <div className="p2m-format-columns"><div><h5>{t.official}</h5><ul>{t.officialRows.map(item => <li key={item}>{item}</li>)}</ul></div><div><h5>{t.scrim}</h5><ul>{t.scrimRows.map(item => <li key={item}>{item}</li>)}</ul></div></div>
      </article>
      <article className="p2m-card p2m-patch">
        <div className="p2m-card-head"><div><small>05 / {t.patchTitle}</small><h4>{t.patchTitle}</h4></div><b>LOCAL</b></div>
        <p>{t.patchNote}</p>
        <div className="p2m-fields"><label>{t.version}<input value={version} onChange={e=>{setVersion(e.target.value);setSaved(false);}} placeholder={t.versionPlaceholder}/></label><label>{t.date}<input type="date" value={date} onChange={e=>{setDate(e.target.value);setSaved(false);}}/></label><button type="button" onClick={saveReference}>{t.save}</button></div>
        {saved && <small className="p2m-saved">{t.saved}</small>}
      </article>
    </div>
  </section>;
}
