import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { getStratMeetPerformanceSnapshot, incrementStratMeetCounter, recordStratMeetMetric, resetStratMeetPerformanceMetrics } from "../src/lib/strat-meet/performance.ts";
import { projectionFromSnapshot, replayBoardOperations, diffBoardObjects, writePendingOperationQueue, readPendingOperationQueue } from "../src/lib/strat-meet/operations.ts";

test("performance metrics expose bounded p50/p95/p99 summaries and counters", () => {
  resetStratMeetPerformanceMetrics();
  for (let value = 1; value <= 100; value++) recordStratMeetMetric("operation_rpc_ms", value);
  incrementStratMeetCounter("durable_operation_writes", 2);
  const snapshot = getStratMeetPerformanceSnapshot();
  assert.equal(snapshot.metrics.operation_rpc_ms?.count,100);
  assert.equal(snapshot.metrics.operation_rpc_ms?.p50,50);
  assert.equal(snapshot.metrics.operation_rpc_ms?.p95,95);
  assert.equal(snapshot.metrics.operation_rpc_ms?.p99,99);
  assert.equal(snapshot.metrics.operation_rpc_ms?.max,100);
  assert.equal(snapshot.metrics.operation_rpc_ms?.scenario,"operation_rpc_ms");
  assert.equal(snapshot.metrics.operation_rpc_ms?.measurement_source,"network-backed");
  recordStratMeetMetric("ephemeral_broadcast_ack_ms",12);
  recordStratMeetMetric("shared_focus_presenter_to_follower_ms",35);
  const classified=getStratMeetPerformanceSnapshot();
  assert.equal(classified.metrics.ephemeral_broadcast_ack_ms?.measurement_source,"network-backed");
  assert.equal(classified.metrics.shared_focus_presenter_to_follower_ms?.measurement_source,"cross-device-clock-estimate");
  resetStratMeetPerformanceMetrics();
  for(let value=1;value<=19;value++)recordStratMeetMetric("operation_rpc_ms",value);
  const smallSample=getStratMeetPerformanceSnapshot().metrics.operation_rpc_ms;
  assert.equal(smallSample?.p95,null,"p95 must remain unavailable below 20 samples");
  assert.equal(smallSample?.p99,null,"p99 must remain unavailable below 100 samples");
  assert.ok(snapshot.metrics.operation_rpc_ms?.measurement_window.started_at);
  assert.ok(snapshot.metrics.operation_rpc_ms?.measurement_window.ended_at);
  assert.ok(snapshot.metrics.operation_rpc_ms?.measurement_window.duration_ms>=0);
  assert.equal(snapshot.counters.durable_operation_writes, 2);
  assert.equal(snapshot.rates_per_minute.durable_operation_writes, 2);
  assert.ok(snapshot.generated_at);
});

test("invalid samples and non-positive counters are ignored", () => {
  resetStratMeetPerformanceMetrics();
  recordStratMeetMetric("operation_rpc_ms", Number.NaN);
  recordStratMeetMetric("operation_rpc_ms", -1);
  incrementStratMeetCounter("durable_operation_writes", 0);
  assert.deepEqual(getStratMeetPerformanceSnapshot().metrics, {});
  assert.deepEqual(getStratMeetPerformanceSnapshot().counters, {});
});

test("sample retention is bounded to the most recent 512 measurements", () => {
  resetStratMeetPerformanceMetrics();
  for (let value = 1; value <= 600; value++) recordStratMeetMetric("replay_duration_ms", value);
  const metric = getStratMeetPerformanceSnapshot().metrics.replay_duration_ms;
  assert.equal(metric?.count, 512);
  assert.equal(metric?.p50, 344);
  assert.equal(metric?.max, 600);
});

test("rolling counter event storage is bounded while lifetime totals remain exact",()=>{
  resetStratMeetPerformanceMetrics();
  for(let i=0;i<1100;i++)incrementStratMeetCounter("operation_conflicts");
  const snapshot=getStratMeetPerformanceSnapshot();
  assert.equal(snapshot.counters.operation_conflicts,1100);
  assert.equal(snapshot.rates_per_minute.operation_conflicts,1024,
    "The rolling rate sample retains at most 1024 events per counter.");
});

test("live board records input, server, remote, reconnect, replay and load metrics", async () => {
  const live = await readFile(new URL("../src/components/StratMeetLiveControls.tsx", import.meta.url), "utf8");
  const board = await readFile(new URL("../src/components/StratMeet.tsx", import.meta.url), "utf8");
  const realtime = await readFile(new URL("../src/lib/strat-meet/realtime.ts", import.meta.url), "utf8");
  for (const metric of ["ephemeral_broadcast_ack_ms", "operation_rpc_ms", "sender_action_to_server_ack_ms", "remote_event_to_projection_ms", "server_accepted_to_remote_projection_ms", "realtime_reconnect_ms", "replay_duration_ms", "pending_queue_depth", "checkpoint_rpc_ms", "operations_per_batch", "snapshot_hydration_ms", "journal_catch_up_ms", "database_write_rpcs_per_active_user", "database_operation_rows_per_active_user"]) {
    assert.ok(live.includes(metric), "missing live collaboration metric: " + metric);
  }
  assert.ok(board.includes("local_input_to_paint_ms") && board.includes("canvas_frame_interval_ms"), "local canvas input frame latency is not instrumented");
  assert.ok(live.includes("StratMeetAdaptiveRateController")&&live.includes("effectiveType")&&live.includes("saveData")&&live.includes("sendLatencyMs"),"ephemeral publishing must adapt to browser hints and measured Realtime acknowledgements");
  assert.ok(live.includes("recordStratMeetMetric(\"ephemeral_broadcast_ack_ms\""),"ephemeral send acknowledgement latency is not measured");
  assert.ok(live.includes("adaptiveRateRef.current?.snapshot().intervalMs"),"the adaptive interval is not applied to cursor/object preview coalescing");
  assert.ok(live.includes('lastObjectPreviewPublishRef.current<(adaptiveRateRef.current?.snapshot().intervalMs??50)'),"object previews must use the adaptive interval rather than a fixed throttle");
  for (const counter of ["durable_operation_writes", "durable_operation_payload_bytes", "realtime_operation_payload_bytes", "ephemeral_broadcasts", "ephemeral_payload_bytes", "operation_replay_rows", "operation_conflicts", "duplicate_or_gap_events", "realtime_reconnects", "checkpoint_writes", "operation_batches", "durable_operation_broadcasts", "durable_operation_broadcast_payload_bytes", "operation_retry_attempts", "operation_retry_exhausted", "out_of_order_operation_events", "dropped_operations", "ephemeral_broadcast_failures"]) {
    assert.ok(live.includes(counter), "missing collaboration load counter: " + counter);
  }
});


test("reproducible synthetic collaboration workload benchmarks", async () => {
  const percentile=(values,fraction)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*fraction)-1)]??0;};
  const measure=(name,fn,iterations=30)=>{
    const samples=[];let result;
    const window_started_at=new Date().toISOString(),windowStart=performance.now();
    for(let i=0;i<iterations;i++){const start=performance.now();result=fn(i);samples.push(performance.now()-start);}
    const window_duration_ms=performance.now()-windowStart,window_ended_at=new Date().toISOString();
    return {name,samples:iterations,p50_ms:percentile(samples,.5),p95_ms:samples.length>=20?percentile(samples,.95):null,p99_ms:samples.length>=100?percentile(samples,.99):null,max_ms:Math.max(...samples),window_started_at,window_ended_at,window_duration_ms,result};
  };
  const scenarios=[];
  for(const [name,size,opCount] of [["small",25,10],["medium",100,25],["large",250,50]]){
    const base=Array.from({length:size},(_,i)=>({id:"obj-"+i,kind:"pin",x:(i%10)/10,y:(i%7)/7,label:"Object "+i}));
    const revisions=Object.fromEntries(base.map(item=>[item.id,0]));
    const operations=Array.from({length:opCount},(_,i)=>({
      session_id:"synthetic-session",operation_sequence:i+1,op_id:name+"-"+i,actor_id:"editor-"+(i%4),
      client_id:"client-"+(i%4),client_sequence:Math.floor(i/4)+1,board_generation:1,schema_version:1,
      operation_type:"update",object_id:base[i%size].id,object_revision:Math.floor(i/size)+1,
      payload:{label:"Edited "+i},accepted_at:"2026-12-12T00:00:00.000Z"
    }));
    const run=measure(name+" board replay",()=>replayBoardOperations(projectionFromSnapshot(base,0,1,revisions),operations));
    assert.equal(run.result.status,"complete",name+" replay must be contiguous and deterministic");
    scenarios.push({...run,name:run.name,operation_count:opCount,payload_bytes:Buffer.byteLength(JSON.stringify(operations)),synthetic_database_writes:opCount,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  }
  const independentBase=Array.from({length:20},(_,i)=>({id:"ind-"+i,label:"base"}));
  const independentOps=independentBase.map((item,i)=>({session_id:"s",operation_sequence:i+1,op_id:"ind-op-"+i,actor_id:"editor-"+(i%5),client_id:"client-"+(i%5),client_sequence:Math.floor(i/5)+1,board_generation:1,schema_version:1,operation_type:"update",object_id:item.id,object_revision:1,payload:{label:"editor update"},accepted_at:"2026-12-12T00:00:00.000Z"}));
  const concurrent=measure("five-editor independent-object burst",()=>replayBoardOperations(projectionFromSnapshot(independentBase,0,1,Object.fromEntries(independentBase.map(x=>[x.id,0]))),independentOps));
  assert.equal(concurrent.result.status,"complete");
  scenarios.push({...concurrent,name:concurrent.name,operation_count:independentOps.length,payload_bytes:Buffer.byteLength(JSON.stringify(independentOps)),synthetic_database_writes:independentOps.length,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  // Exercise the Section 12 participant matrix at 2, 4, 5 and larger group sizes.
  for(const participants of [2,4,5,8]){
    const count=participants*20;
    const base=Array.from({length:count},(_,i)=>({id:"group-"+participants+"-object-"+i,kind:"pin",label:"base"}));
    const operations=base.map((item,i)=>({
      session_id:"group-session",operation_sequence:i+1,op_id:"group-"+participants+"-"+i,
      actor_id:"editor-"+(i%participants),client_id:"client-"+(i%participants),
      client_sequence:Math.floor(i/participants)+1,board_generation:1,schema_version:1,
      operation_type:"update",object_id:item.id,object_revision:1,
      payload:{label:"editor update "+i},accepted_at:"2026-12-12T00:00:00.000Z"
    }));
    const run=measure(participants+"-participant concurrent object workload",()=>replayBoardOperations(
      projectionFromSnapshot(base,0,1,Object.fromEntries(base.map(item=>[item.id,0]))),operations
    ),100);
    assert.equal(run.result.status,"complete",participants+"-participant replay must remain deterministic");
    scenarios.push({...run,name:run.name,participant_count:participants,operation_count:operations.length,
      payload_bytes:Buffer.byteLength(JSON.stringify(operations)),synthetic_database_writes:operations.length,
      error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  }
  // Sustained drawing/dragging is represented by a long ordered sequence of geometry updates.
  const sustainedOps=Array.from({length:250},(_,i)=>({
    session_id:"sustained-session",operation_sequence:i+1,op_id:"sustained-"+i,
    actor_id:"editor-"+(i%4),client_id:"client-"+(i%4),client_sequence:Math.floor(i/4)+1,
    board_generation:1,schema_version:1,operation_type:"update",object_id:"sustained-stroke",
    object_revision:i+1,payload:{points:[{x:i/250,y:i/250},{x:(i+1)/250,y:(i+1)/250}]},
    accepted_at:"2026-12-12T00:00:00.000Z"
  }));
  const sustained=measure("sustained drawing and drag geometry updates",()=>replayBoardOperations(
    projectionFromSnapshot([{id:"sustained-stroke",kind:"draw",points:[]}],0,1,{"sustained-stroke":0}),sustainedOps
  ),100);
  assert.equal(sustained.result.status,"complete");
  scenarios.push({...sustained,name:sustained.name,participant_count:4,operation_count:sustainedOps.length,
    payload_bytes:Buffer.byteLength(JSON.stringify(sustainedOps)),synthetic_database_writes:sustainedOps.length,
    error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const sameObjectOps=Array.from({length:20},(_,i)=>({session_id:"s",operation_sequence:i+1,op_id:"same-"+i,actor_id:"editor-"+(i%2),client_id:"client-"+(i%2),client_sequence:i+1,board_generation:1,schema_version:1,operation_type:"update",object_id:"same",object_revision:i+1,payload:{label:"v"+i},accepted_at:"2026-12-12T00:00:00.000Z"}));
  const repeated=measure("repeated same-object serialized updates",()=>replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),sameObjectOps));
  assert.equal(repeated.result.status,"complete");
  scenarios.push({...repeated,name:repeated.name,operation_count:sameObjectOps.length,payload_bytes:Buffer.byteLength(JSON.stringify(sameObjectOps)),synthetic_database_writes:sameObjectOps.length,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const staleConflict=measure("same-object stale revision conflict",()=>replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),[sameObjectOps[0],{...sameObjectOps[1],object_revision:1}]));
  assert.equal(staleConflict.result.status,"revision_conflict");
  scenarios.push({...staleConflict,name:staleConflict.name,operation_count:2,payload_bytes:Buffer.byteLength(JSON.stringify([sameObjectOps[0],{...sameObjectOps[1],object_revision:1}])),synthetic_database_writes:1,error_count:0,conflict_count:1,duplicate_count:0,gap_count:0});
  const burstOperation={...sameObjectOps[0],operation_sequence:1,op_id:"burst-op",object_id:"burst",object_revision:1};
  const burstEvents=[burstOperation,burstOperation,burstOperation];
  const burst=measure("duplicate realtime burst",()=>replayBoardOperations(projectionFromSnapshot([{id:"burst",label:"base"}],0,1,{burst:0}),burstEvents));
  assert.equal(burst.result.status,"complete");assert.equal(burst.result.ignored,2);
  scenarios.push({...burst,name:burst.name,operation_count:3,payload_bytes:Buffer.byteLength(JSON.stringify(burstEvents)),synthetic_database_writes:1,error_count:0,conflict_count:0,duplicate_count:2,gap_count:0});
  const missing=measure("missing event journal catch-up",()=>replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),[sameObjectOps[1],sameObjectOps[2]]));
  assert.equal(missing.result.status,"gap");
  scenarios.push({...missing,name:missing.name,operation_count:2,payload_bytes:Buffer.byteLength(JSON.stringify(sameObjectOps.slice(1,3))),synthetic_database_writes:0,error_count:0,conflict_count:0,duplicate_count:0,gap_count:1});
  const catchup=measure("journal catch-up after missing event",()=>replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),sameObjectOps.slice(0,3)));
  assert.equal(catchup.result.status,"complete");
  scenarios.push({...catchup,name:catchup.name,operation_count:3,payload_bytes:Buffer.byteLength(JSON.stringify(sameObjectOps.slice(0,3))),synthetic_database_writes:3,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const outOfOrder=measure("out-of-order event replay and sequence recovery",()=>replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),[...sameObjectOps].reverse()));
  assert.equal(outOfOrder.result.status,"complete");
  scenarios.push({...outOfOrder,name:outOfOrder.name,operation_count:sameObjectOps.length,payload_bytes:Buffer.byteLength(JSON.stringify([...sameObjectOps].reverse())),synthetic_database_writes:0,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const checkpointPrefix=replayBoardOperations(projectionFromSnapshot([{id:"same",label:"base"}],0,1,{same:0}),sameObjectOps.slice(0,10));
  assert.equal(checkpointPrefix.status,"complete");
  const checkpointProjection=projectionFromSnapshot(checkpointPrefix.projection.objects,checkpointPrefix.projection.lastSequence,1,checkpointPrefix.projection.revisions);
  const checkpointRebuild=measure("checkpoint hydration and remaining journal reconstruction",()=>replayBoardOperations(checkpointProjection,sameObjectOps.slice(10)));
  assert.equal(checkpointRebuild.result.status,"complete");
  scenarios.push({...checkpointRebuild,name:checkpointRebuild.name,operation_count:10,payload_bytes:Buffer.byteLength(JSON.stringify(sameObjectOps.slice(10))),synthetic_database_writes:0,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const memory={value:null,getItem(){return this.value;},setItem(_key,value){this.value=value;},removeItem(){this.value=null;}};
  const before=[{id:"offline",label:"base"}],after=[{id:"offline",label:"offline edit"}];
  const queue=diffBoardObjects(before,after,{offline:0},{sessionId:"offline-session",actorId:"user",clientId:"client",firstClientSequence:1,boardGeneration:1,createdAt:Date.now()});
  const offline=measure("offline queue persistence roundtrip",()=>{writePendingOperationQueue(memory,"queue",queue);return readPendingOperationQueue(memory,"queue");});
  assert.equal(offline.result.length,1);
  scenarios.push({...offline,name:offline.name,operation_count:1,payload_bytes:Buffer.byteLength(JSON.stringify(queue)),synthetic_database_writes:0,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  // Reconnect-storm simulation restores eight independently partitioned queues without cross-session mixing.
  const reconnectStores=Array.from({length:8},()=>({value:null,getItem(){return this.value;},setItem(_key,value){this.value=value;},removeItem(){this.value=null;}}));
  const reconnectQueues=reconnectStores.map((store,actor)=>{
    const before=Array.from({length:50},(_,i)=>({id:"reconnect-"+actor+"-"+i,label:"base"}));
    const after=before.map(item=>({...item,label:"offline edit"}));
    const revisions=Object.fromEntries(before.map(item=>[item.id,0]));
    const pending=diffBoardObjects(before,after,revisions,{sessionId:"reconnect-session",actorId:"editor-"+actor,clientId:"client-"+actor,firstClientSequence:1,boardGeneration:1,createdAt:Date.now()});
    writePendingOperationQueue(store,"session-queue",pending);
    return {store,pending};
  });
  const reconnect=measure("eight-editor reconnect storm queue restore",()=>reconnectQueues.map(({store,pending},actor)=>{
    writePendingOperationQueue(store,"session-queue",pending);
    return readPendingOperationQueue(store,"session-queue");
  }),100);
  assert.equal(reconnect.result.reduce((sum,queue)=>sum+queue.length,0),400);
  scenarios.push({...reconnect,name:reconnect.name,participant_count:8,operation_count:400,
    payload_bytes:Buffer.byteLength(JSON.stringify(reconnectQueues.map(item=>item.pending))),synthetic_database_writes:0,
    error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  const geometry={id:"geometry",kind:"draw",x:.1,y:.1,label:"path",points:Array.from({length:100},(_,i)=>({x:i/100,y:(100-i)/100}))};
  const geometryBytes=Buffer.byteLength(JSON.stringify(geometry));
  const geometryRun=measure("maximum valid geometry projection",()=>replayBoardOperations(projectionFromSnapshot([],0,1),[{session_id:"s",operation_sequence:1,op_id:"geometry",actor_id:"u",client_id:"c",client_sequence:1,board_generation:1,schema_version:1,operation_type:"create",object_id:"geometry",object_revision:1,payload:geometry,accepted_at:"2026-12-12T00:00:00.000Z"}]));
  assert.equal(geometryRun.result.status,"complete");
  scenarios.push({...geometryRun,name:geometryRun.name,operation_count:1,payload_bytes:geometryBytes,synthetic_database_writes:1,error_count:0,conflict_count:0,duplicate_count:0,gap_count:0});
  for(const scenario of scenarios){
    if(!Number.isSafeInteger(scenario.samples)||![scenario.p50_ms,scenario.max_ms].every(Number.isFinite)||(scenario.samples>=20&&!Number.isFinite(scenario.p95_ms))||(scenario.samples<20&&scenario.p95_ms!==null)||(scenario.samples>=100&&!Number.isFinite(scenario.p99_ms))||(scenario.samples<100&&scenario.p99_ms!==null))
      throw new Error("Synthetic benchmark scenario is missing bounded percentile measurements: "+scenario.name);
  }
  const report={environment:"Node.js synthetic in-process projection/replay; no Supabase or network calls",measured_at:new Date().toISOString(),scenarios:scenarios.map(({name,samples,p50_ms,p95_ms,p99_ms,max_ms,window_started_at,window_ended_at,window_duration_ms,participant_count,operation_count,payload_bytes,synthetic_database_writes,error_count,conflict_count,duplicate_count,gap_count})=>({name,samples,p50_ms,p95_ms,p99_ms,max_ms,window_started_at,window_ended_at,window_duration_ms,measurement_source:"synthetic",participant_count:participant_count??null,operation_count,payload_bytes,synthetic_database_writes,error_count,conflict_count,duplicate_count,gap_count,rpc_duration_ms:null}))};
  await writeFile("strat-meet-synthetic-performance-report.json",JSON.stringify(report,null,2)+"\\n","utf8");
  console.log("SYNTHETIC_STRAT_MEET_BENCHMARK "+JSON.stringify(report));
});

test("meeting startup skips the serial active-session preflight and overlaps permission, board hydration, and Realtime",async()=>{
 const live=await readFile(new URL("../src/components/StratMeetLiveControls.tsx",import.meta.url),"utf8");
 const perf=await readFile(new URL("../src/lib/strat-meet/performance.ts",import.meta.url),"utf8");
 const start=live.slice(live.indexOf("  const start=async()=>"),live.indexOf("  const takeover="));
 assert.doesNotMatch(start,/await loadActiveStratMeet\(supabase,teamId\);[\s\S]{0,220}createStratMeet/);
 assert.match(start,/await createStratMeet\(supabase,teamId,mapId,presenterId\)/);
 assert.match(live,/const initialPermissionPromise=refreshOwnBoardPermission\(\)/);
 assert.match(live,/void sync\(\)\.catch\(error=>/);
 assert.match(live,/const initialAllowed=firstConnection\?await initialPermissionPromise:false;/);
 assert.match(live,/const allowed=initialAllowed\|\|await refreshOwnBoardPermission\(\)/);
 assert.match(live,/void refreshControllerToolAccess\(\)\.catch\(\)/);
 assert.ok(live.includes("if(disposed)return;"),"Late Realtime callbacks must stop after teardown.");
 assert.ok(live.includes("if(disposed||!isControllerRef.current)return;"),"Controller roster refresh must stop after teardown.");
 const authStart=live.indexOf("await client.realtime.setAuth()");
 const channelStart=live.indexOf("const createdChannel=createStratMeetChannel");
 assert.ok(authStart>=0&&channelStart>authStart,"Private Realtime authorization must be set before subscribing.");
 for(const metric of ["meeting_create_rpc_ms","meeting_permission_check_ms","meeting_realtime_auth_ms","meeting_realtime_ready_ms","meeting_start_to_board_visible_ms","meeting_start_to_edit_ready_ms"])assert.ok(perf.includes(metric));
});
