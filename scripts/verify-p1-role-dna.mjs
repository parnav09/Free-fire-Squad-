import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const component=readFileSync(new URL("../src/components/TacticalLab.tsx",import.meta.url),"utf8");
const styles=readFileSync(new URL("../src/components/TacticalLab.css",import.meta.url),"utf8");
test("P1 Role DNA uses five non-combat performance dimensions",()=>{
 for(const value of ["Communication clarity","Shared awareness","Composure","Partner coordination","Review consistency"])assert.ok(component.includes(value),value);
 for(const unsafe of ["Entry awareness","Space creation","CQC composure","Trade synergy","Endgame survival"])assert.ok(!component.includes("const AXES=[[\""+unsafe),unsafe);
});
test("Role DNA compares the cyan benchmark with saved completion-based readiness",()=>{
 for(const value of ["#0B0F17","#38BDF8","#7DD3FC","#94A3B8","rgba(56,189,248,.16)","stroke-dasharray:6 5","tl-radar-target","tl-radar-practice","readP1RoleDnaChecks","squad-os:p1:role-dna:"])assert.ok(styles.includes(value)||component.includes(value),value);
 assert.match(component,/readiness=AXES\.map/);
 assert.match(component,/drills\[i\]\?50:0/);
 assert.match(component,/audit\[i\]\?50:0/);
 assert.match(component,/window\.localStorage\.setItem/);
});
test("interactive spotlight has target, readiness, role impact and reflective focus cue",()=>{
 for(const value of ["Target benchmark","Practice readiness","ROLE IMPACT","FOCUS CUE","AXIS_CUES","aria-pressed","setActive(i)"])assert.ok(component.includes(value),value);
});
test("all new Role DNA copy is routed through EN / Roman Hinglish translation",()=>{
 for(const value of ["Communication clarity","Shared awareness","Composure","Partner coordination","Review consistency","Did I keep updates short, clear and easy to acknowledge?","Did I record one learning point from my VOD?"])assert.ok(component.includes(value),value);
 assert.match(component,/tx\(AXES\[active\]\[0\],language\)/);
 assert.match(component,/tx\(AXIS_CUES\[active\],language\)/);
 assert.doesNotMatch(component,/[ऀ-ॿ]/);
});
test("P1 Role DNA layout prevents clipping and keeps mobile controls usable",()=>{
 for(const value of ["min-width:0","height:auto","overflow-wrap:anywhere","@media(max-width:760px)","@media(max-width:390px)","min-height:38px"])assert.ok(styles.includes(value),value);
});
