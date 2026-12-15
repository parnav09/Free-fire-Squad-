import assert from "node:assert/strict";
import test from "node:test";
import { STRAT_MEET_MAPS } from "../src/data/stratMeetMaps.ts";
import { getStratMeetMapAssetKey, getStratMeetMapMaxZoom, getStratMeetMapSourceLabel, validateStratMeetMapRegistry } from "../src/lib/strat-meet/map-assets.ts";

test("all seven canonical maps have unique identities and valid source metadata",()=>{
  assert.equal(STRAT_MEET_MAPS.length,7);
  assert.deepEqual(validateStratMeetMapRegistry(STRAT_MEET_MAPS),[]);
  assert.equal(new Set(STRAT_MEET_MAPS.map(map=>map.id)).size,7);
});
test("map gallery and board can share a stable identity key",()=>{
  const map=STRAT_MEET_MAPS[0];
  assert.equal(getStratMeetMapAssetKey(map),map.id+":"+map.src);
});
test("source labels report actual source dimensions and format",()=>{
  const solara=STRAT_MEET_MAPS.find(map=>map.id==="solara");
  const bermuda=STRAT_MEET_MAPS.find(map=>map.id==="bermuda");
  assert.equal(getStratMeetMapSourceLabel(solara),"4096 × 4096 · JPEG");
  assert.equal(getStratMeetMapSourceLabel(bermuda),"938 × 938 · PNG");
});
test("zoom ceiling follows source pixel density and never invents resolution",()=>{
  const solara=STRAT_MEET_MAPS.find(map=>map.id==="solara");
  const bermuda=STRAT_MEET_MAPS.find(map=>map.id==="bermuda");
  assert.equal(getStratMeetMapMaxZoom(solara,760),4);
  assert.equal(getStratMeetMapMaxZoom(bermuda,760),938/760);
  assert.equal(getStratMeetMapMaxZoom(bermuda,0),938/760);
});
test("registry validator catches duplicate ids and invalid asset metadata",()=>{
  const invalid=[{...STRAT_MEET_MAPS[0],sha256:"bad"},{...STRAT_MEET_MAPS[0],src:"javascript:alert(1)",width:0}];
  const issues=validateStratMeetMapRegistry(invalid);
  assert.ok(issues.includes("invalid-sha256:bermuda"));
  assert.ok(issues.includes("duplicate-or-empty-id:bermuda"));
  assert.ok(issues.includes("unsafe-source:bermuda"));
  assert.ok(issues.includes("invalid-dimensions:bermuda"));
});

test("map gallery uses a bounded retrying asset card and preserves canonical map identity",async()=>{
  const fs=await import("node:fs/promises");
  const ui=await fs.readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const card=await fs.readFile(new URL("../src/components/StratMeetMapAssetCard.tsx",import.meta.url),"utf8");
  assert.match(ui,/STRAT_MEET_MAPS\.map\(\(item\)/);
  assert.match(ui,/<StratMeetMapAssetCard map=\{item\} \/>/);
  assert.match(ui,/data-asset-key=\{getStratMeetMapAssetKey\(map\)\}/);
  assert.match(card,/STRAT_MEET_MAP_ASSET_RETRIES/);
  assert.match(card,/activeAssetKey\.current!==failedKey/);
  assert.match(card,/data-asset-state=\{state\}/);
  assert.match(card,/decoding="async"/);
});
test("canvas zoom ceiling is derived from original map dimensions, not a universal upscale",async()=>{
  const fs=await import("node:fs/promises");
  const ui=await fs.readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  assert.match(ui,/getStratMeetMapMaxZoom\(map, stageRef\.current\?\.clientWidth \?\? 760\)/);
  assert.doesNotMatch(ui,/Workstation zoom ceiling: 400% \(4×\), including lower-resolution maps/);
});
test("live tactical board mutations remain connected to the existing live workspace bridge",async()=>{
  const fs=await import("node:fs/promises");
  const ui=await fs.readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const live=await fs.readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
  assert.match(ui,/const commitAnnotations = \(updater: \(current: Annotation\[\]\) => Annotation\[\]\)/);
  assert.match(ui,/onAnnotationsChange=\{\(items\) => setAnnotations\(items as Annotation\[\]\)\}/);
  assert.match(live,/onAnnotationsChange/);
  assert.match(live,/appendStratMeetOperationsBatch/);
  assert.match(live,/commitStratMeetBoard/);
});
test("Phase 3 retains existing normalized camera and gesture arbitration paths",async()=>{
  const fs=await import("node:fs/promises");
  const ui=await fs.readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const gestures=await fs.readFile(new URL("../src/lib/strat-meet/camera-gestures.ts",import.meta.url),"utf8");
  const focus=await fs.readFile(new URL("../src/lib/strat-meet/focus-marker.ts",import.meta.url),"utf8");
  assert.match(ui,/onLostPointerCapture=/);
  assert.match(ui,/createStratMeetPinchBaseline/);
  assert.match(ui,/handleStratMeetCameraChange/);
  assert.match(gestures,/classifyStratMeetPointerInput/);
  assert.match(gestures,/createStratMeetFrameCoalescer/);
  assert.match(focus,/STRAT_MEET_FOCUS_LONG_PRESS_MS/);
});
test("map asset and responsive styles expose non-shifting loading and failure states",async()=>{
  const fs=await import("node:fs/promises");
  const css=await fs.readFile(new URL("../src/components/StratMeet.css",import.meta.url),"utf8");
  assert.match(css,/\.strat-map-asset-card/);
  assert.match(css,/\.strat-map-asset-fallback/);
  assert.match(css,/@media \(hover:none\)/);
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
});
