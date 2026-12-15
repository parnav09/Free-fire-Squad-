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
