import type { StratMeetEphemeralEvent } from "./realtime";

export type StratMeetEphemeralPointerEvent = {
  session_id: string; actor_id: string;
  event_type: "cursor" | "focus" | "preview" | "object-preview" | "route-preview" | "shape-preview" | "clear-previews";
  sent_at: string; expires_at: string;
};
const MAX_AGE_MS: Record<StratMeetEphemeralPointerEvent["event_type"], number> = {
  cursor: 1600, focus: 4500, preview: 2200, "object-preview": 700, "route-preview": 30000, "shape-preview": 2200, "clear-previews": 2200,
};
const CHANNEL_EVENT: Record<StratMeetEphemeralPointerEvent["event_type"],string> = {
  cursor:"board_cursor",focus:"board_focus",preview:"board_preview","object-preview":"board_object_preview","route-preview":"board_route_preview", "shape-preview":"board_shape_preview", "clear-previews":"board_clear_previews",
};
export function isStratMeetEphemeralPointerEvent(event: Pick<StratMeetEphemeralPointerEvent,"event_type">): boolean {
  return event.event_type==="cursor"||event.event_type==="focus"||event.event_type==="preview"||event.event_type==="object-preview"||event.event_type==="route-preview"||event.event_type==="shape-preview"||event.event_type==="clear-previews";
}
export function isFreshStratMeetEphemeralEvent(event: StratMeetEphemeralPointerEvent, now=Date.now()): boolean {
  if(!isStratMeetEphemeralPointerEvent(event))return false;
  const sentAt=Date.parse(event.sent_at),expiresAt=Date.parse(event.expires_at),maxAge=MAX_AGE_MS[event.event_type];
  return Number.isFinite(sentAt)&&Number.isFinite(expiresAt)&&sentAt<=now+500&&now-sentAt<=maxAge&&expiresAt>now&&expiresAt<=sentAt+maxAge+250;
}
export function isValidStratMeetEphemeralChannelEvent(event:StratMeetEphemeralEvent,channelEvent:string,sessionId:string,now=Date.now()):boolean {
  if(!event||event.session_id!==sessionId||!event.event_id||!event.actor_id||!event.user_id||
    event.actor_id!==event.user_id||typeof event.display_name!=="string"||
    !isStratMeetEphemeralPointerEvent(event)||CHANNEL_EVENT[event.event_type]!==channelEvent||
    (event.player_number!==null&&(!Number.isSafeInteger(event.player_number)||event.player_number<1))||
    !Number.isFinite(event.x)||!Number.isFinite(event.y)||event.x<0||event.x>1||event.y<0||event.y>1||
    !isFreshStratMeetEphemeralEvent(event,now))return false;
  if(event.event_type==="object-preview"&&(typeof event.object_id!=="string"||event.object_id.length>128||typeof event.label!=="string"||event.label.length>80))return false;
  if(event.event_type==="route-preview"||event.event_type==="shape-preview"){
    if(typeof event.object_id!=="string"||event.object_id.length>128||!Array.isArray(event.points)||event.points.length>100)return false;
    if(!event.points.every(point=>point&&Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1))return false;
    if(event.color!==undefined&&(typeof event.color!=="string"||!/^#[0-9a-f]{6}$/i.test(event.color)))return false;
    if(event.dash!==undefined&&!["solid","dashed","dotted","dash-dot"].includes(event.dash))return false;
    if(event.variant!==undefined&&!["straight","curved","orthogonal"].includes(event.variant))return false;
    if(event.arrowhead!==undefined&&typeof event.arrowhead!=="boolean")return false;\n    if(event.event_type==="shape-preview"&&(!event.shape||!["circle","ellipse","rectangle","rounded-rectangle","triangle","polygon"].includes(event.shape)))return false;\n    if(event.fill!==undefined&&(typeof event.fill!=="string"||!/^#[0-9a-f]{6}$/i.test(event.fill)))return false;\n    if(event.opacity!==undefined&&(!Number.isFinite(event.opacity)||event.opacity<0||event.opacity>1))return false;\n    if(event.width!==undefined&&(!Number.isFinite(event.width)||event.width<1||event.width>20))return false;
  }
  if(event.region&&(![event.region.x,event.region.y,event.region.width,event.region.height].every(Number.isFinite)||
    event.region.x<0||event.region.y<0||event.region.width<=0||event.region.height<=0||
    event.region.x+event.region.width>1.001||event.region.y+event.region.height>1.001))return false;
  return true;
}
export function acceptStratMeetSharedFocusPreview(
  event:StratMeetEphemeralEvent,
  lastSentAt:number,
  lastSequence:number,
  now=Date.now(),
):{sentAt:number;sequence:number|null;region:{x:number;y:number;width:number;height:number}}|null {
  if(event.event_type!=="preview"||!event.region||!isFreshStratMeetEphemeralEvent(event,now))return null;
  const sentAt=Date.parse(event.sent_at),region=event.region;
  const sequence=Number(event.focus_sequence_number);
  const hasSequence=Number.isSafeInteger(sequence)&&sequence>0;
  const newer=hasSequence?sequence>lastSequence:sentAt>lastSentAt;
  if(event.focus_sequence_number!==undefined&&!hasSequence)return null;
  if(!Number.isFinite(sentAt)||!newer
    ||![region.x,region.y,region.width,region.height].every(Number.isFinite)
    ||region.x<0||region.y<0||region.width<=0||region.height<=0
    ||region.x+region.width>1.000001||region.y+region.height>1.000001)return null;
  return {sentAt,sequence:hasSequence?sequence:null,region};
}
export function upsertStratMeetEphemeralEvent<T extends StratMeetEphemeralEvent>(events:T[],event:T,localActorId:string,sessionId:string,now=Date.now()):T[] {
  if(event.actor_id===localActorId||event.session_id!==sessionId||!isFreshStratMeetEphemeralEvent(event,now))return events;
  if((event.event_type==="route-preview"||event.event_type==="shape-preview")&&event.points?.length===0)return events.filter(row=>row.actor_id!==event.actor_id||row.event_type!=="route-preview");
  if(event.event_type==="preview"&&event.object_id&&event.points?.length===0)return events.filter(row=>row.actor_id!==event.actor_id||row.event_type!=="preview"||row.object_id!==event.object_id);
  const previous=events.find(row=>row.actor_id===event.actor_id&&row.event_type===event.event_type&&(event.event_type!=="preview"||row.object_id===event.object_id));
  if(previous&&Date.parse(previous.sent_at)>=Date.parse(event.sent_at))return events;
  return [...events.filter(row=>row.actor_id!==event.actor_id||row.event_type!==event.event_type||(event.event_type==="preview"&&row.object_id!==event.object_id)),event].slice(-24);
}
export function retainPresentStratMeetEphemeralEvents<T extends StratMeetEphemeralEvent>(events:T[],activeActorIds:ReadonlySet<string>,sessionId:string):T[]{
  return events.filter(event=>event.session_id===sessionId&&activeActorIds.has(event.actor_id));
}
export function removeStratMeetEphemeralActor<T extends StratMeetEphemeralEvent>(events:T[],actorId:string):T[]{
  return events.filter(event=>event.actor_id!==actorId);
}
export function retainStratMeetEphemeralSession<T extends StratMeetEphemeralEvent>(events:T[],sessionId:string):T[]{
  return events.filter(event=>event.session_id===sessionId);
}
export function pruneStratMeetEphemeralEvents<T extends StratMeetEphemeralEvent>(events:T[],now=Date.now()):T[]{
  return events.filter(event=>isFreshStratMeetEphemeralEvent(event,now));
}
export function stableStratMeetParticipantHue(identity:string):number {
  let hash=2166136261;
  for(let index=0;index<identity.length;index++)hash=Math.imul(hash^identity.charCodeAt(index),16777619);
  return (hash>>>0)%360;
}
export function getStratMeetParticipantHueMap(events:readonly Pick<StratMeetEphemeralEvent,"actor_id"|"user_id"|"player_number">[]):Map<string,number> {
  const participants=[...new Map(events.map(event=>[event.actor_id,event])).values()].sort((a,b)=>a.actor_id.localeCompare(b.actor_id));
  const used=new Set<number>(),colors=new Map<string,number>();
  for(const participant of participants){
    let hue=participant.player_number?((participant.player_number*67)%360):stableStratMeetParticipantHue(participant.actor_id||participant.user_id);
    while(used.has(hue))hue=(hue+47)%360;
    used.add(hue);colors.set(participant.actor_id,hue);
  }
  return colors;
}
export type StratMeetEphemeralCoalescer<T>={push:(value:T,intervalMs:number)=>void;cancel:()=>void;flush:()=>void};
export function createStratMeetEphemeralCoalescer<T>(
  send:(value:T)=>void,
  onCoalesced?:(value:T)=>void,
  clock:()=>number=()=>performance.now(),
  schedule:(callback:()=>void,delay:number)=>unknown=(callback,delay)=>setTimeout(callback,delay),
  cancelTimer:(handle:unknown)=>void=handle=>clearTimeout(handle as ReturnType<typeof setTimeout>),
):StratMeetEphemeralCoalescer<T>{
  let lastSentAt=-Infinity,pending:T|null=null,timer:unknown=null;
  const flush=()=>{
    if(timer!==null){cancelTimer(timer);timer=null;}
    const value=pending;pending=null;
    if(value!==null){lastSentAt=clock();send(value);}
  };
  return {
    push(value,intervalMs){
      const interval=Math.max(0,intervalMs);
      if(timer!==null){pending=value;onCoalesced?.(value);return;}
      const elapsed=clock()-lastSentAt;
      if(elapsed>=interval){lastSentAt=clock();send(value);return;}
      pending=value;onCoalesced?.(value);
      timer=schedule(()=>{timer=null;const latest=pending;pending=null;if(latest!==null){lastSentAt=clock();send(latest);}},Math.max(0,interval-elapsed));
    },
    cancel(){if(timer!==null)cancelTimer(timer);timer=null;pending=null;},
    flush,
  };
}
