import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { PrivateRoomChannel, ChannelStatus, RoomEvent, RoomObject } from "./roomRuntime";

const EVENT_NAME = "strat_room_event";

class SupabasePrivateRoomChannel implements PrivateRoomChannel {
  private readonly channel: RealtimeChannel;
  constructor(channel: RealtimeChannel) { this.channel = channel; }
  onBroadcast(handler: (event: RoomEvent) => void) {
    this.channel.on("broadcast", { event: EVENT_NAME }, ({ payload }) => {
      if (payload && typeof payload === "object") handler(payload as RoomEvent);
    });
  }
  subscribe(handler: (status: ChannelStatus) => void) {
    this.channel.subscribe((status) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        handler(status);
      }
    });
  }
  async send(event: RoomEvent) {
    const result = await this.channel.send({ type: "broadcast", event: EVENT_NAME, payload: event });
    if (result !== "ok") throw new Error("Strat Room broadcast failed: " + String(result));
    return result;
  }
  async unsubscribe() { return this.channel.unsubscribe(); }
}

type StoredObject = {
  id: string;
  room_id: string;
  object_type: string;
  geometry: Record<string, unknown>;
  style: Record<string, unknown>;
  version: number;
  deleted: boolean;
  updated_by: string;
};

export function createSupabaseRoomAdapter(client: SupabaseClient) {
  return {
    createPrivateChannel(topic: string): PrivateRoomChannel {
      if (!/^strat-room:[0-9a-f-]{36}$/i.test(topic)) throw new Error("Invalid Strat Room topic.");
      return new SupabasePrivateRoomChannel(client.channel(topic, { config: { private: true } }));
    },
    async loadBoard(roomId: string): Promise<RoomObject<{ objectType: string; geometry: Record<string, unknown>; style: Record<string, unknown> }>[]> {
      const { data, error } = await client
        .from("strat_room_objects")
        .select("id,room_id,object_type,geometry,style,version,deleted,updated_by")
        .eq("room_id", roomId)
        .order("updated_at", { ascending: true });
      if (error) throw new Error("Unable to hydrate Strat Room board: " + error.message);
      return ((data ?? []) as unknown as StoredObject[]).map((row) => ({
        id: row.id,
        version: Number(row.version),
        deleted: row.deleted,
        updatedBy: row.updated_by,
        value: { objectType: row.object_type, geometry: row.geometry, style: row.style },
      }));
    },
    async saveObject(input: {
      roomId: string;
      objectId: string;
      objectType: string;
      geometry: Record<string, unknown>;
      style: Record<string, unknown>;
      version: number;
      deleted: boolean;
    }): Promise<boolean> {
      const { data, error } = await client.rpc("strat_room_upsert_object", {
        p_room_id: input.roomId,
        p_object_id: input.objectId,
        p_object_type: input.objectType,
        p_geometry: input.geometry,
        p_style: input.style,
        p_version: input.version,
        p_deleted: input.deleted,
      });
      if (error) throw new Error("Unable to save Strat Room object: " + error.message);
      return data === true;
    },
  };
}
