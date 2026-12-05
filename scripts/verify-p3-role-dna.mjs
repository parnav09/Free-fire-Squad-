import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const p3=readFileSync(new URL("../src/components/P3ThirdRusher.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/components/P3ThirdRusher.css",import.meta.url),"utf8");
const lab=readFileSync(new URL("../src/components/TacticalLab.tsx",import.meta.url),"utf8");
test("P3 remains mounted only in its existing tab and receives the team scope",()=>{
 assert.match(lab,/workspace==="p3"[\s\S]*?<P3ThirdRusher language=\{language\} teamId=\{teamId\}\/>/);
 assert.equal((lab.match(/<P3ThirdRusher/g)||[]).length,1);
});
test("P3 Role DNA uses five bilingual safe teamwork review dimensions",()=>{
 for(const token of ["Resource & Supply Status","Shared Awareness & Updates","Verified Information Relay","Support Communication Quality","Endgame Composure","dnaImpacts","dnaSignal","TEAM COORDINATION SIGNAL"]) assert.ok(p3.includes(token),token);
 assert.match(p3,/P3_RADAR_VALUES = \[82, 86, 84, 80, 88\]/);
 assert.match(p3,/role="button" tabIndex=\{0\}/);
 assert.match(p3,/onMouseEnter=\{\(\) => selectAxis\(index\)\}/);
 assert.match(p3,/dnaHero/);
});
test("P3 readiness is independently team-scoped and driven by practice plus VOD checks",()=>{
 assert.match(p3,/squad-os:p3:role-dna:/);
 assert.match(p3,/readP3DnaChecks\(scopedTeam, "drills"\)/);
 assert.match(p3,/readP3DnaChecks\(scopedTeam, "audits"\)/);
 assert.match(p3,/\(drills\[index\] \? 50 : 0\) \+ \(audits\[index\] \? 50 : 0\)/);
 assert.match(p3,/dnaReadinessHint/);
});
test("P3 radar includes 20–100 rings, lavender benchmark, silver dashed readiness and responsive safeguards",()=>{
 assert.ok(p3.includes("[20, 40, 60, 80, 100]"),"20/40/60/80/100 rings");
 for(const token of ["rgba(167,139,250,.16)","#C4B5FD","#94A3B8","stroke-dasharray:5 4","min-width:0","overflow-wrap:anywhere","@media(max-width:700px)","@media(max-width:390px)","prefers-reduced-motion:reduce"]) assert.ok(css.includes(token),token);
});
test("P3 language parity covers labels, impact and coordination signal",()=>{
 assert.match(p3,/en:\s*\{/); assert.match(p3,/hinglish:\s*\{/); assert.doesNotMatch(p3,/[ऀ-ॿ]/);
 for(const token of ["dnaAxes:","dnaImpacts:","dnaSignal:","dnaReadinessHint:"]) assert.equal(p3.split(token).length-1,2,token);
});
