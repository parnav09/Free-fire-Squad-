import test from "node:test";
import assert from "node:assert/strict";
import { RoomRuntime } from "../src/strat-room/roomRuntime.ts";
import { AdaptiveMessageLimiter } from "../src/strat-room/messageLimiter.ts";
import { LatencyProbe } from "../src/strat-room/latency.ts";
import { createSupabaseRoomAdapter } from "../src/strat-room/supabaseRoomChannel.ts";

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function fakeChannel() {
  let listener, subscribed;
  return {
    onBroadcast(fn) { listener = fn; },
    subscribe(fn) { subscribed = fn; },
    send: async () => ({ ok: true }),
    unsubscribe: async function() { this.unsubscribed = true; return { ok: true }; },
    emit(event) { listener?.(event); },
    status(value = "SUBSCRIBED") { subscribed?.(value); },
  };
}
test("room subscribes, buffers events, hydrates snapshot, applies buffered newer version, then unlocks", async () => {
  const channel = fakeChannel(); let finishLoad;
  const runtime = new RoomRuntime({ roomId:"r1", createPrivateChannel:name=>{assert.equal(name,"strat-room:r1");return channel;}, loadBoard:()=>new Promise(resolve=>{finishLoad=resolve;}) });
  const connected = runtime.connect();
  assert.equal(runtime.getState(),"subscribing"); assert.equal(runtime.canEdit,false);
  channel.status(); assert.equal(runtime.getState(),"hydrating");
  channel.emit({type:"obj.update",object:{id:"o1",version:2,deleted:false,value:"new",updatedBy:"u1"}});
  finishLoad([{id:"o1",version:1,deleted:false,value:"old",updatedBy:"u1"}]);
  await connected;
  assert.equal(runtime.canEdit,true); assert.equal(runtime.board.get("o1").value,"new");
  await runtime.disconnect(); assert.equal(runtime.getState(),"idle");
});
test("versioned objects retain tombstones and ignore stale updates", async () => {
  const channel=fakeChannel(); const runtime=new RoomRuntime({roomId:"r",createPrivateChannel:()=>channel,loadBoard:async()=>[]});
  const connected=runtime.connect(); channel.status(); await connected;
  await runtime.publish({type:"obj.delete",object:{id:"x",version:4,deleted:true,updatedBy:"u"}});
  channel.emit({type:"obj.delete",object:{id:"x",version:4,deleted:true,updatedBy:"u"}});
  channel.emit({type:"obj.update",object:{id:"x",version:3,deleted:false,value:"stale",updatedBy:"u"}});
  assert.equal(runtime.board.get("x").deleted,true);
});
test("limiter bounds high-frequency events and adapts to project pressure", () => {
  let now=1000; const limiter=new AdaptiveMessageLimiter(()=>now);
  assert.equal(limiter.allow("view"),true); assert.equal(limiter.allow("view"),false);
  now+=100; assert.equal(limiter.allow("view"),true);
  limiter.setProjectPressure(80,60); now+=100; assert.equal(limiter.allow("view"),false);
  assert.equal(limiter.allow("reliable"),true); limiter.reliableDelivered();
});
test("latency probe measures ping/pong RTT and rejects unknown pong", () => {
  let now=10; const probe=new LatencyProbe(()=>now);
  assert.equal(probe.receivePong("unknown"),null);
  probe.createPing("p1"); now=58;
  assert.equal(probe.receivePong("p1").rttMs,48);
  assert.equal(probe.medianMs,48); assert.equal(probe.p95Ms,48);
});

test("reconnect replaces the channel, rehydrates before edits, and ignores stale channel events", async () => {
  const channels = [];
  let loads = 0;
  const runtime = new RoomRuntime({
    roomId: "reconnect-room",
    createPrivateChannel: (topic) => {
      assert.equal(topic, "strat-room:reconnect-room");
      const channel = fakeChannel();
      channels.push(channel);
      return channel;
    },
    loadBoard: async () => {
      loads++;
      return [{ id: "saved", version: loads, deleted: false, value: "snapshot-" + loads, updatedBy: "server" }];
    },
  });
  const first = runtime.connect();
  channels[0].status();
  await first;
  assert.equal(runtime.canEdit, true);
  const reconnecting = runtime.reconnect();
  assert.equal(runtime.canEdit, false);
  // reconnect awaits the old channel unsubscribe before constructing its replacement.
  await tick();
  assert.equal(channels[0].unsubscribed, true);
  assert.equal(channels.length, 2);
  channels[0].emit({ type: "obj.update", object: { id: "stale", version: 99, deleted: false, value: "old-channel", updatedBy: "u" } });
  channels[1].status();
  await reconnecting;
  assert.equal(runtime.canEdit, true);
  assert.equal(runtime.board.has("stale"), false);
  assert.equal(runtime.board.get("saved").value, "snapshot-2");
  assert.equal(loads, 2);
  await runtime.disconnect();
});

test("four-client adaptive ephemeral traffic stays below the 60 messages/sec project budget", () => {
  let now = 0;
  const clients = Array.from({ length: 4 }, () => {
    const limiter = new AdaptiveMessageLimiter(() => now);
    limiter.setProjectPressure(100, 60);
    return limiter;
  });
  let accepted = 0;
  for (let ms = 0; ms < 10000; ms += 10) {
    now = ms;
    for (const limiter of clients) {
      for (const kind of ["view", "cursor", "draft"]) {
        if (limiter.allow(kind)) accepted++;
      }
    }
  }
  const aggregatePerSecond = accepted / 10;
  assert.ok(aggregatePerSecond < 60, "aggregate ephemeral rate was " + aggregatePerSecond + " msg/s");
});

test("Supabase adapter creates one private topic channel and forwards broadcast payloads", async () => {
  let channelArgs, registered, subscribed, sent;
  const rawChannel = {
    on(type, filter, callback) { registered = { type, filter }; this.callback = callback; return this; },
    subscribe(callback) { subscribed = callback; return this; },
    async send(message) { sent = message; return "ok"; },
    async unsubscribe() { return "ok"; },
  };
  const client = {
    channel: (topic, config) => { channelArgs = { topic, config }; return rawChannel; },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
    rpc: async () => ({ data: true, error: null }),
  };
  const adapter = createSupabaseRoomAdapter(client);
  const channel = adapter.createPrivateChannel("strat-room:20000000-0000-0000-0000-000000000001");
  assert.deepEqual(channelArgs.config, { config: { private: true } });
  assert.equal(channelArgs.topic, "strat-room:20000000-0000-0000-0000-000000000001");
  let received;
  channel.onBroadcast((event) => { received = event; });
  assert.equal(registered.type, "broadcast");
  assert.equal(registered.filter.event, "strat_room_event");
  rawChannel.callback({ payload: { type: "obj.add", object: { id: "a", version: 1, deleted: false, updatedBy: "u" } } });
  assert.equal(received.type, "obj.add");
  let statusReceived;
  channel.subscribe((status) => { statusReceived = status; });
  subscribed("SUBSCRIBED");
  assert.equal(statusReceived, "SUBSCRIBED");
  await channel.send({ type: "obj.add", object: { id: "a", version: 1, deleted: false, updatedBy: "u" } });
  assert.equal(sent.event, "strat_room_event");
});

test("Supabase adapter rejects non-Strat-Room topics and maps persisted objects and RPC writes", async () => {
  let rpcArgs;
  const client = {
    channel: () => { throw new Error("must not create channel for invalid topic"); },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [{ id: "o", room_id: "r", object_type: "pen", geometry: { x: 1 }, style: {}, version: 7, deleted: false, updated_by: "u" }], error: null }) }) }) }),
    rpc: async (name, args) => { rpcArgs = { name, args }; return { data: true, error: null }; },
  };
  const adapter = createSupabaseRoomAdapter(client);
  assert.throws(() => adapter.createPrivateChannel("public-room"), /Invalid Strat Room topic/);
  const rows = await adapter.loadBoard("r");
  assert.equal(rows[0].version, 7);
  assert.equal(rows[0].value.objectType, "pen");
  const saved = await adapter.saveObject({ roomId: "r", objectId: "o", objectType: "pen", geometry: {}, style: {}, version: 8, deleted: false });
  assert.equal(saved, true);
  assert.equal(rpcArgs.name, "strat_room_upsert_object");
  assert.equal(rpcArgs.args.p_version, 8);
});
