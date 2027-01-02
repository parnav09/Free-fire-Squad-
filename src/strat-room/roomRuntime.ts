export type RoomStatus = "idle" | "subscribing" | "hydrating" | "ready" | "reconnecting" | "error";
export type RoomObject<T = unknown> = { id: string; version: number; deleted: boolean; value?: T; updatedBy: string };
export type RoomEvent<T = unknown> = { type: "obj.add" | "obj.update" | "obj.delete"; object: RoomObject<T> };
export type ChannelStatus = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";
export interface PrivateRoomChannel {
  onBroadcast(handler: (event: RoomEvent) => void): void;
  subscribe(handler: (status: ChannelStatus) => void): void;
  send(event: RoomEvent): Promise<unknown>;
  unsubscribe(): Promise<unknown>;
}
export type RoomRuntimeOptions<T> = {
  roomId: string;
  createPrivateChannel: (name: string) => PrivateRoomChannel;
  loadBoard: (roomId: string) => Promise<RoomObject<T>[]>;
  onStatus?: (status: RoomStatus) => void;
  onObjects?: (objects: ReadonlyMap<string, RoomObject<T>>) => void;
  onError?: (error: Error) => void;
};
export class RoomRuntime<T = unknown> {
  private status: RoomStatus = "idle";
  private channel: PrivateRoomChannel | null = null;
  private generation = 0;
  private buffer: RoomEvent<T>[] = [];
  private readonly objects = new Map<string, RoomObject<T>>();
  private connectPromise: Promise<void> | null = null;
  private readonly options: RoomRuntimeOptions<T>;
  constructor(options: RoomRuntimeOptions<T>) { this.options = options; }
  getState(): RoomStatus { return this.status; }
  get canEdit(): boolean { return this.status === "ready"; }
  get board(): ReadonlyMap<string, RoomObject<T>> { return this.objects; }
  private setStatus(status: RoomStatus) { this.status = status; this.options.onStatus?.(status); }
  private apply(object: RoomObject<T>) {
    const current = this.objects.get(object.id);
    if (!current || object.version > current.version || (object.version === current.version && object.deleted && !current.deleted)) {
      this.objects.set(object.id, object);
    }
  }
  private applyEvent(event: RoomEvent<T>) { this.apply(event.object); }
  async connect(): Promise<void> {
    if (this.status === "ready") return;
    if (this.connectPromise) return this.connectPromise;
    const generation = ++this.generation;
    this.connectPromise = new Promise<void>((resolve, reject) => {
      this.setStatus("subscribing");
      const channel = this.options.createPrivateChannel("strat-room:" + this.options.roomId);
      this.channel = channel;
      channel.onBroadcast((event) => {
        if (generation !== this.generation) return;
        if (this.status !== "ready") this.buffer.push(event as RoomEvent<T>);
        else { this.applyEvent(event as RoomEvent<T>); this.options.onObjects?.(this.objects); }
      });
      channel.subscribe((status) => {
        if (generation !== this.generation) return;
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          const error = new Error("Strat Room channel " + status.toLowerCase());
          this.setStatus("error"); this.options.onError?.(error); this.connectPromise = null; reject(error); return;
        }
        if (status !== "SUBSCRIBED" || this.status === "hydrating" || this.status === "ready") return;
        this.setStatus("hydrating");
        void this.hydrate(generation).then(resolve, (error: unknown) => {
          const normalized = error instanceof Error ? error : new Error(String(error));
          this.setStatus("error"); this.options.onError?.(normalized); this.connectPromise = null; reject(normalized);
        });
      });
    });
    return this.connectPromise;
  }
  private async hydrate(generation: number) {
    const saved = await this.options.loadBoard(this.options.roomId);
    if (generation !== this.generation) return;
    for (const object of saved) this.apply(object);
    const queued = this.buffer; this.buffer = [];
    for (const event of queued) this.applyEvent(event);
    this.setStatus("ready");
    this.options.onObjects?.(this.objects);
  }
  async publish(event: RoomEvent<T>): Promise<void> {
    if (!this.canEdit || !this.channel) throw new Error("Room is not ready; editing is locked.");
    await this.channel.send(event);
  }
  async reconnect(): Promise<void> {
    if (this.status === "idle") return this.connect();
    this.setStatus("reconnecting");
    await this.disconnect();
    return this.connect();
  }
  async disconnect(): Promise<void> {
    ++this.generation;
    const old = this.channel; this.channel = null; this.connectPromise = null; this.buffer = [];
    if (old) await old.unsubscribe();
    this.setStatus("idle");
  }
}
