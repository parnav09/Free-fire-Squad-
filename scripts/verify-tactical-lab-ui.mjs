import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/components/TacticalLab.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/components/TacticalLab.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("Tactical Lab exposes the eight dedicated workspaces in the required order", () => {
  const labels = ["P1 · Primary Rusher", "P2 · Secondary Rusher", "P3 · Nader + 3rd Rusher", "P4 · Sniper", "IGL · Shot-Caller", "Secondary IGL", "Analysis", "Coach"];
  let last = -1;
  for (const label of labels) {
    const at = component.indexOf('label:"' + label + '"');
    assert.ok(at > last, "Missing or out-of-order workspace: " + label);
    last = at;
  }
});

test("P1 tab contains interactive radar, phase graph, board, comms and checklists", () => {
  for (const value of ["P1 Attribute Radar", "Phase Tempo & Exposure", "Board A · Compound awareness", "Board B · Zone regroup", "P1 Comms Switchboard", "Daily drills", "Post-match VOD audit"]) {
    assert.ok(component.includes(value), "Missing P1 module: " + value);
  }
  assert.match(component, /useState\(\[false/);
  assert.match(component, /aria-pressed/);
  assert.match(component, /onClick=\{\(\)=>setPhase\(p\.id\)\}/);
});

test("phase selector and communication pills update visible content", () => {
  for (const id of ["early", "mid", "endgame", "p2", "p3", "p4", "igl"]) assert.ok(component.includes('id:"' + id + '"') || component.includes('"' + id + '"'));
  assert.match(component, /const comms=COMMS\[recipient\]/);
  assert.match(component, /setRecipient\(id\)/);
  assert.match(component, /setScenario\("zone"\)/);
});

test("workspace transitions remain dependency-free and respect reduced motion", () => {
  assert.match(component, /tl-workspace-enter/);
  assert.doesNotMatch(component, /framer-motion|AnimatePresence|motion\.div/);
  assert.match(styles, /@keyframes tl-enter/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
  assert.equal(pkg.dependencies["framer-motion"], undefined);
});

test("desktop and mobile layouts use app design tokens and accessible hitboxes", () => {
  assert.match(styles, /@media\(max-width:1120px\)/);
  assert.match(styles, /@media\(max-width:760px\)/);
  assert.match(styles, /@media\(max-width:390px\)/);
  assert.match(styles, /min-height:44px/);
  assert.match(styles, /var\(--color-surface/);
  assert.match(styles, /var\(--color-border/);
  assert.match(styles, /var\(--focus-outline/);
  assert.match(styles, /scroll-snap-type:x proximity/);
});

test("Tactical Lab remains inside the existing app workspace", () => {
  assert.match(app, /import TacticalLab from "\.\/components\/TacticalLab"/);
  assert.match(app, /section === "Tactical Lab" && <TacticalLab/);
  assert.match(app, /"StratForge"/);
  assert.match(app, /"Evolution"/);
});

test("P1 content does not write Supabase records or claim unverified patch loadouts", () => {
  assert.doesNotMatch(component, /\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);
  assert.match(component, /Patch verification pending/);
  assert.match(component, /Recommendations stay unpublished until the OB version/);
});
