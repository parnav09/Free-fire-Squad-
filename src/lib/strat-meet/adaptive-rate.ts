export type StratMeetNetworkHints = {
  effectiveType?: string;
  saveData?: boolean;
  rtt?: number;
  downlink?: number;
  online?: boolean;
};
export type StratMeetAdaptiveSignals = StratMeetNetworkHints & {
  sendLatencyMs?: number;
  sendFailed?: boolean;
  pendingQueueDepth?: number;
  activePeers?: number;
};
export type StratMeetAdaptiveSnapshot = {
  intervalMs: number;
  tier: "offline" | "constrained" | "degraded" | "normal";
  estimatedRttMs: number | null;
  failureStreak: number;
  pendingQueueDepth: number;
  activePeers: number;
};

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/**
 * Adaptive transient-event pacing. It is deliberately conservative: the sender
 * slows down on measured ACK latency, failures, browser connection hints and
 * local backlog, then recovers gradually after sustained healthy samples.
 */
export class StratMeetAdaptiveRateController {
  private hints:StratMeetNetworkHints={online:true};
  private estimatedRtt:number|null=null;
  private failureStreak=0;
  private healthySamples=0;
  private queueDepth=0;
  private peers=1;
  private interval=50;
  private lastTier:StratMeetAdaptiveSnapshot["tier"]="normal";

  update(signals:StratMeetAdaptiveSignals={}):StratMeetAdaptiveSnapshot {
    this.hints={...this.hints,...signals};
    if(Number.isFinite(signals.pendingQueueDepth))this.queueDepth=Math.max(0,signals.pendingQueueDepth!);
    if(Number.isFinite(signals.activePeers))this.peers=Math.max(1,signals.activePeers!);
    if(Number.isFinite(signals.sendLatencyMs)&&signals.sendLatencyMs!>=0){
      this.estimatedRtt=this.estimatedRtt===null?signals.sendLatencyMs!:this.estimatedRtt*.75+signals.sendLatencyMs!*.25;
      if(signals.sendLatencyMs!<=180)this.healthySamples++;else this.healthySamples=0;
    }
    if(signals.sendFailed===true){this.failureStreak=Math.min(8,this.failureStreak+1);this.healthySamples=0;}
    else if(signals.sendFailed===false){this.failureStreak=Math.max(0,this.failureStreak-1);}

    const offline=this.hints.online===false;
    const effectiveType=this.hints.effectiveType??"";
    const constrained=this.hints.saveData===true||["slow-2g","2g"].includes(effectiveType);
    const degraded=effectiveType==="3g"||(this.hints.rtt??0)>300||(this.estimatedRtt??0)>300||
      (this.hints.downlink!==undefined&&this.hints.downlink<1)||this.failureStreak>=2||this.queueDepth>24;
    let target=offline?250:constrained?180:degraded?120:50;
    const severeRtt=(this.hints.rtt??0)>600||(this.estimatedRtt??0)>600;
    if(severeRtt)target=Math.max(target,this.failureStreak>0||this.queueDepth>64?250:180);
    if(this.queueDepth>256)target=250;
    else if(this.queueDepth>64)target=Math.max(target,180);
    if(this.peers>12)target=Math.max(target,Math.min(220,50+(this.peers-12)*8));
    if(this.failureStreak>=4)target=250;

    // Immediate slowdown; recovery is gradual and requires consecutive healthy ACKs.
    if(target>this.interval)this.interval=target;
    else if(target<this.interval&&this.healthySamples>=4&&this.failureStreak===0){
      this.interval=Math.max(target,this.interval-10);
    }
    this.interval=clamp(Math.round(this.interval),40,250);
    this.lastTier=offline?"offline":constrained?"constrained":degraded||this.interval>50?"degraded":"normal";
    return this.snapshot();
  }

  snapshot():StratMeetAdaptiveSnapshot {
    return {intervalMs:this.interval,tier:this.lastTier,estimatedRttMs:this.estimatedRtt===null?null:Math.round(this.estimatedRtt),failureStreak:this.failureStreak,pendingQueueDepth:this.queueDepth,activePeers:this.peers};
  }
}
