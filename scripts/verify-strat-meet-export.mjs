import test from "node:test";
import assert from "node:assert/strict";
import { buildStratMeetExportManifest, detectStratMeetExportRegions } from "../src/lib/strat-meet/export.ts";

const marker=(id,x,y,layer="Objects",groupId)=>({id,kind:"marker",x,y,label:id,layer,groupId});

test("export manifest includes only layers with actual supplied visible objects",()=>{
  const visible=[marker("vending-a",.12,.14,"Vending Machines"),marker("loot-a",.72,.78,"Loot Boxes")];
  const manifest=buildStratMeetExportManifest(visible);
  assert.deepEqual(manifest.map(layer=>[layer.id,layer.count]),[["Vending Machines",1],["Loot Boxes",1]]);
  assert.equal(manifest.some(layer=>layer.id==="Launch Pads"),false,"unimplemented empty layers must not appear");
});

test("nearby objects are grouped only when their padded geometry overlaps",()=>{
  const regions=detectStratMeetExportRegions([marker("observatory-a",.2,.2),marker("observatory-b",.25,.22),marker("pochinok",.78,.72)]);
  assert.equal(regions.length,2);
  assert.equal(regions[0].objectIds.length,2);
  assert.equal(regions[1].objectIds.length,1);
});

test("objects in different locations are never absorbed by a distant region",()=>{
  const regions=detectStratMeetExportRegions([marker("observatory",.12,.18),marker("cape-town",.82,.81)]);
  assert.equal(regions.length,2);
  assert.notDeepEqual(regions[0].objectIds,regions[1].objectIds);
});

test("explicit groups stay together even when objects are geographically separated",()=>{
  const regions=detectStratMeetExportRegions([marker("route-start",.1,.1,"Routes","rotation-1"),marker("route-end",.8,.8,"Routes","rotation-1")]);
  assert.equal(regions.length,1);
  assert.equal(regions[0].objectIds.length,2);
});

test("long cross-map routes do not merge otherwise independent detail regions",()=>{
  const regions=detectStratMeetExportRegions([
    marker("north",.15,.16),
    marker("south",.82,.8),
    {id:"long-route",kind:"route",x:.15,y:.16,points:[{x:.15,y:.16},{x:.82,y:.8}],width:4,layer:"Routes"}
  ]);
  assert.equal(regions.length,2);
  assert.equal(regions.some(region=>region.objectIds.includes("long-route")),false);
});

test("region output order is stable by map-space position",()=>{
  const first=detectStratMeetExportRegions([marker("south",.8,.8),marker("north",.1,.1)]);
  const second=detectStratMeetExportRegions([marker("north",.1,.1),marker("south",.8,.8)]);
  assert.deepEqual(first.map(region=>region.objectIds),second.map(region=>region.objectIds));
});
