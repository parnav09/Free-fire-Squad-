export type MessageKind = "view" | "cursor" | "draft" | "reliable";
type Rule = { intervalMs: number; burst: number };
const RULES: Record<MessageKind, Rule> = {
  view: { intervalMs: 90, burst: 1 },
  cursor: { intervalMs: 333, burst: 1 },
  draft: { intervalMs: 100, burst: 1 },
  reliable: { intervalMs: 0, burst: 32 },
};
/** Per-client adaptive limiter. Reliable object events are queued, never dropped. */
export class AdaptiveMessageLimiter {
  private last = new Map<MessageKind, number>();
  private reliableQueued = 0;
  private pressure = 1;
  private readonly now: () => number;
  constructor(now: () => number = () => Date.now()) { this.now = now; }
  setProjectPressure(messagesPerSecond: number, budget = 60) {
    this.pressure = messagesPerSecond >= budget ? Math.min(4, 1 + (messagesPerSecond - budget + 1) / 10) : 1;
  }
  allow(kind: MessageKind): boolean {
    if (kind === "reliable") { if (this.reliableQueued >= RULES.reliable.burst) return false; this.reliableQueued++; return true; }
    const time = this.now(), rule = RULES[kind], interval = rule.intervalMs * this.pressure;
    const previous = this.last.get(kind) ?? -Infinity;
    if (time - previous < interval) return false;
    this.last.set(kind, time); return true;
  }
  reliableDelivered() { this.reliableQueued = Math.max(0, this.reliableQueued - 1); }
  reset() { this.last.clear(); this.reliableQueued = 0; this.pressure = 1; }
}
