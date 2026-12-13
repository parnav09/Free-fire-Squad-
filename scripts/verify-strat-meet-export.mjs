import test from "node:test";
import assert from "node:assert/strict";
import { buildStratMeetExportManifest, createStratMeetBuiltinExportLayerAdapters, detectStratMeetExportRegions, registerStratMeetExportLayer, getStratMeetExportLayerSnapshots, inspectStratMeetExportLayers, getStratMeetExportViewport, validateStratMeetExportSnapshot, resolveStratMeetExportLabelPositions, validateStratMeetRenderedPage, getStratMeetPdfPageSize, getStratMeetDetailPageLayout, splitStratMeetExportRegion, combineStratMeetExportRegions, canCombineStratMeetExportRegions, createStratMeetExportDetailViews, attachCrossRegionTacticalContext, createStratMeetPngPagesZip, createStratMeetPdfBlob } from "../src/lib/strat-meet/export.ts";

const marker=(id,x,y,layer="Objects",groupId)=>({id,kind:"marker",x,y,label:id,layer,groupId});

test("export manifest includes only layers with actual supplied visible objects",()=>{
  const visible=[marker("vending-a",.12,.14,"Vending Machines"),marker("loot-a",.72,.78,"Loot Boxes"),{...marker("hidden-launchpad",.5,.5,"Launch Pads"),visible:false}];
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

test("editor grouping does not merge geographically distant tactical regions",()=>{
  const regions=detectStratMeetExportRegions([marker("north-a",.1,.1,"Routes","rotation-1"),marker("south-b",.8,.8,"Routes","rotation-1")]);
  assert.equal(regions.length,2);
});

test("named map layers are used as region labels when no explicit region label exists",()=>{
  const regions=detectStratMeetExportRegions([marker("observatory-a",.2,.2,"Observatory"),marker("observatory-b",.22,.21,"Observatory")]);
  assert.equal(regions.length,1);
  assert.equal(regions[0].label,"Observatory");
});

test("nearby map-heading annotations automatically name their tactical region",()=>{
  const regions=detectStratMeetExportRegions([
    {id:"place-heading",kind:"text",x:.2,y:.2,label:"Observatory",variant:"heading"},
    marker("observatory-marker",.24,.22),
    marker("far-marker",.78,.8)
  ]);
  assert.equal(regions.length,2);
  assert.equal(regions[0].label,"Observatory");
  assert.ok(regions[0].objectIds.includes("observatory-marker"));
});

test("registered map regions retain their real location labels instead of generic area names",()=>{
  const regions=detectStratMeetExportRegions([
    {...marker("observatory-a",.2,.2,"Observatory"),regionLabel:"Observatory"},
    {...marker("observatory-b",.22,.21,"Hold"),regionLabel:"Observatory"},
  ]);
  assert.equal(regions.length,1);
  assert.equal(regions[0].label,"Observatory");
});

test("nearby but geometrically distinct tactical areas keep separate detail crops",()=>{
  const regions=detectStratMeetExportRegions([
    marker("observatory",.2,.2,"Observatory"),
    marker("peak",.35,.2,"Peak"),
  ]);
  assert.equal(regions.length,2);
  assert.ok(regions[0].bounds.right<.35);
  assert.ok(regions[1].bounds.left>.2);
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

test("only implemented, visible map layers with a real export renderer are detected",()=>{
  const unregister=registerStratMeetExportLayer({
    id:"vending-machines",label:"Vending Machines",
    getSnapshot:()=>({implemented:true,visible:true,objects:[marker("vm-1",.3,.4,"Vending Machines"),{...marker("vm-hidden",.4,.5,"Vending Machines"),visible:false}],render:()=>{}})
  });
  const hiddenUnregister=registerStratMeetExportLayer({
    id:"loot-boxes",label:"Loot Boxes",
    getSnapshot:()=>({implemented:true,visible:false,objects:[marker("loot-1",.5,.5,"Loot Boxes")],render:()=>{}})
  });
  const pendingUnregister=registerStratMeetExportLayer({
    id:"launch-pads",label:"Launch Pads",
    getSnapshot:()=>({implemented:false,visible:true,objects:[],render:()=>{}})
  });
  const noRendererUnregister=registerStratMeetExportLayer({
    id:"future-feature",label:"Future Feature",
    getSnapshot:()=>({implemented:true,visible:true,objects:[marker("future-1",.7,.7)],render:undefined})
  });
  try{
    const layers=getStratMeetExportLayerSnapshots();
    assert.deepEqual(layers.map(layer=>layer.id),["vending-machines"]);
    assert.equal(layers[0].objects.length,1);
  }finally{
    unregister();hiddenUnregister();pendingUnregister();noRendererUnregister();
  }
});

test("multi-page PDF writer emits a valid indexed document and reports real page completion",async()=>{
  const original=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async()=>({width:800,height:600,close(){}});
  const progress=[];
  const page=()=>({width:800,height:600,toBlob(callback,type){callback(new Blob([new Uint8Array([255,216,255,217])],{type}));}});
  try{
    const pdf=await createStratMeetPdfBlob([page(),page()],(completed,total)=>progress.push([completed,total]));
    assert.equal(pdf.type,"application/pdf");
    assert.ok(pdf.size>200);
    const header=await pdf.slice(0,8).text();
    assert.ok(header.startsWith("%PDF-1.4"));
    const source=await pdf.text();
    assert.ok(source.includes("/Count 2"));
    assert.match(source,/startxref/);
    assert.match(source,/%%EOF/);
    const bytes=new Uint8Array(await pdf.arrayBuffer());
    const byteText=Array.from(bytes,value=>String.fromCharCode(value)).join("");
    const newline=String.fromCharCode(10);
    const markerIndex=byteText.lastIndexOf("startxref"+newline);
    const xrefOffset=Number(byteText.slice(markerIndex+10).split(newline)[0]);
    assert.equal(byteText.slice(xrefOffset,xrefOffset+4),"xref","startxref must point to the real xref table");
    assert.deepEqual(progress,[[1,2],[2,2]]);
  }finally{
    if(original===undefined)delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap=original;
  }
});

test("export UI keeps one live progress line and responsive platform layouts",async()=>{
  const fs=await import("node:fs/promises");
  const tsx=await fs.readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const css=await fs.readFile(new URL("../src/components/StratMeet.css",import.meta.url),"utf8");
  assert.match(tsx,/aria-valuenow=\{exportProgress\.percent\}/);
  assert.match(tsx,/key=\{exportProgress\.stage\}/);
  assert.match(tsx,/Preview Full Layout/);
  assert.match(tsx,/Current View/);
  assert.match(tsx,/PNG Pages/);
  assert.match(tsx,/Complete Image/);
  assert.match(tsx,/Export visible map state/);
  assert.match(tsx,/Confirm &amp; Export/);
  assert.match(tsx,/Save \/ Share Export/);
  assert.match(tsx,/Cancel Export/);
  assert.match(tsx,/Fit to Screen/);
  assert.match(tsx,/item\.segmentStyles/);
  assert.match(tsx,/direction==="reverse"/);
  assert.match(tsx,/saveOrShareTacticalExport/);
  assert.match(tsx,/Retry Preview/);
  assert.match(css,/@media\(min-width:1441px\)/);
  assert.match(css,/@media\(min-width:701px\) and \(max-width:1100px\)/);
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/@media\(max-width:380px\)/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
});


test("explicitly named nearby tactical regions remain separate even when their geometry overlaps",()=>{
  const regions=detectStratMeetExportRegions([
    {...marker("observatory-plan",.3,.3),regionLabel:"Observatory"},
    {...marker("peak-plan",.31,.3),regionLabel:"Peak"},
  ]);
  assert.equal(regions.length,2);
  assert.deepEqual(regions.map(region=>region.label).sort(),["Observatory","Peak"]);
});

test("visible registered features without a renderer are reported as export blockers",()=>{
  const unregister=registerStratMeetExportLayer({
    id:"unsupported-visible",label:"Unsupported Visible Feature",
    getSnapshot:()=>({implemented:true,visible:true,objects:[marker("unsupported-1",.4,.4)],render:undefined})
  });
  try{
    const result=inspectStratMeetExportLayers();
    assert.equal(result.layers.some(layer=>layer.id==="unsupported-visible"),false);
    assert.ok(result.issues.some(issue=>issue.id==="unsupported-visible"));
  }finally{unregister();}
});

test("current-view crop is normalized to the actual map/viewport intersection",()=>{
  const crop=getStratMeetExportViewport(
    {left:100,top:100,right:1100,bottom:900,width:1000,height:800},
    {left:200,top:150,right:800,bottom:650,width:600,height:500}
  );
  assert.deepEqual(crop,{x:.1,y:.0625,width:.6,height:.625});
});

test("export validation rejects coordinates outside the selected map instead of silently clipping them",()=>{
  const issues=validateStratMeetExportSnapshot([{...marker("outside",1.1,.5)}],[]);
  assert.ok(issues.some(issue=>issue.code==="invalid-map-coordinate"&&issue.objectId==="outside"));
});

test("regional validation rejects a detail crop with missing object references",()=>{
  const issues=validateStratMeetExportSnapshot([marker("known",.4,.4)],[{
    id:"region-1",label:"Test",objectIds:["missing"],bounds:{left:.2,top:.2,right:.6,bottom:.6}
  }]);
  assert.ok(issues.some(issue=>issue.code==="missing-region-object"&&issue.objectId==="missing"));
});


test("manual region split preserves every object in exactly one detail view",()=>{
  const objects=[marker("west-a",.2,.5),marker("west-b",.25,.52),marker("east-a",.72,.5),marker("east-b",.78,.53)];
  const region={id:"region-1",label:"Bermuda tactical area",objectIds:objects.map(item=>item.id),bounds:{left:.1,top:.3,right:.9,bottom:.7}};
  const split=splitStratMeetExportRegion(region,objects);
  assert.equal(split.length,2);
  assert.deepEqual(split.flatMap(item=>item.objectIds).sort(),objects.map(item=>item.id).sort());
});

test("manual region combine preserves the union of object identities and bounds",()=>{
  const regions=[
    {id:"region-1",label:"Observatory",objectIds:["a"],bounds:{left:.1,top:.1,right:.3,bottom:.3}},
    {id:"region-2",label:"Peak",objectIds:["b"],bounds:{left:.32,top:.1,right:.5,bottom:.4}},
  ];
  const combined=combineStratMeetExportRegions(regions);
  assert.deepEqual(combined.objectIds,["a","b"]);
  assert.deepEqual(combined.bounds,{left:.1,top:.1,right:.5,bottom:.4});
});

test("dense adaptive regions can become multiple detail views without losing object identities",()=>{
  const objects=Array.from({length:24},(_,index)=>marker("dense-"+index,.1+(index%12)*.065,.3+Math.floor(index/12)*.12));
  const region={id:"region-1",label:"Dense region",objectIds:objects.map(item=>item.id),bounds:{left:.05,top:.2,right:.9,bottom:.6}};
  const views=createStratMeetExportDetailViews(objects,[region],8);
  assert.ok(views.length>1);
  assert.deepEqual(views.flatMap(item=>item.objectIds).sort(),objects.map(item=>item.id).sort());
});


test("export label layout resolves overlapping tactical labels before composition",()=>{
  const objects=[
    {...marker("label-a",.4,.4),kind:"text",label:"Observatory entry"},
    {...marker("label-b",.405,.405),kind:"text",label:"Hold position"},
  ];
  const layout=resolveStratMeetExportLabelPositions(objects);
  assert.equal(layout.positions.size,2,"Both overlapping labels must receive visible collision-free positions.");
  assert.deepEqual(layout.unresolvedIds,[]);
  const boxes=objects.map(item=>{
    const position=layout.positions.get(item.id);
    assert.ok(position);
    const width=Math.min(.34,Math.max(.035,item.label.length*.0095));
    return {left:position.x,top:position.y,right:position.x+width,bottom:position.y+.042};
  });
  const [first,second]=boxes;
  assert.ok(first.right<=second.left+.003||second.right<=first.left+.003||first.bottom<=second.top+.003||second.bottom<=first.top+.003);
  const issues=validateStratMeetExportSnapshot(objects,[]);
  assert.equal(issues.some(issue=>issue.code==="label-layout-exhausted"),false);
});


test("cross-region context retains the same tactical object identity in intersecting detail views",()=>{
  const route={...marker("cross-route",.5,.5,"Routes"),kind:"route",points:[{x:.15,y:.5},{x:.5,y:.5},{x:.85,y:.5}],width:3};
  const regions=[
    {id:"region-1",label:"West",objectIds:["west"],bounds:{left:.1,top:.3,right:.55,bottom:.7}},
    {id:"region-2",label:"East",objectIds:["east"],bounds:{left:.45,top:.3,right:.9,bottom:.7}},
  ];
  const attached=attachCrossRegionTacticalContext([route],regions);
  assert.ok(attached.every(region=>region.objectIds.includes("cross-route")));
  assert.ok(attached.every(region=>region.bounds.left<=.15&&region.bounds.right>=.85),"Every detail crop must include the complete cross-region route footprint.");
  const issues=validateStratMeetExportSnapshot([route,marker("west",.3,.5),marker("east",.7,.5)],attached);
  assert.equal(issues.some(issue=>issue.code==="region-object-footprint-clipped"),false);
});


test("production export adapters expose the actual base map and visible tactical annotation renderer",()=>{
  const source={complete:true,naturalWidth:1024,naturalHeight:1024};
  const adapters=createStratMeetBuiltinExportLayerAdapters("bermuda",source,[marker("visible-note",.3,.4),{...marker("hidden-note",.5,.5),visible:false}]);
  const inspection=inspectStratMeetExportLayers("bermuda",adapters);
  assert.deepEqual(inspection.layers.map(layer=>layer.id),["base-map","tactical-annotations"]);
  assert.equal(typeof inspection.layers[0].render,"function");
  assert.equal(inspection.layers[1].renderer,"tactical-objects");
  assert.deepEqual(inspection.layers[1].objects.map(item=>item.id),["visible-note"]);
  assert.equal(inspection.issues.length,0);
});

test("registered visible layers with unavailable data or export support are blocked",()=>{
  const unregisterData=registerStratMeetExportLayer({
    id:"missing-data",label:"Missing Data",
    getSnapshot:()=>({implemented:true,visible:true,dataAvailable:false,objects:[],render:()=>{}})
  });
  const unregisterRenderer=registerStratMeetExportLayer({
    id:"missing-contract",label:"Missing Contract",
    getSnapshot:()=>({implemented:true,visible:true,exportSupported:false,objects:[marker("no-contract",.4,.4)],render:()=>{}})
  });
  try{
    const issues=inspectStratMeetExportLayers().issues;
    assert.ok(issues.some(issue=>issue.id==="missing-data"));
    assert.ok(issues.some(issue=>issue.id==="missing-contract"));
  }finally{unregisterData();unregisterRenderer();}
});


test("PNG Pages creates a valid ZIP archive with separately named PNG pages",async()=>{
  const original=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async blob=>({width:4,height:3,close(){}});
  try{
    const makePage=()=>({width:4,height:3,toBlob(callback,type){callback(new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type}));}});
    const archive=await createStratMeetPngPagesZip([makePage(),makePage()]);
    assert.equal(archive.type,"application/zip");
    const bytes=new Uint8Array(await archive.arrayBuffer());
    assert.deepEqual([...bytes.slice(0,4)],[0x50,0x4b,0x03,0x04]);
    const text=new TextDecoder().decode(bytes);
    assert.ok(text.includes("page-01.png"));
    assert.ok(text.includes("page-02.png"));
    assert.deepEqual([...bytes.slice(-22,-18)],[0x50,0x4b,0x05,0x06]);
  }finally{
    if(original===undefined)delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap=original;
  }
});


test("registered map features are scoped to the selected map",()=>{
  const unregister=registerStratMeetExportLayer({
    id:"bermuda-only",label:"Bermuda Feature",
    getSnapshot:()=>({implemented:true,visible:true,mapId:"bermuda",objects:[marker("bermuda-object",.4,.4)],render:()=>{}})
  });
  try{
    assert.equal(inspectStratMeetExportLayers("bermuda").layers.some(layer=>layer.id==="bermuda-only"),true);
    assert.equal(inspectStratMeetExportLayers("purgatory").layers.some(layer=>layer.id==="bermuda-only"),false);
  }finally{unregister();}
});


test("manual combine is blocked when distant regions would make details unreadable",()=>{
  const regions=[
    {id:"north",label:"North",objectIds:["a"],bounds:{left:.05,top:.05,right:.2,bottom:.2}},
    {id:"south",label:"South",objectIds:["b"],bounds:{left:.78,top:.78,right:.94,bottom:.94}},
  ];
  assert.equal(canCombineStratMeetExportRegions(regions),false);
  assert.throws(()=>combineStratMeetExportRegions(regions),/too far apart/);
});


test("PDF pages choose portrait or landscape A4 independently from their content aspect ratio",()=>{
  assert.deepEqual(getStratMeetPdfPageSize(1600,900),{width:842,height:595});
  assert.deepEqual(getStratMeetPdfPageSize(900,1600),{width:595,height:842});
  assert.deepEqual(getStratMeetPdfPageSize(1200,1200),{width:842,height:595});
});

test("final rendered-page validation checks actual header pixels and rejects blank or unreadable pages",()=>{
  const width=180,height=120;
  const pixels=new Uint8ClampedArray(width*height*4);
  for(let y=20;y<38;y++)for(let x=18;x<150;x++){
    const offset=(y*width+x)*4;
    pixels[offset]=240;pixels[offset+1]=245;pixels[offset+2]=250;pixels[offset+3]=255;
  }
  const context={getImageData:()=>({data:pixels})};
  const canvas={width,height,getContext:()=>context};
  assert.deepEqual(validateStratMeetRenderedPage(canvas),[]);
  const blank={width,height,getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(width*height*4)})})};
  assert.ok(validateStratMeetRenderedPage(blank).some(issue=>issue.code==="rendered-header-unreadable"));
});


test("tall regional detail views use portrait pages with a separate global locator",()=>{
  const layout=getStratMeetDetailPageLayout(420,1000,1800,1800);
  assert.equal(layout.orientation,"portrait");
  assert.ok(layout.pageWidth<layout.pageHeight);
  assert.ok(layout.frame.x+layout.frame.width<layout.locator.x);
  assert.ok(layout.frame.height>layout.frame.width);
  const wide=getStratMeetDetailPageLayout(1200,700,1800,1800);
  assert.equal(wide.orientation,"landscape");
  assert.ok(wide.pageWidth>wide.pageHeight);
});
