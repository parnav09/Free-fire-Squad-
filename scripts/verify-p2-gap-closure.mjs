import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const lab=readFileSync(new URL("../src/components/TacticalLab.tsx",import.meta.url),"utf8");
const p2=readFileSync(new URL("../src/components/P2SecondaryRusher.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/components/P2SecondaryRusher.css",import.meta.url),"utf8");

test("P2 mounts only in the existing P2 tab and P1 remains wired",()=>{
 assert.match(lab,/workspace==="p2"[\s\S]*?<P2SecondaryRusher language=\{language\} teamId=\{teamId\}\/>/);
 assert.equal((lab.match(/<P2SecondaryRusher/g)||[]).length,1);
 assert.match(lab,/aria-label=\{tx\("P1 Primary Rusher",language\)\}/);
});
test("duplicate team modules and internal compliance panels are absent from P2",()=>{
 for(const removed of ["P2TeamCoordinationModels","P2CoordinationInsights","Four-player information loop","TEAM STATUS MATRIX","COMMUNICATION TIMELINE","PATCH REFERENCE INTEGRITY","RESEARCH NOTES"]) assert.ok(!p2.includes(removed),removed);
});
test("P2 has responsive layout and theme-token checkbox styling",()=>{
 for(const token of ["min-width:0","overflow-wrap:anywhere","@media(max-width:680px)","@media(max-width:390px)","prefers-reduced-motion:reduce","var(--color-accent)","var(--color-surface-raised)"]) assert.ok(css.includes(token),token);
});