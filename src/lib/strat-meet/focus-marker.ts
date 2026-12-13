export const STRAT_MEET_FOCUS_LONG_PRESS_MS = 450;
export const STRAT_MEET_FOCUS_MOVE_CANCEL_PX = 10;
export const STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS = 3500;
export type FocusMarkerPress = { pointerId:number; x:number; y:number; mapX:number; mapY:number; startedAt:number };
export function canStartStratMeetFocusMarker(input:{pointerType:string;button:number;pointerCount:number;tool:string;liveMeetingActive:boolean;canEditCanvas:boolean;isCanvasBackground:boolean}):boolean {
  return input.pointerType==="touch"&&input.button===0&&input.pointerCount===1&&input.liveMeetingActive&&input.canEditCanvas&&input.isCanvasBackground&&(input.tool==="select"||input.tool==="pan");
}
export function normalizeStratMeetFocusPoint(clientX:number,clientY:number,bounds:{left:number;top:number;width:number;height:number}):{x:number;y:number}|null {
  if(![clientX,clientY,bounds.left,bounds.top,bounds.width,bounds.height].every(Number.isFinite)||bounds.width<=0||bounds.height<=0)return null;
  const x=(clientX-bounds.left)/bounds.width,y=(clientY-bounds.top)/bounds.height;
  if(x<0||x>1||y<0||y>1)return null;
  return{x,y};
}
export function shouldCancelStratMeetFocusPress(press:Pick<FocusMarkerPress,"pointerId"|"x"|"y">,pointerId:number,clientX:number,clientY:number):boolean {
  return press.pointerId===pointerId&&Math.hypot(clientX-press.x,clientY-press.y)>STRAT_MEET_FOCUS_MOVE_CANCEL_PX;
}
export function hasStratMeetFocusLongPressElapsed(startedAt:number,now:number):boolean {
  return Number.isFinite(startedAt)&&Number.isFinite(now)&&now-startedAt>=STRAT_MEET_FOCUS_LONG_PRESS_MS;
}
export function getStratMeetFocusCoachStorageKey(userId:string):string {
  return `squad-os:strat-meet:focus-coach:v1:${userId}`;
}
export function shouldShowStratMeetFocusCoach(input:{liveMeetingActive:boolean;hasToolAccess:boolean;coarsePointer:boolean;storedValue:string|null}):boolean {
  return input.liveMeetingActive&&input.hasToolAccess&&input.coarsePointer&&!input.storedValue;
}
