import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { focusCameraForRegion, focusCameraOffset, interpolateFocusCamera } from "../src/lib/strat-meet/advanced-engine.ts";
import { acceptStratMeetSharedFocusPreview, createStratMeetEphemeralCoalescer, upsertStratMeetEphemeralEvent } from "../src/lib/strat-meet/ephemeral.ts";

const sizes = [
  [360,800],[390,844],[412,915],[768,1024],[1280,800],[1440,900],[1920,1080],
];
const region = { x:.24, y:.31, width:.32, height:.22 };

test("shared map-space region is independently framed on every required device size", () => {
  for (const [viewWidth,viewHeight] of sizes) {
    const viewport = { mapWidth:1600, mapHeight:1200, viewWidth, viewHeight };
    const camera = focusCameraForRegion(region, viewport, 4);
    assert.ok(camera.zoom >= 1 && camera.zoom <= 4, `zoom outside limits at ${viewWidth}x${viewHeight}`);
    assert.ok(Math.abs(camera.center.x-(region.x+region.width/2)) < 1e-9);
    assert.ok(Math.abs(camera.center.y-(region.y+region.height/2)) < 1e-9);
    const offset = focusCameraOffset(camera, viewport);
    const maxX = Math.max(0,(viewport.mapWidth*camera.zoom-viewWidth)/2);
    const maxY = Math.max(0,(viewport.mapHeight*camera.zoom-viewHeight)/2);
    assert.ok(Math.abs(offset.x) <= maxX + 1e-6);
    assert.ok(Math.abs(offset.y) <= maxY + 1e-6);
  }
});

test("edge-clipped regions remain valid and map framing never escapes map bounds", () => {
  for (const edge of [
    {x:0,y:0,width:.2,height:.2},
    {x:.8,y:0,width:.2,height:.2},
    {x:0,y:.8,width:.2,height:.2},
    {x:.8,y:.8,width:.2,height:.2},
  ]) {
    for (const [viewWidth,viewHeight] of sizes) {
      const viewport={mapWidth:1600,mapHeight:1200,viewWidth,viewHeight};
      const camera=focusCameraForRegion(edge,viewport,4);
      const offset=focusCameraOffset(camera,viewport);
      assert.ok(Number.isFinite(offset.x)&&Number.isFinite(offset.y));
      assert.ok(camera.zoom>=1&&camera.zoom<=4);
    }
  }
});

test("invalid, zero-sized and non-finite shared regions fail safely", () => {
  for (const invalid of [
    {x:0,y:0,width:0,height:.2},
    {x:0,y:0,width:.2,height:0},
    {x:NaN,y:0,width:.2,height:.2},
    {x:1.1,y:0,width:.2,height:.2},
  ]) {
    assert.deepEqual(focusCameraForRegion(invalid,{mapWidth:1000,mapHeight:1000,viewWidth:390,viewHeight:844},4),{center:{x:.5,y:.5},zoom:1});
  }
});

test("follow interpolation converges monotonically to the newest target without overshoot", () => {
  let current={center:{x:.5,y:.5},zoom:1};
  const target={center:{x:.73,y:.22},zoom:3.5};
  let previousDistance=Infinity;
  for(let frame=0;frame<240;frame++) {
    current=interpolateFocusCamera(current,target,16,72);
    const distance=Math.hypot(target.center.x-current.center.x,target.center.y-current.center.y)+Math.abs(target.zoom-current.zoom)/4;
    assert.ok(distance<=previousDistance+1e-9);
    previousDistance=distance;
  }
  assert.ok(Math.abs(current.center.x-target.center.x)<.0001);
  assert.ok(Math.abs(current.center.y-target.center.y)<.0001);
  assert.ok(Math.abs(current.zoom-target.zoom)<.001);
});

test("transient coalescing publishes the newest camera preview once and cancels cleanly", () => {
  let now=0, scheduled=null, sent=[];
  const coalescer=createStratMeetEphemeralCoalescer(value=>sent.push(value),undefined,()=>now,(callback)=>{scheduled=callback;return 1;},()=>{scheduled=null;});
  coalescer.push({revision:1},60);
  coalescer.push({revision:2},60);
  coalescer.push({revision:3},60);
  assert.deepEqual(sent,[{revision:1}]);
  now=60;scheduled?.();
  assert.deepEqual(sent,[{revision:1},{revision:3}]);
  coalescer.push({revision:4},60);
  coalescer.push({revision:5},60);
  coalescer.cancel();
  now=120;scheduled?.();
  assert.deepEqual(sent,[{revision:1},{revision:3}]);
});

test("the live receiver accepts only fresh, monotonic shared viewport previews", () => {
  const now=Date.now();
  const make=(id,at,sequence,x)=>({
    session_id:"section-five-session",event_id:id,actor_id:"presenter",user_id:"presenter",
    display_name:"Presenter",player_number:1,event_type:"preview",intent:"gesture",
    x:x+.1,y:.5,region:{x,y:.4,width:.2,height:.2},
    focus_sequence_number:sequence,sent_at:new Date(at).toISOString(),
    expires_at:new Date(at+2200).toISOString(),
  });
  const first=acceptStratMeetSharedFocusPreview(make("first",now,4,.2),0,3,now);
  assert.ok(first);
  assert.equal(first.sequence,4);
  assert.equal(acceptStratMeetSharedFocusPreview(make("duplicate",now+1,4,.3),first.sentAt,4,now+1),null);
  assert.equal(acceptStratMeetSharedFocusPreview(make("older-seq",now+2,3,.3),first.sentAt,4,now+2),null);
  assert.equal(acceptStratMeetSharedFocusPreview(make("invalid-sequence",now+2,0,.3),first.sentAt,4,now+2),null);
  const sameMillisecondNewerSequence=acceptStratMeetSharedFocusPreview(make("same-ms-newer-sequence",now,5,.35),first.sentAt,4,now);
  assert.ok(sameMillisecondNewerSequence,"A newer durable sequence must win even when two commits share the same millisecond timestamp.");
  const olderClockWithoutSequence={...make("older-time",now-10,undefined,.3),focus_sequence_number:undefined};
  assert.equal(acceptStratMeetSharedFocusPreview(olderClockWithoutSequence,first.sentAt,4,now),null);
  assert.equal(acceptStratMeetSharedFocusPreview(make("outside",now+3,5,.9),first.sentAt,4,now+3),null);
  const settled=acceptStratMeetSharedFocusPreview({...make("settled",now+4,5,.4),intent:"settled-camera"},first.sentAt,4,now+4);
  assert.ok(settled);
  assert.equal(settled.sequence,5);
});

test("older camera preview timestamps cannot replace the latest actor state", () => {
  const now=Date.now();
  const make=(eventId,sentAt,x)=>({
    session_id:"section-five-session",event_id:eventId,actor_id:"presenter",user_id:"presenter",
    display_name:"Presenter",player_number:1,event_type:"preview",x,y:.5,
    region:{x,y:.4,width:.2,height:.2},sent_at:new Date(sentAt).toISOString(),
    expires_at:new Date(sentAt+2200).toISOString(),
  });
  const newest=make("new",now,.8);
  const older=make("old",now-100,.2);
  let events=upsertStratMeetEphemeralEvent([],newest,"follower","section-five-session",now);
  events=upsertStratMeetEphemeralEvent(events,older,"follower","section-five-session",now);
  assert.equal(events.length,1);
  assert.equal(events[0].event_id,"new");
  assert.equal(events[0].x,.8);
});

test("meeting start/end transitions reset paused Follow Focus and cancel stale RAF work", async () => {
  const component=await readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const controls=await readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
  assert.match(component,/\},\[map\?\.id,liveMeetingActive,liveSessionId,getNormalizedViewport\]\);/);
  assert.match(component,/cancelAnimationFrame\(followAnimationRef\.current\)/);
  assert.match(component,/followTargetRef\.current=null/);
  assert.match(controls,/latestFocusPreviewRef\.current=null;pendingFocusCommitRef\.current=null;\s*\},\[session\?\.id,session\?\.map_id,mapId,isPresenter,isOwner,hydrated\]\);/,"Follow Focus cleanup must also reset when Owner controller authority changes.");
  assert.match(controls,/clearTimeout\(focusPreviewTimerRef\.current\)/);
  assert.match(controls,/clearTimeout\(focusCommitTimerRef\.current\)/);
});

test("manual Follow Focus pause survives resize and same-map session replacement resets the camera lifecycle", async () => {
  const component=await readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  // ResizeObserver may recompute geometry, but it must never force-follow over a
  // participant's manually chosen camera after that participant has paused.
  assert.match(component,/if\(followPausedRef\.current&&!force\)return;/);
  assert.match(component,/const pauseSharedFollow=useCallback\(\(\)=>\{[\s\S]{0,500}followPausedRef\.current=true;[\s\S]{0,300}setFollowPaused\(true\)/);
  assert.match(component,/onClick=\{\(\)=>\{followPausedRef\.current=false;setFollowPaused\(false\)/);
  assert.match(component,/followPausedRef\.current=false;setFollowPaused\(false\);setSharedFocus\(null\)/);
  assert.match(component,/if\(region&&!followPausedRef\.current\)applySharedFocusRef\.current\(region,"settled-camera"\);/);
  assert.doesNotMatch(component,/if\(region&&!followPausedRef\.current\)applySharedFocusRef\.current\(region,"settled-camera",true\);/);
  // A replacement meeting on the same map is still a new camera lifecycle.
  assert.match(component,/\},\[map\?\.id,liveMeetingActive,liveSessionId,getNormalizedViewport\]\);/);
});

test("desktop cursor and touch Focus Marker traffic cannot drive the shared camera", async () => {
  const component=await readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  const controls=await readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
  const start=controls.indexOf("},(event:StratMeetEphemeralEvent)=>{");
  const end=controls.indexOf("},(event:StratMeetAccessEvent)=>{",start);
  assert.ok(start>=0&&end>start,"The session ephemeral receiver must remain present.");
  const receiver=controls.slice(start,end);
  assert.match(receiver,/event\.event_type==="preview"[\s\S]*?onFollowFocus\(accepted\.region/);
  assert.doesNotMatch(receiver,/event\.event_type==="cursor"[\s\S]{0,500}onFollowFocus/);
  assert.doesNotMatch(receiver,/event\.event_type==="focus"[\s\S]{0,500}onFollowFocus/);
  // Camera pan suppresses the cursor stream; remote cursor glyphs are map-space
  // overlays with zoom compensation, not camera commands.
  assert.match(component,/cameraPanActive:\!\!\(panRef\.current\?\.pointerId===event\.pointerId\)/);
  assert.match(component,/event\.event_type==="cursor"\?1\/Math\.max\(1,zoom\):1/);
  assert.match(component,/setInterval\(\(\)=>setEphemeralEvents\(current=>current\.filter\(event=>Date\.parse\(event\.expires_at\)>Date\.now\(\)\)\),250\)/);
});

test("active meetings expose keyboard-accessible Pause and Resume Follow Focus controls", async () => {
  const component=await readFile(new URL("../src/components/StratMeet.tsx",import.meta.url),"utf8");
  assert.match(component,/liveMeetingActive&&\(followPaused\?/);
  assert.match(component,/aria-label="Pause Follow Focus"/);
  assert.match(component,/aria-label="Resume Follow Focus"/);
  assert.match(component,/onClick=\{pauseSharedFollow\}/);
  // Resume must remain available even before the first shared focus arrives.
  assert.match(component,/if\(sharedFocus\)applySharedFocus\(sharedFocus,"settled-camera",true\)/);
  assert.doesNotMatch(component,/followPaused&&sharedFocus&&<button[^>]*>Resume Follow/);
});
