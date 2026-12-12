import test from "node:test";
import assert from "node:assert/strict";
import { projectionFromSnapshot, replayBoardOperations, enqueuePendingOperation, reconcilePendingOperations, readPendingOperationQueue, writePendingOperationQueue, removeAcceptedPendingOperations, partitionPendingOperationsBySession, rebaseBoardObjects, applyOptimisticOperation, diffBoardObjects, applyOptimisticOperations, retryDelayMs } from "../src/lib/strat-meet/operations.ts";
import { createStratMeetChannel } from "../src/lib/strat-meet/realtime.ts";
const op=(sequence,revision,type,payload,id="obj")=>({session_id:"s",operation_sequence:sequence,op_id:"op"+sequence,actor_id:"u",client_id:"c",client_sequence:sequence,board_generation:1,schema_version:1,operation_type:type,object_id:id,object_revision:revision,payload,accepted_at:"2026-01-01T00:00:00Z"});
test("legacy snapshot hydrates as checkpoint base",()=>{const snapshot=[{id:"a",kind:"pin",x:.2,y:.3,label:"A"}];const p=projectionFromSnapshot(snapshot,4,1,{a:3});assert.deepEqual(p.objects,snapshot);assert.equal(p.lastSequence,4);assert.equal(p.revisions.a,3);});
test("ordered replay applies contiguous operations deterministically",()=>{const r=replayBoardOperations(projectionFromSnapshot([],0,1),[op(2,2,"update",{label:"B"}),op(1,1,"create",{id:"obj",kind:"pin",x:.1,y:.1,label:"A"})]);assert.equal(r.status,"complete");assert.equal(r.projection.objects[0].label,"B");});
test("duplicate and checkpointed operations are ignored",()=>{const r=replayBoardOperations(projectionFromSnapshot([{id:"obj",label:"A"}],1,1),[op(1,1,"create",{id:"obj",label:"A"}),op(1,1,"create",{id:"obj",label:"A"})]);assert.equal(r.ignored,2);assert.equal(r.projection.objects.length,1);});
test("out-of-order gaps are buffered and not applied",()=>{const r=replayBoardOperations(projectionFromSnapshot([],0,1),[op(2,2,"update",{label:"B"}),op(3,3,"delete",{})]);assert.equal(r.status,"gap");assert.equal(r.applied,0);});
test("generation mismatch preserves base projection",()=>{const base=projectionFromSnapshot([],0,1);const r=replayBoardOperations(base,[{...op(1,1,"create",{id:"obj"}),board_generation:2}]);assert.equal(r.status,"generation_mismatch");assert.deepEqual(r.projection,base);});
test("object revision mismatch fails closed",()=>{const base=projectionFromSnapshot([{id:"obj",label:"A"}],0,1);const r=replayBoardOperations(base,[op(1,2,"update",{label:"B"})]);assert.equal(r.status,"revision_conflict");assert.equal(r.projection.objects[0].label,"A");});
test("optimistic application updates the local projection",()=>{const item={operation:{...op(1,1,"create",{id:"obj",label:"Local"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};const next=applyOptimisticOperation(projectionFromSnapshot([],0,1),item);assert.equal(next.objects[0].label,"Local");});
test("pending queue persists, deduplicates, and separates stale generations",()=>{const item={operation:{...op(1,1,"update",{label:"B"}),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};let queue=enqueuePendingOperation([],item);queue=enqueuePendingOperation(queue,item);const memory={value:"",getItem(){return this.value||null;},setItem(_k,v){this.value=v;},removeItem(){this.value="";}};writePendingOperationQueue(memory,"k",queue);const loaded=readPendingOperationQueue(memory,"k");assert.equal(loaded.length,1);assert.equal(removeAcceptedPendingOperations(loaded,new Set(["op1"])).length,0);const r=reconcilePendingOperations(loaded,new Set(),2);assert.equal(r.stale.length,1);});

test("unparseable pending queue data is retained in recovery backups",()=>{
 const values=new Map([["corrupt","{not-json"],["invalid",JSON.stringify([{created_at:1,operation:{op_id:"valid",client_sequence:1}},{broken:true}])]]);
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 assert.deepEqual(readPendingOperationQueue(storage,"corrupt"),[]);
 assert.equal(values.get("corrupt"),"{not-json","The original corrupt queue must remain untouched.");
 assert.equal(values.get("corrupt:corrupt"),"{not-json","The raw corrupt queue must be backed up.");
 const valid=readPendingOperationQueue(storage,"invalid");
 assert.equal(valid.length,1);
 assert.deepEqual(JSON.parse(values.get("invalid:invalid")),[{broken:true}]);
 assert.ok(values.has("invalid"),"The original queue remains available until manual recovery.");
});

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

test("removed optional object fields are explicitly unset in reversible patches",()=>{
 const before=[{id:"a",label:"A",groupId:"g"}],after=[{id:"a",label:"A"}];
 const base=projectionFromSnapshot(before,0,1,{a:1});
 const pending=diffBoardObjects(before,after,base.revisions,{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:1});
 assert.deepEqual(pending[0].operation.payload.__unset,["groupId"]);
 assert.deepEqual(pending[0].operation.history_before_payload,{groupId:"g"});
 assert.equal("groupId" in applyOptimisticOperations(base,pending).objects[0],false);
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

test("pending queue migration keeps operations isolated to their originating meeting session",()=>{
 const current={operation:{...op(1,1,"update",{label:"A"}),session_id:"session-a",operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:1};
 const previous={operation:{...op(2,1,"update",{label:"B"}),session_id:"session-b",operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:0},created_at:2};
 const partition=partitionPendingOperationsBySession([current,previous],"session-a");
 assert.deepEqual(partition.current,[current]);
 assert.deepEqual(partition.otherSessions,[previous]);
});

test("private Realtime channel subscribes to durable operation notifications and can be removed",async()=>{
 const handlers=[];let channelName="",channelConfig=null,removed=null,status="";
 const channel={
  on(type,filter,callback){handlers.push({type,filter,callback});return this;},
  presenceState(){return{};},
  subscribe(callback){callback("SUBSCRIBED");return this;}
 };
 const client={
  channel(name,config){channelName=name;channelConfig=config;return channel;},
  async removeChannel(value){removed=value;return "ok";}
 };
 const received=[];
 const subscribed=createStratMeetChannel(client,"session-a","client-a",()=>{},()=>{},value=>{status=value;},event=>received.push(event));
 assert.equal(channelName,"strat-meet:session-a");
 assert.equal(channelConfig.config.private,true);
 assert.equal(status,"online");
 const listener=handlers.find(item=>item.type==="broadcast"&&item.filter.event==="board_operation");
 assert.ok(listener,"operation event listener must be registered");
 const event={session_id:"session-a",event_id:"event-a",actor_id:"user-a",event_type:"operation",sent_at:"2026-12-11T00:00:00Z",operation:{
  session_id:"session-a",operation_sequence:1,op_id:"op-a",actor_id:"user-a",client_id:"client-a",client_sequence:1,
  board_generation:1,schema_version:1,operation_type:"update",object_id:"object-a",object_revision:1,payload:{label:"A"},accepted_at:"2026-12-11T00:00:00Z"
 }};
 listener.callback({payload:event});
 assert.deepEqual(received,[event]);
 await client.removeChannel(subscribed);
 assert.equal(removed,channel,"cleanup must remove the exact subscribed channel");
});

test("three-way rebase preserves independent remote edits and applies local changes",()=>{
 const base=[{id:"a",label:"Base",color:"blue"},{id:"b",label:"B"}];
 const local=[{id:"a",label:"Local label",color:"blue"},{id:"b",label:"B"}];
 const remote=[{id:"a",label:"Base",color:"red"},{id:"b",label:"B"},{id:"c",label:"Remote addition"}];
 const result=rebaseBoardObjects(base,local,remote);
 assert.deepEqual(result.conflicts,[]);
 assert.deepEqual(result.objects.find(item=>item.id==="a"),{id:"a",label:"Local label",color:"red"});
 assert.equal(result.objects.at(-1).id,"c");
});

test("three-way rebase refuses conflicting edits to the same object field",()=>{
 const result=rebaseBoardObjects([{id:"a",label:"Base"}],[{id:"a",label:"Local"}],[{id:"a",label:"Remote"}]);
 assert.ok(result.conflicts.includes("a:label"));
 assert.equal(result.objects[0].label,"Remote","A conflict must return the confirmed remote projection unchanged.");
});

test("three-way rebase detects delete-versus-update and create collisions",()=>{
 const deleted=rebaseBoardObjects([{id:"a",label:"Base"}],[],[{id:"a",label:"Remote edit"}]);
 assert.ok(deleted.conflicts.includes("a:delete-vs-update"));
 const collision=rebaseBoardObjects([],[{id:"new",label:"Local"}],[{id:"new",label:"Remote"}]);
 assert.ok(collision.conflicts.includes("new:create-collision"));
});

test("three-way rebase detects local update versus remote delete",()=>{
 const result=rebaseBoardObjects([{id:"a",label:"Base"}],[{id:"a",label:"Local update"}],[]);
 assert.ok(result.conflicts.includes("a:update-vs-delete"));
 assert.deepEqual(result.objects,[],"The confirmed remote deletion must remain authoritative on conflict.");
});

test("three-way rebase rejects incompatible concurrent reorder operations",()=>{
 const base=[{id:"a"},{id:"b"},{id:"c"}];
 const local=[{id:"b"},{id:"a"},{id:"c"}];
 const remote=[{id:"a"},{id:"c"},{id:"b"}];
 const result=rebaseBoardObjects(base,local,remote);
 assert.ok(result.conflicts.includes("board:order"));
 assert.deepEqual(result.objects,remote,"A reorder conflict must preserve the confirmed remote order.");
});

test("three-way rebase preserves independent property removal but rejects removal versus remote edit",()=>{
 const base=[{id:"a",label:"Base",obsolete:"old",stable:"same"}];
 const local=[{id:"a",label:"Base",stable:"same"}];
 const remote=[{id:"a",label:"Remote label",obsolete:"old",stable:"same",remoteOnly:"kept"}];
 const merged=rebaseBoardObjects(base,local,remote);
 assert.deepEqual(merged.conflicts,[]);
 assert.deepEqual(merged.objects[0],{id:"a",label:"Remote label",stable:"same",remoteOnly:"kept"});

 const conflict=rebaseBoardObjects(base,local,[{id:"a",label:"Base",obsolete:"remote edit",stable:"same"}]);
 assert.ok(conflict.conflicts.includes("a:obsolete"));
 assert.deepEqual(conflict.objects,[{id:"a",label:"Base",obsolete:"remote edit",stable:"same"}],
  "An explicit local property removal must not overwrite a concurrent remote field edit.");
});

test("diff metadata captures reversible before-state for create, delete, update and reorder",()=>{
 const before=[{id:"a",kind:"pin",label:"A",x:.1},{id:"b",kind:"pin",label:"B",x:.2}];
 const after=[{id:"b",kind:"pin",label:"B2",x:.3},{id:"c",kind:"pin",label:"C",x:.4}];
 const ops=diffBoardObjects(before,after,{a:1,b:2},{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:10});
 const del=ops.find(x=>x.operation.operation_type==="delete"&&x.operation.object_id==="a");
 const update=ops.find(x=>x.operation.operation_type==="update"&&x.operation.object_id==="b");
 const create=ops.find(x=>x.operation.operation_type==="create"&&x.operation.object_id==="c");
 assert.deepEqual(del.operation.history_before_payload,before[0]);
 assert.deepEqual(update.operation.history_before_payload,{label:"B",x:.2});
 assert.equal(create.operation.history_before_payload,null);
 const reorder=ops.find(x=>x.operation.operation_type==="reorder");
 if(reorder)assert.equal(typeof reorder.operation.history_before_index,"number");
});

test("reversible patches preserve added and removed property presence",()=>{
 const before=[{id:"patch-pin",kind:"pin",label:"Before",obsolete:"remove-me"}];
 const after=[{id:"patch-pin",kind:"pin",label:"After",added:"new-value"}];
 const [item]=diffBoardObjects(before,after,{ "patch-pin":2 },{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:10});
 assert.deepEqual(item.operation.payload,{label:"After",__unset:["obsolete"],added:"new-value"});
 assert.deepEqual(item.operation.history_before_payload,{label:"Before",obsolete:"remove-me",__unset:["added"]});
});


test("multiline labels and descriptions survive optimistic diff, journal replay and reload projection",()=>{
 const text="First line\nSecond line\n  indented line\n";
 const before=[{id:"text-1",kind:"text",label:"Old",description:"Old description"}];
 const after=[{id:"text-1",kind:"text",label:text,description:"Line one\nLine two"}];
 const base=projectionFromSnapshot(before,0,1,{"text-1":0});
 const pending=diffBoardObjects(before,after,base.revisions,{sessionId:"s",actorId:"u",clientId:"c",firstClientSequence:1,boardGeneration:1,createdAt:1});
 const operation={...pending[0].operation,operation_sequence:1,object_revision:1,accepted_at:"2026-12-12T00:00:00Z"};
 const replay=replayBoardOperations(base,[operation]);
 assert.equal(replay.status,"complete");
 assert.equal(replay.projection.objects[0].label,text);
 assert.equal(replay.projection.objects[0].description,"Line one\nLine two");
 const reloaded=projectionFromSnapshot(JSON.parse(JSON.stringify(replay.projection.objects)),1,1,replay.projection.revisions);
 assert.equal(reloaded.objects[0].label,text);
 assert.equal(reloaded.objects[0].description,"Line one\nLine two");
});
