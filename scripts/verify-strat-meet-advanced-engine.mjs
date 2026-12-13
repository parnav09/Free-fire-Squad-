import test from "node:test"; import assert from "node:assert/strict";
import {copyTacticalObjects,pasteTacticalObjects,eraseStrokeAlongPath,findTopmostDrawingHit,findTopmostHit,pointInPolygon,pointInTriangle,pointOnObject,snapCoordinate,applyOperation,OperationHistory,groupObjects,ungroupObjects,alignObjects,distributeObjects,reorderLayer,validateImageUpload,detectZoneOverlaps,duplicateTacticalObjects,reconcileHistorySnapshot,TEAM_PALETTES,TACTICAL_LEGEND_DEFAULTS,focusCameraForRegion,interpolateFocusCamera,focusCameraOffset,validatePolygonGeometry,insertPolygonVertex,removePolygonVertex,simplifyStrokePoints} from "../src/lib/strat-meet/advanced-engine.ts";
import {diffBoardObjects,applyOptimisticOperation,projectionFromSnapshot} from "../src/lib/strat-meet/operations.ts";
import {createStratMeetPinchBaseline} from "../src/lib/strat-meet/camera-gestures.ts";
const base=(id,kind="draw",extra={})=>({id,kind,x:.2,y:.2,label:id,points:[{x:.1,y:.1},{x:.3,y:.3}],...extra});
test("eraser only selects unlocked drawing strokes",()=>{const a=[base("pin","pin"),base("player","player"),base("route","route"),base("zone","zone"),base("stroke","draw")];assert.equal(findTopmostDrawingHit(a,{x:.2,y:.2})?.id,"stroke");assert.equal(findTopmostDrawingHit(a.slice(0,4),{x:.2,y:.2}),null);assert.equal(findTopmostDrawingHit([base("locked","draw",{locked:true})],{x:.2,y:.2}),null);});
test("polygon hit testing uses real vertices",()=>{const v=[{x:.1,y:.1},{x:.8,y:.1},{x:.45,y:.8}];assert.equal(pointInPolygon({x:.45,y:.3},v),true);assert.equal(pointInPolygon({x:.9,y:.9},v),false);assert.equal(pointOnObject({x:.45,y:.3},base("poly","shape",{shape:"polygon",points:v})),true);});
test("zone hit testing follows its actual boundary instead of forcing every zone into an ellipse",()=>{const rectangle=base("rect-zone","zone",{shape:"rectangle",points:[{x:.1,y:.1},{x:.8,y:.4}]});assert.equal(pointOnObject({x:.15,y:.35},rectangle),true);assert.equal(pointOnObject({x:.15,y:.05},rectangle),false);const ellipse=base("ellipse-zone","zone",{shape:"ellipse",points:[{x:.1,y:.1},{x:.8,y:.4}]});assert.equal(pointOnObject({x:.15,y:.35},ellipse),false);});
test("triangle hit testing rejects points outside its real edges",()=>{const a={x:.5,y:.1},b={x:.9,y:.8},c={x:.1,y:.8};assert.equal(pointInTriangle({x:.5,y:.5},a,b,c),true);assert.equal(pointInTriangle({x:.95,y:.5},a,b,c),false);const triangle=base("triangle","shape",{shape:"triangle",points:[a,b]});assert.equal(pointOnObject({x:.7,y:.5},triangle),true);assert.equal(pointOnObject({x:.95,y:.5},triangle),false);});
test("snap coordinates clamp to map bounds",()=>assert.deepEqual(snapCoordinate({x:.513,y:1.2},.05),{x:.5,y:1}));
test("operations enforce sequence, ID and coordinate validity",()=>{const o=base("new","pin",{points:undefined,x:.4,y:.6}),op={opId:"op1",actorId:"a",sequence:1,at:1,type:"create",object:o};assert.equal(applyOperation([],op,0).applied,true);assert.equal(applyOperation([],op,1).conflict,"stale-sequence");assert.equal(applyOperation([],{...op,sequence:2,object:{...o,x:2}},1).conflict,"invalid-object");});
test("undo cannot reverse another actor or a superseded edit",()=>{const h=new OperationHistory(),o=base("o","pin"),op={opId:"op1",actorId:"a",sequence:1,at:1,type:"update",objectId:"o",before:{label:"old"},after:{label:"new"}};h.record(op);assert.equal(h.undo("b",[o],new Map([["o","op1"]])).conflict,"not-owner");assert.equal(h.undo("a",[o],new Map([["o","op2"]])).conflict,"superseded");assert.equal(h.undo("a",[o],new Map([["o","op1"]])).objects[0].label,"old");});
test("grouping, alignment, distribution and layer ordering work",()=>{const a=[base("a","pin",{x:.1,y:.2}),base("b","pin",{x:.3,y:.4}),base("c","pin",{x:.8,y:.6})];assert.equal(groupObjects(a,["a","b"],"g")[0].groupId,"g");assert.equal(ungroupObjects(groupObjects(a,["a","b"],"g"),"g")[0].groupId,undefined);assert.equal(alignObjects(a,["a","b"],"top")[1].y,.2);assert.ok(Math.abs(distributeObjects(a,["a","b","c"],"x")[1].x-.45)<1e-9);assert.deepEqual(reorderLayer([{id:"a",name:"A",visible:true,locked:false,order:0},{id:"b",name:"B",visible:true,locked:false,order:1}],"b",-1).map(x=>x.id),["b","a"]);});
test("image validation and palette/legend data are bounded",()=>{assert.equal(validateImageUpload({type:"image/png",size:1024}).ok,true);assert.equal(validateImageUpload({type:"image/gif",size:1024}).ok,false);assert.equal(validateImageUpload({type:"image/png",size:9*1024*1024}).ok,false);assert.ok(TEAM_PALETTES.squad.length>=5);assert.ok(TACTICAL_LEGEND_DEFAULTS.every(x=>x.label&&x.color&&x.symbol));});
test("zone overlap detection returns intersecting pairs",()=>{
 const z=[base("a","zone",{shape:"rectangle",points:[{x:.1,y:.1},{x:.5,y:.5}]}),base("b","zone",{shape:"rectangle",points:[{x:.4,y:.4},{x:.8,y:.8}]}),base("c","zone",{shape:"rectangle",points:[{x:.8,y:.1},{x:.9,y:.2}]})];
 assert.deepEqual(detectZoneOverlaps(z),[["a","b"]]);
});
test("zone overlap detection rejects false positives from disjoint polygons with overlapping bounding boxes",()=>{
 const upperLeft=base("upper-left","zone",{shape:"polygon",points:[{x:.1,y:.1},{x:.5,y:.1},{x:.1,y:.5}]});
 const lowerRight=base("lower-right","zone",{shape:"polygon",points:[{x:.9,y:.9},{x:.5,y:.9},{x:.9,y:.5}]});
 assert.deepEqual(detectZoneOverlaps([upperLeft,lowerRight]),[]);
});
test("zone overlap detection recognizes containment and rotated boundaries",()=>{
 const outer=base("outer","zone",{shape:"rectangle",points:[{x:.1,y:.1},{x:.9,y:.9}]});
 const inner=base("inner","zone",{shape:"polygon",points:[{x:.3,y:.3},{x:.6,y:.3},{x:.45,y:.6}]});
 assert.deepEqual(detectZoneOverlaps([outer,inner]),[["outer","inner"]]);
 const rotated=base("rotated","zone",{shape:"rectangle",x:.5,y:.5,rotation:45,points:[{x:.4,y:.4},{x:.6,y:.6}]});
 const target=base("target","zone",{shape:"rectangle",points:[{x:.63,y:.48},{x:.7,y:.55}]});
 assert.deepEqual(detectZoneOverlaps([rotated,target]),[["rotated","target"]]);
});

test("object selection hit-testing chooses the topmost visible target and ignores locked targets",()=>{
 const objects=[base("lower","pin",{points:undefined,x:.5,y:.5}),base("top","pin",{points:undefined,x:.5,y:.5}),base("locked","pin",{points:undefined,x:.5,y:.5,locked:true})];
 assert.equal(findTopmostHit(objects,{x:.5,y:.5})?.id,"top");
 assert.equal(findTopmostHit(objects.slice(0,1),{x:.9,y:.9}),null);
});

test("duplicate preserves object properties, layer and group while shifting all geometry uniformly inside bounds",()=>{
 let n=0;const ids=["a","b"];
 const objects=[base("a","route",{x:.92,y:.91,points:[{x:.9,y:.9},{x:1,y:.95}],layer:"Routes",groupId:"g",color:"#f00",locked:false}),base("b","pin",{x:.8,y:.8,points:undefined,layer:"Routes",groupId:"g"})];
 const copies=duplicateTacticalObjects(objects,ids,()=> "copy-"+(++n),.05);
 assert.equal(copies.length,2);assert.equal(copies[0].layer,"Routes");assert.equal(copies[0].color,"#f00");assert.equal(copies[0].groupId,copies[1].groupId);assert.notEqual(copies[0].groupId,"g");
 assert.ok(copies[0].x<=1&&copies[0].points.every(p=>p.x<=1&&p.y<=1));
 assert.ok(Math.abs((copies[0].points[1].x-copies[0].points[0].x)-.1)<1e-9);
});

test("duplicate excludes locked objects and preserves complete selected geometry",()=>{
 let n=0;const objects=[base("locked","draw",{locked:true}),base("free","draw",{points:[{x:.1,y:.2},{x:.4,y:.5}],opacity:.35,dash:"dotted"})];
 const copies=duplicateTacticalObjects(objects,["locked","free"],()=> "new-"+(++n));
 assert.equal(copies.length,1);assert.equal(copies[0].opacity,.35);assert.equal(copies[0].dash,"dotted");assert.equal(copies[0].points.length,2);assert.ok(Math.abs(copies[0].points[0].x-.125)<1e-9&&Math.abs(copies[0].points[0].y-.225)<1e-9);assert.ok(Math.abs(copies[0].points[1].x-.425)<1e-9&&Math.abs(copies[0].points[1].y-.525)<1e-9);
});

test("collaborative undo applies unchanged local objects while preserving another user's newer object edits",()=>{
 const baseState=[base("a","pin",{points:undefined,label:"base"}),base("b","pin",{points:undefined,label:"b"})];
 const after=[{...baseState[0],label:"local" },baseState[1]];
 const current=[{...baseState[0],label:"remote newer"},baseState[1],base("c","pin",{points:undefined})];
 const result=reconcileHistorySnapshot(current,after,baseState);
 assert.ok(result.conflicts.includes("a"));assert.equal(result.objects.find(o=>o.id==="a").label,"remote newer");assert.ok(result.objects.some(o=>o.id==="c"));
});

test("collaborative undo reverses only still-current edits and preserves independent remote additions",()=>{
 const before=[base("a","pin",{points:undefined,label:"before"})];
 const after=[{...before[0],label:"after"}];
 const current=[...after,base("remote","pin",{points:undefined})];
 const result=reconcileHistorySnapshot(current,after,before);
 assert.deepEqual(result.conflicts,[]);assert.equal(result.objects.find(o=>o.id==="a").label,"before");assert.ok(result.objects.some(o=>o.id==="remote"));
});

test("collaborative undo refuses to modify a newly locked object",()=>{
 const before=[base("a","pin",{points:undefined,label:"before"})];
 const after=[{...before[0],label:"after"}];
 const current=[{...after[0],locked:true}];
 const result=reconcileHistorySnapshot(current,after,before);
 assert.ok(result.conflicts.includes("a"));assert.equal(result.objects[0].label,"after");assert.equal(result.objects[0].locked,true);
});

test("selection can target a locked object for unlock without making it draggable",()=>{
 const objects=[base("free","pin",{points:undefined,x:.5,y:.5}),base("locked","pin",{points:undefined,x:.5,y:.5,locked:true})];
 assert.equal(findTopmostHit(objects,{x:.5,y:.5},.025,true)?.id,"locked");
 assert.equal(findTopmostHit(objects,{x:.5,y:.5},.025,false)?.id,"free");
});

test("polygon edge hit-testing includes the visible stroke boundary",()=>{
 const polygon=base("edge","shape",{x:.1,y:.1,shape:"polygon",width:4,points:[{x:.1,y:.1},{x:.8,y:.1},{x:.8,y:.8},{x:.1,y:.8}]});
 assert.equal(pointOnObject({x:.45,y:.098},polygon,.001),true,"The visible polygon outline must be selectable.");
 assert.equal(pointOnObject({x:.45,y:.05},polygon,.001),false,"Points beyond the outline hit tolerance must not select the polygon.");
});

test("rotated object hit-testing transforms the pointer into object-local coordinates",()=>{
 const object=base("rotated","shape",{x:.5,y:.5,rotation:90,shape:"rectangle",points:[{x:.4,y:.45},{x:.6,y:.55}]});
 assert.equal(pointOnObject({x:.5,y:.58},object,.005),true,"A point inside the rotated long axis must hit.");
 assert.equal(pointOnObject({x:.5,y:.58},{...object,rotation:0},.005),false,"The same point must miss the unrotated narrow axis.");
});


test("partial eraser splits a stroke and preserves geometry outside the eraser path",()=>{
 const points=[{x:0,y:.5},{x:.25,y:.5},{x:.5,y:.5},{x:.75,y:.5},{x:1,y:.5}];
 const fragments=eraseStrokeAlongPath(points,[{x:.5,y:.5}],.08);
 assert.equal(fragments.length,2);
 assert.ok(fragments[0].at(-1).x<.5);
 assert.ok(fragments[1][0].x>.5);
 assert.equal(eraseStrokeAlongPath(points,[{x:.5,y:.9}],.08).length,1);
 assert.equal(eraseStrokeAlongPath(points,[{x:.5,y:.5}],.6).length,0);
 const swept=eraseStrokeAlongPath(points,[{x:.2,y:.5},{x:.8,y:.5}],.04);
 assert.equal(swept.length,2,"A fast eraser movement must remove the continuous swept path, not leave gaps.");
 assert.ok(swept[0].at(-1).x<.2);
 assert.ok(swept[1][0].x>.8);
});


test("polygon validation accepts concave geometry and rejects crossings, duplicates, degenerate area and bounds violations",()=>{
 const concave=[{x:.1,y:.1},{x:.8,y:.1},{x:.8,y:.35},{x:.4,y:.35},{x:.4,y:.8},{x:.1,y:.8}];
 assert.equal(validatePolygonGeometry(concave).valid,true);
 assert.equal(validatePolygonGeometry([{x:.1,y:.1},{x:.8,y:.8},{x:.1,y:.8},{x:.8,y:.1}]).reason,"self-intersection");
 assert.equal(validatePolygonGeometry([{x:.1,y:.1},{x:.8,y:.1},{x:.8,y:.1},{x:.1,y:.8}]).reason,"duplicate-vertices");
 assert.equal(validatePolygonGeometry([{x:.1,y:.1},{x:.5,y:.5},{x:.9,y:.9}]).reason,"zero-area");
 assert.equal(validatePolygonGeometry([{x:-.1,y:.1},{x:.8,y:.1},{x:.5,y:.8}]).reason,"out-of-bounds");
});

test("polygon vertex insertion and removal preserve valid boundaries and enforce minimum/maximum vertices",()=>{
 const polygon=[{x:.1,y:.1},{x:.8,y:.1},{x:.8,y:.8},{x:.1,y:.8}];
 const inserted=insertPolygonVertex(polygon,0);assert.equal(inserted?.length,5);assert.equal(validatePolygonGeometry(inserted??[]).valid,true);
 const removed=removePolygonVertex(inserted??[],1);assert.equal(removed?.length,4);assert.equal(validatePolygonGeometry(removed??[]).valid,true);
 assert.equal(removePolygonVertex(polygon,0)?.length,3);
 assert.equal(removePolygonVertex([{x:.1,y:.1},{x:.8,y:.1},{x:.5,y:.8}],0),null);
 assert.equal(insertPolygonVertex(polygon,0,4),null);
});

test("freehand simplification preserves endpoints and pressure while bounding operation payloads",()=>{
 const samples=Array.from({length:5000},(_,index)=>({x:index/4999,y:.5+Math.sin(index/35)*.02,pressure:.2+(index%8)/10}));
 const simplified=simplifyStrokePoints(samples,.0001,512);
 assert.ok(simplified.length<=512);assert.deepEqual(simplified[0],samples[0]);assert.deepEqual(simplified.at(-1),samples.at(-1));
 assert.ok(simplified.every(point=>Number.isFinite(point.pressure)));
});


test("polygon vertex edits and bounded freehand strokes become durable revision-checked board operations",()=>{
 const before={id:"polygon-1",kind:"shape",shape:"polygon",x:.1,y:.1,label:"Polygon",points:[{x:.1,y:.1},{x:.8,y:.1},{x:.8,y:.8},{x:.1,y:.8}]};
 const after={...before,points:[{x:.1,y:.1},{x:.65,y:.1},{x:.8,y:.8},{x:.1,y:.8}]};
 const pending=diffBoardObjects([before],[after],{"polygon-1":0},{sessionId:"session-1",actorId:"actor-1",clientId:"client-1",firstClientSequence:1,boardGeneration:1,createdAt:1});
 assert.equal(pending.length,1);assert.equal(pending[0].operation.operation_type,"update");
 assert.deepEqual(pending[0].operation.payload.points,after.points);
 assert.deepEqual(pending[0].operation.history_before_payload.points,before.points);
 const optimistic=applyOptimisticOperation(projectionFromSnapshot([before],0,1,{"polygon-1":0}),pending[0]);
 assert.deepEqual(optimistic.objects[0].points,after.points);
 const stroke=Array.from({length:4000},(_,index)=>({x:index/3999,y:.4+Math.sin(index/25)*.015,pressure:.5}));
 const bounded=simplifyStrokePoints(stroke,.0008,100);
 assert.ok(bounded.length<=100,"Stroke point count must match the server's 100-point operation limit.");
 const strokeObject={id:"stroke-1",kind:"draw",x:bounded[0].x,y:bounded[0].y,label:"pen",points:bounded};
 const create=diffBoardObjects([], [strokeObject], {}, {sessionId:"session-1",actorId:"actor-1",clientId:"client-1",firstClientSequence:2,boardGeneration:1,createdAt:2});
 assert.ok(create[0].operation.payload.points.length<=100);
});

test("shared focus fits the same normalized region independently on portrait and landscape viewports",()=>{
 const region={x:.35,y:.2,width:.3,height:.2};
 const phone=focusCameraForRegion(region,{mapWidth:1000,mapHeight:1000,viewWidth:360,viewHeight:740},4);
 const laptop=focusCameraForRegion(region,{mapWidth:1000,mapHeight:1000,viewWidth:1280,viewHeight:720},4);
 assert.ok(Math.abs(phone.center.x-.5)<1e-9&&Math.abs(phone.center.y-.3)<1e-9);
 assert.ok(Math.abs(laptop.center.x-.5)<1e-9&&Math.abs(laptop.center.y-.3)<1e-9);
 assert.ok(laptop.zoom>phone.zoom,"Portrait and landscape devices must calculate their own framing.");
});
test("shared zoom-out follows a wider normalized region instead of retaining the previous close-up",()=>{
 const close=focusCameraForRegion({x:.42,y:.42,width:.16,height:.16},{mapWidth:1000,mapHeight:1000,viewWidth:800,viewHeight:600},4);
 const wide=focusCameraForRegion({x:.1,y:.1,width:.8,height:.8},{mapWidth:1000,mapHeight:1000,viewWidth:800,viewHeight:600},4);
 assert.ok(wide.zoom<close.zoom);
 assert.deepEqual(wide.center,{x:.5,y:.5});
});
test("Follow Focus interpolates focal position and logarithmic scale without overshoot",()=>{
 const current={center:{x:.2,y:.3},zoom:1};
 const target={center:{x:.8,y:.7},zoom:4};
 const next=interpolateFocusCamera(current,target,16,72);
 assert.ok(next.center.x>.2&&next.center.x<.8);
 assert.ok(next.center.y>.3&&next.center.y<.7);
 assert.ok(next.zoom>1&&next.zoom<4);
 const expectedZoom=Math.exp(Math.log(4)*(1-Math.exp(-16/72)));
 assert.ok(Math.abs(next.zoom-expectedZoom)<1e-9,"Scale interpolation must follow the logarithmic easing curve.");
 const settled=interpolateFocusCamera(target,target,16,72);
 assert.deepEqual(settled,target);
});
test("Follow Focus offsets preserve the focal point and clamp to true map bounds",()=>{
 const viewport={mapWidth:1000,mapHeight:1000,viewWidth:500,viewHeight:500};
 assert.deepEqual(focusCameraOffset({center:{x:.25,y:.75},zoom:2},viewport),{x:500,y:-500});
 assert.deepEqual(focusCameraOffset({center:{x:0,y:1},zoom:1},viewport),{x:250,y:-250});
});
test("invalid or empty shared focus regions fall back to a safe centered camera",()=>{
 assert.deepEqual(focusCameraForRegion({x:2,y:0,width:0,height:.2},{mapWidth:1000,mapHeight:1000,viewWidth:400,viewHeight:800},4),{center:{x:.5,y:.5},zoom:1});
});

test("shared focus framing clamps edge regions and respects device zoom ceilings",()=>{
 const portrait={mapWidth:1200,mapHeight:800,viewWidth:360,viewHeight:740};
 const landscape={mapWidth:1200,mapHeight:800,viewWidth:1280,viewHeight:720};
 const edge=focusCameraForRegion({x:.82,y:.72,width:.18,height:.28},portrait,4);
 const wide=focusCameraForRegion({x:0,y:0,width:1,height:1},landscape,4);
 assert.ok(Math.abs(edge.center.x-.91)<1e-9&&Math.abs(edge.center.y-.86)<1e-9);
 assert.ok(edge.zoom>=1&&edge.zoom<=4);
 assert.equal(wide.zoom,1);
 const capped=focusCameraForRegion({x:.49,y:.49,width:.02,height:.02},portrait,2);
 assert.equal(capped.zoom,2);
});

test("pinch baseline preserves the actual untransformed map origin across pointer rebases",()=>{
 const baseline=createStratMeetPinchBaseline([{x:420,y:300},{x:620,y:300}],2,{x:40,y:-20},{x:200,y:160});
 assert.ok(baseline);
 assert.equal(baseline.originX,200);
 assert.equal(baseline.originY,160);
 assert.equal(baseline.centerX,520);
 assert.equal(baseline.distance,200);
 const mapPointX=(baseline.centerX-baseline.originX-baseline.offsetX)/baseline.zoom;
 assert.equal(mapPointX,140);
 assert.equal(createStratMeetPinchBaseline([{x:1,y:1}],2,{x:0,y:0},{x:0,y:0}),null);
});

test("copy/paste snapshots are isolated, preserve image and style metadata, and remap grouped identities",()=>{
 const source=[
  base("a","image",{points:[{x:.1,y:.2,pressure:.4},{x:.3,y:.4,pressure:.8}],groupId:"g",layer:"Assets",asset_path:"session/user/image.webp",cropX:.2,cropY:.3,cropZoom:1.4,flipX:true,segmentStyles:[{color:"#abc",width:4,dash:"dotted"}]}),
  base("b","route",{points:[{x:.4,y:.5},{x:.7,y:.8}],groupId:"g",layer:"Routes",segmentStyles:[{color:"#def",width:3}] }),
  base("locked","pin",{locked:true})
 ];
 const clipboard=copyTacticalObjects(source,["a","b","locked"]);
 assert.equal(clipboard.length,2);
 clipboard[0].points[0].x=.9;
 assert.equal(source[0].points[0].x,.1,"Clipboard geometry must not alias the source.");
 clipboard[0].segmentStyles[0].width=9;
 assert.equal(source[0].segmentStyles[0].width,4,"Clipboard segment styles must not alias the source.");
 const snapshot=copyTacticalObjects(source,["a","b"]);
 let next=0;
 const pasted=pasteTacticalObjects(snapshot,()=> "paste-"+(++next),.03);
 assert.equal(pasted.length,2);
 assert.notEqual(pasted[0].id,"a");
 assert.notEqual(pasted[1].id,"b");
 assert.equal(pasted[0].groupId,pasted[1].groupId,"Members copied together must remain grouped.");
 assert.notEqual(pasted[0].groupId,"g","Pasted groups must receive a fresh group ID.");
 assert.equal(pasted[0].asset_path,source[0].asset_path);
 assert.equal(pasted[0].cropX,.2);
 assert.equal(pasted[0].flipX,true);
 assert.equal(pasted[0].segmentStyles[0].dash,"dotted");
 assert.ok(pasted.every(item=>item.x>=0&&item.x<=1&&item.points.every(point=>point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1)));
});
