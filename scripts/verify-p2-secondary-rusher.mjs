import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p2 = readFileSync(new URL("../src/components/P2SecondaryRusher.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/components/P2SecondaryRusher.css", import.meta.url), "utf8");
const lab = readFileSync(new URL("../src/components/TacticalLab.tsx", import.meta.url), "utf8");

test("P2 has a dedicated component mounted only in its existing tab", () => {
  assert.match(lab, /import P2SecondaryRusher from "\.\/P2SecondaryRusher"/);
  assert.match(lab, /workspace==="p2"[\s\S]*?<P2SecondaryRusher language=\{language\}\/>/);
  assert.match(p2, /export default function P2SecondaryRusher/);
});
test("P2 English and Roman Hinglish datasets cover role, phases, comms and practice", () => {
  assert.match(p2, /en:\s*\{/);
  assert.match(p2, /hinglish:\s*\{/);
  for (const phrase of ["P1 ke saath connected raho", "Chaaro ke status mil gaye", "Kya maine guess karne ke bajaye unknown bola?"]) assert.ok(p2.includes(phrase), phrase);
  assert.doesNotMatch(p2, /[ऀ-ॿ]/, "Hinglish must use Roman script only");
});
test("P2 interactions are state-backed", () => {
  for (const token of ["setPhase(key)", "setRecipient(id)", "setStep(i)", "setDrills", "setAudit", "aria-pressed"]) assert.ok(p2.includes(token), token);
});
test("P2 coordination benchmark is explicitly not publisher telemetry", () => {
  assert.match(p2, /COACHING RUBRIC · NOT LIVE PLAYER DATA/);
  assert.match(p2, /Official rulebooks define squad size, match format and scoring; they do not prescribe a universal P2 job title/);
});
test("P2 responsive layout wraps longer Hinglish text and respects reduced motion", () => {
  assert.match(css, /min-width:0/);
  assert.match(css, /overflow-wrap:anywhere/);
  assert.match(css, /@media\(max-width:680px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /min-height:38px/);
});
test("P2 adds no database writes or extra animation dependencies", () => {
  assert.doesNotMatch(p2, /\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);
  assert.doesNotMatch(p2, /framer-motion|AnimatePresence/);
});
