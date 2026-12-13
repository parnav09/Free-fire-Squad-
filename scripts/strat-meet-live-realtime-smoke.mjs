import { createClient } from "@supabase/supabase-js";
import { createStratMeetChannel, broadcastStratMeetEphemeral } from "../src/lib/strat-meet/realtime.ts";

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
const clients=[],received=[],statuses=[];
const waitFor=(predicate,timeoutMs=8000)=>new Promise((resolve,reject)=>{
 const started=Date.now(),timer=setInterval(()=>{if(predicate()){clearInterval(timer);resolve();}else if(Date.now()-started>timeoutMs){clearInterval(timer);reject(new Error("Timed out waiting for authenticated Realtime delivery."));}},20);
});
const percentile=(values,p)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]:null;};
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
   },undefined,event=>{
    if(event.event_type==="cursor"||event.event_type==="object-preview")received.push({receiver:index,sender:event.actor_id,eventType:event.event_type,eventId:event.event_id,receivedAt:performance.now()});
   });
   entry.channel=channel;
  });
  entry.channel=await channelPromise;
 }
 const ackLatencies=[],deliveryLatencies=[],deliveriesByType={cursor:0,"object-preview":0};
 const totalPerSender=25;
 for(let senderIndex=0;senderIndex<clients.length;senderIndex++){
  for(let n=0;n<totalPerSender;n++){
   const sender=clients[senderIndex],eventId=crypto.randomUUID(),before=performance.now();
   const eventType=n<15?"cursor":"object-preview";
   const sentAt=new Date().toISOString();
   await broadcastStratMeetEphemeral(sender.channel,{
    session_id:sessionId,event_id:eventId,actor_id:sender.user.id,user_id:sender.user.id,
    display_name:"Strat Meet QA "+senderIndex,player_number:senderIndex+1,event_type:eventType,
    x:(n%10)/10,y:(n%7)/7,
    ...(eventType==="object-preview"?{object_id:"load-object-"+senderIndex,label:"Load preview "+n}:{}),
    sent_at:sentAt,expires_at:new Date(Date.now()+(eventType==="cursor"?1600:700)).toISOString()
   });
   ackLatencies.push(performance.now()-before);
   await waitFor(()=>received.filter(item=>item.eventId===eventId).length===clients.length-1,8000);
   const delivered=received.filter(item=>item.eventId===eventId);
   deliveriesByType[eventType]+=delivered.length;
   for(const item of delivered)deliveryLatencies.push(Math.max(0,item.receivedAt-before));
  }
 }
 const expected=clients.length*totalPerSender*(clients.length-1);
 const report={
  status:"PASS",environment:"staging-live-supabase-realtime",session_id:sessionId,
  authenticated_clients:clients.length,events_sent:clients.length*totalPerSender,
  expected_remote_deliveries:expected,actual_remote_deliveries:deliveryLatencies.length,remote_deliveries_by_type:deliveriesByType,
  sender_ack_ms:{p50:percentile(ackLatencies,.5),p95:percentile(ackLatencies,.95),p99:percentile(ackLatencies,.99),max:Math.max(...ackLatencies)},
  receiver_delivery_elapsed_ms:{p50:percentile(deliveryLatencies,.5),p95:percentile(deliveryLatencies,.95),p99:percentile(deliveryLatencies,.99),max:Math.max(...deliveryLatencies)},
  channel_statuses:statuses,measured_at:new Date().toISOString()
 };
 if(deliveryLatencies.length!==expected)throw new Error("Realtime fan-out count mismatch: "+JSON.stringify(report));
 console.log("STRAT_MEET_LIVE_REALTIME "+JSON.stringify(report));
}finally{await cleanup();}
