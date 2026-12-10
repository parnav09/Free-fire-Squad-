import test from "node:test";
import assert from "node:assert/strict";
import { projectionFromSnapshot, replayBoardOperations, enqueuePendingOperation, reconcilePendingOperations, readPendingOperationQueue, writePendingOperationQueue, removeAcceptedPendingOperations, applyOptimisticOperation, diffBoardObjects, applyOptimisticOperations, retryDelayMs } from "../src/lib/strat-meet/operations.ts";
const op=(sequence,revision,type,payload,id="obj")=>({session_id:"s",operation_sequence:sequence,op_id:"op"+sequence,actor_id:"u",client_id:"c",client_sequence:sequence,board_generation:1,schema_version:1,operation_type:type,object_id:id,object_revision:revision,payload,accepted_at:"2026-01-01T00:00:00Z"});
test("legacy snapshot hydrates as checkpoint base",()=>{const snapshot=[{id:"a",kind:"pin",x:.2,y:.3,label:"A"}];const p=projectionFromSnapshot(snapshot,4,1,{a:3});assert.deepEqual(p.objects,snapshot);assert.equal(p.lastSequence,4);assert.equal(p.revisions.a,3);});
test("ordered replay applies contiguous operations deterministically",()=>{const r=replayBoardOperations(projectionFromSnapshot([],0,1),[op(2,2,"update",{label:"B"}),op(1,1,"create",{id:"obj",kind:"pin",x:.1,y:.1,label:"A"})]);assert.equal(r.status,"complete");assert.equal(r.projection.objects[0].label,"B");});
test("duplicate and checkpointed operations are ignored",()=>{const r=replayBoardOperations(projectionFromSnapshot([{id:"obj",label:"A"}],1,1),[op(1,1,"create",{id:"obj",label:"A"}),op(1,1,"create",{id:"obj",label:"A"})]);assert.equal(r.ignored,2);assert.equal(r.projection.objects.length,1);});
test("out-of-order gaps are buffered and not applied",()=>{const r=replayBoardOperations(projectionFromSnapshot([],0,1),[op(2,2,"update",{label:"B"}),op(3,3,"delete",{})]);assert.equal(r.status,"gap");assert.equal(r.applied,0);});
test("generation mismatch preserves base projection",()=>{const base=projectionFromSnapshot([],0,1);const r=replayBoardOperations(base,[{...op(1,1,"create",{id:"obj"}),board_generation:2}]);assert.equal(r.status,"generation_mismatch");assert.deepEqual(r.projection,base);});
test("object revision mismatch fails closed",()=>{const base=projectionFromSnapshot([{id:"obj",label:"A"}],0,1);const r=replayBoardOperations(base,[op(1,2,"update",{label:"B"})]);assert.equal(r.status,"revision_conflict");assert.equal(r.projection.objects[0].label,"A");});
test("optimistic application updates the local projection",()=>{const item={operation:{...op(1,1,"create",{id:"obj",label:"Local"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};const next=applyOptimisticOperation(projectionFromSnapshot([],0,1),item);assert.equal(next.objects[0].label,"Local");});
test("pending queue persists, deduplicates, and separates stale generations",()=>{const item={operation:{...op(1,1,"update",{label:"B"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};let queue=enqueuePendingOperation([],item);queue=enqueuePendingOperation(queue,item);const memory={value:"",getItem(){return this.value||null;},setItem(_k,v){this.value=v;},removeItem(){this.value="";}};writePendingOperationQueue(memory,"k",queue);const loaded=readPendingOperationQueue(memory,"k");assert.equal(loaded.length,1);assert.equal(removeAcceptedPendingOperations(loaded,new Set(["op1"])).length,0);const r=reconcilePendingOperations(loaded,new Set(),2);assert.equal(r.stale.length,1);});

test("editor diff creates, patches, deletes and reorders objects deterministically",()=>{
 const before=[{id:"a",kind:"pin",label:"A",x:.1},{id:"b",kind:"pin",label:"B",x:.2}];
 const after=[{id:"b",kind:"pin",label:"B2",x:.3},{id:"c",kind:"pin",label:"C",x:.4}];
 const ops=diffBoardObjects(before,after,{a:1,b:2},{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:10});
 assert.ok(ops.some(x=>x.operation.operation_type==="delete"&&x.operation.object_id==="a"));
 assert.ok(ops.some(x=>x.operation.operation_type==="update"&&x.operation.object_id==="b"));
 assert.ok(ops.some(x=>x.operation.operation_type==="create"&&x.operation.object_id==="c"));
 assert.ok(ops.every((x,i)=>x.operation.client_sequence===i+1));
});
test("two users can edit separate objects and replay in server sequence order",()=>{
 const base=projectionFromSnapshot([{id:"a",label:"A"},{id:"b",label:"B"}],0,1,{a:0,b:0});
 const opA={...op(1,1,"update",{label:"A1"},"a"),actor_id:"user-a"};
 const opB={...op(2,1,"update",{label:"B1"},"b"),actor_id:"user-b"};
 const r=replayBoardOperations(base,[opB,opA]);
 assert.equal(r.status,"complete");assert.equal(r.projection.objects.find(x=>x.id==="a").label,"A1");assert.equal(r.projection.objects.find(x=>x.id==="b").label,"B1");
});
test("same-object concurrent stale revision is rejected without mutating projection",()=>{
 const base=projectionFromSnapshot([{id:"a",label:"A"}],0,1,{a:0});
 const r=replayBoardOperations(base,[op(1,1,"update",{label:"A1"},"a"),op(2,1,"update",{label:"A2"},"a")]);
 assert.equal(r.status,"revision_conflict");assert.equal(r.projection.objects[0].label,"A");
});
test("reordered delivery recovers when missing sequence arrives",()=>{
 const base=projectionFromSnapshot([{id:"a",label:"A"}],0,1,{a:0});
 const later=op(2,2,"update",{label:"A2"},"a"), first=op(1,1,"update",{label:"A1"},"a");
 const gap=replayBoardOperations(base,[later]);assert.equal(gap.status,"gap");
 const recovered=replayBoardOperations(base,[later,first]);assert.equal(recovered.status,"complete");assert.equal(recovered.projection.objects[0].label,"A2");
});
test("pending retry uses bounded exponential backoff with jitter",()=>{
 assert.equal(retryDelayMs(0,()=>0),375);assert.equal(retryDelayMs(0,()=>1),625);assert.ok(retryDelayMs(20,()=>.5)<=30000);
});
test("checkpoint projection resumes strictly after checkpoint sequence",()=>{
 const base=projectionFromSnapshot([{id:"a",label:"A1"}],7,1,{a:1});
 const r=replayBoardOperations(base,[op(7,1,"update",{label:"A1"},"a"),op(8,2,"update",{label:"A2"},"a")]);
 assert.equal(r.ignored,1);assert.equal(r.projection.lastSequence,8);assert.equal(r.projection.objects[0].label,"A2");
});

test("optimistic editor diff projects create/update/delete/reorder changes",()=>{
 const before=[{id:"a",label:"A"},{id:"b",label:"B"}];
 const after=[{id:"b",label:"B2"},{id:"c",label:"C"}];
 const base=projectionFromSnapshot(before,0,1,{a:1,b:2});
 const pending=diffBoardObjects(before,after,base.revisions,{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:10});
 const optimistic=applyOptimisticOperations(base,pending);
 assert.deepEqual(optimistic.objects.map(x=>x.id),["b","c"]);
 assert.equal(optimistic.objects[0].label,"B2");
 assert.equal(optimistic.objects[1].label,"C");
});
test("pending queue retains retry attempt count after reload",()=>{
 const item={operation:{...op(1,1,"update",{label:"B"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1,attempts:4};
 const memory={value:"",getItem(){return this.value||null;},setItem(_k,v){this.value=v;},removeItem(){this.value="";}};
 writePendingOperationQueue(memory,"k",[item]);
 const loaded=readPendingOperationQueue(memory,"k");
 assert.equal(loaded[0].attempts,4);
});

test("malformed pending queue entries are quarantined for recovery",()=>{
 const memory={value:"",quarantine:"",getItem(){return this.value||null;},setItem(k,v){if(k.endsWith(":invalid"))this.quarantine=v;else this.value=v;},removeItem(){this.value="";}};
 memory.value=JSON.stringify([{broken:true}]);
 assert.deepEqual(readPendingOperationQueue(memory,"k"),[]);
 assert.equal(JSON.parse(memory.quarantine).length,1);
});

test("checkpoint hydration retains deleted-object tombstone revisions",()=>{
 const base=projectionFromSnapshot([],12,1,{deleted:4});
 assert.equal(base.revisions.deleted,4);
 assert.equal(base.tombstones.deleted,4);
});
test("retry jitter never exceeds the configured hard cap",()=>{
 assert.equal(retryDelayMs(99,()=>1),30000);
});

test("removed optional object fields become valid null patches",()=>{
 const before=[{id:"a",label:"A",groupId:"g"}],after=[{id:"a",label:"A"}];
 const pending=diffBoardObjects(before,after,{a:1},{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:1});
 assert.equal(pending[0].operation.payload.groupId,null);
 assert.equal("__unset" in pending[0].operation.payload,false);
});

test("newly created objects inserted at the front receive reorder operations",()=>{
 const before=[{id:"a",label:"A"},{id:"b",label:"B"}];
 const after=[{id:"c",label:"C"},{id:"a",label:"A"},{id:"b",label:"B"}];
 const base=projectionFromSnapshot(before,0,1,{a:0,b:0});
 const pending=diffBoardObjects(before,after,base.revisions,{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:1});
 const optimistic=applyOptimisticOperations(base,pending);
 assert.deepEqual(optimistic.objects.map(item=>item.id),["c","a","b"]);
 assert.ok(pending.some(item=>item.operation.operation_type==="reorder"&&item.operation.object_id==="c"));
});
