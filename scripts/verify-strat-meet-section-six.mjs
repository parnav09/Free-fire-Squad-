import test from "node:test";
import assert from "node:assert/strict";
import {classifyStratMeetPointerInput,getStratMeetWheelZoomFactor,normalizeStratMeetWheelDelta} from "../src/lib/strat-meet/camera-gestures.ts";

test("desktop pointer input has one unambiguous owner",()=>{
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:0,spaceKey:false}),"primary");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:0,spaceKey:true}),"pan");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:1,spaceKey:false}),"pan");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:2,spaceKey:false}),"context");
 assert.equal(classifyStratMeetPointerInput({pointerType:"mouse",button:3,spaceKey:false}),"ignore");
 assert.equal(classifyStratMeetPointerInput({pointerType:"touch",button:0,spaceKey:false}),"primary");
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
