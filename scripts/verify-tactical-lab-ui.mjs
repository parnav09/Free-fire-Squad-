import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/components/TacticalLab.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/components/TacticalLab.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("Tactical Lab exposes all seven exact workspaces", () => {
  for (const label of ["P1 · Primary Rusher", "P2 · Secondary Rusher", "P3 · Nader + 3rd Rusher", "P4 · Sniper", "IGL · Shot-Caller", "Analysis", "Coach"]) {
    assert.ok(component.includes(label), `Missing workspace selector: ${label}`);
  }
  assert.equal((component.match(/id: "p[1-4]"/g) ?? []).length >= 4, true);
});

test("language and structural controls are wired to React state", () => {
  for (const value of ["EN", "HINGLISH", "Early Game", "Mid Rotation", "Endgame", "Step 1", "Step 2", "Step 3", "Step 4", "To P1", "To P2", "To P3", "To P4", "Loadout", "DO's / DON'Ts", "Drill Checklist"]) {
    assert.ok(component.includes(value), `Missing interactive shell control: ${value}`);
  }
  assert.match(component, /useState<TacticalLabLanguage>/);
  assert.match(component, /onLanguageChange\?\./);
  assert.match(component, /onWorkspaceChange\?\./);
});

test("workspace transitions use dependency-free CSS and respect reduced-motion preferences", () => {
  assert.match(component, /tl-workspace-enter/);
  assert.doesNotMatch(component, /framer-motion|AnimatePresence|motion\.div/);
  assert.match(styles, /@keyframes tl-workspace-enter/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
  assert.equal(pkg.dependencies["framer-motion"], undefined);
});

test("the UI shell is responsive and uses existing design tokens", () => {
  assert.match(styles, /@media \(max-width: 1100px\)/);
  assert.match(styles, /@media \(max-width: 760px\)/);
  assert.match(styles, /@media \(max-width: 380px\)/);
  assert.match(styles, /min-height: 44px/);
  assert.match(styles, /var\(--color-surface/);
  assert.match(styles, /var\(--color-border/);
  assert.match(styles, /var\(--focus-outline/);
});

test("Tactical Lab is integrated into the existing app navigation without replacing legacy sections", () => {
  assert.match(app, /import TacticalLab from "\.\/components\/TacticalLab"/);
  assert.match(app, /"Tactical Lab"/);
  assert.match(app, /section === "Tactical Lab" && <TacticalLab/);
  assert.match(app, /"StratForge"/);
  assert.match(app, /"Evolution"/);
});

test("the shell contains no Supabase writes or placeholder gameplay records", () => {
  assert.doesNotMatch(component, /\.from\(["'][^"']+["']\)\.(insert|upsert|update|delete)/);
  assert.doesNotMatch(component, /killCount|damageTotal|winRate|sampleScore/i);
});
