import { useState } from "react";
import "./P2CoordinationExtensions.css";

type Language = "en" | "hinglish";
type Board = "handoff" | "reset";
type Player = "P1" | "P2" | "P3" | "P4";

const copy = {
  en: {
    boardKicker: "08 / TEAM COORDINATION CANVAS",
    boardTitle: "Interactive 2D Coordination Board",
    boardSubtitle: "A shared-status canvas for role clarity, verified updates and clean handoffs.",
    boardChoices: ["Dual-Channel Support Handoff", "Late-Phase Team Reset"],
    steps: ["01 Setup", "02 Info Check", "03 Sync", "04 Reset"],
    players: ["P1 · Primary update", "P2 · Handoff owner", "P3 · Support update", "P4 · Visibility update"],
    hub: "SHARED TEAM PICTURE",
    states: ["Ready", "Needs update", "Unconfirmed"],
    stepTitles: [
      ["Set responsibilities", "Confirm each player's communication responsibility and availability."],
      ["Separate facts from gaps", "Mark what is confirmed, what changed and what still needs checking."],
      ["Acknowledge the handoff", "P2 repeats the shared summary; teammates confirm or correct their own status."],
      ["Close the loop", "Record the agreed team decision, then note any detail that remains unresolved."]
    ],
    resetTitles: [
      ["Start a team check-in", "Each player reports availability and the status of their assigned responsibility."],
      ["Check information quality", "Compare updates, flag conflicting details and label unknown information clearly."],
      ["Confirm one shared summary", "P2 sends a concise summary for acknowledgement; the IGL retains final decision ownership."],
      ["Review and refresh", "Mark the handoff complete and record what the next review should verify."]
    ],
    canvasNote: "Illustrative communication model — not a map, movement plan or combat instruction.",
    previous: "Previous",
    next: "Next",
    fieldKicker: "09 / FIELD RESOURCES",
    fieldTitle: "Meta & Development",
    fieldSubtitle: "P2 preparation notes, communication standards and repeatable review habits.",
    tabs: ["Meta Notes", "Do / Avoid", "Practice"],
    metaLabel: "ROLE PREPARATION",
    metaTitle: "Be the team's information bridge",
    metaCards: [
      ["Role flexibility", "Prepare a clear primary responsibility and a backup communication duty. Reconfirm both when the roster or match format changes."],
      ["Team readiness", "Track availability, agreed responsibilities and the team's shared resource checklist. Report gaps early; do not assume another player has handled them."],
      ["Reliable handoffs", "Use short, verified updates. Separate confirmed facts from estimates and make sure the receiver acknowledges important information."]
    ],
    doLabel: "COMMUNICATION STANDARD",
    doTitle: "Make every update useful",
    dos: ["Keep status updates short and specific.", "Confirm teammate availability before recording a shared decision.", "Label uncertain information instead of presenting it as fact.", "Acknowledge handoffs and repeat back the key point.", "Review official matches and custom scrims against their own rules."],
    avoids: ["Avoid overlapping or duplicate calls.", "Avoid silent handoffs and assumed responsibilities.", "Avoid turning a guess into a confirmed report.", "Avoid treating custom-room experiments as official tournament rules.", "Avoid claiming a universal P2 meta without a current, verified source."],
    practiceLabel: "REPEATABLE DEVELOPMENT",
    practiceTitle: "Use the existing P2 practice checklist",
    practiceBody: "Complete the Daily Practice and Post-Match VOD Audit checklists already above. This tab adds a review routine without replacing or duplicating those saved controls.",
    practiceSteps: ["Before session · confirm roles, comms and client version.", "After each block · record one clear coordination win and one gap.", "Before next session · choose one measurable communication habit to improve."],
    footer: "Coaching framework · adapt to your roster and event rules"
  },
  hinglish: {
    boardKicker: "08 / TEAM COORDINATION CANVAS",
    boardTitle: "Interactive 2D Coordination Board",
    boardSubtitle: "Role clarity, verified updates aur clean handoff ke liye shared-status canvas.",
    boardChoices: ["Dual-Channel Support Handoff", "Late-Phase Team Reset"],
    steps: ["01 Setup", "02 Info Check", "03 Sync", "04 Reset"],
    players: ["P1 · Main status update", "P2 · Handoff owner", "P3 · Support update", "P4 · Visibility update"],
    hub: "TEAM KI SHARED INFO",
    states: ["Ready", "Update chahiye", "Confirm nahi"],
    stepTitles: [
      ["Responsibilities set karo", "Har player ki communication duty aur availability confirm karo."],
      ["Fact aur missing info alag rakho", "Kya confirm hai, kya change hua aur kya check karna baaki hai — clear mark karo."],
      ["Handoff acknowledge karo", "P2 shared summary repeat kare; har teammate apna status confirm ya correct kare."],
      ["Loop close karo", "Agreed team decision record karo aur jo detail pending hai use note karo."]
    ],
    resetTitles: [
      ["Team check-in start karo", "Har player apni availability aur assigned responsibility ka status bataye."],
      ["Info quality check karo", "Updates compare karo, mismatch flag karo aur unknown info ko clearly mark karo."],
      ["Ek shared summary confirm karo", "P2 short summary bheje; teammates acknowledge karein. Final decision IGL ka rahega."],
      ["Review karke refresh karo", "Handoff complete mark karo aur next review mein kya verify karna hai note karo."]
    ],
    canvasNote: "Ye communication model hai — map, movement plan ya combat instruction nahi.",
    previous: "Peeche",
    next: "Aage",
    fieldKicker: "09 / FIELD RESOURCES",
    fieldTitle: "Meta & Development",
    fieldSubtitle: "P2 preparation notes, communication rules aur regular review habits.",
    tabs: ["Meta Notes", "Do / Avoid", "Practice"],
    metaLabel: "ROLE PREPARATION",
    metaTitle: "Team ki information bridge bano",
    metaCards: [
      ["Role flexibility", "Ek clear main responsibility aur ek backup communication duty ready rakho. Roster ya match format badle toh dono dobara confirm karo."],
      ["Team readiness", "Availability, agreed responsibilities aur team ki shared resource checklist track karo. Koi gap ho toh pehle batao; assume mat karo ki kisi aur ne handle kar liya."],
      ["Reliable handoffs", "Short aur verified update do. Confirmed fact ko estimate se alag rakho aur receiver se important info acknowledge karwao."]
    ],
    doLabel: "COMMUNICATION STANDARD",
    doTitle: "Har update useful banao",
    dos: ["Status update chhota aur specific rakho.", "Shared decision record karne se pehle teammate ki availability confirm karo.", "Uncertain info ko fact bana kar mat bolo.", "Handoff ka reply do aur key point repeat karke confirm karo.", "Official match aur custom scrim ko unke alag rules ke hisaab se review karo."],
    avoids: ["Ek saath ya duplicate calls avoid karo.", "Bina reply ke handoff ya assumed responsibility avoid karo.", "Guess ko confirmed report ki tarah mat bolo.", "Custom-room experiment ko official tournament rule mat samjho.", "Current verified source ke bina universal P2 meta claim mat karo."],
    practiceLabel: "REPEATABLE DEVELOPMENT",
    practiceTitle: "Existing P2 practice checklist use karo",
    practiceBody: "Upar diye Daily Practice aur Post-Match VOD Audit checklists complete karo. Ye tab ek review routine add karta hai; saved controls ko replace ya duplicate nahi karta.",
    practiceSteps: ["Session se pehle · roles, comms aur client version confirm karo.", "Har block ke baad · ek coordination win aur ek gap note karo.", "Next session se pehle · improve karne ke liye ek measurable comms habit choose karo."],
    footer: "Coaching framework · apne roster aur event rules ke hisaab se adapt karo"
  }
} as const;

const people: Player[] = ["P1", "P2", "P3", "P4"];

export default function P2CoordinationExtensions({ language }: { language: Language }) {
  const t = copy[language];
  const [board, setBoard] = useState<Board>("handoff");
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState(0);
  const [statuses, setStatuses] = useState<number[]>([0, 0, 0, 0]);
  const stepContent = board === "handoff" ? t.stepTitles : t.resetTitles;

  return <section className="p2x-root" data-language={language}>
    <article className="p2x-panel">
      <header className="p2x-heading">
        <div><span>{t.boardKicker}</span><h3>{t.boardTitle}</h3><p>{t.boardSubtitle}</p></div>
        <b className="p2x-live"><i /> INTERACTIVE</b>
      </header>
      <div className="p2x-board-switch" role="tablist" aria-label="Coordination board">
        {t.boardChoices.map((label, i) => <button key={label} type="button" role="tab" aria-selected={(board === "handoff") === (i === 0)} className={(board === "handoff") === (i === 0) ? "active" : ""} onClick={() => { setBoard(i === 0 ? "handoff" : "reset"); setStep(0); }}>{label}</button>)}
      </div>
      <div className="p2x-canvas">
        <div className="p2x-network" aria-label={t.hub}>
          <svg viewBox="0 0 600 250" preserveAspectRatio="none" aria-hidden="true">
            <path d="M90 55 L300 125 L510 55 M90 195 L300 125 L510 195 M90 55 L90 195 M510 55 L510 195" />
          </svg>
          <div className="p2x-node p2x-node-p1"><b>P1</b><span>{t.players[0].split("·")[1]}</span></div>
          <div className="p2x-node p2x-node-p2"><b>P2</b><span>{t.players[1].split("·")[1]}</span></div>
          <div className="p2x-node p2x-node-p3"><b>P3</b><span>{t.players[2].split("·")[1]}</span></div>
          <div className="p2x-node p2x-node-p4"><b>P4</b><span>{t.players[3].split("·")[1]}</span></div>
          <div className="p2x-hub"><small>{t.hub}</small><strong>{t.steps[step]}</strong></div>
        </div>
        <div className="p2x-status-row">{people.map((player, i) => <label key={player}><span>{player}</span><select value={statuses[i]} onChange={e => setStatuses(old => old.map((v, n) => n === i ? Number(e.target.value) : v))}>{t.states.map((state, n) => <option key={state} value={n}>{state}</option>)}</select></label>)}</div>
      </div>
      <div className="p2x-step-nav">{t.steps.map((label, i) => <button type="button" key={label} className={step === i ? "active" : ""} aria-pressed={step === i} onClick={() => setStep(i)}><small>0{i + 1}</small><span>{label.slice(3)}</span></button>)}</div>
      <div className="p2x-step-detail" key={board + step}>
        <div><small>{t.steps[step]}</small><h4>{stepContent[step][0]}</h4><p>{stepContent[step][1]}</p></div>
        <div className="p2x-step-actions"><button type="button" disabled={step === 0} onClick={() => setStep(s => Math.max(0, s - 1))}>{t.previous}</button><button type="button" disabled={step === 3} onClick={() => setStep(s => Math.min(3, s + 1))}>{t.next}</button></div>
      </div>
      <p className="p2x-footnote">{t.canvasNote}</p>
    </article>

    <article className="p2x-panel p2x-field">
      <header className="p2x-heading"><div><span>{t.fieldKicker}</span><h3>{t.fieldTitle}</h3><p>{t.fieldSubtitle}</p></div><b className="p2x-index">3 TABS</b></header>
      <div className="p2x-tabs" role="tablist" aria-label={t.fieldTitle}>
        {t.tabs.map((label, i) => <button type="button" role="tab" aria-selected={tab === i} className={tab === i ? "active" : ""} key={label} onClick={() => setTab(i)}>{label}</button>)}
      </div>
      <div className="p2x-tab-content" key={tab}>
        {tab === 0 && <div className="p2x-meta-view"><small>{t.metaLabel}</small><h4>{t.metaTitle}</h4><div className="p2x-meta-grid">{t.metaCards.map((item, i) => <section key={item[0]}><b>0{i + 1}</b><h5>{item[0]}</h5><p>{item[1]}</p></section>)}</div></div>}
        {tab === 1 && <div className="p2x-do-view"><small>{t.doLabel}</small><h4>{t.doTitle}</h4><div className="p2x-do-grid"><section><h5><i>+</i> DO</h5>{t.dos.map(item => <p key={item}><b>✓</b>{item}</p>)}</section><section><h5><i>−</i> AVOID</h5>{t.avoids.map(item => <p key={item}><b>—</b>{item}</p>)}</section></div></div>}
        {tab === 2 && <div className="p2x-practice-view"><small>{t.practiceLabel}</small><h4>{t.practiceTitle}</h4><p>{t.practiceBody}</p><ol>{t.practiceSteps.map(item => <li key={item}>{item}</li>)}</ol></div>}
      </div>
      <footer className="p2x-footer">{t.footer}</footer>
    </article>
  </section>;
}
