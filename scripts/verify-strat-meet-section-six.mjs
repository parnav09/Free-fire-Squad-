import test from "node:test";
import assert from "node:assert/strict";
import {classifyStratMeetPointerInput,createStratMeetFrameCoalescer,createStratMeetPinchBaseline,getStratMeetWheelZoomFactor,normalizeStratMeetWheelDelta,shouldPublishStratMeetCursor} from "../src/lib/strat-meet/camera-gestures.ts";

test("desktop pointer input has one unambiguous owner",()=>{
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:0,spaceKey:false}),"primary");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:0,spaceKey:true}),"pan");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:1,spaceKey:false}),"pan");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:2,spaceKey:false}),"context");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:3,spaceKey:false}),"ignore");
 assert.equal(classifyStratMeetPointerInput({pointerType:"touch",button:0,spaceKey:false}),"primary");
});
test("pinch baselines use the active pair and preserve the untransformed map origin",()=>{
 const baseline=createStratMeetPinchBaseline(
  [{x:10,y:20},{x:110,y:20},{x:60,y:90}],
  2.5,{x:-32,y:18},{x:400,y:240},
 );
 assert.deepEqual(baseline,{
  distance:100,zoom:2.5,offsetX:-32,offsetY:18,
  centerX:60,centerY:20,originX:400,originY:240,
 });
});
test("pinch baselines reject incomplete or invalid zoom state",()=>{
 assert.equal(createStratMeetPinchBaseline([{x:0,y:0}],1,{x:0,y:0}),null);
 assert.equal(createStratMeetPinchBaseline([{x:0,y:0},{x:1,y:1}],0,{x:0,y:0}),null);
 assert.equal(createStratMeetPinchBaseline([{x:0,y:0},{x:1,y:1}],Number.NaN,{x:0,y:0}),null);
});

test("wheel deltas normalize pixel, line and page modes",()=>{
 assert.deepEqual(normalizeStratMeetWheelDelta(3,-4,0,800),{x:3,y:-4});
 assert.deepEqual(normalizeStratMeetWheelDelta(3,-4,1,800),{x:48,y:-64});
 assert.deepEqual(normalizeStratMeetWheelDelta(3,-1,2,1200,800),{x:3600,y:-800});
 assert.deepEqual(normalizeStratMeetWheelDelta(Number.NaN,4,0,800),{x:0,y:0});
});
test("wheel zoom is smooth for small samples and bounded for spikes",()=>{
 assert.ok(getStratMeetWheelZoomFactor(-1)>1);
 assert.ok(getStratMeetWheelZoomFactor(1)<1);
 assert.equal(getStratMeetWheelZoomFactor(Number.NaN),1);
 assert.equal(getStratMeetWheelZoomFactor(-2400),getStratMeetWheelZoomFactor(-240));
 assert.equal(getStratMeetWheelZoomFactor(2400),getStratMeetWheelZoomFactor(240));
 assert.ok(getStratMeetWheelZoomFactor(-240)<1.5);
});

test("camera paints coalesce high-frequency input and cancel stale frames",()=>{
 const frames=new Map(),cancelled=new Set();let nextId=0,paints=0;
 const scheduler=createStratMeetFrameCoalescer(callback=>{const id=++nextId;frames.set(id,callback);return id;},id=>{cancelled.add(id);frames.delete(id);},()=>{paints++;});
 scheduler.schedule();scheduler.schedule();scheduler.schedule();
 assert.equal(frames.size,1,"many camera inputs in one frame must schedule only one paint");
 const [id,callback]=frames.entries().next().value;
 frames.delete(id);callback();
 assert.equal(paints,1);
 scheduler.schedule();const pending=[...frames.keys()][0];scheduler.cancel();
 assert.equal(frames.size,0,"cancel must remove the pending frame");
 assert.ok(cancelled.has(pending));
 assert.equal(paints,1,"cancelled stale frames must not paint");
 scheduler.flush();
 assert.equal(paints,1,"flushing without a pending frame must not cause a redundant paint");
 scheduler.schedule();const queued=[...frames.keys()][0];scheduler.flush();
 assert.equal(frames.size,0,"flush must cancel the queued frame");
 assert.ok(cancelled.has(queued),"flush must retire the queued animation frame");
 assert.equal(paints,2,"flush must paint exactly once when a frame is pending");
});

test("camera scheduler flush commits a pending frame before gesture rebasing",()=>{
 const frames=new Map(),cancelled=new Set();let nextId=0,paints=0;
 const scheduler=createStratMeetFrameCoalescer(
  callback=>{const id=++nextId;frames.set(id,callback);return id;},
  id=>{cancelled.add(id);frames.delete(id);},
  ()=>{paints++;},
 );
 scheduler.flush();
 assert.equal(paints,0,"flush without a queued frame must not force a redundant camera render.");
 scheduler.schedule();
 scheduler.schedule();
 const pending=[...frames.keys()][0];
 scheduler.flush();
 assert.equal(frames.size,0,"flush must cancel the queued animation frame.");
 assert.ok(cancelled.has(pending),"flush must retire the old frame ID.");
 assert.equal(paints,1,"flush must synchronously paint the latest camera exactly once.");
});

test("cursor publication remains independent during tools but excludes camera pan",()=>{
 const base={pointerType:"mouse",meetingActive:true,canEdit:true,cameraPanActive:false};
 for(const interaction of ["selection","drawing","object-transform","eraser","idle"]){
  assert.equal(shouldPublishStratMeetCursor(base),true,interaction+" must retain ephemeral cursor updates");
 }
 assert.equal(shouldPublishStratMeetCursor({...base,cameraPanActive:true}),false,"camera panning must not publish a misleading cursor trail");
 assert.equal(shouldPublishStratMeetCursor({...base,pointerType:"touch"}),false,"touch input must not publish a desktop crosshair");
 assert.equal(shouldPublishStratMeetCursor({...base,canEdit:false}),false,"read-only viewers must not publish an editor cursor");
});
