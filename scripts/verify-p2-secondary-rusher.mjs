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
test("P2 preserves existing modules and adds one whiteboard plus one Field Resources card",()=>{
 for(const token of ["01 / {t.radarKicker}","02 / {t.phaseKicker}","<P2InteractiveWhiteboard language={language}/>","03 / {t.assessmentKicker}","04 / {t.commsKicker}","<FieldResources language={language}"]) assert.ok(p2.includes(token),token);
 assert.equal((p2.match(/<P2InteractiveWhiteboard/g)||[]).length,1);
 assert.equal((p2.match(/<FieldResources language=/g)||[]).length,1);
 for(const removed of ["P2TeamCoordinationModels","P2CoordinationInsights","TEAM STATUS MATRIX","COMMUNICATION TIMELINE","Four-player information loop","PATCH REFERENCE INTEGRITY","RESEARCH NOTES","PERSISTENT PRACTICE TRACKER"]) assert.ok(!p2.includes(removed),removed);
});
test("P2 radar uses the five requested personal dimensions and self-rating sliders",()=>{
 for(const token of ["Follow-up Readiness","10–15m Spacing Discipline","Dual-Angle Support","Gloo-Cover & Revive Timing","Late-Zone Composure"]) assert.ok(p2.includes(token),token);
 assert.match(p2,/type="range" min="1" max="5"/);
 assert.match(p2,/phaseScores/);
});
test("P2 retains one 1:1 switchboard and five drills plus five VOD audit checks inside Practice",()=>{
 assert.match(p2,/1:1 COMMS SWITCHBOARD/);
 assert.match(p2,/drills:\s*\[[\s\S]*?\]/);
 assert.match(p2,/audits:\s*\[[\s\S]*?\]/);
 assert.match(p2,/Daily drills/);
 assert.match(p2,/Post-match VOD audit/);
 assert.match(p2,/tabs:\["Meta Notes","Do \/ Avoid","Practice"\]/);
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
test("P2 whiteboard has two views, four steps, editable statuses and bilingual copy",()=>{
 for(const token of ["Board A · Compound Info Handoff","Board B · Last-Zone Shared Awareness","01 Setup","02 Info Check","03 Sync","04 Reset","STEP","setRoleStatus","en:","hinglish:","LIVE ROLE STATUS"]) assert.ok(p2.includes(token),token);
 assert.match(p2,/aria-pressed/);
});
test("P2 Field Resources includes all three tabs with bilingual meta and do/avoid guidance",()=>{
 for(const token of ["Meta Notes","Do / Avoid","Practice","ROLE PREPARATION","COMMUNICATION STANDARD","metaCards","dos:","avoids:","min-width:0"]) assert.ok(p2.includes(token)||css.includes(token),token);
});

test("P2 state persists locally and adds no backend writes",()=>{for(const x of ["useP2StoredState","squad-os:p2:scores","squad-os:p2:drills","squad-os:p2:whiteboard:statuses","squad-os:p2:whiteboard:snapshot"])assert.ok(p2.includes(x),x);assert.doesNotMatch(p2,/\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);});
test("P2 whiteboard supports tap edit, replay, snapshots, event log and P1 proportions",()=>{for(const x of ["p2-node-clickable","NEEDS CONFIRMATION","Replay Flow","Save Snapshot","Restore Snapshot","Status Event Log","viewBox=\"0 0 320 350\"","P4 · MAIN IGL","P1 · 2ND IGL"])assert.ok(p2.includes(x),x);});
test("P2 charts and smart call composer are interactive",()=>{for(const x of ["radarValues","CommunicationMix","Status Relay & ACK","Status handoff quality","SMART CALL COMPOSER","CONFIRMED","CORRECTION","CHECK-IN","Save Custom Call"])assert.ok(p2.includes(x),x);});
