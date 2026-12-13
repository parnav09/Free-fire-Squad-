export type TacticalPoint = { x: number; y: number };
export type TacticalKind = "pin" | "player" | "text" | "route" | "draw" | "shape" | "zone" | "marker" | "image";
export type TacticalObject = {
  id: string; kind: TacticalKind; x: number; y: number; label: string;
  points?: (TacticalPoint & { pressure?: number })[]; color?: string; fill?: string; opacity?: number; width?: number;
  variant?: string; shape?: string; dash?: string; arrowhead?: boolean; locked?: boolean;
  layer?: string; groupId?: string; rotation?: number; size?: number; fontSize?: number;
  playerId?: string; pinType?: "PLAN" | "HOLD" | "DANGER"; layerOrder?: number;
  segmentStyles?: { color?: string; width?: number; dash?: string; opacity?: number; direction?: "forward" | "reverse" | "both" | "none" }[];
  asset_path?: string; cropX?: number; cropY?: number; cropZoom?: number; flipX?: boolean; flipY?: boolean;
  imageAlt?: string; imageWidth?: number; imageHeight?: number; aspectRatioLocked?: boolean;
};
export type TacticalLayer = { id: string; name: string; visible: boolean; locked: boolean; order: number };
export type TacticalLegendItem = { id: string; label: string; color: string; symbol: string; visible: boolean; includeInExport: boolean; order: number };
export type TacticalOperation =
  | { opId: string; actorId: string; sequence: number; at: number; type: "create"; object: TacticalObject }
  | { opId: string; actorId: string; sequence: number; at: number; type: "restore"; object: TacticalObject }
  | { opId: string; actorId: string; sequence: number; at: number; type: "update"; objectId: string; before: Partial<TacticalObject>; after: Partial<TacticalObject> }
  | { opId: string; actorId: string; sequence: number; at: number; type: "delete"; object: TacticalObject }
  | { opId: string; actorId: string; sequence: number; at: number; type: "reorder"; objectId: string; before: number; after: number };
export type ApplyResult = { objects: TacticalObject[]; applied: boolean; conflict?: "stale-sequence" | "object-missing" | "object-exists" | "object-locked" | "invalid-object" };
export const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

export type FocusCamera = { center: TacticalPoint; zoom: number };
export type FocusViewport = { mapWidth: number; mapHeight: number; viewWidth: number; viewHeight: number };

/** Fit a normalized shared map-space region to this device's own viewport. */
export function focusCameraForRegion(
  region: { x: number; y: number; width: number; height: number },
  viewport: FocusViewport,
  maxZoom: number
): FocusCamera {
  const {mapWidth,mapHeight,viewWidth,viewHeight}=viewport;
  if (![region.x,region.y,region.width,region.height,mapWidth,mapHeight,viewWidth,viewHeight,maxZoom].every(Number.isFinite)
    || mapWidth<=0||mapHeight<=0||viewWidth<=0||viewHeight<=0||region.width<=0||region.height<=0
    ||region.x<0||region.y<0||region.x+region.width>1.001||region.y+region.height>1.001) {
    return {center:{x:.5,y:.5},zoom:1};
  }
  const x=clamp01(region.x),y=clamp01(region.y);
  const right=clamp01(region.x+region.width),bottom=clamp01(region.y+region.height);
  const width=Math.max(.001,right-x),height=Math.max(.001,bottom-y);
  return {
    center:{x:clamp01(x+width/2),y:clamp01(y+height/2)},
    zoom:Math.max(1,Math.min(Math.max(1,maxZoom),viewWidth/(width*mapWidth),viewHeight/(height*mapHeight)))
  };
}

/** Interpolate focal position and logarithmic visible scale without overshoot. */
export function interpolateFocusCamera(current: FocusCamera,target: FocusCamera,deltaMs:number,smoothingMs:number): FocusCamera {
  const alpha=1-Math.exp(-Math.max(0,Math.min(48,Number.isFinite(deltaMs)?deltaMs:0))/Math.max(1,smoothingMs));
  return {
    center:{
      x:clamp01(current.center.x+(target.center.x-current.center.x)*alpha),
      y:clamp01(current.center.y+(target.center.y-current.center.y)*alpha)
    },
    zoom:Math.exp(Math.log(Math.max(1,current.zoom))+(Math.log(Math.max(1,target.zoom))-Math.log(Math.max(1,current.zoom)))*alpha)
  };
}

/** Convert a normalized focal point back into a device-local, edge-clamped camera offset. */
export function focusCameraOffset(camera:FocusCamera,viewport:FocusViewport):TacticalPoint {
  const maxX=Math.max(0,(viewport.mapWidth*camera.zoom-viewport.viewWidth)/2);
  const maxY=Math.max(0,(viewport.mapHeight*camera.zoom-viewport.viewHeight)/2);
  return {
    x:Math.max(-maxX,Math.min(maxX,(.5-camera.center.x)*viewport.mapWidth*camera.zoom)),
    y:Math.max(-maxY,Math.min(maxY,(.5-camera.center.y)*viewport.mapHeight*camera.zoom))
  };
}
export const snapCoordinate = (p: TacticalPoint, grid = .025): TacticalPoint => { const s = Math.max(.001, Math.min(.25, grid)); return {x:clamp01(Math.round(p.x/s)*s),y:clamp01(Math.round(p.y/s)*s)}; };
export const distance = (a:TacticalPoint,b:TacticalPoint) => Math.hypot(a.x-b.x,a.y-b.y);
export function distanceToSegment(p:TacticalPoint,a:TacticalPoint,b:TacticalPoint):number { const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;if(!l)return distance(p,a);const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l));return distance(p,{x:a.x+t*dx,y:a.y+t*dy}); }

export type PolygonValidationReason = "too-few-vertices"|"too-many-vertices"|"non-finite"|"out-of-bounds"|"duplicate-vertices"|"zero-area"|"self-intersection";
export type PolygonValidation = {valid:true;area:number}|{valid:false;reason:PolygonValidationReason};

/** Reject malformed map polygons before they can be committed or edited. */
export function validatePolygonGeometry(points:readonly TacticalPoint[],maxVertices=100):PolygonValidation {
 if(points.length<3)return{valid:false,reason:"too-few-vertices"};
 if(points.length>Math.max(3,Math.min(100,maxVertices)))return{valid:false,reason:"too-many-vertices"};
 if(points.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)))return{valid:false,reason:"non-finite"};
 if(points.some(point=>point.x<0||point.x>1||point.y<0||point.y>1))return{valid:false,reason:"out-of-bounds"};
 const epsilon=1e-7;
 for(let i=0;i<points.length;i++){
  const next=points[(i+1)%points.length];
  if(Math.hypot(points[i].x-next.x,points[i].y-next.y)<.0005)return{valid:false,reason:"duplicate-vertices"};
 }
 let twiceArea=0;
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];twiceArea+=a.x*b.y-b.x*a.y;}
 const area=Math.abs(twiceArea)/2;
 const orient=(a:TacticalPoint,b:TacticalPoint,c:TacticalPoint)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const onSegment=(a:TacticalPoint,b:TacticalPoint,p:TacticalPoint)=>p.x>=Math.min(a.x,b.x)-epsilon&&p.x<=Math.max(a.x,b.x)+epsilon&&p.y>=Math.min(a.y,b.y)-epsilon&&p.y<=Math.max(a.y,b.y)+epsilon;
 const intersects=(a:TacticalPoint,b:TacticalPoint,c:TacticalPoint,d:TacticalPoint)=>{
  const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
  if(((o1>epsilon&&o2< -epsilon)||(o1< -epsilon&&o2>epsilon))&&((o3>epsilon&&o4< -epsilon)||(o3< -epsilon&&o4>epsilon)))return true;
  return (Math.abs(o1)<=epsilon&&onSegment(a,b,c))||(Math.abs(o2)<=epsilon&&onSegment(a,b,d))||(Math.abs(o3)<=epsilon&&onSegment(c,d,a))||(Math.abs(o4)<=epsilon&&onSegment(c,d,b));
 };
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
  if(j===i||j===(i+1)%points.length||i===(j+1)%points.length)continue;
  if(intersects(points[i],points[(i+1)%points.length],points[j],points[(j+1)%points.length]))return{valid:false,reason:"self-intersection"};
 }
 if(area<.00001)return{valid:false,reason:"zero-area"};
 return{valid:true,area};
}

/** Insert a midpoint on a polygon edge only when the resulting geometry remains valid. */
export function insertPolygonVertex(points:readonly TacticalPoint[],segmentIndex:number,maxVertices=100):TacticalPoint[]|null {
 if(!validatePolygonGeometry(points,maxVertices).valid||points.length>=maxVertices||!Number.isInteger(segmentIndex)||segmentIndex<0||segmentIndex>=points.length)return null;
 const next=(segmentIndex+1)%points.length,a=points[segmentIndex],b=points[next];
 const updated=[...points.slice(0,segmentIndex+1),{x:(a.x+b.x)/2,y:(a.y+b.y)/2},...points.slice(segmentIndex+1)];
 return validatePolygonGeometry(updated,maxVertices).valid?updated:null;
}

/** Remove a polygon vertex without allowing fewer than three valid corners. */
export function removePolygonVertex(points:readonly TacticalPoint[],vertexIndex:number):TacticalPoint[]|null {
 if(!validatePolygonGeometry(points).valid||points.length<=3||!Number.isInteger(vertexIndex)||vertexIndex<0||vertexIndex>=points.length)return null;
 const updated=points.filter((_,index)=>index!==vertexIndex);
 return validatePolygonGeometry(updated).valid?updated:null;
}

function simplifyStrokeAtTolerance<T extends TacticalPoint>(points:readonly T[],tolerance:number):T[] {
 if(points.length<=2)return [...points];
 const squaredTolerance=tolerance*tolerance,keep=new Uint8Array(points.length);keep[0]=1;keep[points.length-1]=1;
 const stack:Array<[number,number]>=[[0,points.length-1]];
 while(stack.length){
  const [first,last]=stack.pop()!;let best=squaredTolerance,bestIndex=-1;
  const a=points[first],b=points[last],dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
  for(let index=first+1;index<last;index++){
   const point=points[index];const t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length)):0;
   const px=a.x+t*dx,py=a.y+t*dy,dist=(point.x-px)**2+(point.y-py)**2;
   if(dist>best){best=dist;bestIndex=index;}
  }
  if(bestIndex>=0){keep[bestIndex]=1;stack.push([first,bestIndex],[bestIndex,last]);}
 }
 return points.filter((_,index)=>keep[index]===1);
}

/** Simplify pressure-aware freehand samples and enforce a bounded operation payload. */
export function simplifyStrokePoints<T extends TacticalPoint>(points:readonly T[],tolerance=.0012,maxPoints=512):T[] {
 if(points.length<=2)return [...points];
 const limit=Math.max(2,Math.min(2048,Math.floor(maxPoints)||512));
 let result=simplifyStrokeAtTolerance(points,Math.max(0,Number.isFinite(tolerance)?tolerance:.0012));
 if(result.length<=limit)return result;
 let low=Math.max(0,Number.isFinite(tolerance)?tolerance:.0012),high=1,best=simplifyStrokeAtTolerance(points,high);
 for(let iteration=0;iteration<22;iteration++){
  const middle=(low+high)/2,candidate=simplifyStrokeAtTolerance(points,middle);
  if(candidate.length>limit)low=middle;else{high=middle;best=candidate;}
 }
 if(best.length<=limit)return best;
 return Array.from({length:limit},(_,index)=>points[Math.round(index*(points.length-1)/(limit-1))]);
}

export function pointInPolygon(p:TacticalPoint,v:TacticalPoint[]):boolean { let inside=false;for(let i=0,j=v.length-1;i<v.length;j=i++){const a=v[i],b=v[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<((b.x-a.x)*(p.y-a.y))/((b.y-a.y)||Number.EPSILON)+a.x)inside=!inside;}return inside; }
export function pointInTriangle(p:TacticalPoint,a:TacticalPoint,b:TacticalPoint,c:TacticalPoint):boolean {
 const cross=(u:TacticalPoint,v:TacticalPoint,w:TacticalPoint)=>(v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x);
 const d1=cross(p,a,b),d2=cross(p,b,c),d3=cross(p,c,a);
 const hasNegative=d1<0||d2<0||d3<0,hasPositive=d1>0||d2>0||d3>0;
 return !(hasNegative&&hasPositive);
}
export function pointOnObject(p:TacticalPoint,o:TacticalObject,t=.025):boolean {
 const angle=-(Number(o.rotation??0)*Math.PI/180),dx=p.x-o.x,dy=p.y-o.y;
 const hitPoint=angle?{x:o.x+dx*Math.cos(angle)-dy*Math.sin(angle),y:o.y+dx*Math.sin(angle)+dy*Math.cos(angle)}:p;
 p=hitPoint;
 const pts=o.points?.length?o.points:[{x:o.x,y:o.y}];
 if(o.kind==="route"||o.kind==="draw")return pts.length===1?distance(p,pts[0])<=t:pts.slice(1).some((q,i)=>distanceToSegment(p,pts[i],q)<=t+(o.width??2)/2400);
 if(o.kind==="shape"||o.kind==="zone"){const a=pts[0],b=pts[1]??a,l=Math.min(a.x,b.x),r=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);if(o.shape==="polygon"&&pts.length>=3)return pointInPolygon(p,pts)||pts.some((point,index)=>distanceToSegment(p,point,pts[(index+1)%pts.length])<=t+(o.width??2)/2400);if(o.shape==="triangle"){const left=Math.min(...pts.map(q=>q.x)),right=Math.max(...pts.map(q=>q.x)),top=Math.min(...pts.map(q=>q.y)),bottom=Math.max(...pts.map(q=>q.y));return pointInTriangle(p,{x:(left+right)/2,y:top},{x:right,y:bottom},{x:left,y:bottom});}if(o.shape==="circle"||o.shape==="ellipse"){const rx=Math.max(t,(r-l)/2),ry=Math.max(t,(bottom-top)/2),nx=(p.x-(l+r)/2)/rx,ny=(p.y-(top+bottom)/2)/ry;return nx*nx+ny*ny<=1+t;}return p.x>=l-t&&p.x<=r+t&&p.y>=top-t&&p.y<=bottom+t;}
 return distance(p,{x:o.x,y:o.y})<=t*Math.max(.65,o.size??1);
}
export function findTopmostHit(objects:readonly TacticalObject[],p:TacticalPoint,t=.025,includeLocked=false):TacticalObject|null { for(let i=objects.length-1;i>=0;i--)if((includeLocked||!objects[i].locked)&&pointOnObject(p,objects[i],t))return objects[i];return null; }
/** Erasing is deliberately limited to drawing strokes; every other object kind is protected. */
export function findTopmostDrawingHit(objects:readonly TacticalObject[],p:TacticalPoint,t=.035):TacticalObject|null { for(let i=objects.length-1;i>=0;i--){const o=objects[i];if(o.kind==="draw"&&!o.locked&&pointOnObject(p,o,t))return o;}return null; }
export function translateObject<T extends TacticalObject>(o:T,dx:number,dy:number):T { return {...o,x:clamp01(o.x+dx),y:clamp01(o.y+dy),points:o.points?.map(p=>({x:clamp01(p.x+dx),y:clamp01(p.y+dy)}))}; }

export function duplicateTacticalObjects<T extends TacticalObject>(objects:readonly T[],ids:readonly string[],createId:()=>string,offset=.025):T[] {
 const selected=objects.filter(item=>ids.includes(item.id)&&!item.locked);
 if(!selected.length)return [];
 const allPoints=selected.flatMap(item=>[{x:item.x,y:item.y},...(item.points??[])]);
 const minX=Math.min(...allPoints.map(point=>point.x)),maxX=Math.max(...allPoints.map(point=>point.x));
 const minY=Math.min(...allPoints.map(point=>point.y)),maxY=Math.max(...allPoints.map(point=>point.y));
 const dx=Math.max(-minX,Math.min(offset,1-maxX)),dy=Math.max(-minY,Math.min(offset,1-maxY));
 const groups=new Map<string,string>();
 for(const item of selected)if(item.groupId&&!groups.has(item.groupId))groups.set(item.groupId,createId());
 return selected.map(item=>({
   ...item,id:createId(),x:item.x+dx,y:item.y+dy,
   points:item.points?.map(point=>({...point,x:point.x+dx,y:point.y+dy})),
   segmentStyles:item.segmentStyles?.map(style=>({...style})),
   label:item.label?item.label.slice(0,42)+" copy":item.label,
   groupId:item.groupId?groups.get(item.groupId):undefined,
 } as T));
}

/** Create an isolated in-app clipboard snapshot. Nested geometry and per-segment styles
 * are copied so later edits to the source objects cannot mutate the clipboard. */
export function copyTacticalObjects<T extends TacticalObject>(objects:readonly T[],ids:readonly string[]):T[] {
 const selected=objects.filter(item=>ids.includes(item.id)&&!item.locked);
 return selected.map(item=>({
   ...item,
   points:item.points?.map(point=>({...point})),
   segmentStyles:item.segmentStyles?.map(style=>({...style})),
 } as T));
}
/** Paste a clipboard snapshot with fresh object/group IDs and a bounded map-space offset. */
export function pasteTacticalObjects<T extends TacticalObject>(clipboard:readonly T[],createId:()=>string,offset=.025):T[] {
 if(!clipboard.length)return [];
 return duplicateTacticalObjects(clipboard,clipboard.map(item=>item.id),createId,offset);
}

export type HistoryReconcileResult<T>={objects:T[];conflicts:string[];appliedIds:string[]};
/** Apply only the parts of a local history change that still match its expected state. */
export function reconcileHistorySnapshot<T extends TacticalObject>(current:T[],expected:T[],target:T[]):HistoryReconcileResult<T>{
 const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 const expectedById=new Map(expected.map(item=>[item.id,item]));
 const targetById=new Map(target.map(item=>[item.id,item]));
 const currentById=new Map(current.map(item=>[item.id,item]));
 const result=new Map(current.map(item=>[item.id,{...item} as T]));
 const conflicts:string[]=[],appliedIds:string[]=[];
 const affected=new Set([...expectedById.keys(),...targetById.keys()]);
 for(const id of affected){
   const before=expectedById.get(id),after=targetById.get(id);
   if(equal(before,after))continue;
   const now=currentById.get(id);
   if(!equal(now,before)){conflicts.push(id);continue;}
   if(now?.locked&&before&&after){
     const beforeUnlocked={...before,locked:undefined},afterUnlocked={...after,locked:undefined};
     if(!equal(beforeUnlocked,afterUnlocked)){conflicts.push(id);continue;}
   }
   if(after)result.set(id,{...after} as T);else result.delete(id);
   appliedIds.push(id);
 }
 const expectedOrder=expected.map(item=>item.id),targetOrder=target.map(item=>item.id);
 if(!equal(expectedOrder,targetOrder)){
   const currentExpectedOrder=current.map(item=>item.id).filter(id=>expectedById.has(id));
   if(equal(currentExpectedOrder,expectedOrder)){
     const ordered=[...targetOrder.filter(id=>result.has(id)),...current.map(item=>item.id).filter(id=>result.has(id)&&!targetById.has(id))];
     const tail=[...result.keys()].filter(id=>!ordered.includes(id));
     return {objects:[...ordered,...tail].map(id=>result.get(id)!),conflicts,appliedIds};
   }
   conflicts.push("board:order");
 }
 return {objects:current.map(item=>result.get(item.id)).filter((item):item is T=>!!item).concat([...result.values()].filter(item=>!currentById.has(item.id))),conflicts:[...new Set(conflicts)],appliedIds};
}
export function resizeObject<T extends TacticalObject>(o:T,sx:number,sy:number,anchor:TacticalPoint={x:o.x,y:o.y}):T { const f=(p:TacticalPoint)=>({x:clamp01(anchor.x+(p.x-anchor.x)*sx),y:clamp01(anchor.y+(p.y-anchor.y)*sy)});return {...o,...f({x:o.x,y:o.y}),points:o.points?.map(f)}; }
export function rotateObject<T extends TacticalObject>(o:T,degrees:number):T { return {...o,rotation:((Number(o.rotation??0)+degrees)%360+360)%360}; }
export function alignObjects(objects:TacticalObject[],ids:string[],axis:"left"|"center-x"|"right"|"top"|"center-y"|"bottom"):TacticalObject[] {const a=objects.filter(o=>ids.includes(o.id)&&!o.locked);if(a.length<2)return objects;const xs=a.map(o=>o.x),ys=a.map(o=>o.y),v=axis==="left"?Math.min(...xs):axis==="right"?Math.max(...xs):axis==="center-x"?(Math.min(...xs)+Math.max(...xs))/2:axis==="top"?Math.min(...ys):axis==="bottom"?Math.max(...ys):(Math.min(...ys)+Math.max(...ys))/2;return objects.map(o=>ids.includes(o.id)&&!o.locked?{...o,...(["left","right","center-x"].includes(axis)?{x:v}:{y:v})}:o);}
export function distributeObjects(objects:TacticalObject[],ids:string[],axis:"x"|"y"):TacticalObject[]{const a=objects.filter(o=>ids.includes(o.id)&&!o.locked).sort((x,y)=>x[axis]-y[axis]);if(a.length<3)return objects;const step=(a[a.length-1][axis]-a[0][axis])/(a.length-1),m=new Map(a.map((o,i)=>[o.id,a[0][axis]+step*i]));return objects.map(o=>m.has(o.id)?{...o,[axis]:m.get(o.id)!}:o);}
export function groupObjects(objects:TacticalObject[],ids:string[],groupId:string):TacticalObject[]{return ids.length<2?objects:objects.map(o=>ids.includes(o.id)&&!o.locked?{...o,groupId}:o);}
export function ungroupObjects(objects:TacticalObject[],groupId:string):TacticalObject[]{return objects.map(o=>o.groupId===groupId?{...o,groupId:undefined}:o);}
export function reorderLayer(layers:TacticalLayer[],id:string,direction:-1|1):TacticalLayer[]{const a=[...layers].sort((x,y)=>x.order-y.order),i=a.findIndex(x=>x.id===id),n=i+direction;if(i<0||n<0||n>=a.length)return layers;[a[i],a[n]]=[a[n],a[i]];return a.map((x,order)=>({...x,order}));}
export function validateImageUpload(file:{type:string;size:number},maxBytes=8*1024*1024):{ok:boolean;reason?:string}{if(!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(file.type))return{ok:false,reason:"Use PNG, JPG, WEBP or SVG."};if(file.size<=0||file.size>maxBytes)return{ok:false,reason:"Image must be smaller than 8 MB."};return{ok:true};}
const zoneOutline=(zone:TacticalObject):TacticalPoint[]=>{
 const points=zone.points?.length?[...zone.points]:[{x:zone.x-.02,y:zone.y-.02},{x:zone.x+.02,y:zone.y+.02}];
 const left=Math.min(...points.map(point=>point.x)),right=Math.max(...points.map(point=>point.x));
 const top=Math.min(...points.map(point=>point.y)),bottom=Math.max(...points.map(point=>point.y));
 let outline:TacticalPoint[];
 if(zone.shape==="polygon"&&points.length>=3)outline=points;
 else if(zone.shape==="triangle")outline=[{x:(left+right)/2,y:top},{x:right,y:bottom},{x:left,y:bottom}];
 else if(zone.shape==="circle"||zone.shape==="ellipse"){
  const centerX=(left+right)/2,centerY=(top+bottom)/2;
  const radiusX=Math.max(.0001,(right-left)/2),radiusY=Math.max(.0001,(bottom-top)/2);
  outline=Array.from({length:40},(_,index)=>{const angle=index*Math.PI/20;return{x:centerX+Math.cos(angle)*radiusX,y:centerY+Math.sin(angle)*radiusY};});
 }else outline=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
 const radians=Number(zone.rotation??0)*Math.PI/180;
 if(!radians)return outline;
 return outline.map(point=>{const dx=point.x-zone.x,dy=point.y-zone.y;return{x:zone.x+dx*Math.cos(radians)-dy*Math.sin(radians),y:zone.y+dx*Math.sin(radians)+dy*Math.cos(radians)};});
};
const zonePointInPolygon=(point:TacticalPoint,polygon:TacticalPoint[])=>{
 let inside=false;
 for(let index=0,previous=polygon.length-1;index<polygon.length;previous=index++){
  const a=polygon[previous],b=polygon[index];
  const cross=(b.x-a.x)*(point.y-a.y)-(b.y-a.y)*(point.x-a.x);
  const onEdge=Math.abs(cross)<1e-8&&point.x>=Math.min(a.x,b.x)-1e-8&&point.x<=Math.max(a.x,b.x)+1e-8&&point.y>=Math.min(a.y,b.y)-1e-8&&point.y<=Math.max(a.y,b.y)+1e-8;
  if(onEdge)return true;
  if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/((b.y-a.y)||Number.EPSILON)+a.x)inside=!inside;
 }
 return inside;
};
const zoneSegmentsIntersect=(a:TacticalPoint,b:TacticalPoint,c:TacticalPoint,d:TacticalPoint)=>{
 const orient=(p:TacticalPoint,q:TacticalPoint,r:TacticalPoint)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
 const on=(p:TacticalPoint,q:TacticalPoint,r:TacticalPoint)=>Math.abs(orient(p,q,r))<1e-8&&r.x>=Math.min(p.x,q.x)-1e-8&&r.x<=Math.max(p.x,q.x)+1e-8&&r.y>=Math.min(p.y,q.y)-1e-8&&r.y<=Math.max(p.y,q.y)+1e-8;
 const ab1=orient(a,b,c),ab2=orient(a,b,d),cd1=orient(c,d,a),cd2=orient(c,d,b);
 if(((ab1>0&&ab2<0)||(ab1<0&&ab2>0))&&((cd1>0&&cd2<0)||(cd1<0&&cd2>0)))return true;
 return on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
};
export function detectZoneOverlaps(zones:TacticalObject[]):Array<[string,string]>{
 const outlines=zones.map(zone=>({zone,points:zoneOutline(zone),bounds:(()=>{const points=zoneOutline(zone);return{left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))};})()}));
 const out:Array<[string,string]>=[];
 for(let i=0;i<outlines.length;i++)for(let j=i+1;j<outlines.length;j++){
  const a=outlines[i],b=outlines[j];
  if(a.bounds.left>b.bounds.right||a.bounds.right<b.bounds.left||a.bounds.top>b.bounds.bottom||a.bounds.bottom<b.bounds.top)continue;
  const edges=(points:TacticalPoint[])=>points.map((point,index)=>[point,points[(index+1)%points.length]] as const);
  const intersects=edges(a.points).some(([start,end])=>edges(b.points).some(([otherStart,otherEnd])=>zoneSegmentsIntersect(start,end,otherStart,otherEnd)));
  if(intersects||zonePointInPolygon(a.points[0],b.points)||zonePointInPolygon(b.points[0],a.points))out.push([a.zone.id,b.zone.id]);
 }
 return out;
}
export const TEAM_PALETTES={squad:["#72d8ee","#f5c86b","#f16d79","#9c8cff","#73d6a3","#f3f5f8"],tactical:["#44d7b6","#f6c45e","#ff657a","#8b9cff","#f3f5f8","#a5b1c5"]} as const;
export const TACTICAL_LEGEND_DEFAULTS:TacticalLegendItem[]=[
{id:"route-primary",label:"Primary route",color:"#72d8ee",symbol:"arrow",visible:true,includeInExport:true,order:0},
{id:"route-backup",label:"Backup route",color:"#f5c86b",symbol:"dashed-arrow",visible:true,includeInExport:true,order:1},
{id:"zone-danger",label:"Danger zone",color:"#f16d79",symbol:"zone",visible:true,includeInExport:true,order:2},
{id:"zone-hold",label:"Hold zone",color:"#73d6a3",symbol:"zone",visible:true,includeInExport:true,order:3}];
export function applyOperation(objects:TacticalObject[],op:TacticalOperation,lastSequence:number):ApplyResult{
 if(!op.opId||!op.actorId||!Number.isInteger(op.sequence)||op.sequence<=lastSequence)return{objects,applied:false,conflict:"stale-sequence"};
 if(op.type==="create"||op.type==="restore"){if(!op.object.id||objects.some(o=>o.id===op.object.id))return{objects,applied:false,conflict:"object-exists"};if(![op.object.x,op.object.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return{objects,applied:false,conflict:"invalid-object"};return{objects:[...objects,op.object],applied:true};}
 if(op.type==="delete"){const i=objects.findIndex(o=>o.id===op.object.id);if(i<0)return{objects,applied:false,conflict:"object-missing"};if(objects[i].locked)return{objects,applied:false,conflict:"object-locked"};return{objects:objects.filter(o=>o.id!==op.object.id),applied:true};}
 const i=objects.findIndex(o=>o.id===op.objectId);if(i<0)return{objects,applied:false,conflict:"object-missing"};if(objects[i].locked&&op.type!=="reorder")return{objects,applied:false,conflict:"object-locked"};
 if(op.type==="update")return{objects:objects.map(o=>o.id===op.objectId?{...o,...op.after}:o),applied:true};
 return{objects:objects.map(o=>o.id===op.objectId?{...o,layerOrder:op.after}:o),applied:true};
}
export class OperationHistory{
 private undoStack:TacticalOperation[]=[];private redoStack:TacticalOperation[]=[];
 record(op:TacticalOperation){this.undoStack.push(op);this.redoStack=[];}
 undo(actorId:string,current:TacticalObject[],latestByObject:Map<string,string>){const op=this.undoStack[this.undoStack.length-1];if(!op)return{objects:current};const id=op.type==="create"||op.type==="restore"||op.type==="delete"?op.object.id:op.objectId;if(op.actorId!==actorId)return{objects:current,conflict:"not-owner" as const};if(latestByObject.get(id)!==op.opId)return{objects:current,conflict:"superseded" as const};this.undoStack.pop();this.redoStack.push(op);if(op.type==="create"||op.type==="restore")return{objects:current.filter(o=>o.id!==id)};if(op.type==="delete")return{objects:[...current,op.object]};if(op.type==="update")return{objects:current.map(o=>o.id===id?{...o,...op.before}:o)};return{objects:current};}
 redo(actorId:string,current:TacticalObject[]){const op=this.redoStack[this.redoStack.length-1];if(!op)return{objects:current};if(op.actorId!==actorId)return{objects:current,conflict:"not-owner" as const};this.redoStack.pop();this.undoStack.push(op);if(op.type==="create"||op.type==="restore")return{objects:[...current,op.object]};if(op.type==="delete")return{objects:current.filter(o=>o.id!==op.object.id)};if(op.type==="update")return{objects:current.map(o=>o.id===op.objectId?{...o,...op.after}:o)};return{objects:current};}
}


/** Remove only the portions of a freehand stroke intersected by the eraser path. */
export function eraseStrokeAlongPath(
  points:readonly TacticalPoint[],
  eraserPath:readonly TacticalPoint[],
  radius:number
):TacticalPoint[][] {
  if(points.length<2||eraserPath.length===0)return points.length>=2?[[...points]]:[];
  const r=Math.max(0.0005,Math.min(1,Number.isFinite(radius)?radius:0.01));
  const outsideCircle=(a:TacticalPoint,b:TacticalPoint,c:TacticalPoint):Array<[TacticalPoint,TacticalPoint]>=>{
    const dx=b.x-a.x,dy=b.y-a.y,fx=a.x-c.x,fy=a.y-c.y;
    const aa=dx*dx+dy*dy;
    if(aa<1e-14)return distance(a,c)>r?[[a,b]]:[];
    const bb=2*(fx*dx+fy*dy),cc=fx*fx+fy*fy-r*r;
    const discriminant=bb*bb-4*aa*cc;
    if(discriminant<=1e-14)return cc>0?[[a,b]]:[];
    const root=Math.sqrt(discriminant);
    const t1=(-bb-root)/(2*aa),t2=(-bb+root)/(2*aa);
    if(t2<=0||t1>=1)return [[a,b]];
    const enter=Math.max(0,t1),leave=Math.min(1,t2);
    if(enter>=leave)return [[a,b]];
    const at=(t:number):TacticalPoint=>({x:a.x+dx*t,y:a.y+dy*t});
    const pieces:Array<[TacticalPoint,TacticalPoint]>=[];
    if(enter>1e-8)pieces.push([a,at(enter)]);
    if(leave<1-1e-8)pieces.push([at(leave),b]);
    return pieces;
  };
  // Treat consecutive eraser samples as a continuous swept capsule, not isolated dots.
  const sweptCenters:TacticalPoint[]=[];
  for(let i=0;i<eraserPath.length;i++){
    const current=eraserPath[i];
    if(i===0){sweptCenters.push(current);continue;}
    const previous=eraserPath[i-1];
    const span=distance(previous,current);
    const steps=Math.max(1,Math.ceil(span/Math.max(r*.5,.001)));
    for(let step=1;step<=steps;step++){
      const t=step/steps;
      sweptCenters.push({x:previous.x+(current.x-previous.x)*t,y:previous.y+(current.y-previous.y)*t});
    }
  }
  let fragments:TacticalPoint[][]=[[...points]];
  for(const center of sweptCenters){
    const next:TacticalPoint[][]=[];
    for(const fragment of fragments){
      if(fragment.length<2)continue;
      let current:TacticalPoint[]=[];
      for(let i=1;i<fragment.length;i++){
        const a=fragment[i-1],b=fragment[i];
        const pieces=outsideCircle(a,b,center);
        for(const piece of pieces){
          const connected=current.length>0&&distance(current[current.length-1],piece[0])<1e-7;
          if(!connected){
            if(current.length>=2)next.push(current);
            current=[piece[0],piece[1]];
          }else current.push(piece[1]);
          if(distance(piece[1],b)>1e-7){
            if(current.length>=2)next.push(current);
            current=[];
          }
        }
        if(!pieces.length&&current.length>=2){next.push(current);current=[];}
      }
      if(current.length>=2)next.push(current);
    }
    fragments=next;
    if(!fragments.length)break;
  }
  return fragments.filter(fragment=>fragment.length>=2);
}
