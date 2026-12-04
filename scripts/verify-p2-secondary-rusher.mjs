import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const p2=readFileSync(new URL("../src/components/P2SecondaryRusher.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/components/P2SecondaryRusher.css",import.meta.url),"utf8");
const lab=readFileSync(new URL("../src/components/TacticalLab.tsx",import.meta.url),"utf8");

test("P2 is mounted once in its existing workspace",()=>{
 assert.match(lab,/workspace==="p2"[\s\S]*?<P2SecondaryRusher language=\{language\}\/>/);
 assert.equal((lab.match(/<P2SecondaryRusher/g)||[]).length,1);
});
test("P2 contains exactly the five requested single-instance modules",()=>{
 for(const token of ["01 / {t.radarKicker}","02 / {t.phaseKicker}","04 / {t.assessmentKicker}","05 / {t.commsKicker}","06 / {t.dailyKicker}"]) assert.ok(p2.includes(token),token);
 for(const removed of ["P2TeamCoordinationModels","P2CoordinationInsights","TEAM STATUS MATRIX","COMMUNICATION TIMELINE","Four-player information loop","PATCH REFERENCE INTEGRITY","RESEARCH NOTES","PERSISTENT PRACTICE TRACKER"]) assert.ok(!p2.includes(removed),removed);
});
test("P2 radar uses the five requested personal dimensions and self-rating sliders",()=>{
 for(const token of ["Follow-up Readiness","10–15m Spacing Discipline","Dual-Angle Support","Gloo-Cover & Revive Timing","Late-Zone Composure"]) assert.ok(p2.includes(token),token);
 assert.match(p2,/type="range" min="1" max="5"/);
 assert.match(p2,/phaseScores/);
});
test("P2 retains one 1:1 switchboard and five drills plus five VOD audit checks",()=>{
 assert.match(p2,/1:1 COMMS SWITCHBOARD/);
 assert.match(p2,/drills:\s*\[[\s\S]*?\]/);
 assert.match(p2,/audits:\s*\[[\s\S]*?\]/);
});
test("checkboxes have visible theme-matched unchecked and checked states",()=>{
 for(const token of ["appearance:none","var(--color-border-strong)","var(--color-surface-raised)",".p2-checks input:checked",".p2-audit input:checked::after","focus-visible","min-height:46px"]) assert.ok(css.includes(token),token);
});
test("EN and Roman Hinglish parity plus responsive safeguards remain",()=>{
 assert.match(p2,/en:\s*\{/); assert.match(p2,/hinglish:\s*\{/); assert.doesNotMatch(p2,/[ऀ-ॿ]/);
 for(const token of ["min-width:0","overflow-wrap:anywhere","@media(max-width:680px)","@media(max-width:390px)","prefers-reduced-motion:reduce"]) assert.ok(css.includes(token),token);
});
test("P2 adds no database writes or combat/loadout recommendations",()=>{
 assert.doesNotMatch(p2,/\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);
 assert.doesNotMatch(p2,/weapon loadout|gun build|best character combo|combat build recommendation/i);
});
test("P2 whiteboard mirrors P1's two-board SVG and four-step interaction pattern",()=>{
 for(const token of ["P2InteractiveWhiteboard","Board A · Compound Info Handoff","Board B · Shared Zone Awareness","COMPOUND REFERENCE","ZONE REFERENCE","STEP {step+1} / 4","p2-p1-steps","p2-p1-role-pills","#FF6B00","status:[["]) assert.ok(p2.includes(token)||css.includes(token),token);
 assert.match(p2,/<P2InteractiveWhiteboard language=\{language\}\/>/);
 assert.match(p2,/setStep\(i\)/);
 assert.ok(!p2.includes('status:[["Ready","Ready","Ready","Ready"'));
});
test("P2 whiteboard keeps responsive bilingual and reduced-motion safeguards",()=>{
 for(const token of ["en:", "hinglish:", "node coordinates do not represent", "Ye sirf role"]) assert.ok(p2.toLowerCase().includes(token.toLowerCase()),token);
 for(const token of ["min-width:0","overflow-wrap:anywhere","@media(max-width:760px)","@media(max-width:420px)","prefers-reduced-motion:reduce"]) assert.ok(css.includes(token),token);
});

test("P2 state is persisted in localStorage without backend writes",()=>{for(const token of ["useP2StoredState","squad-os:p2:scores","squad-os:p2:drills","squad-os:p2:whiteboard:statuses","squad-os:p2:whiteboard:snapshot"]) assert.ok(p2.includes(token),token);assert.doesNotMatch(p2,/\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);});
test("P2 whiteboard supports tap-to-edit, replay, snapshots and event log",()=>{for(const token of ["p2-node-clickable","NEEDS CONFIRMATION","Replay Flow","Save Snapshot","Restore Snapshot","Status Event Log","viewBox=\"0 0 320 350\"","P4 · MAIN IGL","P1 · 2ND IGL"]) assert.ok(p2.includes(token),token);});
test("P2 charts are evidence-linked and composer includes standard call labels",()=>{for(const token of ["radarValues","CommunicationMix","Status Relay & ACK","Status handoff quality","SMART CALL COMPOSER","CONFIRMED","CORRECTION","CHECK-IN","Save Custom Call"]) assert.ok(p2.includes(token),token);});
