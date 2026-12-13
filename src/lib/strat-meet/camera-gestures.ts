export type StratMeetPointerPoint = { x: number; y: number };
export type StratMeetCameraOffset = { x: number; y: number };
export type StratMeetPinchBaseline = {
  distance: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  centerX: number;
  centerY: number;
  /** Untransformed map-stage center in client CSS pixels. */
  originX: number;
  originY: number;
};

/**
 * Build a fresh pinch baseline from the first two active pointers.
 * Re-basing after pointer membership changes prevents a stale distance/centroid
 * from producing a camera jump when a third finger enters or leaves.
 */
export function createStratMeetPinchBaseline(
  pointers: readonly StratMeetPointerPoint[],
  zoom: number,
  offset: StratMeetCameraOffset,
  mapOrigin: StratMeetPointerPoint = {x:0,y:0},
): StratMeetPinchBaseline | null {
  if (pointers.length < 2 || !Number.isFinite(zoom) || zoom <= 0) return null;
  const [first, second] = pointers;
  const dx = second.x - first.x;
  const dy = second.y - first.y;
  return {
    distance: Math.max(1, Math.hypot(dx, dy)),
    zoom,
    offsetX: offset.x,
    offsetY: offset.y,
    centerX: (first.x + second.x) / 2,
    centerY: (first.y + second.y) / 2,
    originX: mapOrigin.x,
    originY: mapOrigin.y,
  };
}


export type StratMeetPointerInputMode = "primary" | "pan" | "context" | "ignore";

/** Classify pointer-down exactly once so one physical input has one gesture owner. */
export function classifyStratMeetPointerInput(input: {
  pointerType: string; button: number; spaceKey: boolean;
}): StratMeetPointerInputMode {
  if (input.pointerType === "mouse") {
    if (input.button === 2) return "context";
    if (input.button === 1 || (input.button === 0 && input.spaceKey)) return "pan";
    if (input.button === 0) return "primary";
    return "ignore";
  }
  return input.button === 0 ? "primary" : "ignore";
}

/** Convert WheelEvent deltas to CSS pixels across DOM_DELTA_PIXEL/LINE/PAGE. */
export function normalizeStratMeetWheelDelta(deltaX:number,deltaY:number,deltaMode:number,viewportWidth:number,viewportHeight=viewportWidth):{x:number;y:number} {
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return {x:0,y:0};
  const unitX=deltaMode===1?16:deltaMode===2?Math.max(1,viewportWidth):1;
  const unitY=deltaMode===1?16:deltaMode===2?Math.max(1,viewportHeight):1;
  return {x:deltaX*unitX,y:deltaY*unitY};
}

/** Bound a single high-magnitude sample; subsequent trackpad samples stay smooth. */
export function getStratMeetWheelZoomFactor(deltaY:number):number {
  if(!Number.isFinite(deltaY))return 1;
  return Math.exp(-Math.max(-240,Math.min(240,deltaY))*0.0015);
}


/** Coalesce high-frequency camera input into one visual paint per animation frame. */
export function createStratMeetFrameCoalescer(
  requestFrame:(callback:()=>void)=>number,
  cancelFrame:(frameId:number)=>void,
  paint:()=>void,
):{schedule:()=>void;cancel:()=>void;flush:()=>void}{
  let frameId:number|undefined;
  const flush=()=>{
    // A flush is a no-op when there is no queued frame; callers can safely use
    // it at gesture boundaries without forcing redundant React camera renders.
    if(frameId===undefined)return;
    cancelFrame(frameId);frameId=undefined;
    paint();
  };
  return {
    schedule(){
      if(frameId!==undefined)return;
      frameId=requestFrame(()=>{frameId=undefined;paint();});
    },
    cancel(){
      if(frameId!==undefined)cancelFrame(frameId);
      frameId=undefined;
    },
    flush,
  };
}


/** Cursor publication is ephemeral and independent of camera-pan ownership. */
export function shouldPublishStratMeetCursor(input:{
  pointerType:string;meetingActive:boolean;canEdit:boolean;cameraPanActive:boolean;
}):boolean{
  return input.pointerType==="mouse"&&input.meetingActive&&input.canEdit&&!input.cameraPanActive;
}
