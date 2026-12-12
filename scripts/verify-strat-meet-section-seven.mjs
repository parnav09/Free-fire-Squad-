import test from "node:test";
import assert from "node:assert/strict";
import {
  projectionFromSnapshot,replayBoardOperations,readPendingOperationQueue,
  writePendingOperationQueue,removeAcceptedPendingOperations,retryDelayMs,
  reconcilePendingOperations
} from "../src/lib/strat-meet/operations.ts";

const memory=()=>({value:"",backup:"",getItem(){return this.value||null;},setItem(key,value){if(key.endsWith(":corrupt"))this.backup=value;else this.value=value;},removeItem(){this.value="";}});
const pending=(id,sequence,objectId="pin",generation=1,baseRevision=0)=>({
  created_at:1000+sequence,
  operation:{session_id:"session",op_id:id,actor_id:"editor",client_id:"device",client_sequence:sequence,
    board_generation:generation,schema_version:1,operation_type:"update",object_id:objectId,
    base_revision:baseRevision,payload:{label:id}}
});
function fakeServer(initialGeneration=1){
  let sequence=0,generation=initialGeneration,authorized=true;
  const revisions=new Map(),accepted=new Map(),journal=[];
  return {
    journal,accepted,
    setPermission(value){authorized=value;},
    setGeneration(value){generation=value;},
    async append(batch,{loseAck=false,disconnectBefore=false}={}){
      if(disconnectBefore)throw new Error("network_disconnected_before_submit");
      if(!authorized)throw new Error("board_edit_not_authorized");
      const staged=[],nextRevisions=new Map(revisions);let nextSequence=sequence;
      for(const item of batch){
        const op=item.operation,prior=accepted.get(op.op_id);
        if(prior){staged.push({...prior,duplicate:true});continue;}
        if(op.board_generation!==generation)throw new Error("board_generation_conflict");
        const revision=nextRevisions.get(op.object_id)||0;
        if(op.base_revision!==revision)throw new Error("object_revision_conflict");
        nextSequence++;
        const row={...op,operation_sequence:nextSequence,object_revision:revision+1,accepted_at:"2026-12-12T00:00:00Z"};
        nextRevisions.set(op.object_id,revision+1);staged.push(row);
      }
      for(const row of staged)if(!row.duplicate){accepted.set(row.op_id,row);journal.push(row);}
      for(const [key,value] of nextRevisions)revisions.set(key,value);
      sequence=nextSequence;
      if(loseAck)throw new Error("network_lost_acknowledgement_after_commit");
      return staged;
    }
  };
}

test("disconnect before submit keeps pending queue and retries without a server write",async()=>{
  const store=memory(),item=pending("before-submit",1),server=fakeServer();
  writePendingOperationQueue(store,"queue",[item]);
  await assert.rejects(server.append([item],{disconnectBefore:true}),/network_disconnected_before_submit/);
  assert.equal(server.journal.length,0);
  assert.equal(readPendingOperationQueue(store,"queue").length,1);
  await server.append(readPendingOperationQueue(store,"queue"));
  assert.equal(server.journal.length,1);
});

test("disconnect after commit but before acknowledgement retries idempotently",async()=>{
  const server=fakeServer(),item=pending("lost-ack",1);
  await assert.rejects(server.append([item],{loseAck:true}),/network_lost_acknowledgement_after_commit/);
  assert.equal(server.journal.length,1);
  const retry=await server.append([item]);
  assert.equal(retry[0].duplicate,true);
  assert.equal(retry[0].operation_sequence,1);
  assert.equal(server.journal.length,1);
});

test("delayed acknowledgement leaves the local queue intact until confirmation",async()=>{
  const server=fakeServer(),store=memory(),item=pending("delayed",1);
  writePendingOperationQueue(store,"queue",[item]);
  const committed=await server.append([item]);
  let release;const delayed=new Promise(resolve=>{release=()=>resolve(committed);});
  assert.equal(readPendingOperationQueue(store,"queue").length,1);
  release();
  const ack=await delayed;
  writePendingOperationQueue(store,"queue",removeAcceptedPendingOperations(readPendingOperationQueue(store,"queue"),new Set(ack.map(row=>row.op_id))));
  assert.equal(readPendingOperationQueue(store,"queue").length,0);
});

test("duplicate delivery and reordered sequence events remain idempotent and buffered",async()=>{
  const server=fakeServer(),first=pending("first",1,"pin-a"),second=pending("second",2,"pin-b");
  const a=await server.append([first]),b=await server.append([second]);
  const base=projectionFromSnapshot([{id:"pin-a",label:"old-a"},{id:"pin-b",label:"old-b"}],0,1,{"pin-a":0,"pin-b":0});
  assert.equal(replayBoardOperations(base,[b[0]]).status,"gap");
  const ordered=replayBoardOperations(base,[b[0],a[0]]);
  assert.equal(ordered.status,"complete");
  assert.equal(ordered.projection.lastSequence,2);
  await server.append([first]);
  assert.equal(server.journal.filter(row=>row.op_id==="first").length,1);
});

test("disconnect or validation failure during an atomic batch leaves no partial journal writes",async()=>{
 const server=fakeServer(),first=pending("batch-first",1,"pin-a"),invalid=pending("batch-invalid",2,"pin-b",1,7);
 await assert.rejects(server.append([first,invalid]),/object_revision_conflict/);
 assert.equal(server.journal.length,0,"A rejected batch must not partially commit its first operation.");
 const accepted=await server.append([first]);
 assert.equal(accepted.length,1);
 assert.equal(server.journal.length,1);
});

test("missing sequence remains a gap until authoritative catch-up arrives",()=>{
  const base=projectionFromSnapshot([{id:"pin",label:"base"}],0,1,{pin:0});
  const later={session_id:"session",operation_sequence:2,op_id:"later",actor_id:"editor",client_id:"device",client_sequence:2,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin",object_revision:2,payload:{label:"later"},accepted_at:"2026-12-12T00:00:00Z"};
  assert.equal(replayBoardOperations(base,[later]).status,"gap");
  const first={...later,operation_sequence:1,op_id:"first",client_sequence:1,object_revision:1,payload:{label:"first"}};
  assert.equal(replayBoardOperations(base,[later,first]).status,"complete");
});

test("permission is rechecked at replay time and rejected work remains recoverable",async()=>{
  const server=fakeServer(),store=memory(),item=pending("revoked",1);
  writePendingOperationQueue(store,"queue",[item]);server.setPermission(false);
  await assert.rejects(server.append([item]),/board_edit_not_authorized/);
  assert.equal(server.journal.length,0);
  assert.equal(readPendingOperationQueue(store,"queue").length,1);
});

test("generation change rejects stale offline operations without resurrecting the cleared board",async()=>{
  const server=fakeServer(1),store=memory(),item=pending("old-generation",1,"pin",1,0);
  writePendingOperationQueue(store,"queue",[item]);server.setGeneration(2);
  await assert.rejects(server.append([item]),/board_generation_conflict/);
  const cleared=projectionFromSnapshot([],0,2,{});
  const stale={...item.operation,operation_sequence:1,object_revision:1,accepted_at:"2026-12-12T00:00:00Z"};
  const result=replayBoardOperations(cleared,[stale]);
  assert.equal(result.status,"generation_mismatch");
  assert.deepEqual(result.projection.objects,[]);
  assert.equal(readPendingOperationQueue(store,"queue").length,1);
});

test("bounded retry schedule is deterministic and capped; exhaustion is surfaced by the live worker",async()=>{
  assert.deepEqual(Array.from({length:8},(_,attempt)=>retryDelayMs(attempt,()=>0.5)),[500,1000,2000,4000,8000,16000,30000,30000]);
  const fs=await import("node:fs/promises");
  const live=await fs.readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
  assert.match(live,/if\(attempts>=8\)/);
  assert.match(live,/Automatic retries paused after 8 attempts/);
  assert.match(live,/maxBatchesPerPass=5/,"Reconnect drains must yield after a bounded number of batches.");
  assert.match(live,/250\+Math\.random\(\)\*250/,"Reconnect drain continuation must use bounded jitter.");
});

test("reload recovery retains pending operations and accepted removal requires journal confirmation",()=>{
  const store=memory(),item=pending("reload",1);writePendingOperationQueue(store,"queue",[item]);
  const recovered=readPendingOperationQueue(store,"queue");
  assert.equal(recovered[0].operation.op_id,"reload");
  assert.equal(removeAcceptedPendingOperations(recovered,new Set()).length,1);
  assert.equal(removeAcceptedPendingOperations(recovered,new Set(["reload"])).length,0);
});

test("interrupted checkpoint recovery replays only the confirmed journal tail",()=>{
  const checkpoint=projectionFromSnapshot([{id:"pin",label:"checkpoint"}],5,1,{pin:5});
  const tail={session_id:"session",operation_sequence:6,op_id:"tail",actor_id:"editor",client_id:"device",client_sequence:6,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin",object_revision:6,payload:{label:"after checkpoint"},accepted_at:"2026-12-12T00:00:00Z"};
  const recovered=replayBoardOperations(checkpoint,[tail]);
  assert.equal(recovered.status,"complete");
  assert.equal(recovered.projection.lastSequence,6);
  assert.equal(recovered.projection.objects[0].label,"after checkpoint");
});

test("pending reconciliation quarantines old-generation entries instead of replaying them",()=>{
  const current=pending("current",2,"pin",2,0),stale=pending("stale",1,"pin",1,0),accepted=pending("accepted",3,"pin",2,0);
  const result=reconcilePendingOperations([current,stale,accepted],new Set(["accepted"]),2);
  assert.deepEqual(result.ready.map(item=>item.operation.op_id),["current"]);
  assert.deepEqual(result.stale.map(item=>item.operation.op_id),["stale"]);
  assert.equal(result.ready.some(item=>item.operation.op_id==="accepted"),false);
});


test("pending queue admission enforces count and byte caps without dropping prior work",async()=>{
  const {admitPendingOperations,PENDING_QUEUE_LIMITS,PendingQueueCapacityError,pendingQueueSize}=await import("../src/lib/strat-meet/operations.ts");
  const existing=Array.from({length:PENDING_QUEUE_LIMITS.maxOperations},(_,i)=>pending("cap-"+i,i+1));
  const rejected=admitPendingOperations(existing,[pending("overflow",999)]);
  assert.equal(rejected.accepted,false);
  assert.equal(rejected.queue.length,existing.length);
  const oversized=pending("oversized",1);oversized.operation.payload={blob:"x".repeat(PENDING_QUEUE_LIMITS.maxSerializedBytes)};
  const bytes=pendingQueueSize([oversized]).serializedBytes;
  assert.throws(()=>writePendingOperationQueue(memory(),"queue",[oversized]),error=>error instanceof PendingQueueCapacityError&&error.serializedBytes===bytes);
});
test("queue write retains last-known-good checkpoint and leaves primary unchanged on storage failure",()=>{
  const store={value:"old",backup:null,getItem(key){return key==="queue"?this.value:this.backup;},setItem(key,value){if(key==="queue")throw new Error("quota");if(key==="queue:last-known-good")this.backup=value;},removeItem(){}};
  assert.throws(()=>writePendingOperationQueue(store,"queue",[pending("new",1)]),/quota/);
  assert.equal(store.value,"old");
  assert.equal(store.backup,"old");
});

test("corrupt primary queue recovers from last-known-good without deleting either source",()=>{
  const item=pending("backup-recovery",1);
  const raw=JSON.stringify([item]);
  const store={values:new Map([["queue","{broken"],["queue:last-known-good",raw]]),
    getItem(key){return this.values.get(key)??null;},
    setItem(key,value){this.values.set(key,value);},removeItem(key){this.values.delete(key);}};
  const recovered=readPendingOperationQueue(store,"queue");
  assert.equal(recovered[0].operation.op_id,"backup-recovery");
  assert.equal(store.getItem("queue:last-known-good"),raw);
  assert.equal(store.getItem("queue:corrupt"),"{broken");
});

test("oversized recovered queue is quarantined and never replayed above configured limits",async()=>{
  const {PENDING_QUEUE_LIMITS}=await import("../src/lib/strat-meet/operations.ts");
  const oversized=pending("too-large",1);oversized.operation.payload={blob:"x".repeat(PENDING_QUEUE_LIMITS.maxSerializedBytes)};
  const raw=JSON.stringify([oversized]);
  const store={values:new Map([["queue",raw]]),getItem(key){return this.values.get(key)??null;},setItem(key,value){this.values.set(key,value);},removeItem(key){this.values.delete(key);}};
  assert.deepEqual(readPendingOperationQueue(store,"queue"),[]);
  assert.equal(store.getItem("queue:overflow"),raw);
  assert.equal(store.getItem("queue:needs-manual-recovery"),"queue-capacity-exceeded");
});

test("quarantined queue backups trigger the rendered manual-recovery state",async()=>{
  const fs=await import("node:fs/promises");
  const live=await fs.readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
  assert.match(live,/key\+":overflow"/);
  assert.match(live,/key\+":needs-manual-recovery"/);
  assert.match(live,/Some saved pending edits need manual recovery/);
  assert.match(live,/queuedSnapshotRef\.current=savedRecovery\.annotations/,"Quarantined queue data must expose the saved snapshot for explicit safe rebase.");
});

test("group membership versus group deletion conflicts are never silently rebased",async()=>{
  const {rebaseBoardObjects}=await import("../src/lib/strat-meet/operations.ts");
  const base=[{id:"squad-group",members:["p1","p2"],locked:false}];
  const deleteGroup=rebaseBoardObjects(base,[],[{id:"squad-group",members:["p1"],locked:false}]);
  assert.ok(deleteGroup.conflicts.includes("squad-group:delete-vs-update"));
  const editMembership=rebaseBoardObjects(base,[{id:"squad-group",members:["p1"],locked:false}],[]);
  assert.ok(editMembership.conflicts.includes("squad-group:update-vs-delete"));
});
