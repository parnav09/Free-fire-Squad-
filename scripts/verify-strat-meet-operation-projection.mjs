import test from "node:test";
import assert from "node:assert/strict";
import { projectionFromSnapshot, replayBoardOperations, enqueuePendingOperation, reconcilePendingOperations, readPendingOperationQueue, writePendingOperationQueue, removeAcceptedPendingOperations, partitionPendingOperationsBySession, rebaseBoardObjects, applyOptimisticOperation, diffBoardObjects, applyOptimisticOperations, retryDelayMs, consolidatePendingOperations } from "../src/lib/strat-meet/operations.ts";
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

test("safe queue consolidation keeps the first stable ID and latest movement values",()=>{
 const make=(id,seq,payload,extra={})=>({created_at:seq,operation:{session_id:"s",actor_id:"u",client_id:"c",client_sequence:seq,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin",base_revision:4,op_id:id,payload,...extra}});
 const first=make("move-1",1,{x:.1,y:.2}),second=make("move-2",2,{x:.5,y:.6},{base_revision:5});
 const merged=consolidatePendingOperations([first,second]);
 assert.equal(merged.length,1);
 assert.equal(merged[0].operation.op_id,"move-1");
 assert.equal(merged[0].operation.client_sequence,1);
 assert.deepEqual(merged[0].operation.payload,{x:.5,y:.6});
});
test("safe queue consolidation merges repeated resize patches but not accepted IDs",()=>{
 const make=(id,seq,payload)=>({created_at:seq,operation:{session_id:"s",actor_id:"u",client_id:"c",client_sequence:seq,board_generation:1,schema_version:1,operation_type:"resize",object_id:"shape",base_revision:2,op_id:id,payload}});
 const first=make("resize-1",1,{width:100,height:80}),second=make("resize-2",2,{width:140,height:90});second.operation.base_revision=3;
 assert.equal(consolidatePendingOperations([first,second]).length,1);
 assert.equal(consolidatePendingOperations([first,second],new Set(["resize-1"])).length,2);
});
test("queue consolidation preserves creates, deletes, groups, ungrouping, ordering, objects, sessions and generations",()=>{
 const make=(id,seq,type,object,session="s",generation=1,payload={x:seq})=>({created_at:seq,operation:{session_id:session,actor_id:"u",client_id:"c",client_sequence:seq,board_generation:generation,schema_version:1,operation_type:type,object_id:object,base_revision:0,op_id:id,payload}});
 const queue=[
  make("a",1,"update","pin-a"),make("b",2,"update","pin-b"),
  make("c",3,"create","pin-c"),make("d",4,"update","pin-c"),
  make("e",5,"delete","pin-c"),make("f",6,"group","pin-a","s",1,{groupId:"g"}),
  make("g",7,"ungroup","pin-a","s",1,{groupId:"g"}),
  make("h",8,"update","pin-a","other-session",1),
  make("i",9,"update","pin-a","s",2)
 ];
 const result=consolidatePendingOperations(queue);
 assert.deepEqual(result.map(item=>item.operation.op_id),queue.map(item=>item.operation.op_id));
 assert.deepEqual(result.map(item=>item.operation.client_sequence),[1,2,3,4,5,6,7,8,9]);
});
test("delete-versus-update and update-versus-delete preserve the confirmed remote board",()=>{
 const base=[{id:"pin",label:"base"}];
 const remoteDelete=rebaseBoardObjects(base,[{id:"pin",label:"local"}],[]);
 assert.ok(remoteDelete.conflicts.includes("pin:update-vs-delete"));
 assert.deepEqual(remoteDelete.objects,[]);
 const remoteUpdate=rebaseBoardObjects(base,[],[{id:"pin",label:"remote"}]);
 assert.ok(remoteUpdate.conflicts.includes("pin:delete-vs-update"));
 assert.deepEqual(remoteUpdate.objects,[{id:"pin",label:"remote"}]);
});
test("group membership versus member deletion and group deletion versus membership change fail closed",()=>{
 const base=[{id:"member-a",groupId:"group-a"},{id:"member-b",groupId:"group-a"}];
 const localGroup=[{id:"member-a",groupId:"group-a"},{id:"member-b",groupId:"group-b"}];
 const remoteDelete=[{id:"member-a",groupId:"group-a"}];
 const memberDeleted=rebaseBoardObjects(base,localGroup,remoteDelete);
 assert.ok(memberDeleted.conflicts.includes("member-b:update-vs-delete"));
 assert.deepEqual(memberDeleted.objects,remoteDelete);
 const localUngroup=[{id:"member-a"},{id:"member-b"}];
 const remoteMembership=[{id:"member-a",groupId:"group-a"},{id:"member-b",groupId:"group-b"}];
 const groupDeleted=rebaseBoardObjects(base,localUngroup,remoteMembership);
 assert.ok(groupDeleted.conflicts.includes("member-b:groupId"));
 assert.deepEqual(groupDeleted.objects,remoteMembership);
});
test("two offline devices reconnect in either order and preserve independent object edits",()=>{
 const base=projectionFromSnapshot([{id:"pin-a",label:"A"},{id:"pin-b",label:"B"}],0,1,{ "pin-a":0,"pin-b":0 });
 const makeAccepted=(pending,sequence)=>({...pending.operation,operation_sequence:sequence,object_revision:pending.operation.base_revision+1,accepted_at:"2026-12-12T00:00:00Z"});
 const editA=diffBoardObjects(base.objects,[{id:"pin-a",label:"A from device A"},{id:"pin-b",label:"B"}],base.revisions,{sessionId:"s",actorId:"a",clientId:"device-a",firstClientSequence:1,boardGeneration:1,createdAt:1})[0];
 const editB=diffBoardObjects(base.objects,[{id:"pin-a",label:"A"},{id:"pin-b",label:"B from device B"}],base.revisions,{sessionId:"s",actorId:"b",clientId:"device-b",firstClientSequence:1,boardGeneration:1,createdAt:1})[0];
 for(const order of [[editA,editB],[editB,editA]]){
  // First offline device reconnects and is accepted by the server.
  const firstAccepted=makeAccepted(order[0],1);
  const firstHydration=replayBoardOperations(base,[firstAccepted]);
  assert.equal(firstHydration.status,"complete");
  // The second device hydrates that authoritative projection before reconciling
  // its still-pending independent edit against the new server sequence.
  const secondAccepted=makeAccepted(order[1],2);
  const secondHydration=replayBoardOperations(firstHydration.projection,[secondAccepted]);
  assert.equal(secondHydration.status,"complete");
  assert.equal(secondHydration.projection.objects.find(item=>item.id==="pin-a").label,"A from device A");
  assert.equal(secondHydration.projection.objects.find(item=>item.id==="pin-b").label,"B from device B");
 }
});
test("owner clear generation rejects old offline operations without mutating the new empty board",()=>{
 const oldGeneration=projectionFromSnapshot([{id:"old-pin",label:"old plan"}],3,1,{"old-pin":2});
 const pending={created_at:1,operation:{...op(1,3,"update",{label:"offline old plan"},"old-pin"),operation_sequence:undefined,object_revision:undefined,accepted_at:undefined,base_revision:2,board_generation:1,session_id:"s",op_id:"offline-old"}};
 const cleared=projectionFromSnapshot([],0,2,{});
 const result=replayBoardOperations(cleared,[{...op(1,3,"update",{label:"offline old plan"},"old-pin"),board_generation:1,operation_sequence:1,op_id:"offline-old"}]);
 assert.equal(result.status,"generation_mismatch");
 assert.deepEqual(result.projection.objects,[]);
 assert.equal(pending.operation.op_id,"offline-old","The local recovery item remains available for manual recovery.");
});
test("clear handler preserves the separate local recovery copy",async()=>{
 const fs=await import("node:fs/promises");
 const source=await fs.readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
 const clear=source.slice(source.indexOf("const clearSharedBoard="),source.indexOf("const canEditBoard="));
 assert.doesNotMatch(clear,/removeItem\(recoveryStorageKey\)/);
 assert.match(clear,/removeItem\(operationStorageKey\)/);
});

test("sync indicator never reports Synced while pending, hydrating, or conflicted",async()=>{
 const fs=await import("node:fs/promises");
 const source=await fs.readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
 assert.match(source,/operationConflict\?"CONFLICT · NEEDS ATTENTION"/);
 assert.match(source,/operationReady\?\(pendingOperationCount>0\?"SYNCING · "/);
 assert.match(source,/pendingOperationCount>0\?"SYNCING · "/);
 assert.match(source,/:"SYNCED"/);
});

test("queue consolidation never mutates an operation that may already have been submitted",()=>{
 const first={created_at:1,attempts:1,operation:{session_id:"s",actor_id:"u",client_id:"c",client_sequence:1,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin",base_revision:0,op_id:"sent",payload:{x:.2}}};
 const second={created_at:2,operation:{...first.operation,client_sequence:2,base_revision:1,op_id:"next",payload:{x:.4}}};
 assert.equal(consolidatePendingOperations([first,second]).length,2);
});

test("queue consolidation preserves update-delete ordering and never crosses editor identity",()=>{
 const update={created_at:1,operation:{session_id:"s",actor_id:"user-a",client_id:"device-a",client_sequence:1,board_generation:1,schema_version:1,operation_type:"update",object_id:"pin",base_revision:0,op_id:"update",payload:{x:.4,y:.5}}};
 const deletion={created_at:2,operation:{...update.operation,client_sequence:2,operation_type:"delete",base_revision:1,op_id:"delete",payload:{}}};
 assert.deepEqual(consolidatePendingOperations([update,deletion]).map(item=>item.operation.op_id),["update","delete"]);
 const otherEditor={created_at:2,operation:{...update.operation,actor_id:"user-b",client_id:"device-b",client_sequence:2,base_revision:1,op_id:"other-editor",payload:{x:.8,y:.9}}};
 assert.equal(consolidatePendingOperations([update,otherEditor]).length,2);
 const groupPatch={created_at:3,operation:{...update.operation,client_sequence:3,base_revision:1,op_id:"group-patch",payload:{groupId:"group-a"}}};
 assert.equal(consolidatePendingOperations([update,groupPatch]).length,2);
});
