import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import "./TacticalLab.css";

export type TacticalLabWorkspaceId = "p1" | "p2" | "p3" | "p4" | "igl" | "analysis" | "coach";
export type TacticalLabLanguage = "en" | "hinglish";
export type TacticalLabPhase = "early" | "mid" | "endgame";
export type TacticalLabStepId = "step-1" | "step-2" | "step-3" | "step-4";
export type TacticalLabPanelId = "loadout" | "execution" | "drills";
export type TacticalLabPlayerId = "p1" | "p2" | "p3" | "p4";

export interface TacticalLabAttribute {
  id: string;
  labelKey: string;
  descriptionKey?: string;
  value?: number;
}

export interface TacticalLabPhaseContent {
  titleKey: string;
  priorityKeys?: string[];
  learningCardKeys?: string[];
}

export interface TacticalLabBoardNode {
  playerId: TacticalLabPlayerId;
  x: number;
  y: number;
}

export interface TacticalLabBoardStep {
  id: TacticalLabStepId;
  titleKey: string;
  descriptionKey?: string;
  nodes?: TacticalLabBoardNode[];
}

export interface TacticalLabCommsItem {
  senderId: TacticalLabWorkspaceId | TacticalLabPlayerId;
  recipientId: TacticalLabPlayerId;
  phaseId: TacticalLabPhase;
  situationKey: string;
  calloutKey: string;
  responseKey?: string;
}

export interface TacticalLabWorkspaceBlueprint {
  id: TacticalLabWorkspaceId;
  titleKey: string;
  descriptionKey?: string;
  attributes?: TacticalLabAttribute[];
  phases?: Partial<Record<TacticalLabPhase, TacticalLabPhaseContent>>;
  boardSteps?: TacticalLabBoardStep[];
  comms?: TacticalLabCommsItem[];
  loadoutKeys?: string[];
  executionLessonKeys?: string[];
  drillChecklistKeys?: string[];
}

export interface TacticalLabContentBundle {
  version: string;
  workspaces: Partial<Record<TacticalLabWorkspaceId, TacticalLabWorkspaceBlueprint>>;
  translations?: Partial<Record<TacticalLabLanguage, Record<string, string>>>;
}

export interface TacticalLabProps {
  teamId?: string | null;
  content?: TacticalLabContentBundle;
  initialLanguage?: TacticalLabLanguage;
  onLanguageChange?: (language: TacticalLabLanguage) => void;
  onWorkspaceChange?: (workspace: TacticalLabWorkspaceId) => void;
}

const WORKSPACES: ReadonlyArray<{ id: TacticalLabWorkspaceId; label: string; shortLabel: string }> = [
  { id: "p1", label: "P1 · Primary Rusher", shortLabel: "P1" },
  { id: "p2", label: "P2 · Secondary Rusher", shortLabel: "P2" },
  { id: "p3", label: "P3 · Nader + 3rd Rusher", shortLabel: "P3" },
  { id: "p4", label: "P4 · Sniper", shortLabel: "P4" },
  { id: "igl", label: "IGL · Shot-Caller", shortLabel: "IGL" },
  { id: "analysis", label: "Analysis", shortLabel: "Analysis" },
  { id: "coach", label: "Coach", shortLabel: "Coach" },
];

const PHASES: ReadonlyArray<{ id: TacticalLabPhase; label: string }> = [
  { id: "early", label: "Early Game" },
  { id: "mid", label: "Mid Rotation" },
  { id: "endgame", label: "Endgame" },
];

const STEPS: ReadonlyArray<{ id: TacticalLabStepId; label: string }> = [
  { id: "step-1", label: "Step 1" },
  { id: "step-2", label: "Step 2" },
  { id: "step-3", label: "Step 3" },
  { id: "step-4", label: "Step 4" },
];

const RECIPIENTS: ReadonlyArray<{ id: TacticalLabPlayerId; label: string }> = [
  { id: "p1", label: "To P1" },
  { id: "p2", label: "To P2" },
  { id: "p3", label: "To P3" },
  { id: "p4", label: "To P4" },
];

const PANELS: ReadonlyArray<{ id: TacticalLabPanelId; label: string }> = [
  { id: "loadout", label: "Loadout" },
  { id: "execution", label: "DO's / DON'Ts" },
  { id: "drills", label: "Drill Checklist" },
];

export default function TacticalLab({
  teamId,
  content,
  initialLanguage = "en",
  onLanguageChange,
  onWorkspaceChange,
}: TacticalLabProps) {
  const reduceMotion = useReducedMotion();
  const [workspace, setWorkspace] = useState<TacticalLabWorkspaceId>("p1");
  const [language, setLanguage] = useState<TacticalLabLanguage>(initialLanguage);
  const [phase, setPhase] = useState<TacticalLabPhase>("early");
  const [step, setStep] = useState<TacticalLabStepId>("step-1");
  const [recipient, setRecipient] = useState<TacticalLabPlayerId>("p2");
  const [panel, setPanel] = useState<TacticalLabPanelId>("loadout");

  const activeBlueprint = content?.workspaces[workspace];
  const translate = (key?: string) => {
    if (!key) return undefined;
    return content?.translations?.[language]?.[key]
      ?? content?.translations?.en?.[key]
      ?? undefined;
  };
  const workspaceTitle = translate(activeBlueprint?.titleKey) ?? WORKSPACES.find((item) => item.id === workspace)?.label ?? "Tactical Lab";

  const selectWorkspace = (next: TacticalLabWorkspaceId) => {
    setWorkspace(next);
    setPhase("early");
    setStep("step-1");
    setPanel("loadout");
    onWorkspaceChange?.(next);
  };

  const selectLanguage = (next: TacticalLabLanguage) => {
    setLanguage(next);
    onLanguageChange?.(next);
  };

  return (
    <section className="tactical-lab" data-team-id={teamId ?? undefined} aria-label="Tactical Lab">
      <header className="tl-header">
        <div className="tl-heading">
          <span className="tl-eyebrow">SQUAD OS / TEAM INTELLIGENCE</span>
          <h2>Tactical Lab</h2>
          <p>Role and command workspace</p>
        </div>
        <div className="tl-language" role="group" aria-label="Interface language">
          <button type="button" className={language === "en" ? "is-active" : ""} aria-pressed={language === "en"} onClick={() => selectLanguage("en")}>EN</button>
          <button type="button" className={language === "hinglish" ? "is-active" : ""} aria-pressed={language === "hinglish"} onClick={() => selectLanguage("hinglish")}>HINGLISH</button>
        </div>
      </header>

      <nav className="tl-workspace-nav" role="tablist" aria-label="Role and command selector">
        {WORKSPACES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={workspace === item.id}
            className={workspace === item.id ? "is-active" : ""}
            onClick={() => selectWorkspace(item.id)}
          >
            <span className="tl-workspace-short">{item.shortLabel}</span>
            <span className="tl-workspace-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={workspace}
          className="tl-workspace"
          initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : -5 }}
          transition={{ duration: reduceMotion ? 0.01 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          role="tabpanel"
          aria-label={workspaceTitle}
        >
          <div className="tl-workspace-heading">
            <div>
              <span className="tl-eyebrow">{WORKSPACES.find((item) => item.id === workspace)?.shortLabel} WORKSPACE</span>
              <h3>{workspaceTitle}</h3>
            </div>
            <span className="tl-ready-indicator"><i aria-hidden="true" /> Blueprint slot ready</span>
          </div>

          <div className="tl-layout">
            <div className="tl-primary-column">
              <div className="tl-overview-grid">
                <article className="tl-card tl-radar-card">
                  <div className="tl-card-heading">
                    <div><span className="tl-card-kicker">ROLE DNA</span><h4>Role Radar</h4></div>
                    <span className="tl-card-index">01</span>
                  </div>
                  <div className="tl-radar-slot" aria-label="Empty role radar chart container">
                    <div className="tl-radar-rings" aria-hidden="true"><span /><span /><span /></div>
                    <div className="tl-slot-caption">Radar visualization slot</div>
                  </div>
                </article>

                <article className="tl-card tl-phase-card">
                  <div className="tl-card-heading">
                    <div><span className="tl-card-kicker">MATCH FLOW</span><h4>Phase Timeline</h4></div>
                    <span className="tl-card-index">02</span>
                  </div>
                  <div className="tl-phase-switcher" role="group" aria-label="Match phase">
                    {PHASES.map((item) => (
                      <button key={item.id} type="button" className={phase === item.id ? "is-active" : ""} aria-pressed={phase === item.id} onClick={() => setPhase(item.id)}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="tl-phase-track" aria-hidden="true">
                    {PHASES.map((item) => <span key={item.id} className={phase === item.id ? "is-active" : ""} />)}
                  </div>
                  <div className="tl-phase-caption">{PHASES.find((item) => item.id === phase)?.label}</div>
                </article>
              </div>

              <article className="tl-card tl-board-card">
                <div className="tl-card-heading">
                  <div><span className="tl-card-kicker">TACTICAL SIMULATOR</span><h4>2D Tactical Whiteboard</h4></div>
                  <span className="tl-card-index">03</span>
                </div>
                <div className="tl-board-frame" data-phase={phase} data-step={step} aria-label="Empty interactive tactical board container">
                  <div className="tl-board-grid" aria-hidden="true" />
                  <div className="tl-board-center">
                    <span className="tl-board-mark" aria-hidden="true" />
                    <span>Tactical canvas slot</span>
                  </div>
                  <span className="tl-board-corner tl-board-corner-a" aria-hidden="true" />
                  <span className="tl-board-corner tl-board-corner-b" aria-hidden="true" />
                </div>
                <div className="tl-board-controls">
                  <span className="tl-control-label">PLAYBACK STAGES</span>
                  <div className="tl-step-switcher" role="group" aria-label="Tactical board steps">
                    {STEPS.map((item) => (
                      <button key={item.id} type="button" className={step === item.id ? "is-active" : ""} aria-pressed={step === item.id} onClick={() => setStep(item.id)}>{item.label}</button>
                    ))}
                  </div>
                </div>
              </article>
            </div>

            <aside className="tl-secondary-column">
              <article className="tl-card tl-comms-card">
                <div className="tl-card-heading">
                  <div><span className="tl-card-kicker">SQUAD COMMUNICATION</span><h4>1-on-1 Comms Switchboard</h4></div>
                  <span className="tl-card-index">04</span>
                </div>
                <div className="tl-recipient-switcher" role="group" aria-label="Communication recipient">
                  {RECIPIENTS.map((item) => (
                    <button key={item.id} type="button" className={recipient === item.id ? "is-active" : ""} aria-pressed={recipient === item.id} onClick={() => setRecipient(item.id)}>{item.label}</button>
                  ))}
                </div>
                <div className="tl-empty-slot" data-recipient={recipient}>
                  <span className="tl-slot-caption">Communication content slot</span>
                </div>
              </article>

              <article className="tl-card tl-guides-card">
                <div className="tl-card-heading">
                  <div><span className="tl-card-kicker">ROLE RESOURCES</span><h4>Playbook & Training</h4></div>
                  <span className="tl-card-index">05</span>
                </div>
                <div className="tl-resource-tabs" role="tablist" aria-label="Role resources">
                  {PANELS.map((item) => (
                    <button key={item.id} type="button" role="tab" aria-selected={panel === item.id} className={panel === item.id ? "is-active" : ""} onClick={() => setPanel(item.id)}>{item.label}</button>
                  ))}
                </div>
                <div className="tl-empty-slot tl-resource-slot" data-panel={panel}>
                  <span className="tl-slot-caption">Content injection slot</span>
                </div>
              </article>
            </aside>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
