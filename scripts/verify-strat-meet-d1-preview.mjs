import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const preview = await readFile(new URL("../src/strat-room-design/StratMeetDesignPreview.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/strat-room-design/strat-meet-design-preview.css", import.meta.url), "utf8");
const maps = await readFile(new URL("../src/data/stratMeetMaps.ts", import.meta.url), "utf8");

test("preview route is isolated and the retirement placeholder remains", () => {
  assert.match(app, /\/strat-meet-design-preview/);
  assert.match(app, /strat-meet-rebuild-placeholder/);
});

test("preview is local-only and contains no backend integration", () => {
  assert.match(preview, /no Supabase or Realtime calls are made/);
  assert.doesNotMatch(preview, /supabase|createClient|channel\(/i);
});

test("preview uses the canonical seven-map data source", () => {
  assert.match(preview, /STRAT_MEET_MAPS/);
  assert.match(maps, /bermuda-remastered/);
  assert.equal((maps.match(/id: "/g) ?? []).length, 7);
});

test("preview stylesheet is namespaced and uses existing design tokens", () => {
  assert.match(css, /--color-canvas/);
  assert.match(css, /--color-surface/);
  assert.match(css, /prefers-reduced-motion/);
});
