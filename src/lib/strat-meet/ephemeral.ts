export type StratMeetEphemeralPointerEvent = {
  session_id: string; actor_id: string;
  event_type: "cursor" | "focus" | "preview" | "object-preview";
  sent_at: string; expires_at: string;
};
const MAX_AGE_MS: Record<StratMeetEphemeralPointerEvent["event_type"], number> = {
  cursor: 1600, focus: 4500, preview: 2200, "object-preview": 700,
};
export function isStratMeetEphemeralPointerEvent(event: Pick<StratMeetEphemeralPointerEvent,"event_type">): boolean {
  return event.event_type==="cursor"||event.event_type==="focus"||event.event_type==="preview"||event.event_type==="object-preview";
}
export function isFreshStratMeetEphemeralEvent(event: StratMeetEphemeralPointerEvent, now=Date.now()): boolean {
  if(!isStratMeetEphemeralPointerEvent(event))return false;
  const sentAt=Date.parse(event.sent_at),expiresAt=Date.parse(event.expires_at),maxAge=MAX_AGE_MS[event.event_type];
  return Number.isFinite(sentAt)&&Number.isFinite(expiresAt)&&sentAt<=now+500&&now-sentAt<=maxAge&&expiresAt>now&&expiresAt<=sentAt+maxAge+250;
}
export function retainPresentStratMeetEphemeralEvents<T extends StratMeetEphemeralPointerEvent>(events:T[],activeActorIds:ReadonlySet<string>,sessionId:string):T[]{
  return events.filter(event=>event.session_id===sessionId&&activeActorIds.has(event.actor_id));
}
export function removeStratMeetEphemeralActor<T extends StratMeetEphemeralPointerEvent>(events:T[],actorId:string):T[]{
  return events.filter(event=>event.actor_id!==actorId);
}
export function retainStratMeetEphemeralSession<T extends StratMeetEphemeralPointerEvent>(events:T[],sessionId:string):T[]{
  return events.filter(event=>event.session_id===sessionId);
}
export function pruneStratMeetEphemeralEvents<T extends StratMeetEphemeralPointerEvent>(events:T[],now=Date.now()):T[]{
  return events.filter(event=>isFreshStratMeetEphemeralEvent(event,now));
}
