import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFile(path.join(root, relative), "utf8");
const manifestSource = await read("src/data/stratMeetMaps.ts");
const STRAT_MEET_MAPS = [...manifestSource.matchAll(/\{\s*id: "([^"]+)",\s*name: "([^"]+)",\s*src: "([^"]+)",\s*width: (\d+),\s*height: (\d+),\s*format: "(JPEG|PNG)",\s*bytes: (\d+),\s*sha256: "([a-f0-9]{64})",\s*assetType: "original",\s*\}/g)].map((match) => ({ id: match[1], name: match[2], src: match[3], width: Number(match[4]), height: Number(match[5]), format: match[6], bytes: Number(match[7]), sha256: match[8], assetType: "original" }));

test("the manifest contains exactly seven distinct original maps", () => {
  assert.equal(STRAT_MEET_MAPS.length, 7);
  assert.equal(new Set(STRAT_MEET_MAPS.map((map) => map.id)).size, 7);
  assert.deepEqual(
    STRAT_MEET_MAPS.map((map) => map.name).sort(),
    ["Alpine", "Bermuda", "Bermuda Remastered", "Kalahari", "Nexterra", "Purgatory", "Solara"].sort(),
  );
  assert.ok(STRAT_MEET_MAPS.every((map) => map.assetType === "original"));
  const dimensions = Object.fromEntries(STRAT_MEET_MAPS.map((map) => [map.name, `${map.width}x${map.height}`]));
  assert.deepEqual(dimensions, {
    Alpine: "1024x1024",
    Bermuda: "938x938",
    "Bermuda Remastered": "1024x1024",
    Kalahari: "1024x1024",
    Nexterra: "1024x1024",
    Purgatory: "1000x1000",
    Solara: "4096x4096",
  });
});

test("every bundled image matches its original bytes, encoding, and dimensions manifest", async () => {
  for (const map of STRAT_MEET_MAPS) {
    const relative = `public${map.src}`;
    const bytes = await readFile(path.join(root, relative));
    const metadata = await stat(path.join(root, relative));
    assert.equal(metadata.size, map.bytes, `${map.name}: byte length changed`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), map.sha256, `${map.name}: source bytes changed`);
    if (map.format === "JPEG") {
      assert.equal(bytes[0], 0xff, `${map.name}: missing JPEG SOI`);
      assert.equal(bytes[1], 0xd8, `${map.name}: missing JPEG SOI`);
    } else {
      assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${map.name}: invalid PNG signature`);
    }
  }
});

test("gallery preserves the full image frame and Drone View remains Upcoming", async () => {
  const component = await read("src/components/StratMeet.tsx");
  const css = await read("src/components/StratMeet.css");
  assert.match(component, /Drone View/);
  assert.match(component, /UPCOMING/);
  assert.match(component, /strat-mode-upcoming/);
  assert.match(css, /object-fit:\s*contain/);
  assert.match(css, /overflow:\s*hidden/);
  assert.match(component, /STRAT_MEET_MAPS\.map/);
  const assetCard = await read("src/components/StratMeetMapAssetCard.tsx");
  assert.match(component, /<StratMeetMapAssetCard map=\{item\} \/>/, "Map artwork must continue to use the bundled original-map manifest through the resilient asset card.");
  assert.match(assetCard, /src=\{map\.src\}/);
  assert.doesNotMatch(component, /storage\.from\(["'](?:maps?|map-assets|strat-meet-map-assets)["']\)/i, "Original map artwork must not be fetched from remote Storage.");
  assert.match(component, /storage\.from\("strat-meet-assets"\)/, "Private tactical board images may use the dedicated meeting-asset bucket.");
  assert.match(component, /strat_meet_drafts/, "Cloud drafts must use the dedicated Strat Meet database table.");
});

test("workstation supports local drafts, bounded pan/zoom, selection, pins, player assignment, text and full-frame PNG export", async () => {
  const component = await read("src/components/StratMeet.tsx");
  const css = await read("src/components/StratMeet.css");
  for (const pattern of [
    /localStorage\.getItem/,
    /localStorage\.setItem/,
    /draftKey\(teamId, userId, map\.id\)/,
    /setZoom/,
    /getStratMeetMapMaxZoom\(map, stageRef\.current\?\.clientWidth \?\? 760\)/,
    /maxZoom/,
    /setOffset/,
    /setPointerCapture/,
    /kind: "pin"/,
    /kind: "player"/,
    /kind: "text"/,
    /naturalWidth/,
    /naturalHeight/,
    /snapshotBaseMap\.width\s*=\s*source\.naturalWidth/,
    /snapshotBaseMap\.height\s*=\s*source\.naturalHeight/,
    /snapshotMapContext\.drawImage\(source,0,0\)/,
    /outputCanvas\.toBlob\(resolve,"image\/png"\)/,
    /strat-mobile-tools/,
  ]) assert.match(component, pattern);
  assert.match(css, /\.strat-map-viewport[^}]*overflow:\s*hidden/s);
  assert.match(css, /\.strat-mobile-tools/);
});

test("Strat Meet is registered in the existing application navigation", async () => {
  const app = await read("src/App.tsx");
  assert.match(app, /"Strat Meet"/);
  assert.match(app, /<StratMeet\s+teamId=/);
  assert.match(app, /section !== "Strat Meet"/);
  assert.ok(app.includes('const mainNav: Section[] = ["Players", "Tournament", "StratForge", "Tactical Lab"];'), "The four primary destinations must remain in the mobile navigation.");
  assert.match(app, /mobile-nav-more[\s\S]*aria-label="More sections"/, "More must occupy the fifth mobile navigation slot.");
  assert.doesNotMatch(app, /desktopMore|MORE TOOLS|desktop-more-tools/, "Desktop must not render a redundant More Tools control.");
  assert.ok(app.includes('(["Strat Meet","My Evolution","Weekly Review","Player Trends"] as Section[])'), "Remaining workspaces must be directly visible in desktop sidebar.");
  const styles = await read("src/styles.css");
  assert.match(styles, /\.mobile-more-sheet/, "Mobile More bottom-sheet styling must remain.");
});

// Regression guard: cloud draft database sync is separate from Supabase Storage map assets.


test("entry screen shows a server-verified active team meeting and joins its existing map without creating a new session", async () => {
  const component = await read("src/components/StratMeet.tsx");
  const realtime = await read("src/lib/strat-meet/realtime.ts");
  const css = await read("src/components/StratMeet.css");
  assert.ok(component.includes("loadActiveStratMeet(client, teamId)"));
  assert.match(component, /screen !== "entry"/);
  assert.match(component, /setInterval\(\(\) => void refreshActiveMeeting\(\), 5000\)/);
  assert.match(component, /entryActiveMeeting && entryMeetingMap/);
  assert.match(component, /className="strat-active-meeting-card"/);
  assert.match(component, /JOIN LIVE MEETING/);
  assert.match(component, /openMap\(entryMeetingMap\)/);
  assert.match(component, /Never create a second meeting|never create a second meeting/);
  assert.match(realtime, /\.eq\("team_id", teamId\)/);
  assert.match(realtime, /\.eq\("status", "active"\)/);
  assert.match(css, /\.strat-active-meeting-card/);
  assert.match(css, /\.strat-active-meeting-status i/);
  assert.match(css, /\.strat-mode-full:hover\{[^}]*translateY\(-8px\) scale\(1\.014\)/);
  assert.match(css, /@media\(hover:hover\) and \(pointer:fine\)/);
  assert.match(css, /@media\(max-width:700px\)/);
  assert.match(css, /\.strat-active-meeting-card:focus-visible/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
});


test("live workspace channel is not torn down when Presenter or controller UI state changes", async () => {
  const controls = await read("src/components/StratMeetLiveControls.tsx");
  const channelEffectStart = controls.indexOf("const preserveRecoveryCopy=");
  const channelEffectEnd = controls.indexOf("  useEffect(()=>{\n    if(!session||session.map_id!==mapId||connection!==\"online\"", channelEffectStart);
  assert.ok(channelEffectStart >= 0 && channelEffectEnd > channelEffectStart, "The live workspace lifecycle effect must remain identifiable.");
  const lifecycleEffect = controls.slice(channelEffectStart, channelEffectEnd);
  assert.doesNotMatch(lifecycleEffect.slice(lifecycleEffect.lastIndexOf("  },[")), /session\?\.current_presenter_id/, "Presenter handover must not restart workspace hydration or recreate the Realtime channel.");
  assert.doesNotMatch(lifecycleEffect.slice(lifecycleEffect.lastIndexOf("  },[")), /\bisController\b/, "Controller UI state changes must not tear down the shared workspace channel.");
  assert.match(controls, /const isControllerRef=useRef\(isController\);isControllerRef\.current=isController;/, "Realtime callbacks must read the latest controller state without effect teardown.");
  assert.match(lifecycleEffect, /if\(disposed\|\|!isControllerRef\.current\)return;/, "Controller-only roster refresh must use the latest role state and stop after teardown.");
});

test("workspace retry clears a server-ended meeting and Tool Access distinguishes extra grants from permanent controller rights", async () => {
  const controls = await read("src/components/StratMeetLiveControls.tsx");
  assert.match(controls, /loadActiveStratMeet\(supabase,teamId\)\.then\(latest=>\{setSession\(latest\);\}\)/, "Retry must clear a stale local session when the server confirms that no active meeting remains.");
  assert.match(controls, /toolAccessGrants\.length\?toolAccessGrants\.length\+\" granted\":\"No additional grants\"/, "Zero extra grants must not be presented as zero Owner/IGL access.");
  assert.match(controls, /Owner and assigned IGL always retain edit access/, "Permanent Owner/IGL authority must remain explicit in the access UI.");
});
