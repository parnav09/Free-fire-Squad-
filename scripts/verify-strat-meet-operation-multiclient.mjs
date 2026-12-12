import assert from "node:assert/strict";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";

// SIMULATED BACKEND: two real Playwright browser contexts share this in-memory
// journal/revision map. This validates client behavior, not live Supabase Realtime.

const baseUrl="http://127.0.0.1:5173/tests/strat-meet-smoke.html";
const browser=await chromium.launch({headless:true});
const journal=[];
const revisions=new Map();
const revokedActors=new Set();
let sequence=0;
let pageA,pageB;
const append=async(operation,notifyPage)=>{
  if(revokedActors.has(operation.actor_id))throw new Error("board_edit_not_authorized");
  const duplicate=journal.find(row=>row.op_id===operation.op_id);
  if(duplicate)return duplicate;
  const revision=revisions.get(operation.object_id)??0;
  if(operation.base_revision!==revision)throw new Error("object_revision_conflict");
  const row={...operation,operation_sequence:++sequence,object_revision:revision+1,accepted_at:new Date().toISOString()};
  revisions.set(operation.object_id,row.object_revision);
  journal.push(row);
  if(notifyPage)await notifyPage.evaluate(()=>window.dispatchEvent(new Event("board_operation")));
  return row;
};
const loadAfter=async(after)=>journal.filter(row=>row.operation_sequence>after);
try{
  const contextA=await browser.newContext(),contextB=await browser.newContext();
  pageA=await contextA.newPage();pageB=await contextB.newPage();
  await Promise.all([pageA.goto(baseUrl),pageB.goto(baseUrl)]);
  await pageA.exposeFunction("appendOperation",op=>append(op,pageB));
  await pageA.exposeFunction("loadOperations",loadAfter);
  await pageB.exposeFunction("appendOperation",op=>append(op,pageA));
  await pageB.exposeFunction("loadOperations",loadAfter);
  const base=[{id:"pin-a",kind:"pin",x:.2,y:.2,label:"A"},{id:"pin-b",kind:"pin",x:.7,y:.7,label:"B"}];
  const setup=async page=>page.evaluate(async snapshot=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    window.__ops=ops;window.__projection=ops.projectionFromSnapshot(snapshot,0,1,{ "pin-a":0,"pin-b":0 });
    window.addEventListener("board_operation",async()=>{
      const rows=await window.loadOperations(window.__projection.lastSequence);
      const replay=window.__ops.replayBoardOperations(window.__projection,rows);
      if(replay.status!=="complete")throw new Error("browser_realtime_replay_"+replay.status);
      window.__projection=replay.projection;
    });
  },base);
  await Promise.all([setup(pageA),setup(pageB)]);
  const editA=await pageA.evaluate(()=>{
    const before=window.__projection.objects,after=before.map(item=>item.id==="pin-a"?{...item,label:"A from user A"}:item);
    return window.__ops.diffBoardObjects(before,after,window.__projection.revisions,{sessionId:"s",actorId:"user-a",clientId:"client-a",firstClientSequence:1,boardGeneration:1})[0].operation;
  });
  const rowA=await pageA.evaluate(op=>window.appendOperation(op),editA);
  assert.equal(rowA.operation_sequence,1);
  await pageB.waitForFunction(()=>window.__projection?.lastSequence===1);
  const editB=await pageB.evaluate(()=>{
    const before=window.__projection.objects,after=before.map(item=>item.id==="pin-b"?{...item,label:"B from user B"}:item);
    return window.__ops.diffBoardObjects(before,after,window.__projection.revisions,{sessionId:"s",actorId:"user-b",clientId:"client-b",firstClientSequence:1,boardGeneration:1})[0].operation;
  });
  const optimisticB=await pageB.evaluate(op=>{
    const pending={created_at:Date.now(),operation:op};
    const preview=window.__ops.applyOptimisticOperations(window.__projection,[pending]);
    return preview.objects.find(item=>item.id==="pin-b")?.label;
  },editB);
  assert.equal(optimisticB,"B from user B","The originating client must render its optimistic edit before acknowledgement.");
  const rowB=await pageB.evaluate(op=>window.appendOperation(op),editB);
  assert.equal(rowB.operation_sequence,2);
  await pageB.evaluate(row=>{
    const replay=window.__ops.replayBoardOperations(window.__projection,[row]);
    if(replay.status!=="complete")throw new Error("browser_origin_ack_replay_"+replay.status);
    window.__projection=replay.projection;
  },rowB);
  await pageA.waitForFunction(()=>window.__projection?.lastSequence===2);
  const boardA=await pageA.evaluate(()=>window.__projection.objects);
  const boardB=await pageB.evaluate(()=>window.__projection.objects);
  assert.deepEqual(boardA,boardB);
  assert.equal(boardA.find(item=>item.id==="pin-a").label,"A from user A");
  assert.equal(boardA.find(item=>item.id==="pin-b").label,"B from user B");

  const duplicate=await pageA.evaluate(op=>window.appendOperation(op),editA);
  assert.equal(duplicate.operation_sequence,1,"Duplicate delivery must return the original server sequence.");
  assert.equal(journal.length,2,"Duplicate delivery must not append a second row.");

  const reordered=await pageA.evaluate(async()=>{
    const rows=await window.loadOperations(0);
    const later=window.__ops.replayBoardOperations(window.__ops.projectionFromSnapshot([{id:"pin-a",kind:"pin",label:"A"},{id:"pin-b",kind:"pin",label:"B"}],0,1,{"pin-a":0,"pin-b":0}),[rows[1]]);
    const recovered=window.__ops.replayBoardOperations(window.__ops.projectionFromSnapshot([{id:"pin-a",kind:"pin",label:"A"},{id:"pin-b",kind:"pin",label:"B"}],0,1,{"pin-a":0,"pin-b":0}),[rows[1],rows[0]]);
    return {gap:later.status,recovered:recovered.status,sequence:recovered.projection.lastSequence};
  });
  assert.equal(reordered.gap,"gap");
  assert.equal(reordered.recovered,"complete");
  assert.equal(reordered.sequence,2);

  const concurrentA={...editA,op_id:randomUUID(),client_sequence:2,payload:{label:"A concurrent one"},base_revision:1};
  const concurrentB={...editA,op_id:randomUUID(),actor_id:"user-b",client_id:"client-b",client_sequence:2,payload:{label:"A concurrent two"},base_revision:1};
  const accepted=await pageA.evaluate(op=>window.appendOperation(op),concurrentA);
  assert.equal(accepted.object_revision,2);
  const conflict=await pageB.evaluate(async op=>{try{await window.appendOperation(op);return "accepted";}catch(error){return error.message;}},concurrentB);
  assert.equal(conflict,"object_revision_conflict","Same-object stale edits must be rejected and remain recoverable.");

  const offlinePending=await pageA.evaluate(()=>{
    const before=window.__projection.objects,after=before.map(item=>item.id==="pin-b"?{...item,label:"Offline draft"}:item);
    const pending=window.__ops.diffBoardObjects(before,after,window.__projection.revisions,{sessionId:"s",actorId:"user-a",clientId:"client-a",firstClientSequence:3,boardGeneration:1});
    window.__ops.writePendingOperationQueue(window.localStorage,"operation-queue",pending);
    return pending[0].operation.op_id;
  });
  await pageA.reload();
  await pageA.goto(baseUrl);
  const recoveredQueue=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    return ops.readPendingOperationQueue(window.localStorage,"operation-queue");
  });
  assert.equal(recoveredQueue.length,1,"Pending offline edit must survive a page reload.");
  assert.equal(recoveredQueue[0].operation.op_id,offlinePending);
  const ack=await pageA.evaluate(op=>window.appendOperation(op),recoveredQueue[0].operation);
  assert.ok(ack.operation_sequence>0);
  const afterAck=await pageA.evaluate(async(op)=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    const rows=await window.loadOperations(0);
    const remaining=ops.removeAcceptedPendingOperations(ops.readPendingOperationQueue(window.localStorage,"operation-queue"),new Set(rows.map(row=>row.op_id)));
    ops.writePendingOperationQueue(window.localStorage,"operation-queue",remaining);
    return remaining.length;
  },recoveredQueue[0].operation);
  assert.equal(afterAck,0,"Queue item is removed only after the accepted operation is visible in the journal.");

  // Simulate a server commit whose acknowledgement is lost before the client clears its durable queue.
  const lostAckOperation=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    const operation={session_id:"s",op_id:crypto.randomUUID(),actor_id:"user-a",client_id:"client-a",client_sequence:4,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin-b",base_revision:2,payload:{label:"Committed · acknowledgement lost"}};
    ops.writePendingOperationQueue(window.localStorage,"operation-queue",[{created_at:Date.now(),operation}]);
    return operation;
  });
  const committedWithoutAck=await pageA.evaluate(op=>window.appendOperation(op),lostAckOperation);
  await pageA.reload();
  await pageA.goto(baseUrl);
  const lostAckQueue=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    return ops.readPendingOperationQueue(window.localStorage,"operation-queue");
  });
  assert.equal(lostAckQueue.length,1,"A committed operation must remain queued when its acknowledgement is lost.");
  const idempotentRetry=await pageA.evaluate(op=>window.appendOperation(op),lostAckQueue[0].operation);
  assert.equal(idempotentRetry.operation_sequence,committedWithoutAck.operation_sequence);
  assert.equal(journal.filter(row=>row.op_id===lostAckOperation.op_id).length,1,"Lost-ack retry must not append a duplicate operation.");
  const clearedAfterRetry=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    const rows=await window.loadOperations(0);
    const remaining=ops.removeAcceptedPendingOperations(ops.readPendingOperationQueue(window.localStorage,"operation-queue"),new Set(rows.map(row=>row.op_id)));
    ops.writePendingOperationQueue(window.localStorage,"operation-queue",remaining);
    return remaining.length;
  });
  assert.equal(clearedAfterRetry,0,"The durable queue clears only after idempotent acknowledgement recovery.");

  const checkpoint=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    const rows=await window.loadOperations(0);
    const latest=ops.replayBoardOperations(ops.projectionFromSnapshot([{id:"pin-a",kind:"pin",label:"A"},{id:"pin-b",kind:"pin",label:"B"}],0,1,{"pin-a":0,"pin-b":0}),rows);
    if(latest.status!=="complete")throw new Error("checkpoint_source_replay_"+latest.status);
    const snap=ops.projectionFromSnapshot(latest.projection.objects,latest.projection.lastSequence,1,latest.projection.revisions);
    const resumed=ops.replayBoardOperations(snap,rows);
    const next={session_id:"s",operation_sequence:snap.lastSequence+1,op_id:"after-checkpoint",actor_id:"user-a",client_id:"client-a",client_sequence:5,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin-a",object_revision:3,payload:{label:"After checkpoint"},accepted_at:new Date().toISOString()};
    const continued=ops.replayBoardOperations(snap,[next]);
    return {last:snap.lastSequence,ignored:resumed.ignored,status:resumed.status,continued:continued.status,label:continued.projection.objects.find(item=>item.id==="pin-a")?.label};
  });
  assert.equal(checkpoint.last,5);
  assert.equal(checkpoint.status,"complete");
  assert.equal(checkpoint.continued,"complete");
  assert.equal(checkpoint.label,"After checkpoint");

  const generation=await pageA.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    const stale=ops.projectionFromSnapshot([{id:"pin-a",kind:"pin",label:"A"}],3,1,{"pin-a":2});
    const op={session_id:"s",operation_sequence:4,op_id:"old-generation",actor_id:"u",client_id:"c",client_sequence:1,board_generation:2,schema_version:1,operation_type:"update",object_id:"pin-a",object_revision:3,payload:{label:"stale"},accepted_at:new Date().toISOString()};
    return ops.replayBoardOperations(stale,[op]).status;
  });
  assert.equal(generation,"generation_mismatch");

  await pageB.waitForFunction(()=>window.__projection?.lastSequence===5);
  const revokedPending=await pageB.evaluate(()=>{
    const before=window.__projection.objects;
    const after=before.map(item=>item.id==="pin-b"?{...item,label:"Pending after revoke"}:item);
    const pending=window.__ops.diffBoardObjects(before,after,window.__projection.revisions,{sessionId:"s",actorId:"user-b",clientId:"client-b",firstClientSequence:3,boardGeneration:1});
    window.__ops.writePendingOperationQueue(window.localStorage,"revoked-queue",pending);
    return pending[0].operation;
  });
  revokedActors.add("user-b");
  const revokedResult=await pageB.evaluate(async operation=>{
    try{await window.appendOperation(operation);return "accepted";}
    catch(error){return error.message;}
  },revokedPending);
  assert.equal(revokedResult,"board_edit_not_authorized","A revoked editor cannot submit a previously pending operation.");
  const preservedAfterRevoke=await pageB.evaluate(async()=>{
    const ops=await import("/src/lib/strat-meet/operations.ts");
    return ops.readPendingOperationQueue(window.localStorage,"revoked-queue");
  });
  assert.equal(preservedAfterRevoke.length,1,"Access revocation must not silently discard unresolved pending work.");
  console.log("SIMULATED TWO-BROWSER CHECKS PASSED (in-memory journal; not live Supabase): independent edits, event replay, duplicate idempotency, reordered/gap recovery, same-object conflict, offline queue reload, lost-ack retry, post-ack cleanup, checkpoint/generation guards and pending-work preservation after simulated access revocation.");
  await contextA.close();await contextB.close();
}finally{await browser.close();}
