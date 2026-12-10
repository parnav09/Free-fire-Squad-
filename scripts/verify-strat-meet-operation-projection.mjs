import test from "node:test";
import assert from "node:assert/strict";
import { projectionFromSnapshot, replayBoardOperations, enqueuePendingOperation, reconcilePendingOperations } from "../src/lib/strat-meet/operations.ts";

const op=(sequence:number,revision:number,type:"create"|"update"|"delete",payload:Record<string,unknown>,id="obj"):any=>({
 session_id:"s",operation_sequence:sequence,op_id:"op"+sequence,actor_id:"u",client_id:"c",client_sequence:sequence,
 board_generation:1,schema_version:1,operation_type:type,object_id:id,object_revision:revision,payload,accepted_at:"2026-01-01T00:00:00Z"
});

test("legacy snapshot hydrates as checkpoint base and remains unchanged",()=>{
 const snapshot=[{id:"a",kind:"pin",x:.2,y:.3,label:"A"}];
 const projection=projectionFromSnapshot(snapshot,4,1);
 assert.deepEqual(projection.objects,snapshot); assert.equal(projection.lastSequence,4); assert.equal(projection.generation,1);
});
test("replay is deterministic and applies contiguous ordered operations",()=>{
 const base=projectionFromSnapshot([],0,1);
 const result=replayBoardOperations(base,[op(2,2,"update",{label:"B"}),op(1,1,"create",{id:"obj",kind:"pin",x:.1,y:.1,label:"A"})]);
 assert.equal(result.status,"complete"); assert.equal(result.projection.lastSequence,2); assert.equal(result.projection.objects[0].label,"B");
});
test("duplicate and already-checkpointed operations are ignored",()=>{
 const base=projectionFromSnapshot([{id:"obj",label:"A"}],1,1);
 const result=replayBoardOperations(base,[op(1,1,"create",{id:"obj",label:"A"}),op(1,1,"create",{id:"obj",label:"A"})]);
 assert.equal(result.ignored,2); assert.equal(result.projection.objects.length,1);
});
test("out-of-order delivery is buffered and never applied across a gap",()=>{
 const base=projectionFromSnapshot([],0,1);
 const result=replayBoardOperations(base,[op(2,2,"update",{label:"B"}),op(3,3,"delete",{})]);
 assert.equal(result.status,"gap"); assert.equal(result.applied,0); assert.equal(result.projection.lastSequence,0);
});
test("generation mismatch safely preserves the base projection",()=>{
 const base=projectionFromSnapshot([],0,1), stale={...op(1,1,"create",{id:"obj"}),board_generation:2};
 const result=replayBoardOperations(base,[stale]);
 assert.equal(result.status,"generation_mismatch"); assert.deepEqual(result.projection,base);
});
test("object revision mismatch fails closed without partial projection",()=>{
 const base=projectionFromSnapshot([{id:"obj",label:"A"}],0,1);
 const result=replayBoardOperations(base,[op(1,2,"update",{label:"B"})]);
 assert.equal(result.status,"revision_conflict"); assert.equal(result.projection.objects[0].label,"A");
});
test("pending queue is idempotent and stale generations are separated",()=>{
 const item:any={operation:{...op(1,1,"update",{label:"B"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};
 const queue=enqueuePendingOperation([],item);
 assert.equal(enqueuePendingOperation(queue,item).length,1);
 const result=reconcilePendingOperations(queue,new Set(),2);
 assert.equal(result.ready.length,0); assert.equal(result.stale.length,1);
});
