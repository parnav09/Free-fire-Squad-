export type LatencySample = { rttMs: number; at: number };
export class LatencyProbe {
  private pending = new Map<string, number>();
  private samples: LatencySample[] = [];
  private readonly now: () => number;
  private readonly maxSamples: number;
  constructor(now: () => number = () => Date.now(), maxSamples = 20) { this.now = now; this.maxSamples = maxSamples; }
  createPing(id: string) { const sentAt = this.now(); this.pending.set(id, sentAt); return { type: "ping" as const, id, sentAt }; }
  receivePong(id: string): LatencySample | null {
    const sentAt = this.pending.get(id); if (sentAt === undefined) return null;
    this.pending.delete(id);
    const sample = { rttMs: Math.max(0, this.now() - sentAt), at: this.now() };
    this.samples.push(sample); if (this.samples.length > this.maxSamples) this.samples.shift();
    return sample;
  }
  get medianMs(): number | null {
    if (!this.samples.length) return null;
    const sorted = this.samples.map(s => s.rttMs).sort((a,b) => a-b);
    return sorted[Math.floor((sorted.length - 1) / 2)];
  }
  get p95Ms(): number | null {
    if (!this.samples.length) return null;
    const sorted = this.samples.map(s => s.rttMs).sort((a,b) => a-b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * .95) - 1)];
  }
}
