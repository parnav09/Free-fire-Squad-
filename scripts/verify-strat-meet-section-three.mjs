import test from "node:test";
import assert from "node:assert/strict";
import {isFreshStratMeetEphemeralEvent,pruneStratMeetEphemeralEvents,removeStratMeetEphemeralActor,retainPresentStratMeetEphemeralEvents,retainStratMeetEphemeralSession} from "../src/lib/strat-meet/ephemeral.ts";
const now=Date.parse("2026-12-12T12:00:00.000Z");
const ttl={cursor:1600,focus:4500,preview:2200,"object-preview":700};
const make=(actor_id,event_type,session_id="meeting-a",age=100)=>({session_id,actor_id,event_type,sent_at:new Date(now-age).toISOString(),expires_at:new Date(now-age+ttl[event_type]).toISOString()});
test("presence departure removes every pointer and attention event for departed actors",()=>{
 const events=[make("gone","cursor"),make("gone","focus"),make("gone","preview"),make("gone","object-preview"),make("present","cursor")];
 assert.deepEqual(retainPresentStratMeetEphemeralEvents(events,new Set(["present"]),"meeting-a"),[events[4]]);
});
test("Tool Presenter Access revocation removes all events for that actor only",()=>{
 const events=[make("revoked","cursor"),make("revoked","focus"),make("other","focus")];
 assert.deepEqual(removeStratMeetEphemeralActor(events,"revoked"),[events[2]]);
});
test("session changes never retain events from the previous meeting",()=>{
 const events=[make("a","cursor","meeting-a"),make("b","focus","meeting-b")];
 assert.deepEqual(retainStratMeetEphemeralSession(events,"meeting-b"),[events[1]]);
});
test("expiry policy rejects stale, future-dated, expired and overlong events",()=>{
 const fresh=make("a","cursor"),stale=make("a","cursor","meeting-a",1700);
 const future={...fresh,sent_at:new Date(now+501).toISOString()};
 const overlong={...fresh,expires_at:new Date(now+5000).toISOString()};
 assert.equal(isFreshStratMeetEphemeralEvent(fresh,now),true);
 assert.equal(isFreshStratMeetEphemeralEvent(stale,now),false);
 assert.equal(isFreshStratMeetEphemeralEvent(future,now),false);
 assert.equal(isFreshStratMeetEphemeralEvent(overlong,now),false);
 assert.deepEqual(pruneStratMeetEphemeralEvents([fresh,stale,future,overlong],now),[fresh]);
});
test("freshness bounds match focus, preview and object-preview lifetimes",()=>{
 for(const type of ["focus","preview","object-preview"])assert.equal(isFreshStratMeetEphemeralEvent(make("a",type),now),true);
});
