import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Strat Meet renders as an inert shell with no active component effects", async () => {
  const ui = await read("src/components/StratMeet.tsx");
  const live = await read("src/components/StratMeetLiveControls.tsx");
  const css = await read("src/components/StratMeet.css");
  const asset = await read("src/components/StratMeetMapAssetCard.tsx");
  for (const [name, source] of [["workspace", ui], ["live controls", live]]) {
    assert.match(source, /useEffect as useReactEffect/);
    assert.match(source, /useReactEffect\(\(\) => undefined, deps\)/);
    assert.match(source, /inert aria-readonly="true"/, name + " must be inert");
  }
  assert.match(ui, /strat-meet-read-only-shell/);
  assert.match(live, /strat-meet-read-only-shell/);
  assert.match(css, /\.strat-meet-read-only-shell\s*\{\s*pointer-events:none\s*!important/);
  assert.doesNotMatch(asset, /setTimeout|STRAT_MEET_MAP_ASSET_RETRIES|retryTimer/);
  assert.match(asset, /const onError = \(\) => setState\("failed"\)/);
});

test("Strat Meet scheduled cleanup workflow is removed", async () => {
  await assert.rejects(access(new URL("../.github/workflows/strat-meet-storage-cleanup.yml", import.meta.url)));
});
