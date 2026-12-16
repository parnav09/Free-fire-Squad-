import test from "node:test";
import assert from "node:assert/strict";
import { StratMeetAdaptiveRateController } from "../src/lib/strat-meet/adaptive-rate.ts";

test("adaptive realtime pacing slows on constrained networks and high measured RTT",()=>{
  const controller=new StratMeetAdaptiveRateController();
  assert.equal(controller.update({effectiveType:"4g",online:true}).intervalMs,33);
  const constrained=controller.update({effectiveType:"2g",saveData:true});
  assert.equal(constrained.tier,"constrained");
  assert.equal(constrained.intervalMs,180);
  const offline=controller.update({online:false});
  assert.equal(offline.tier,"offline");
  assert.equal(offline.intervalMs,233);
});

test("adaptive pacing reacts to server acknowledgement latency, send failures and queue pressure",()=>{
  const controller=new StratMeetAdaptiveRateController();
  const slow=controller.update({sendLatencyMs:720,pendingQueueDepth:80,activePeers:18,sendFailed:true});
  assert.equal(slow.intervalMs,233);
  assert.equal(slow.failureStreak,1);
  assert.equal(slow.pendingQueueDepth,80);
  assert.equal(slow.activePeers,18);
  assert.equal(slow.estimatedRttMs,720);
});

test("adaptive pacing recovers gradually after consecutive healthy acknowledgements",()=>{
  const controller=new StratMeetAdaptiveRateController();
  controller.update({effectiveType:"4g",sendLatencyMs:800,sendFailed:true});
  const start=controller.snapshot().intervalMs;
  for(let i=0;i<8;i++)controller.update({effectiveType:"4g",online:true,sendLatencyMs:40,sendFailed:false,pendingQueueDepth:0,activePeers:2});
  const recovered=controller.snapshot();
  assert.ok(recovered.intervalMs<start,"recovery must reduce the interval after sustained healthy samples");
  assert.ok(recovered.intervalMs >=33,"recovery must not exceed the normal 33ms floor");
});

test("adaptive pacing clamps pathological values and tolerates missing Network Information API hints",()=>{
  const controller=new StratMeetAdaptiveRateController();
  const initial=controller.update({});
  assert.equal(initial.intervalMs,33);
  const pressure=controller.update({rtt:900,downlink:0.1,pendingQueueDepth:1000,activePeers:100});
  assert.equal(pressure.intervalMs,233);
});
