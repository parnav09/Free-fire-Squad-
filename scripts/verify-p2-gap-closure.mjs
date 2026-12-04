import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lab = readFileSync(new URL("../src/components/TacticalLab.tsx", import.meta.url), "utf8");
const p2 = readFileSync(new URL("../src/components/P2SecondaryRusher.tsx", import.meta.url), "utf8");
const models = readFileSync(new URL("../src/components/P2TeamCoordinationModels.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/components/P2TeamCoordinationModels.css", import.meta.url), "utf8");

test("P2 mounts only in the existing P2 workspace", () => {
  assert.match(lab, /import P2SecondaryRusher from "\.\/P2SecondaryRusher"/);
  assert.match(lab, /workspace==="p2"[\s\S]*?<P2SecondaryRusher language=\{language\}\/>/);
  assert.equal((lab.match(/<P2SecondaryRusher/g) || []).length, 1);
  assert.match(lab, /aria-label=\{tx\("P1 Primary Rusher",language\)\}/);
  assert.match(lab, /workspace!=="p1"/);
});

test("P2 models provide English and Roman-script Hinglish", () => {
  assert.match(models, /en:/);
  assert.match(models, /hinglish:/);
  for (const phrase of ["Team communication models", "Team ka shared plan confirm karo", "Official tournament", "Custom scrim"]) {
    assert.ok(models.includes(phrase), phrase);
  }
  assert.doesNotMatch(models, /[ऀ-ॿ]/);
  assert.doesNotMatch(p2, /[ऀ-ॿ]/);
});

test("P2 models are interactive and persist only their local patch reference", () => {
  for (const token of ["setPhase(id)", "setStep(i)", "setRecipient(i)", "setVersion", "setDate", "localStorage.setItem"]) assert.ok(models.includes(token), token);
});

test("P2 layout protects longer Hinglish labels and narrow screens", () => {
  assert.match(css, /min-width:0/);
  assert.match(css, /height:auto/);
  assert.match(css, /overflow-wrap/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /focus-visible/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("P2 models do not add weapon, combat-build or loadout recommendations", () => {
  assert.doesNotMatch(models, /weapon loadout|gun build|best character combo|combat build recommendation/i);
});
