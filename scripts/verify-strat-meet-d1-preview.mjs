import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const preview = await readFile(new URL("../src/strat-room-design/StratMeetDesignPreview.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/strat-room-design/strat-meet-design-preview.css", import.meta.url), "utf8");
const maps = await readFile(new URL("../src/data/stratMeetMaps.ts", import.meta.url), "utf8");
const tokens = await readFile(new URL("../src/styles/tokens.css", import.meta.url), "utf8");

test("preview route is isolated and the retirement placeholder remains", () => {
  assert.match(app, /\/strat-meet-design-preview/);
  assert.match(app, /strat-meet-rebuild-placeholder/);
});

test("preview is local-only and contains no backend integration", () => {
  assert.match(preview, /No Supabase, Realtime, persistence, authentication, or cross-device collaboration is connected/);
  assert.doesNotMatch(preview, /createClient|supabase\.from|supabase\.channel|new WebSocket/i);
});

test("all nine requested screens are declared and reachable in the state switcher", () => {
  for (const screen of ["gallery", "lobby", "room", "tools", "people", "spectator", "feedback", "network", "meeting"]) {
    assert.match(preview, new RegExp('id: "' + screen + '"'));
    assert.match(preview, new RegExp('screen === "' + screen + '"'));
  }
  assert.match(preview, /Hidden QA switcher/);
});

test("all nine phase 4a tools are available", () => {
  for (const tool of ["select", "pen", "line", "arrow", "route", "zone", "marker", "text", "eraser"]) {
    assert.match(preview, new RegExp('id: "' + tool + '"'));
  }
});

test("loading, hydrating, reconnecting, offline, error, latency, ended, kicked and empty states are selectable", () => {
  for (const state of ["loading", "hydrating", "reconnecting", "offline", "error", "online", "ended", "kicked", "empty"]) {
    assert.match(preview, new RegExp('"' + state + '"'));
  }
  assert.match(preview, /Watching Oscar/);
  assert.match(preview, /Stop/);
  assert.match(preview, /Follow/);
  assert.match(preview, /Selected mark moved to the new map position/);
  for (const option of ["Resize", "Rotate", "Duplicate", "Delete", "Line style", "Arrow head", "Route pattern", "Fill opacity", "Eraser mode", "Text size"]) {
    assert.ok(preview.includes(option), "missing tool option " + option);
  }
  for (const marker of ["Drop", "Rally", "Rotate", "Rush", "Hold / Camp", "Enemy Seen", "Danger", "Observation Point", "Loot", "Vehicle", "Heal / Revive", "Airdrop", "Watch"]) {
    assert.ok(preview.includes(marker), "missing tactical marker " + marker);
  }
});

test("canonical seven-map source and real token names are used", () => {
  assert.match(preview, /STRAT_MEET_MAPS/);
  assert.match(maps, /bermuda-remastered/);
  assert.equal((maps.match(/id: "/g) ?? []).length, 7);
  for (const token of ["--color-canvas", "--color-surface", "--brand-cyan-300", "--ease-standard", "--color-danger"]) {
    assert.ok(tokens.includes(token), "missing token " + token);
  }
  assert.match(css, /prefers-reduced-motion/);
});

test("preview has no production, Supabase or database file changes implied by its route", () => {
  assert.match(preview, /local-only prototype/i);
  assert.doesNotMatch(preview, /fetch\(|WebSocket|localStorage|indexedDB/i);
});


test("map gestures separate one-finger drawing from two-finger pan and pinch zoom", () => {
  assert.match(preview, /function pointerDown/);
  assert.match(preview, /function pointerMove/);
  assert.match(preview, /function pointerUp/);
  assert.match(preview, /pointers\.current\.size >= 2/);
  assert.match(preview, /kind:"camera"/);
  assert.match(preview, /kind:"draw"/);
  assert.doesNotMatch(preview, /setDraftPoints|setCamera\(/);
  assert.match(preview, /function zoomBy/);
  assert.match(preview, /function resetCamera/);
  assert.match(preview, /aria-label="Zoom in"/);
  assert.match(preview, /aria-label="Zoom out"/);
  assert.match(preview, />Reset<\/button>/);
  assert.match(css, /touch-action:none/);
  assert.match(css, /\.sm-map-world/);
});

test("pointer movement uses mutable gesture state and requestAnimationFrame without React state updates", () => {
  const move = preview.match(/function pointerMove\\(event: PointerEvent<HTMLDivElement>\\) \\{([\\s\\S]*?)\\n  \\}/)?.[1] ?? "";
  assert.ok(move.length > 0, "pointerMove implementation must exist");
  assert.match(move, /pointers\\.current/);
  assert.match(move, /gesture\\.current/);
  assert.doesNotMatch(move, /set[A-Z]\\w*\\s*\\(/, "pointerMove must not call React state setters");
  assert.match(preview, /function schedulePaint\\(\\)/);
  assert.match(preview, /requestAnimationFrame\\(/);
  assert.match(preview, /draftLineRef/);
  assert.match(preview, /worldRef/);
});

test("interactive controls declare a 44px minimum target and 8px layout gaps", () => {
  assert.match(css, /\\.strat-preview button\\s*\\{[^}]*min-width:\\s*44px[^}]*min-height:\\s*44px/s);
  assert.match(css, /\\.sm-map-zoom button\\s*\\{[^}]*min-width:\\s*44px[^}]*min-height:\\s*44px/s);
  assert.match(css, /sm-map-zoom\\{[^}]*gap:\\s*8px/);
  assert.match(css, /sm-toolbar[^}]*gap:\\s*8px/);
});
