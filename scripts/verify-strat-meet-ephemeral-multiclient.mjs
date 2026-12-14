import assert from "node:assert/strict";
import { createStratMeetChannel, broadcastStratMeetEphemeral, broadcastStratMeetAccessChange, trackStratMeetPresence, normalizeStratMeetPointer } from "../src/lib/strat-meet/realtime.ts";
import { focusCameraForRegion } from "../src/lib/strat-meet/advanced-engine.ts";
import { acceptStratMeetSharedFocusPreview, createStratMeetEphemeralCoalescer, getStratMeetParticipantHueMap, removeStratMeetEphemeralActor, retainPresentStratMeetEphemeralEvents, retainStratMeetEphemeralSession, upsertStratMeetEphemeralEvent } from "../src/lib/strat-meet/ephemeral.ts";

const now=Date.now();
const ttl={cursor:1600,focus:4500,preview:2200,"object-preview":700,"route-preview":300000};
const makeEvent=(actor,type,x=.4,y=.6,at=Date.now(),extra={})=>({
 session_id:"meeting-live-a",event_id:actor+"-"+type+"-"+at,actor_id:actor,user_id:actor,
 display_name:actor==="user-a"?"Oscar":"Riya",player_number:actor==="user-a"?1:2,
 event_type:type,x,y,sent_at:new Date(at).toISOString(),expires_at:new Date(at+ttl[type]).toISOString(),...extra
});

class RealtimeHarness {
 constructor(){this.channels=new Set();this.presence=new Map();this.durableOperations=[];}
 channel(sessionName,options){
  const sessionId=sessionName.slice("strat-meet:".length),channel=new FakeChannel(this,sessionId,options.config.presence.key);
  this.channels.add(channel);return channel;
 }
 broadcast(sender,event,payload){
  if(event==="board_operation")this.durableOperations.push(payload);
  for(const channel of this.channels){
   if(channel===sender||channel.closed||channel.sessionId!==sender.sessionId)continue;
   for(const entry of channel.handlers.get("broadcast:"+event)??[])entry({payload:structuredClone(payload)});
  }
 }
 presenceChanged(sessionId){
  const state={};
  for(const channel of this.channels){
   if(channel.closed||channel.sessionId!==sessionId)continue;
   const rows=this.presence.get(sessionId)??new Map();
   state[channel.presenceKey]=[...rows.values()];
   for(const entry of channel.handlers.get("presence:sync")??[])entry({});
  }
 }
}
class FakeChannel {
 constructor(bus,sessionId,presenceKey){this.bus=bus;this.sessionId=sessionId;this.presenceKey=presenceKey;this.handlers=new Map();this.closed=false;}
 on(type,filter,callback){const key=type==="broadcast"?type+":"+filter.event:type+":"+filter.event;(this.handlers.get(key)??(this.handlers.set(key,[]),this.handlers.get(key))).push(callback);return this;}
 subscribe(callback){this.statusCallback=callback;callback("SUBSCRIBED");return this;}
 async send(message){this.bus.broadcast(this,message.event,message.payload);return "ok";}
 async track(row){const rows=this.bus.presence.get(this.sessionId)??new Map();rows.set(this.presenceKey,row);this.bus.presence.set(this.sessionId,rows);this.bus.presenceChanged(this.sessionId);return "ok";}
 presenceState(){const rows=this.bus.presence.get(this.sessionId)??new Map();return Object.fromEntries([...rows].map(([key,value])=>[key,[value]]));}
 async unsubscribe(){this.closed=true;this.statusCallback?.("CLOSED");const rows=this.bus.presence.get(this.sessionId)??new Map();rows.delete(this.presenceKey);this.bus.presenceChanged(this.sessionId);return "ok";}
}
const bus=new RealtimeHarness();
const clientA={channel:(name,options)=>bus.channel(name,options)},clientB={channel:(name,options)=>bus.channel(name,options)};
const stateA=[],stateB=[];let cameraA={zoom:1,x:0,y:0},cameraB={zoom:2,x:80,y:-40};let receivedCursorCount=0;
let lastFocusAt=0,lastFocusSequence=0,latestFollowerCamera=null;
let followerViewport={mapWidth:1600,mapHeight:1200,viewWidth:390,viewHeight:844};
const applyB=event=>{
 if(event.event_type==="cursor")receivedCursorCount++;
 if(event.event_type==="preview"&&event.actor_id==="user-a"){
  const accepted=acceptStratMeetSharedFocusPreview(event,lastFocusAt,lastFocusSequence);
  if(accepted){lastFocusAt=accepted.sentAt;if(accepted.sequence!==null)lastFocusSequence=accepted.sequence;latestFollowerCamera=focusCameraForRegion(accepted.region,followerViewport,4);}
 }
 const next=upsertStratMeetEphemeralEvent(stateB,event,"user-b","meeting-live-a");stateB.splice(0,stateB.length,...next);
};
const channelA=createStratMeetChannel(clientA,"meeting-live-a","user-a",()=>{},()=>{},()=>{},undefined,()=>{});
const channelB=createStratMeetChannel(clientB,"meeting-live-a","user-b",()=>{},rows=>{
 const active=new Set(rows.map(row=>row.user_id));stateB.splice(0,stateB.length,...retainPresentStratMeetEphemeralEvents(stateB,active,"meeting-live-a"));
},()=>{},undefined,applyB,event=>{
 if(!event.granted)stateB.splice(0,stateB.length,...removeStratMeetEphemeralActor(stateB,event.user_id));
});
await trackStratMeetPresence(channelA,{user_id:"user-a",display_name:"Oscar",player_number:1,joined_at:new Date().toISOString()});
await trackStratMeetPresence(channelB,{user_id:"user-b",display_name:"Riya",player_number:2,joined_at:new Date().toISOString()});

const boundsA={left:100,top:80,width:800,height:500},boundsB={left:30,top:50,width:1200,height:760};
const pointA=normalizeStratMeetPointer(420,280,boundsA),pointB=normalizeStratMeetPointer(510,354,boundsB);
assert.ok(pointA&&pointB);
assert.ok(Math.abs(pointA.x-pointB.x)<.001&&Math.abs(pointA.y-pointB.y)<.001,"Different viewports/zoom must use normalized map-relative coordinates.");
const cursor=makeEvent("user-a","cursor",pointA.x,pointA.y);
await broadcastStratMeetEphemeral(channelA,cursor);
assert.equal(stateB.length,1,"Client B receives the cursor through the real app channel receiver.");
assert.equal(stateB[0].actor_id,"user-a");
assert.equal(stateB[0].display_name,"Oscar");
assert.equal(stateB[0].player_number,1);
assert.equal(stateB[0].x,pointA.x);
assert.deepEqual(cameraA,{zoom:1,x:0,y:0});
assert.deepEqual(cameraB,{zoom:2,x:80,y:-40},"Cursor delivery must not change either client's camera.");
const hues=getStratMeetParticipantHueMap([stateB[0],makeEvent("user-c","cursor",.1,.2,Date.now(),{player_number:1})]);
assert.equal(hues.size,2);
assert.notEqual(hues.get("user-a"),hues.get("user-c"),"Participant colour collision must be resolved deterministically.");
assert.deepEqual(hues,getStratMeetParticipantHueMap([stateB[0],makeEvent("user-c","cursor",.1,.2,Date.now(),{player_number:1})]));

let clock=1000;const scheduled=[];
const coalescer=createStratMeetEphemeralCoalescer(value=>{void broadcastStratMeetEphemeral(channelA,value);},()=>{},()=>clock,(callback,delay)=>{const item={callback,at:clock+delay};scheduled.push(item);return item;},handle=>{const index=scheduled.indexOf(handle);if(index>=0)scheduled.splice(index,1);});
const deliveredBefore=receivedCursorCount;
coalescer.push(makeEvent("user-a","cursor",.1,.1,Date.now()+10),50);
for(let n=0;n<30;n++)coalescer.push(makeEvent("user-a","cursor",n/30,.5,Date.now()+20+n),50);
assert.equal(scheduled.length,1,"Rapid movement must schedule one trailing broadcast.");
clock=1050;scheduled.shift().callback();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(receivedCursorCount,deliveredBefore+2,"The coalescer sends one immediate and one latest trailing sample, not all intermediate frames.");
assert.equal(stateB.at(-1).x,29/30,"The coalescer must deliver the latest pointer sample, not every intermediate frame.");
assert.equal(bus.durableOperations.length,0,"Cursor frames must never create durable board-operation rows.");
coalescer.cancel();

const sharedRegion={x:.28,y:.22,width:.34,height:.26};
const previewAt=Date.now();
const cameraPreview=makeEvent("user-a","preview",.45,.35,previewAt,{intent:"gesture",focus_sequence_number:1,region:sharedRegion});
await broadcastStratMeetEphemeral(channelA,cameraPreview);
assert.ok(latestFollowerCamera,"Client B must apply the Presenter camera preview through its real app-channel receiver.");
assert.ok(Math.abs(latestFollowerCamera.center.x-(sharedRegion.x+sharedRegion.width/2))<1e-9);
assert.ok(Math.abs(latestFollowerCamera.center.y-(sharedRegion.y+sharedRegion.height/2))<1e-9);
const portraitZoom=latestFollowerCamera.zoom;
followerViewport={...followerViewport,viewWidth:1280,viewHeight:800};
const recomputed=focusCameraForRegion(sharedRegion,followerViewport,4);
assert.ok(Math.abs(recomputed.center.x-latestFollowerCamera.center.x)<1e-9);
assert.ok(Math.abs(recomputed.center.y-latestFollowerCamera.center.y)<1e-9);
assert.notEqual(recomputed.zoom,portraitZoom,"The same map-space region must be framed with device-local zoom on a different aspect ratio.");
const stalePreview=makeEvent("user-a","preview",.1,.1,previewAt-20,{intent:"gesture",focus_sequence_number:0,region:{x:.02,y:.02,width:.1,height:.1}});
await broadcastStratMeetEphemeral(channelA,stalePreview);
assert.ok(Math.abs(latestFollowerCamera.center.x-(sharedRegion.x+sharedRegion.width/2))<1e-9,"Stale preview must not move the follower backwards.");
const cameraBeforeCursor=structuredClone(latestFollowerCamera);
await broadcastStratMeetEphemeral(channelA,makeEvent("user-a","cursor",.66,.44));
assert.deepEqual(latestFollowerCamera,cameraBeforeCursor,"A cursor broadcast after camera follow is active must not change the follower camera.");
const cameraBeforeFocusMarker=structuredClone(latestFollowerCamera);
await broadcastStratMeetEphemeral(channelA,makeEvent("user-a","focus",.71,.48));
assert.deepEqual(latestFollowerCamera,cameraBeforeFocusMarker,"A touch Focus Marker is an attention overlay, not a camera command.");

assert.equal(bus.durableOperations.length,0,"Transient camera previews must not create durable operation rows.");

const t=Date.now();
const fresh=makeEvent("user-a","focus",.2,.3,t);
await broadcastStratMeetEphemeral(channelA,fresh);
for(const type of ["preview","object-preview"]){
 const event=makeEvent("user-a",type,.3,.4,Date.now(),type==="object-preview"?{object_id:"obj-1",label:"Moving"}:{region:{x:.2,y:.2,width:.3,height:.3}});
 await broadcastStratMeetEphemeral(channelA,event);
}
assert.ok(stateB.some(event=>event.event_type==="focus"));
const initialFocus=stateB.find(event=>event.actor_id==="user-a"&&event.event_type==="focus");
assert.ok(initialFocus);
await broadcastStratMeetEphemeral(channelA,fresh);
assert.equal(stateB.filter(event=>event.actor_id==="user-a"&&event.event_type==="focus").length,1,"duplicate Focus Marker broadcasts must be idempotently coalesced per actor");
const newerFocus=makeEvent("user-a","focus",.8,.7,Date.now()+100);
await broadcastStratMeetEphemeral(channelA,newerFocus);
const olderFocus=makeEvent("user-a","focus",.1,.1,Date.now()+50);
await broadcastStratMeetEphemeral(channelA,olderFocus);
assert.equal(stateB.find(event=>event.actor_id==="user-a"&&event.event_type==="focus").x,.8,"delayed older Focus Marker events must not overwrite the latest marker");
const expiredFocus=makeEvent("user-a","focus",.05,.05,Date.now()-5000);
await channelA.send({type:"broadcast",event:"board_focus",payload:expiredFocus});
assert.equal(stateB.find(event=>event.actor_id==="user-a"&&event.event_type==="focus").x,.8,"expired Focus Marker events must not restore stale state");
assert.ok(stateB.some(event=>event.event_type==="preview"));
assert.ok(stateB.some(event=>event.event_type==="object-preview"));

const focusPreviewBefore=stateB.find(event=>event.event_type==="preview"&&!event.object_id);
const penPreviewOne=makeEvent("user-a","preview",.36,.42,Date.now()+10,{object_id:"pen-live-1",label:"Pen stroke",points:[{x:.2,y:.2},{x:.36,y:.42}],color:"#72d8ee",variant:"straight",intent:"gesture"});
await broadcastStratMeetEphemeral(channelA,penPreviewOne);
assert.ok(stateB.some(event=>event.event_type==="preview"&&event.object_id==="pen-live-1"&&event.points?.length===2),"Live pen points must reach the follower as an ephemeral preview.");
const penPreviewTwo=makeEvent("user-a","preview",.58,.61,Date.now()+11,{object_id:"pen-live-1",label:"Pen stroke",points:[{x:.2,y:.2},{x:.36,y:.42},{x:.58,y:.61}],color:"#72d8ee",variant:"straight",intent:"gesture"});
await broadcastStratMeetEphemeral(channelA,penPreviewTwo);
assert.equal(stateB.filter(event=>event.event_type==="preview"&&event.object_id==="pen-live-1").length,1,"A live pen stroke replaces its prior preview instead of accumulating events.");
assert.ok(focusPreviewBefore&&stateB.some(event=>event.event_type==="preview"&&!event.object_id),"Pen previews must not overwrite the presenter's independent camera-focus preview.");
const clearPenPreview=makeEvent("user-a","preview",.58,.61,Date.now()+12,{object_id:"pen-live-1",label:"Pen stroke",points:[],color:"#72d8ee",variant:"straight",intent:"gesture"});
await broadcastStratMeetEphemeral(channelA,clearPenPreview);
assert.ok(!stateB.some(event=>event.event_type==="preview"&&event.object_id==="pen-live-1"),"Finishing a pen stroke clears its transient preview for peers.");
assert.ok(stateB.some(event=>event.event_type==="preview"&&!event.object_id),"Clearing a pen stroke must preserve the independent camera-focus preview.");
assert.equal(bus.durableOperations.length,0,"Live pen previews must not create durable operation rows.");

const routeDraftOne=makeEvent("user-a","route-preview",.22,.31,Date.now(),{
 object_id:"route-draft-live-1",label:"Route draft",points:[{x:.22,y:.31}],color:"#72d8ee",dash:"solid",arrowhead:true,variant:"straight"
});
await broadcastStratMeetEphemeral(channelA,routeDraftOne);
assert.deepEqual(stateB.find(event=>event.event_type==="route-preview")?.points,[{x:.22,y:.31}],"The first route waypoint must appear on the follower immediately.");
const routeDraftThree=makeEvent("user-a","route-preview",.78,.82,Date.now()+1,{
 object_id:"route-draft-live-1",label:"Route draft",points:[{x:.22,y:.31},{x:.48,y:.55},{x:.78,y:.82}],color:"#72d8ee",dash:"solid",arrowhead:true,variant:"straight"
});
await broadcastStratMeetEphemeral(channelA,routeDraftThree);
assert.deepEqual(stateB.find(event=>event.event_type==="route-preview")?.points,[{x:.22,y:.31},{x:.48,y:.55},{x:.78,y:.82}],"Each new waypoint must update the shared connected polyline in order.");
assert.equal(stateB.filter(event=>event.actor_id==="user-a"&&event.event_type==="route-preview").length,1,"A live route draft is a single replaceable transient per presenter, not duplicate board objects.");
assert.equal(bus.durableOperations.length,0,"Live route waypoints must not create durable board operations before Finish route.");
const clearRouteDraft=makeEvent("user-a","route-preview",0,0,Date.now()+2,{object_id:"route-draft-live-1",label:"Route draft",points:[],color:"#72d8ee"});
await broadcastStratMeetEphemeral(channelA,clearRouteDraft);
assert.ok(!stateB.some(event=>event.actor_id==="user-a"&&event.event_type==="route-preview"),"Finishing or cancelling a route clears its transient preview for peers.");

const beforeBad=stateB.length;
for(const bad of [
 {...makeEvent("user-a","cursor"),session_id:"another-session"},
 {...makeEvent("user-a","cursor"),x:1.2},
 {...makeEvent("user-a","cursor"),sent_at:"not-a-date"},
 {...makeEvent("user-a","cursor"),expires_at:new Date(Date.now()-1).toISOString()},
 {...makeEvent("user-a","cursor",.5,.5,Date.now()-1700),expires_at:new Date(Date.now()+50).toISOString()},
 {...makeEvent("user-a","cursor"),event_type:"focus"},
 {...makeEvent("user-a","cursor"),actor_id:"forged-user"},
 {...makeEvent("user-a","object-preview"),object_id:"x".repeat(129)},
 {...makeEvent("user-a","route-preview"),object_id:"route-bad",points:[{x:.2,y:1.2}]},
 {...makeEvent("user-a","route-preview"),object_id:"route-bad",points:Array.from({length:101},()=>({x:.2,y:.2}))},
]){
 await channelA.send({type:"broadcast",event:"board_cursor",payload:bad});
}
assert.equal(stateB.length,beforeBad,"Malformed, expired, misrouted and out-of-session events must be rejected by the real receiver.");
const reorderBase=Date.now();
const newer=makeEvent("user-a","cursor",.8,.8,reorderBase+100);
await broadcastStratMeetEphemeral(channelA,newer);
const old=makeEvent("user-a","cursor",.1,.1,reorderBase+50);
await broadcastStratMeetEphemeral(channelA,old);
assert.equal(stateB.find(event=>event.event_type==="cursor").x,.8,"Reordered stale cursor events must not overwrite newer state.");

const other=makeEvent("user-c","focus");
stateB.push(other);
const activePresence=bus.presence.get("meeting-live-a");
activePresence.set("user-c",{user_id:"user-c",display_name:"Other member",player_number:3,joined_at:new Date().toISOString()});
bus.presenceChanged("meeting-live-a");
await channelA.unsubscribe();
assert.ok(!stateB.some(event=>event.actor_id==="user-a"),"Disconnect/presence departure clears every event for A.");
assert.ok(stateB.some(event=>event.actor_id==="user-c"),"Disconnect must preserve unrelated participants.");
const channelAReconnected=createStratMeetChannel(clientA,"meeting-live-a","user-a",()=>{},()=>{},()=>{},undefined,()=>{});
await trackStratMeetPresence(channelAReconnected,{user_id:"user-a",display_name:"Oscar",player_number:1,joined_at:new Date().toISOString()});
assert.ok(!stateB.some(event=>event.actor_id==="user-a"),"Reconnect must not resurrect stale cursor or focus state.");
await broadcastStratMeetEphemeral(channelAReconnected,makeEvent("user-a","cursor",.6,.7));
assert.ok(stateB.some(event=>event.actor_id==="user-a"),"A fresh post-reconnect cursor is accepted.");
await broadcastStratMeetAccessChange(channelAReconnected,{session_id:"meeting-live-a",actor_id:"owner",user_id:"user-a",granted:false,sent_at:new Date().toISOString()});
assert.ok(!stateB.some(event=>event.actor_id==="user-a"),"Tool Presenter Access revoke clears all A events.");
assert.ok(stateB.some(event=>event.actor_id==="user-c"),"Revocation preserves other participants' events.");
stateB.splice(0,stateB.length,...retainStratMeetEphemeralSession(stateB,"meeting-live-b"));
assert.equal(stateB.length,0,"Session switch/meeting end clears prior-session ephemeral state.");
await channelB.unsubscribe();await channelAReconnected.unsubscribe();
console.log("DETERMINISTIC TWO-CLIENT EPHEMERAL TRANSPORT HARNESS PASSED: actual application channel publisher/receiver, normalized cursor coordinates, shared camera preview delivery, per-device viewport framing, stale preview rejection, actor metadata, hue collisions, coalescing, no durable operation writes, stale/malformed/session rejection, presence departure, access revocation, reconnect and session teardown. This is not a live Supabase Realtime deployment test.");
