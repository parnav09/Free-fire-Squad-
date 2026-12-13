import { createClient } from "@supabase/supabase-js";
import { writeFile } from "node:fs/promises";
import {
 createStratMeetChannel,broadcastStratMeetEphemeral,broadcastStratMeetOperation,
 appendStratMeetOperationsBatch,loadStratMeetOperationCursor,loadStratMeetOperations
} from "../src/lib/strat-meet/realtime.ts";

const required=["SUPABASE_URL","SUPABASE_ANON_KEY","STRAT_MEET_TEST_SESSION_ID","STRAT_MEET_TEST_USERS_JSON"];
const missing=required.filter(key=>!process.env[key]);
if(missing.length){console.log(JSON.stringify({status:"SKIPPED",reason:"Live Supabase credentials/session not configured",missing}));process.exit(0);}
if(process.env.STRAT_MEET_ENV!=="staging"||process.env.STRAT_MEET_ALLOW_LIVE_LOAD_TEST!=="true"){
 console.log(JSON.stringify({status:"SKIPPED",reason:"Explicit staging-only live test guard is not enabled"}));process.exit(0);
}
const users=JSON.parse(process.env.STRAT_MEET_TEST_USERS_JSON);
if(!Array.isArray(users)||users.length<2||users.length>8||users.some(user=>!user.email||!user.password)){
 throw new Error("STRAT_MEET_TEST_USERS_JSON must contain 2–8 staging test accounts with email/password.");
}
const sessionId=process.env.STRAT_MEET_TEST_SESSION_ID;
const clients=[],received=[],operationEvents=[],statuses=[];
const waitFor=(predicate,timeoutMs=8000)=>new Promise((resolve,reject)=>{
 const started=Date.now(),timer=setInterval(()=>{if(predicate()){clearInterval(timer);resolve();}else if(Date.now()-started>timeoutMs){clearInterval(timer);reject(new Error("Timed out waiting for authenticated Realtime delivery."));}},20);
});
const percentile=(values,p)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]:null;};
const stats=values=>({sample_count:values.length,p50:percentile(values,.5),p95:values.length>=20?percentile(values,.95):null,p99:values.length>=100?percentile(values,.99):null,max:values.length?Math.max(...values):null});
const cleanup=async()=>Promise.all(clients.map(async entry=>{
 try{if(entry.channel)await entry.client.removeChannel(entry.channel);}catch{}
 try{await entry.client.auth.signOut();}catch{}
}));
try{
 for(let index=0;index<users.length;index++){
  const config=users[index],client=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.auth.signInWithPassword({email:config.email,password:config.password});
  if(error||!data.user)throw new Error("Staging test account "+index+" failed authentication: "+(error?.message??"missing user"));
  const user=data.user,entry={client,user,channel:null};clients.push(entry);
  let timeout;
  const channelPromise=new Promise((resolve,reject)=>{
   timeout=setTimeout(()=>reject(new Error("Realtime subscription timed out for test user "+index)),12000);
   const channel=createStratMeetChannel(client,sessionId,user.id,()=>{},()=>{},status=>{
    statuses[index]=status;
    if(status==="online"){clearTimeout(timeout);resolve(channel);}
    if(status==="offline"){clearTimeout(timeout);reject(new Error("Realtime channel closed for test user "+index));}
   },event=>{
    operationEvents.push({receiver:index,eventId:event.event_id,operationId:event.operation.op_id,actorId:event.actor_id,receivedAt:performance.now()});
   },event=>{
    if(event.event_type==="cursor"||event.event_type==="object-preview")received.push({receiver:index,sender:event.actor_id,eventType:event.event_type,eventId:event.event_id,receivedAt:performance.now()});
   });
   entry.channel=channel;
  });
  entry.channel=await channelPromise;
 }
 const ephemeralAck=[],ephemeralDelivery=[],deliveriesByType={cursor:0,"object-preview":0};
 const ephemeralStarted=performance.now();
 const eventsPerClient=60; // sustained multi-editor ephemeral stream; p95/p99 need >=20/100 observations.
 for(let n=0;n<eventsPerClient;n++){
  const batch=await Promise.all(clients.map(async(sender,senderIndex)=>{
   const eventId=crypto.randomUUID(),before=performance.now(),eventType=n<15?"cursor":"object-preview";
   await broadcastStratMeetEphemeral(sender.channel,{
    session_id:sessionId,event_id:eventId,actor_id:sender.user.id,user_id:sender.user.id,
    display_name:"Strat Meet QA "+senderIndex,player_number:senderIndex+1,event_type:eventType,
    x:(n%10)/10,y:(n%7)/7,
    ...(eventType==="object-preview"?{object_id:"load-object-"+senderIndex,label:"Load preview "+n}:{}),
    sent_at:new Date().toISOString(),expires_at:new Date(Date.now()+(eventType==="cursor"?1600:700)).toISOString()
   });
   ephemeralAck.push(performance.now()-before);
   return {eventId,eventType,before};
  }));
  await waitFor(()=>batch.every(item=>received.filter(row=>row.eventId===item.eventId).length===clients.length-1),8000);
  for(const item of batch){
   const delivered=received.filter(row=>row.eventId===item.eventId);
   deliveriesByType[item.eventType]+=delivered.length;
   for(const row of delivered)ephemeralDelivery.push(Math.max(0,row.receivedAt-item.before));
  }
 }
 const ephemeralElapsed=performance.now()-ephemeralStarted;

 // Real, revision-checked durable writes from each authenticated editor. Every
 // temporary marker is deleted in the same test run; no board object is left behind.
 const initialCursor=await loadStratMeetOperationCursor(clients[0].client,sessionId);
 const startingSequence=Number(initialCursor.operation_sequence_number)||0;
 const generation=Number(initialCursor.board_generation)||0;
 if(!generation)throw new Error("Live session did not expose a valid board generation.");
 const durableRpcLatencies=[],durablePayloadBytes=[],operationIds=[];
 const durableStarted=performance.now();
 const objectsPerEditor=10; // 30 revision-checked durable edits per authenticated editor; matches the server's bounded batch size.
 await Promise.all(clients.map(async(entry,editorIndex)=>{
  const clientId=crypto.randomUUID();let clientSequence=0,stage=0;
  const objectIds=Array.from({length:objectsPerEditor},(_,n)=>"qa_"+crypto.randomUUID().replaceAll("-","").slice(0,24)+"_"+editorIndex+"_"+n);
  const buildBatch=(operationType,baseRevision,payloadFor)=>objectIds.map((objectId,n)=>({
   sessionId,opId:crypto.randomUUID(),clientId,clientSequence:++clientSequence,createdAt:Date.now(),
   boardGeneration:generation,operationType,objectId,baseRevision,payload:payloadFor(objectId,n),hasHistory:false
  }));
  const runBatch=async batch=>{
   const bytes=Buffer.byteLength(JSON.stringify(batch.map(({payload,...meta})=>({...meta,payload}))));
   const start=performance.now();
   const acks=await appendStratMeetOperationsBatch(entry.client,sessionId,batch);
   durableRpcLatencies.push(performance.now()-start);durablePayloadBytes.push(bytes);
   for(const ack of acks){if(!ack.accepted||ack.duplicate)throw new Error("Unexpected live operation acknowledgement: "+ack.op_id);operationIds.push(ack.op_id);}
   return acks;
  };
  try{
   await runBatch(buildBatch("create",0,(id,n)=>({id,kind:"marker",x:.1+(n*.03),y:.2+(editorIndex*.02),label:"QA transient "+editorIndex+" "+n})));
   stage=1;
   await runBatch(buildBatch("update",1,(_id,n)=>({x:.2+(n*.03),y:.3+(editorIndex*.02),label:"QA updated "+editorIndex+" "+n})));
   stage=2;
   await runBatch(buildBatch("delete",2,()=>({})));
   stage=3;
  }catch(error){
   if(stage<3){
    try{
     const cleanupRevision=stage===0?1:2;
     await runBatch(buildBatch("delete",cleanupRevision,()=>({})));
    }catch(cleanupError){throw new Error("Durable load test failed and cleanup also failed: "+String(cleanupError)+"; original: "+String(error));}
   }
   throw error;
  }
 }));
 const durableElapsed=performance.now()-durableStarted;
 const rows=await loadStratMeetOperations(clients[0].client,sessionId,startingSequence,Math.min(500,operationIds.length+5),generation);
 const selected=rows.filter(row=>operationIds.includes(row.op_id));
 if(selected.length!==operationIds.length)throw new Error("Durable operation journal read-back mismatch: expected "+operationIds.length+", got "+selected.length);

 // Exercise the actual private Realtime board_operation fan-out after server acceptance.
 const operationAckLatencies=[],operationDeliveryLatencies=[];
 for(let offset=0;offset<selected.length;offset+=clients.length){
  const batch=selected.slice(offset,offset+clients.length);
  const sent=await Promise.all(batch.map(async operation=>{
   const senderIndex=clients.findIndex(entry=>entry.user.id===operation.actor_id);
   if(senderIndex<0)throw new Error("Journal operation actor is not one of the authenticated test editors.");
   const eventId=crypto.randomUUID(),before=performance.now();
   await broadcastStratMeetOperation(clients[senderIndex].channel,{
    session_id:sessionId,event_id:eventId,actor_id:operation.actor_id,event_type:"operation",
    operation,sent_at:new Date().toISOString()
   });
   operationAckLatencies.push(performance.now()-before);
   return {eventId,before};
  }));
  await waitFor(()=>sent.every(item=>operationEvents.filter(row=>row.eventId===item.eventId).length===clients.length-1),8000);
  for(const item of sent)for(const row of operationEvents.filter(row=>row.eventId===item.eventId))
   operationDeliveryLatencies.push(Math.max(0,row.receivedAt-item.before));
 }
  const expectedEphemeral=clients.length*eventsPerClient*(clients.length-1);
 const expectedOperations=operationIds.length*(clients.length-1);
 const report={
  status:"PASS",environment:"staging-live-supabase-realtime-and-postgres",session_id:sessionId,
  authenticated_editors:clients.length,channel_statuses:statuses,
  ephemeral:{events_sent:clients.length*eventsPerClient,events_per_active_user_per_minute:ephemeralElapsed>0?Math.round(eventsPerClient/(ephemeralElapsed/60000)*100)/100:0,workload_duration_ms:ephemeralElapsed,expected_remote_deliveries:expectedEphemeral,actual_remote_deliveries:ephemeralDelivery.length,remote_deliveries_by_type:deliveriesByType,sender_ack_ms:stats(ephemeralAck),receiver_delivery_elapsed_ms:stats(ephemeralDelivery)},
  durable_operations:{
   operations_per_editor:objectsPerEditor*3,total_operations:operationIds.length,journal_rows_read_back:selected.length,
   accepted_operations_per_active_user:operationIds.length/clients.length,operation_rows_written:operationIds.length,operation_rows_per_minute:durableElapsed>0?Math.round(operationIds.length/(durableElapsed/60000)*100)/100:0,total_batch_rpc_calls:durableRpcLatencies.length,batch_rpcs_per_active_user:durableRpcLatencies.length/clients.length,
   batch_rpc_ack_ms:stats(durableRpcLatencies),batch_payload_bytes_total:durablePayloadBytes.reduce((sum,value)=>sum+value,0),
   operations_per_second:durableElapsed>0?Math.round(operationIds.length/(durableElapsed/1000)*100)/100:0,workload_duration_ms:durableElapsed
  },
  operation_broadcast:{expected_remote_deliveries:expectedOperations,actual_remote_deliveries:operationDeliveryLatencies.length,ack_ms:stats(operationAckLatencies),receiver_delivery_elapsed_ms:stats(operationDeliveryLatencies)},
  measured_at:new Date().toISOString()
 };
 if(ephemeralDelivery.length!==expectedEphemeral||operationDeliveryLatencies.length!==expectedOperations)throw new Error("Live multi-editor Realtime fan-out mismatch: "+JSON.stringify(report));
 await writeFile(process.env.STRAT_MEET_REPORT_PATH??"strat-meet-live-load-report.json",JSON.stringify(report,null,2)+"\n");
 console.log("STRAT_MEET_LIVE_COLLABORATION_LOAD "+JSON.stringify(report));
}finally{await cleanup();}
