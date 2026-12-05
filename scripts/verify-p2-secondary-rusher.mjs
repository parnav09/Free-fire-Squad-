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
test("P2 preserves existing modules, whiteboard and Field Resources while omitting duplicate rating UI",()=>{
 for(const token of ["01 / {t.radarKicker}","02 / {t.phaseKicker}","<P2InteractiveWhiteboard language={language}/>","04 / {t.commsKicker}","<FieldResources language={language}"]) assert.ok(p2.includes(token),token);
 assert.equal((p2.match(/<P2InteractiveWhiteboard/g)||[]).length,1);
 assert.equal((p2.match(/<FieldResources language=/g)||[]).length,1);
 for(const removed of ["P2TeamCoordinationModels","P2CoordinationInsights","TEAM STATUS MATRIX","COMMUNICATION TIMELINE","Four-player information loop","PATCH REFERENCE INTEGRITY","RESEARCH NOTES","PERSISTENT PRACTICE TRACKER","P2 SELF-ASSESSMENT","PHASE REVIEW SCORECARD","assessmentKicker","p2-assessment-row","p2-self-ratings","p2-scorecard"]) assert.ok(!p2.includes(removed),removed);
});
test("P2 radar keeps five illustrative dimensions without a duplicate personal-rating control",()=>{
 for(const token of ["Follow-up Readiness","Team Spacing Awareness","Partner Support Coordination","Team Support & Availability","Late-Zone Composure"]) assert.ok(p2.includes(token),token);
 assert.match(p2,/radarNote:"Illustrative coaching targets/);
 assert.match(p2,/const radarValues=\[72,68,75,70,73\]/);
 assert.doesNotMatch(p2,/type="range" min="1" max="5"|phaseScores|squad-os:p2:scores|squad-os:p2:phase-scores/);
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

test("P2 state persists locally without obsolete personal-rating storage or backend writes",()=>{for(const x of ["useP2StoredState","squad-os:p2:drills","squad-os:p2:whiteboard:statuses","squad-os:p2:whiteboard:snapshot"])assert.ok(p2.includes(x),x);for(const x of ["squad-os:p2:scores","squad-os:p2:phase-scores"])assert.ok(!p2.includes(x),x);assert.doesNotMatch(p2,/\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);});
test("P2 whiteboard supports tap edit, replay, snapshots, event log and P1 proportions",()=>{for(const x of ["p2-node-clickable","NEEDS CONFIRMATION","Replay Flow","Save Snapshot","Restore Snapshot","Status Event Log","viewBox=\"0 0 320 350\"","P4 · MAIN IGL","P1 · 2ND IGL"])assert.ok(p2.includes(x),x);});
test("P2 attention split donut uses crisp non-overlapping segments and responsive wrapping legend",()=>{
 for(const x of ["Follow-Up Coordination","Confirmed Status Relay","Regroup & Reset Anchor","strokeLinecap=\"butt\"","strokeWidth=\"15\"","segment.length-4.5","segment.offset+2.25","p2-focus-donut-segment"])assert.ok(p2.includes(x),x);
 for(const x of ["min-width:0","height:auto","white-space:normal","overflow-wrap:anywhere","grid-template-columns:8px minmax(0,1fr) auto"])assert.ok(css.includes(x),x);
 assert.doesNotMatch(p2,/strokeWidth=\{activeSlice===segment.index\?19:15\}|p2-focus-quality|Status handoff quality/);
});
test("P2 Board A and Board B pair P1 as lead with highlighted P2 secondary relay",()=>{
 assert.match(p2,/const nodePoints=\[\[122,82\],\[198,82\],\[76,230\],\[244,230\]\]/);
 assert.match(p2,/p2-p1/);
 assert.match(p2,/p1-p2/);
 assert.match(p2,/YOUR ROLE · P2/);
 assert.match(css,/#FF6B00/i);
 assert.match(p2,/board===0\?\[/);
 assert.match(p2,/\]:\[/);
 assert.match(p2,/01 Setup/);assert.match(p2,/02 Info Check/);assert.match(p2,/03 Sync/);assert.match(p2,/04 Reset/);
 assert.match(p2,/Play 4-Step Flow/);
});
test("P2 curve explanation spans the card without the removed 28 percent quality widget",()=>{
 assert.match(p2,/p2-focus-explanation/);
 assert.doesNotMatch(p2,/p2-focus-quality|Status handoff quality/);
 assert.match(css,/\.p2-focus-explanation\{grid-template-columns:minmax\(0,1fr\)\}/);
});
test("P2 charts and smart call composer are interactive",()=>{for(const x of ["radarValues","CommunicationMix","Status Relay & ACK","SMART CALL COMPOSER","CONFIRMED","CORRECTION","CHECK-IN","Save Custom Call"])assert.ok(p2.includes(x),x);});
