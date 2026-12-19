import { useCallback, useEffect as useReactEffect, useMemo, useRef, useState } from "react";

import { createPortal } from "react-dom";
import { STRAT_MEET_MAPS, type StratMeetMap } from "../data/stratMeetMaps";
import StratMeetMapAssetCard from "./StratMeetMapAssetCard";
import StratMeetPersonalEditor from "./StratMeetPersonalEditor";
import { getStratMeetMapAssetKey, getStratMeetMapMaxZoom, getStratMeetMapSourceLabel } from "../lib/strat-meet/map-assets";
import { STRAT_MEET_CHARACTER_PORTRAITS, STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS, STRAT_MEET_OBJECT_MARKERS, STRAT_MEET_TRUSTED_ASSET_SOURCES } from "../data/stratMeetAssetLibrary";
import { supabase } from "../lib/supabase/client";
import "./StratMeet.css";
import StratMeetV2MeetingPanel from "./StratMeetV2MeetingPanel";
import StratMeetMobileTouchpad from "./StratMeetMobileTouchpad";
import { startStratMeetV2 } from "../lib/strat-meet-v2/realtime";
import StratMeetColorPicker from "./StratMeetColorPicker";
import { normalizeStratMeetPointer, type StratMeetEphemeralDraft, type StratMeetEphemeralEvent, type StratMeetSession } from "../lib/strat-meet/realtime";
import { TACTICAL_LEGEND_DEFAULTS, copyTacticalObjects, pasteTacticalObjects, detectZoneOverlaps, duplicateTacticalObjects, eraseStrokeAlongPath, findTopmostHit, reconcileHistorySnapshot, focusCameraForRegion, interpolateFocusCamera, focusCameraOffset, insertPolygonVertex, removePolygonVertex, simplifyStrokePoints, validatePolygonGeometry, type TacticalLegendItem, type TacticalObject, type TacticalPoint } from "../lib/strat-meet/advanced-engine";
import { recordStratMeetMetric } from "../lib/strat-meet/performance";
import { getStratMeetParticipantHueMap } from "../lib/strat-meet/ephemeral";
import { classifyStratMeetPointerInput, createStratMeetFrameCoalescer, createStratMeetPinchBaseline, getStratMeetWheelZoomFactor, normalizeStratMeetWheelDelta } from "../lib/strat-meet/camera-gestures";
import { canStartStratMeetFocusMarker, getStratMeetFocusCoachStorageKey, hasStratMeetFocusLongPressElapsed, normalizeStratMeetFocusPoint, shouldCancelStratMeetFocusPress, shouldShowStratMeetFocusCoach, STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS, STRAT_MEET_FOCUS_LONG_PRESS_MS, type FocusMarkerPress } from "../lib/strat-meet/focus-marker";
import { createStratMeetExportJob, getStratMeetExportDownloadUrl, getStratMeetExportJobSnapshot, listStratMeetExportJobs, persistStratMeetExportArtifact, updateStratMeetExportJob, type StratMeetExportJob } from "../lib/strat-meet/export-jobs";
import { createStratMeetExportSnapshotAdapters, type StratMeetExportLayerSnapshotRecord } from "../lib/strat-meet/export";
import { buildStratMeetExportManifest, composeStratMeetSmartPng, createStratMeetCanvasRecorder, createStratMeetDetailPageFromCommands, createStratMeetOverviewPage, resolveStratMeetExportLabelPositions, validateStratMeetPngArchive, createStratMeetPdfBlob, createStratMeetPngPagesZip, cropStratMeetCanvasToViewport, createStratMeetBuiltinExportLayerAdapters, detectStratMeetExportRegions, getStratMeetExportViewport, inspectStratMeetExportLayers, validateStratMeetExportSnapshot, validateStratMeetRenderedPage, splitStratMeetExportRegion, combineStratMeetExportRegions, canCombineStratMeetExportRegions, createStratMeetExportDetailViews, attachCrossRegionTacticalContext, type TacticalExportRegion } from "../lib/strat-meet/export";

const useEffect = useReactEffect;
type Tool = "select" | "pan" | "pin" | "player" | "text" | "route" | "draw" | "highlighter" | "brush" | "arrow" | "shape" | "zone" | "marker" | "image" | "eraser";
type AnnotationKind = "pin" | "player" | "text" | "route" | "draw" | "shape" | "zone" | "marker" | "image";
type Annotation = {
  id: string;
  kind: AnnotationKind;
  x: number;
  y: number;
  label: string;
  labelVisible?: boolean;
  playerId?: string;
  pinType?: "PLAN" | "HOLD" | "DANGER";
  size?: number;
  fontSize?: number;
  points?: { x: number; y: number; pressure?: number }[];
  color?: string; fill?: string; opacity?: number; width?: number;
  variant?: string; shape?: string; dash?: string; arrowhead?: boolean; direction?: "forward" | "reverse" | "both" | "none";
  segmentStyles?: { color?: string; width?: number; dash?: string; opacity?: number; direction?: "forward" | "reverse" | "both" | "none" }[];
  assetUrl?: string; assetSource?: string; assetSourceLabel?: string; assetCategory?: "character" | "object" | "tactical"; assetVerified?: boolean; assetCropMode?: "left-top" | "center-top" | "split-left" | "split-right";
  locked?: boolean; layer?: string; groupId?: string; rotation?: number; visible?: boolean;
  imageData?: string; imageAlt?: string; asset_path?: string; flipX?: boolean; flipY?: boolean; cropZoom?: number; cropX?: number; cropY?: number; imageWidth?: number; imageHeight?: number; aspectRatioLocked?: boolean;
};
const STRAT_MEET_LEGEND_META_ID = "__strat_meet_legend_meta__";
const STRAT_MEET_LAYER_META_PREFIX = "__strat_meet_layer__";
const isStratMeetLayerMeta = (item:Annotation) => item.id.startsWith(STRAT_MEET_LAYER_META_PREFIX);
const isStratMeetBoardObject = (item:Annotation) => item.id!==STRAT_MEET_LEGEND_META_ID&&!isStratMeetLayerMeta(item);
type CloudDraftRow = { snapshot: unknown; client_updated_at: string; deleted_at: string | null };
type CloudDraftQuery = {
  select(columns: string): {
    eq(column: string, value: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          maybeSingle(): Promise<{ data: CloudDraftRow | null; error: unknown }>;
        };
      };
    };
  };
  upsert(values: Record<string, unknown>, options: { onConflict: string }): Promise<{ error: unknown }>;
};
type CloudDraftClient = { from(table: string): CloudDraftQuery };

type Member = {
  user_id: string;
  display_name: string;
  player_number: number | null;
  assigned_role: string | null;
};
type ExportLifecycleAction = { type: "register"; exportId: string } | { type: "cancel-export"; exportId: string } | { type: "clear-without-export" } | { type: "confirm-and-clear"; exportId: string; expectedGeneration: number; expectedOperationSequence: number };
type Props = {
  teamId: string;
  userId: string;
  members: Member[];
  canEdit: boolean;
  isOwner: boolean;
  assignedIglId: string | null;
};

const draftKey = (teamId: string, userId: string, mapId: string) => `squad-os:strat-meet:draft:v1:${teamId}:${userId}:${mapId}`;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const getStratMeetMapLayoutCenter=(viewport:HTMLElement,stage:HTMLElement)=>{
  const bounds=stage.getBoundingClientRect();
  if(!bounds.width||!bounds.height){
    const view=viewport.getBoundingClientRect();
    return {x:view.left+viewport.clientLeft+viewport.clientWidth/2,y:view.top+viewport.clientTop+viewport.clientHeight/2};
  }
  // getComputedStyle(transform) exposes the transform matrix without the
  // separate CSS transform-origin translations. Recover the transformed
  // layout-center displacement from the element center, not from the origin.
  const style=getComputedStyle(stage);
  const matrix=new DOMMatrixReadOnly(style.transform);
  const [originXRaw="50%",originYRaw="50%"]=style.transformOrigin.trim().split(/\s+/);
  const resolveOrigin=(raw:string,extent:number)=>{
    const value=raw.toLowerCase();
    if(value==="left"||value==="top")return 0;
    if(value==="right"||value==="bottom")return extent;
    if(value==="center")return extent/2;
    const parsed=Number.parseFloat(value);
    if(!Number.isFinite(parsed))return extent/2;
    return value.endsWith("%")?extent*parsed/100:parsed;
  };
  const stageWidth=stage.offsetWidth||bounds.width/Math.max(Math.abs(matrix.a),Number.EPSILON);
  const stageHeight=stage.offsetHeight||bounds.height/Math.max(Math.abs(matrix.d),Number.EPSILON);
  const originX=resolveOrigin(originXRaw,stageWidth);
  const originY=resolveOrigin(originYRaw,stageHeight);
  const offsetX=matrix.e+(1-matrix.a)*(originX-stageWidth/2);
  const offsetY=matrix.f+(1-matrix.d)*(originY-stageHeight/2);
  return {x:bounds.left+bounds.width/2-offsetX,y:bounds.top+bounds.height/2-offsetY};
};
const getStratMeetMapCenterDelta=(viewport:HTMLElement,stage:HTMLElement)=>{
  const bounds=viewport.getBoundingClientRect(),center=getStratMeetMapLayoutCenter(viewport,stage);
  return {
    x:center.x-(bounds.left+viewport.clientLeft+viewport.clientWidth/2),
    y:center.y-(bounds.top+viewport.clientTop+viewport.clientHeight/2),
  };
};
const stableParticipantHue = (identity: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < identity.length; index++) hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619);
  return (hash >>> 0) % 360;
};
const makeId = () => `mark-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
type NormalizedFocusRegion={x:number;y:number;width:number;height:number};
type SharedCameraState={center:{x:number;y:number};zoom:number};
const focusRegionForAnnotations=(items:readonly Annotation[]):NormalizedFocusRegion|null=>{
  if(!items.length)return null;
  const points=items.flatMap(item=>[{x:item.x,y:item.y},...(item.points??[])]);
  if(!points.length)return null;
  const minX=Math.min(...points.map(point=>point.x)),maxX=Math.max(...points.map(point=>point.x));
  const minY=Math.min(...points.map(point=>point.y)),maxY=Math.max(...points.map(point=>point.y));
  const spanX=maxX-minX,spanY=maxY-minY;
  const width=clamp(spanX+Math.max(.14,spanX*.18),.18,1);
  const height=clamp(spanY+Math.max(.14,spanY*.18),.18,1);
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  return{x:clamp(centerX-width/2,0,1-width),y:clamp(centerY-height/2,0,1-height),width,height};
};
const pointInPolygon=(point:{x:number;y:number},polygon:{x:number;y:number}[])=>{
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    const crosses=(a.y>point.y)!==(b.y>point.y)
      &&point.x<(b.x-a.x)*(point.y-a.y)/((b.y-a.y)||Number.EPSILON)+a.x;
    if(crosses)inside=!inside;
  }
  return inside;
};
const selectionSegmentsIntersect=(a:{x:number;y:number},b:{x:number;y:number},c:{x:number;y:number},d:{x:number;y:number})=>{
  const orient=(p:{x:number;y:number},q:{x:number;y:number},r:{x:number;y:number})=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  const onSegment=(p:{x:number;y:number},q:{x:number;y:number},r:{x:number;y:number})=>q.x>=Math.min(p.x,r.x)-1e-8&&q.x<=Math.max(p.x,r.x)+1e-8&&q.y>=Math.min(p.y,r.y)-1e-8&&q.y<=Math.max(p.y,r.y)+1e-8;
  const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
  if(((o1>0&&o2<0)||(o1<0&&o2>0))&&((o3>0&&o4<0)||(o3<0&&o4>0)))return true;
  return(Math.abs(o1)<1e-8&&onSegment(a,c,b))||(Math.abs(o2)<1e-8&&onSegment(a,d,b))||(Math.abs(o3)<1e-8&&onSegment(c,a,d))||(Math.abs(o4)<1e-8&&onSegment(c,b,d));
};
const annotationSelectionOutline=(item:Annotation)=>{
  let points=item.points?.length?[...item.points]:[{x:item.x,y:item.y}];
  if(["rectangle","rounded-rectangle","ellipse","circle","triangle"].includes(item.shape??"")&&points.length>=2){
    const a=points[0],b=points[1],left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);
    if(item.shape==="triangle")points=[{x:(left+right)/2,y:top},{x:right,y:bottom},{x:left,y:bottom}];
    else if(item.shape==="ellipse")points=Array.from({length:24},(_,index)=>{const angle=index*Math.PI/12;return{x:(left+right)/2+Math.cos(angle)*(right-left)/2,y:(top+bottom)/2+Math.sin(angle)*(bottom-top)/2};});
    else points=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
  }
  const radians=Number(item.rotation??0)*Math.PI/180;
  if(!radians)return points;
  return points.map(point=>{const dx=point.x-item.x,dy=point.y-item.y;return{x:item.x+dx*Math.cos(radians)-dy*Math.sin(radians),y:item.y+dx*Math.sin(radians)+dy*Math.cos(radians)};});
};
const annotationBounds=(item:Annotation)=>{
  const outline=annotationSelectionOutline(item);
  const radius=item.kind==="image"?.045*Math.max(item.imageWidth??1,item.imageHeight??1):item.kind==="text"?.025:.018*(item.size??1);
  const points=outline.length>1?outline:[{x:item.x-radius,y:item.y-radius},{x:item.x+radius,y:item.y+radius}];
  return{
    left:Math.min(...points.map(point=>point.x)),
    top:Math.min(...points.map(point=>point.y)),
    right:Math.max(...points.map(point=>point.x)),
    bottom:Math.max(...points.map(point=>point.y)),
  };
};
const translateAnnotation=(item:Annotation,dx:number,dy:number):Annotation=>({
  ...item,x:item.x+dx,y:item.y+dy,
  points:item.points?.map(point=>({x:point.x+dx,y:point.y+dy})),
});
const reverseRouteDirection=(direction:Annotation["direction"]):Annotation["direction"]=>direction==="forward"?"reverse":direction==="reverse"?"forward":direction;
const reverseRouteAnnotation=(item:Annotation):Annotation=>{
  const points=[...(item.points??[])].reverse();
  return{
    ...item,x:points[0]?.x??item.x,y:points[0]?.y??item.y,points,
    direction:reverseRouteDirection(item.direction),
    segmentStyles:item.segmentStyles?.slice().reverse().map(style=>({...style,direction:reverseRouteDirection(style.direction)})),
  };
};
// Every durable board-object family supports direct whole-object transforms.
// Geometry-backed objects scale their normalized points; point objects scale their
// visual size; stroke objects also scale their rendered width.
const TRANSFORMABLE_ANNOTATION_KINDS = new Set<AnnotationKind>(["pin","player","text","route","draw","shape","zone","marker","image"]);
const canTransformAnnotation = (item:Annotation) => TRANSFORMABLE_ANNOTATION_KINDS.has(item.kind)&&isStratMeetBoardObject(item);
const annotationStageBounds=(item:Annotation,stage:HTMLElement|null)=>{
  const fallback=annotationBounds(item);
  const stageRect=stage?.getBoundingClientRect();
  if(!stage||!stageRect||stageRect.width<=0||stageRect.height<=0)return fallback;
  const node=Array.from(stage.querySelectorAll<HTMLElement|SVGGElement>("[data-strat-annotation-id]"))
    .find(element=>element.getAttribute("data-strat-annotation-id")===item.id);
  const rect=node?.getBoundingClientRect();
  if(!rect||rect.width<=0||rect.height<=0)return fallback;
  return{
    left:clamp((rect.left-stageRect.left)/stageRect.width,0,1),
    top:clamp((rect.top-stageRect.top)/stageRect.height,0,1),
    right:clamp((rect.right-stageRect.left)/stageRect.width,0,1),
    bottom:clamp((rect.bottom-stageRect.top)/stageRect.height,0,1),
  };
};
const annotationTransformHandlePoints=(item:Annotation,stage:HTMLElement|null)=>{
  // Use the rendered bounds when available: text length, image aspect ratio,
  // existing rotation and zoom all affect the true hit area.
  const bounds=annotationStageBounds(item,stage);
  const pivot={x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2};
  const resizeGap=.035,rotateGap=.065;
  const resizePoint={x:clamp(bounds.right+resizeGap,0,1),y:clamp(bounds.bottom+resizeGap,0,1)};
  const rotatePoint={x:pivot.x,y:clamp(bounds.top-rotateGap,0,1)};
  return{pivot,resizePoint,rotatePoint};
};
const annotationIntersectsSelection=(item:Annotation,selection:{x:number;y:number}[])=>{
  if(selection.length<3)return false;
  const outline=annotationSelectionOutline(item);
  if(outline.some(point=>pointInPolygon(point,selection)))return true;
  if((item.shape==="polygon"||item.kind==="zone")&&selection.some(point=>pointInPolygon(point,outline)))return true;
  const objectClosed=item.shape==="polygon"||item.kind==="zone"||["rectangle","rounded-rectangle","ellipse","triangle"].includes(item.shape??"");
  const objectEdges=outline.slice(1).map((point,index)=>[outline[index],point] as const);
  if(objectClosed&&outline.length>2)objectEdges.push([outline[outline.length-1],outline[0]]);
  const selectionEdges=selection.slice(1).map((point,index)=>[selection[index],point] as const);
  selectionEdges.push([selection[selection.length-1],selection[0]]);
  return objectEdges.some(([a,b])=>selectionEdges.some(([c,d])=>selectionSegmentsIntersect(a,b,c,d)));
};
type AnnotationHistoryEntry = { before: Annotation[]; after: Annotation[] };

type TacticalMarkerDefinition={id:string;label:string;symbol:string;description:string;fill:string;stroke:string;sourceLabel?:string;sourceUrl?:string;category?:"object"|"tactical"};
const TACTICAL_MARKERS:TacticalMarkerDefinition[]=[...STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS,...STRAT_MEET_OBJECT_MARKERS];
function TacticalMarkerGlyph({type}:{type:string}){
 const marker=TACTICAL_MARKERS.find(item=>item.id===type)??TACTICAL_MARKERS[1];
 return <svg className="strat-tactical-marker-glyph" viewBox="0 0 32 32" role="img" aria-label={marker.description}><path d="M16 2.5 27.5 9v14L16 29.5 4.5 23V9L16 2.5Z" fill={marker.fill} stroke={marker.stroke} strokeWidth="1.8"/><circle cx="16" cy="16" r="8.2" fill="none" stroke={marker.stroke} strokeOpacity=".55"/><text x="16" y="20" textAnchor="middle" fill="#f4fbff" fontSize="11" fontWeight="800">{marker.symbol}</text></svg>;
}

function StratPinGlyph({type}:{type:"PLAN"|"HOLD"|"DANGER"}){
  return <svg className={"strat-pin-symbol pin-symbol-"+type.toLowerCase()} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {type==="PLAN"?<><path d="M5 3v18M6 4h12l-3.5 4L18 12H6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>:type==="HOLD"?<><path d="M12 2.8 20 6v6c0 4.6-3.2 7.5-8 9.2C7.2 19.5 4 16.6 4 12V6l8-3.2Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M9 12h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></>:<><path d="M12 3 22 20H2L12 3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M12 9v5M12 17.2h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></>}
  </svg>;
}


const TOOL_ICON_PATHS: Record<Tool, string> = {
  select: "M5 3.5v16l4.2-4.2 3 6 2.4-1.2-3-6h6.2L5 3.5Z",
  pan: "M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3",
  pin: "M19 10.2c0 5-7 10.1-7 10.1S5 15.2 5 10.2a7 7 0 1 1 14 0Z M12 10.2h.01",
  player: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0",
  text: "M5 5h14M12 5v14M8 19h8",
  route: "M4 18 9 13l4 2 7-9M15 6h5v5",
  draw: "m4 17 9.8-9.8 3 3L7 20H4v-3ZM12.8 8.2l3 3M17 5l2 2",
  shape: "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z",
  zone: "M12 3 20 6v6c0 4.8-3.2 7.5-8 9-4.8-1.5-8-4.2-8-9V6l8-3Z",
  highlighter: "m4 15 8.5-8.5 5 5L9 20H4v-5ZM14 5l5 5M4 21h16",
  brush: "M14 4 20 10 10 20H4v-6L14 4ZM12 6l6 6",
  arrow: "M4 12h15M13 5l7 7-7 7",
  marker: "M12 3 19 10l-7 11L5 10l7-7Z M12 9v5",
  image: "M4 5h16v14H4z M4 15l4-4 4 4 3-3 5 5M15.5 9h.01",
  eraser: "m4 15 9-10 7 7-8 8H7l-3-3ZM10 20h10",
};
function StratToolIcon({ tool }: { tool: Tool }) {
  return <svg className="strat-tool-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={TOOL_ICON_PATHS[tool]} /></svg>;
}
function StratBackGlyph() {
  return <svg className="strat-back-glyph" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><path d="M15.8 5.5 8.2 13.8l7.6 8.1" /><path d="M8.8 13.8h11.1" /><path d="M5.5 7.2v13.6" /></svg>;
}
function StratMoreGlyph() {
  return <svg className="strat-more-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="1.35"/><circle cx="12" cy="12" r="1.35"/><circle cx="19" cy="12" r="1.35"/></svg>;
}
function StratZoomGlyph({ mode }: { mode: "in" | "out" }) {
  return <svg className="strat-zoom-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 10h12" />{mode === "in" && <path d="M10 4v12" />}</svg>;
}

function StratChevronGlyph({ direction }: { direction: "up" | "down" }) {
  return <svg className="strat-chevron-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d={direction === "up" ? "m4.5 12.5 5.5-5 5.5 5" : "m4.5 7.5 5.5 5 5.5-5"} /></svg>;
}

function StratActionGlyph({ name }: { name: "layer-visible" | "layer-hidden" | "up" | "down" | "rotate-left" | "rotate-right" | "close" }) {
  const paths = {
    "layer-visible": "M2.5 12s3.3-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.3 5.5-9.5 5.5S2.5 12 2.5 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    "layer-hidden": "M3 3l18 18M10.6 6.7A10.7 10.7 0 0 1 12 6.5c6.2 0 9.5 5.5 9.5 5.5a15 15 0 0 1-3 3.4M6.2 7.6C3.8 9.1 2.5 12 2.5 12s3.3 5.5 9.5 5.5c.8 0 1.6-.1 2.3-.3",
    up: "M12 19V5M6 11l6-6 6 6",
    down: "M12 5v14M6 13l6 6 6-6",
    "rotate-left": "M7 8H3V4M3.5 8a8 8 0 1 1-.1 8",
    "rotate-right": "M17 8h4V4M20.5 8a8 8 0 1 0 .1 8",
    close: "M6 6l12 12M18 6 6 18",
  };
  return <svg className="strat-action-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}

export default function StratMeet({ teamId, userId, members, canEdit }: Props) {
  const [screen, setScreen] = useState<"gallery" | "overview" | "workstation">("gallery");
  const [autoJoinLiveMeeting, setAutoJoinLiveMeeting] = useState(false);
  const [map, setMap] = useState<StratMeetMap | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [mobileTouchpadOpen,setMobileTouchpadOpen]=useState(false);
  const mobileTouchpadCursorRef=useRef<{x:number;y:number}|null>(null);
  const touchpadPenActivationRef=useRef(false);
  useEffect(()=>{if(mobileTouchpadOpen){if(touchpadPenActivationRef.current){touchpadPenActivationRef.current=false;return;}setMobileTouchpadOpen(false);setMobileSettingsOpen(true);}},[tool]);
  const [sharedCursors,setSharedCursors]=useState<Array<{user_id:string;display_name:string;player_number:number|null;color:string;x:number;y:number;expires_at:number;left?:boolean}>>([]);
  const [mobileSettingsOpen,setMobileSettingsOpen]=useState(true);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [pinType, setPinType] = useState<"PLAN" | "HOLD" | "DANGER">("PLAN");
  const [selectedPlayerId, setSelectedPlayerId] = useState("");
  const [textDraft, setTextDraft] = useState("");
  const [textVariant, setTextVariant] = useState("plain");
  const [routeDraft, setRouteDraft] = useState<{x:number;y:number}[]>([]);
  const routeDraftIdRef=useRef<string|null>(null);
  const [drawPreview,setDrawPreview]=useState<{x:number;y:number;pressure?:number}[]>([]);
  const drawPreviewIdRef=useRef<string|null>(null);
  const drawPreviewLastSentAtRef=useRef(0);
  const [shapeDraft, setShapeDraft] = useState<{x:number;y:number}[]>([]);
  const [objectColor, setObjectColor] = useState("#72d8ee");
  const [shapeType, setShapeType] = useState("circle");
  const [zoneType, setZoneType] = useState("hold");
  const [zoneBoundary, setZoneBoundary] = useState("ellipse");
  const [imageDraft, setImageDraft] = useState<string | null>(null);
  const [imageDraftName, setImageDraftName] = useState("");
  const [imageAssetUrls,setImageAssetUrls]=useState<Record<string,string>>({});
  const [imageUploadBusy,setImageUploadBusy]=useState(false);
  const [imageUploadRetry,setImageUploadRetry]=useState(false);
  const [markerType, setMarkerType] = useState("checkpoint");
  const [selectedCharacterId,setSelectedCharacterId]=useState(STRAT_MEET_CHARACTER_PORTRAITS[0]?.id??"");
  const [selectedSegmentIndex,setSelectedSegmentIndex]=useState(0);
  const [routeStyle, setRouteStyle] = useState<"straight" | "curved" | "orthogonal">("straight");
  const [routePattern,setRoutePattern]=useState<"single"|"branch"|"parallel"|"retreat">("single");
  const [routeDash, setRouteDash] = useState<"solid" | "dashed" | "dotted" | "dash-dot">("solid");
  const [routeArrow, setRouteArrow] = useState(true);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [fillColor, setFillColor] = useState("#72d8ee");
  const [layerSearch,setLayerSearch]=useState("");
  const [editingLayer,setEditingLayer]=useState<string|null>(null);
  const [layerNameDraft,setLayerNameDraft]=useState("");
  const [newLayerName,setNewLayerName]=useState("");
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const handleV2AnnotationsChange = useCallback((value: unknown[] | ((current: unknown[]) => unknown[])) => {
    setAnnotations(current => typeof value === "function" ? value(current) as Annotation[] : value as Annotation[]);
  }, []);
  const [syncRetryToken, setSyncRetryToken] = useState(0);
  const [hydratedMapKey, setHydratedMapKey] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [snapToGrid,setSnapToGrid]=useState(true);
  const [selectionMode,setSelectionMode]=useState<"box"|"lasso">("box");
  const [eraserMode,setEraserMode]=useState<"stroke"|"lasso">("stroke");
  const [zoom, setZoom] = useState(1);
  const [maxZoom, setMaxZoom] = useState(1.5);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  // Camera ref is the synchronous source of truth between coalesced animation frames.
  // Do not overwrite it from React render state: unrelated state updates (e.g. follow pause)
  // can occur before the pending frame paints the latest pointer/wheel camera.
  const cameraStateRef=useRef({zoom,offset});
  const cameraResetMapIdRef=useRef<string|null>(null);
  const [status, setStatus] = useState("");
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy,setClearBusy]=useState(false);
  const clearBusyRef=useRef(false);
  const [pendingExport,setPendingExport]=useState<{id:string;generation:number;sequence:number;filename:string;handoffCompleted:boolean}|null>(null);
  const [exportStudioOpen,setExportStudioOpen]=useState(false);
  const [exportConfirmOpen,setExportConfirmOpen]=useState(false);
  const [exportPreviewZoom,setExportPreviewZoom]=useState(1);
  const [exportSplitRegionIds,setExportSplitRegionIds]=useState<string[]>([]);
  const [exportMergeGroups,setExportMergeGroups]=useState<string[][]>([]);
  const [exportMergeSelection,setExportMergeSelection]=useState<string[]>([]);
  useEffect(()=>{setExportSplitRegionIds([]);setExportMergeGroups([]);setExportMergeSelection([]);},[map?.id]);
  const [exportFormat,setExportFormat]=useState<"pdf"|"png-pages"|"complete-image">("pdf");
  const [exportLayout,setExportLayout]=useState<"smart"|"overview"|"current">("smart");
  const [exportCompressed,setExportCompressed]=useState(false);
  const [exportProgress,setExportProgress]=useState<{percent:number;stage:string;status:"processing"|"complete"|"error"|"cancelled";message?:string}|null>(null);
  const [exportJobHistory,setExportJobHistory]=useState<StratMeetExportJob[]>([]);
  const [exportHistoryLoading,setExportHistoryLoading]=useState(false);
  const [exportReadyInfo,setExportReadyInfo]=useState<{file:File;filename:string;format:string;pages:number;previewUrl:string;exportId:string;mapName:string;generation?:number;sequence?:number}|null>(null);
  const [exportHandoffBusy,setExportHandoffBusy]=useState(false);
  const [exportPreviewOpen,setExportPreviewOpen]=useState(false);
  const [exportPreviewCanvases,setExportPreviewCanvases]=useState<HTMLCanvasElement[]>([]);
  const [exportPreviewUrl,setExportPreviewUrl]=useState<string|null>(null);
  const [exportPreviewIndex,setExportPreviewIndex]=useState(0);
  const [exportPreviewLoading,setExportPreviewLoading]=useState(false);
  const [exportPreviewSnapshotKey,setExportPreviewSnapshotKey]=useState<string|null>(null);
  const [exportStudioNotice,setExportStudioNotice]=useState<string|null>(null);
  const [exportRetryConfig,setExportRetryConfig]=useState<{compressed:boolean;format:"pdf"|"png-pages"|"complete-image";layout:"smart"|"overview"|"current";previewOnly:boolean}>({compressed:false,format:"pdf",layout:"smart",previewOnly:false});
  const exportDialogRef=useRef<HTMLElement|null>(null);
  const exportPreviewUrlRef=useRef<string|null>(null);
  const exportReadyPreviewUrlRef=useRef<string|null>(null);
  const exportPreviewLoadingRef=useRef(false);
  const exportPreviewRequestIdRef=useRef(0);
  const exportBusyRef=useRef(false);
  const exportAbortControllerRef=useRef<AbortController|null>(null);
  const exportJobIdRef=useRef<string|null>(null);
  const exportJobWriteRef=useRef<Promise<void>>(Promise.resolve());
  useEffect(()=>()=>{exportPreviewRequestIdRef.current++;if(exportPreviewUrlRef.current)URL.revokeObjectURL(exportPreviewUrlRef.current);if(exportReadyPreviewUrlRef.current)URL.revokeObjectURL(exportReadyPreviewUrlRef.current);},[]);
  useEffect(()=>{
    const dialog=exportDialogRef.current;
    if(!dialog)return;
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])'));
    const controls=focusable();
    (controls[0]??dialog).focus();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){
        if(exportProgress?.status==="processing")return;
        if(exportConfirmOpen){event.preventDefault();setExportConfirmOpen(false);return;}
        event.preventDefault();
        if(exportPreviewOpen){clearExportPreview();setExportStudioOpen(true);}
        else if(exportConfirmOpen){setExportConfirmOpen(false);}
        else if(exportProgress){setExportProgress(null);setExportStudioOpen(false);}
        else setExportStudioOpen(false);
        return;
      }
      if(event.key!=="Tab")return;
      const current=focusable();
      if(!current.length){event.preventDefault();dialog.focus();return;}
      const first=current[0],last=current[current.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    dialog.addEventListener("keydown",onKeyDown);
    return ()=>dialog.removeEventListener("keydown",onKeyDown);
  },[exportStudioOpen,exportConfirmOpen,exportPreviewOpen,exportProgress?.status]);

  const clearSharedBoardRef=useRef<((action:ExportLifecycleAction)=>Promise<{generation:number;sequence:number}|void>)|null>(null);
  const registerClearSharedBoard=useCallback((clear:((action:ExportLifecycleAction)=>Promise<{generation:number;sequence:number}|void>)|null)=>{clearSharedBoardRef.current=clear;},[]);
  const [contextMenu,setContextMenu]=useState<{left:number;top:number;mapX:number;mapY:number;targetId:string|null}|null>(null);
  const [selectionBox,setSelectionBox]=useState<{left:number;top:number;right:number;bottom:number}|null>(null);
  const [selectionLasso,setSelectionLasso]=useState<{x:number;y:number}[]>([]);
  const selectionBoxRef=useRef<{pointerId:number;startX:number;startY:number;x:number;y:number;baseIds:string[];mode:"box"|"lasso";points:{x:number;y:number}[]}|null>(null);
  const [mapImageReady, setMapImageReady] = useState(false);
  const [mapImageFailed,setMapImageFailed]=useState(false);
  const [mapImageRetryKey,setMapImageRetryKey]=useState(0);
  const [annotationLabelVisibleId, setAnnotationLabelVisibleId] = useState<string | null>(null);
  const [liveMeetingActive, setLiveMeetingActive] = useState(false);
  const [liveWorkspaceError]=useState<string|null>(null);
  const [liveSessionId,setLiveSessionId]=useState<string|null>(null);
  const liveMeetingTouchedRef = useRef(false);
  const liveMeetingActiveRef = useRef(liveMeetingActive);
  const liveBoardResetSessionRef = useRef<string | null>(null);
  liveMeetingActiveRef.current = liveMeetingActive;
  const [canEditLiveBoard, setCanEditLiveBoard] = useState(false);
  const [liveMapMatches, setLiveMapMatches] = useState(true);
  const [endedBoard,setEndedBoard]=useState<{session:StratMeetSession;snapshot:Annotation[]}|null>(null);
  const [endedBoardDismissedId,setEndedBoardDismissedId]=useState<string|null>(null);
  const isArchivedPreview=!!endedBoard&&endedBoard.session.map_id===map?.id;
  useEffect(()=>{
    let frameId=0;
    let previousFrame:number|null=null;
    const sampleFrame=(timestamp:number)=>{
      if(previousFrame!==null)recordStratMeetMetric("canvas_frame_interval_ms",timestamp-previousFrame);
      previousFrame=timestamp;
      frameId=window.requestAnimationFrame(sampleFrame);
    };
    const updateVisibility=()=>{
      window.cancelAnimationFrame(frameId);
      previousFrame=null;
      if(document.visibilityState==="visible")frameId=window.requestAnimationFrame(sampleFrame);
    };
    if(document.visibilityState==="visible")frameId=window.requestAnimationFrame(sampleFrame);
    document.addEventListener("visibilitychange",updateVisibility);
    return()=>{window.cancelAnimationFrame(frameId);document.removeEventListener("visibilitychange",updateVisibility);};
  },[]);
  const [ephemeralEvents,setEphemeralEvents]=useState<StratMeetEphemeralEvent[]>([]);
  const [joinedMeetingMembers,setJoinedMeetingMembers]=useState<Array<{user_id:string;display_name:string;player_number:number|null}>>([]);
  const [followPanelOpen,setFollowPanelOpen]=useState(false);
  const [followedPlayerId,setFollowedPlayerId]=useState<string|null>(null);
  const followedPlayerIdRef=useRef<string|null>(followedPlayerId);followedPlayerIdRef.current=followedPlayerId;
  const [overviewPlayerId,setOverviewPlayerId]=useState<string|null>(null);
  const [playerLiveStates,setPlayerLiveStates]=useState<Record<string,{actor_id:string;tool:string;zoom:number;region:NormalizedFocusRegion|null;camera:SharedCameraState|null;activity:string;sent_at:string}>>({});
  const playerStatePublisherRef=useRef<((state:{tool:string;zoom:number;region:NormalizedFocusRegion|null;camera:SharedCameraState|null;activity:string})=>void)|null>(null);
  const personalCameraBeforeFollowRef=useRef<{zoom:number;offset:{x:number;y:number}}|null>(null);
  const lastPlayerStateSentAtRef=useRef(0);
  const [playerStatePublisherReady,setPlayerStatePublisherReady]=useState(0);
  const registerPlayerStatePublisher=useCallback((publish:((state:{tool:string;zoom:number;region:NormalizedFocusRegion|null;camera:SharedCameraState|null;activity:string})=>void)|null)=>{playerStatePublisherRef.current=publish;setPlayerStatePublisherReady(value=>value+1);},[]);
  const handleJoinedParticipantsChange=useCallback((participants:Array<{user_id:string;display_name:string;player_number:number|null}>)=>{setJoinedMeetingMembers(participants);},[]);
  useEffect(()=>{const timer=window.setInterval(()=>setEphemeralEvents(current=>current.filter(event=>Date.parse(event.expires_at)>Date.now())),250);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{const timer=window.setInterval(()=>setSharedCursors(current=>current.filter(cursor=>cursor.expires_at>Date.now())),250);return()=>window.clearInterval(timer);},[]);
  const ephemeralPublisherRef=useRef<(event:StratMeetEphemeralDraft)=>void>(()=>{});
  const cursorPublisherRef=useRef<((point:{x:number;y:number}|null)=>void)|null>(null);
  const sharedFocusPublisherRef=useRef<((region:NormalizedFocusRegion)=>void)|null>(null);
  const assetUploaderRef=useRef<((file:File,signal?:AbortSignal)=>Promise<{asset_path:string;signed_url:string;cleanup?:()=>Promise<void>}>)|null>(null);
  const imageUploadControllerRef=useRef<AbortController|null>(null);
  const imageUploadRetryRef=useRef<{source:string;label:string;x:number;y:number}|null>(null);
  const registerAssetUploader=useCallback((upload:((file:File,signal?:AbortSignal)=>Promise<{asset_path:string;signed_url:string;cleanup?:()=>Promise<void>}>)|null)=>{assetUploaderRef.current=upload;},[]);
  const registerEphemeralPublisher=useCallback((publish:((event:StratMeetEphemeralDraft)=>void)|null)=>{ephemeralPublisherRef.current=publish??(()=>{});},[]);
  const registerCursorPublisher=useCallback((publish:((point:{x:number;y:number}|null)=>void)|null)=>{cursorPublisherRef.current=publish;},[]);
  const receiveSharedCursor=useCallback((cursor:{user_id:string;display_name:string;player_number:number|null;color:string;x:number;y:number;expires_at:number;left?:boolean})=>{setSharedCursors(current=>cursor.left?current.filter(item=>item.user_id!==cursor.user_id):[...current.filter(item=>item.user_id!==cursor.user_id),cursor].slice(-16));},[]);
  const publishRouteDraftPreview=useCallback((points:{x:number;y:number}[])=>{
    if(!liveMeetingActiveRef.current||!liveSessionId||points.length===0)return;
    const objectId=routeDraftIdRef.current??makeId();routeDraftIdRef.current=objectId;
    // In-progress routes are ephemeral broadcasts, not durable database operations.
    ephemeralPublisherRef.current({event_type:"route-preview",object_id:objectId,label:"Route draft",points,color:objectColor,dash:routeDash,arrowhead:routeArrow,variant:routeStyle,x:points.at(-1)?.x??0,y:points.at(-1)?.y??0});
  },[liveSessionId,objectColor,routeDash,routeArrow,routeStyle]);
  const clearRouteDraftPreview=useCallback((_remove=true)=>{
    const objectId=routeDraftIdRef.current;
    if(objectId&&liveMeetingActiveRef.current&&liveSessionId)ephemeralPublisherRef.current({event_type:"route-preview",object_id:objectId,label:"Route draft",points:[],x:0,y:0});
    routeDraftIdRef.current=null;
  },[liveSessionId]);
  const shapeDraftIdRef=useRef<string|null>(null);
  const publishEraserPreview=useCallback((points:{x:number;y:number}[])=>{
    if(!liveMeetingActiveRef.current||!liveSessionId||points.length===0)return;
    const now=performance.now();if(now-eraserPreviewLastSentAtRef.current<20)return;eraserPreviewLastSentAtRef.current=now;
    const objectId=eraserPreviewIdRef.current??makeId();eraserPreviewIdRef.current=objectId;
    const simplified=simplifyStrokePoints(points,.001,100),tail=simplified.at(-1)??points.at(-1)!;
    ephemeralPublisherRef.current({event_type:"preview",object_id:objectId,label:"Eraser path",points:simplified,x:tail.x,y:tail.y,color:"#ff6b78",variant:"straight",intent:"gesture"});
  },[liveSessionId]);
  const clearEraserPreview=useCallback(()=>{
    const objectId=eraserPreviewIdRef.current;
    if(objectId&&liveMeetingActiveRef.current&&liveSessionId)ephemeralPublisherRef.current({event_type:"preview",object_id:objectId,label:"Eraser path",points:[],x:0,y:0,color:"#ff6b78",intent:"gesture"});
    eraserPreviewIdRef.current=null;
  },[liveSessionId]);
  const publishShapeDraftPreview=useCallback((points:{x:number;y:number}[],shape:string)=>{
    if(!liveMeetingActiveRef.current||!liveSessionId||points.length===0)return;
    const objectId=shapeDraftIdRef.current??makeId();shapeDraftIdRef.current=objectId;
    ephemeralPublisherRef.current({event_type:"shape-preview",object_id:objectId,label:tool==="zone"?"Zone draft":"Shape draft",points,x:points.at(-1)?.x??0,y:points.at(-1)?.y??0,color:objectColor,fill:fillColor,width:strokeWidth,opacity:.2,shape:shape as "circle"|"ellipse"|"rectangle"|"rounded-rectangle"|"triangle"|"polygon"});
  },[liveSessionId,tool,objectColor,fillColor,strokeWidth]);
  const clearShapeDraftPreview=useCallback(()=>{
    const objectId=shapeDraftIdRef.current;
    if(objectId&&liveMeetingActiveRef.current&&liveSessionId)ephemeralPublisherRef.current({event_type:"shape-preview",object_id:objectId,label:"Shape draft",points:[],x:0,y:0,shape:"circle"});
    shapeDraftIdRef.current=null;
  },[liveSessionId]);
  useEffect(()=>{
    if(tool!=="route"&&tool!=="arrow"&&routeDraftIdRef.current){clearRouteDraftPreview();setRouteDraft([]);}
  },[tool,clearRouteDraftPreview]);
  useEffect(()=>{if(!liveMeetingActive){routeDraftIdRef.current=null;shapeDraftIdRef.current=null;}},[liveMeetingActive,liveSessionId]);
  useEffect(()=>{if(tool!=="shape"&&tool!=="zone"&&shapeDraftIdRef.current){clearShapeDraftPreview();setShapeDraft([]);}},[tool,clearShapeDraftPreview]);
  const registerSharedFocusPublisher=useCallback((publish:((region:NormalizedFocusRegion)=>void)|null)=>{sharedFocusPublisherRef.current=publish;},[]);
  const historyActionsRef=useRef<{undo:()=>void;redo:()=>void}|null>(null);
  const registerHistoryActions=useCallback((actions:{undo:()=>void;redo:()=>void}|null)=>{historyActionsRef.current=actions;},[]);
  const [focusCoachMarkVisible,setFocusCoachMarkVisible]=useState(false);
  const focusCoachKeyRef=useRef("");
  const focusCoachTimerRef=useRef<number|undefined>(undefined);
  const focusCoachShownKeyRef=useRef("");
  const focusCoachGenerationRef=useRef(0);
  const focusPressTimerRef=useRef<number|undefined>(undefined);
  const focusPressStartRef=useRef<FocusMarkerPress|null>(null);
  const canEditCanvas = !isArchivedPreview && (!liveSessionId || liveMeetingActive) && (canEdit || (liveMeetingActive && canEditLiveBoard)) && (!liveMeetingActive || (canEditLiveBoard && liveMapMatches));
  const handleStratMeetBoardAccessState = useCallback((active: boolean, editor: boolean, mapMatches: boolean, sessionId:string|null) => {
    setLiveSessionId(sessionId);
    // Clear the personal draft once, before the live controller starts its async
    // snapshot/journal hydration. Never clear again when editor readiness changes.
    if(active&&mapMatches&&sessionId&&liveBoardResetSessionRef.current!==sessionId){
      liveBoardResetSessionRef.current=sessionId;
      setAnnotations([]);setSelectedId(null);setSelectedIds([]);
    }else if(!active){liveBoardResetSessionRef.current=null;}
    // The child invokes this when its session, map, or authorization changes.
    // Retire a pending touch so it cannot publish into a replacement meeting.
    if(focusPressTimerRef.current!==undefined)window.clearTimeout(focusPressTimerRef.current);
    focusPressTimerRef.current=undefined;
    focusPressStartRef.current=null;
    if(focusCoachTimerRef.current!==undefined)window.clearTimeout(focusCoachTimerRef.current);
    focusCoachTimerRef.current=undefined;
    focusCoachGenerationRef.current+=1;
    focusCoachKeyRef.current="";
    setFocusCoachMarkVisible(false);
    setLiveMeetingActive(active);setCanEditLiveBoard(editor);setLiveMapMatches(mapMatches);
    if(active){setEndedBoard(null);setEndedBoardDismissedId(null);}
  }, []);
  const workspaceMeetingWasActiveRef = useRef(false);
  const handleV2WorkspaceMeetingStateChange = useCallback((active: boolean, sessionId: string | null) => {
    handleStratMeetBoardAccessState(active, active, true, sessionId);
    if (active) {
      workspaceMeetingWasActiveRef.current = true;
      setAutoJoinLiveMeeting(false);
      return;
    }
    if (workspaceMeetingWasActiveRef.current) {
      workspaceMeetingWasActiveRef.current = false;
      setAutoJoinLiveMeeting(false);
      setSelectedId(null);
      setSelectedIds([]);
      setScreen("overview");
    }
  }, [handleStratMeetBoardAccessState]);
  const dismissFocusCoachMark=useCallback((result:"completed"|"dismissed"|"presented"="dismissed")=>{
    focusCoachGenerationRef.current+=1;
    const key=focusCoachKeyRef.current;
    if(focusCoachTimerRef.current!==undefined)window.clearTimeout(focusCoachTimerRef.current);
    focusCoachTimerRef.current=undefined;
    if(key){try{window.localStorage.setItem(key,result);}catch{}}
    focusCoachKeyRef.current="";
    setFocusCoachMarkVisible(false);
  },[]);
  const cancelFocusPress=useCallback(()=>{
    if(focusPressTimerRef.current!==undefined)window.clearTimeout(focusPressTimerRef.current);
    focusPressTimerRef.current=undefined;
    focusPressStartRef.current=null;
  },[]);
  const publishFocusMarker=useCallback((press:FocusMarkerPress)=>{
    dismissFocusCoachMark("completed");
    const sentAt=new Date().toISOString(),expiresAt=new Date(Date.now()+4500).toISOString();
    const member=members.find(row=>row.user_id===userId);
    const localFocus:StratMeetEphemeralEvent={session_id:"local",event_id:makeId(),actor_id:userId,user_id:userId,display_name:member?.display_name??"Team member",player_number:member?.player_number??null,event_type:"focus",x:press.mapX,y:press.mapY,sent_at:sentAt,expires_at:expiresAt};
    setEphemeralEvents(current=>[...current.filter(row=>row.actor_id!==userId),localFocus].slice(-12));
    ephemeralPublisherRef.current({event_type:"focus",x:press.mapX,y:press.mapY});
    setStatus("Focus point placed.");
  },[dismissFocusCoachMark,members,userId]);
  useEffect(()=>{
    // A coarse primary pointer identifies a touch-first device; maxTouchPoints alone
    // would incorrectly show the mobile tutorial on touchscreen laptops/desktops.
    const coarsePointer=window.matchMedia("(pointer: coarse) and (max-width: 760px)").matches;
    const key=getStratMeetFocusCoachStorageKey(userId);
    let storedValue:string|null=null;
    try{storedValue=window.localStorage.getItem(key);}catch{}
    const hasToolAccess=canEditLiveBoard&&liveMapMatches;
    if(!shouldShowStratMeetFocusCoach({liveMeetingActive,hasToolAccess,coarsePointer,storedValue})||focusCoachShownKeyRef.current===key){
      setFocusCoachMarkVisible(false);
      return;
    }
    const generation=++focusCoachGenerationRef.current;
    focusCoachShownKeyRef.current=key;
    focusCoachKeyRef.current=key;
    // Persist presentation immediately so a meeting/route remount cannot
    // interrupt the same user with the first-use hint again.
    try{window.localStorage.setItem(key,"presented");}catch{}
    setFocusCoachMarkVisible(true);
    focusCoachTimerRef.current=window.setTimeout(()=>{
      if(focusCoachGenerationRef.current!==generation||focusCoachKeyRef.current!==key)return;
      dismissFocusCoachMark("presented");
    },STRAT_MEET_FOCUS_COACH_AUTO_DISMISS_MS);
    return()=>{
      if(focusCoachTimerRef.current!==undefined)window.clearTimeout(focusCoachTimerRef.current);
      focusCoachTimerRef.current=undefined;
      if(focusCoachGenerationRef.current===generation)focusCoachGenerationRef.current+=1;
      if(focusCoachKeyRef.current===key)focusCoachKeyRef.current="";
    };
  },[liveMeetingActive,canEditLiveBoard,liveMapMatches,userId,dismissFocusCoachMark]);
  useEffect(()=>{
    const cancelForViewportChange=()=>cancelFocusPress();
    const cancelWhenHidden=()=>{if(document.visibilityState!=="visible")cancelFocusPress();};
    window.addEventListener("orientationchange",cancelForViewportChange);
    window.addEventListener("resize",cancelForViewportChange);
    document.addEventListener("visibilitychange",cancelWhenHidden);
    return()=>{window.removeEventListener("orientationchange",cancelForViewportChange);window.removeEventListener("resize",cancelForViewportChange);document.removeEventListener("visibilitychange",cancelWhenHidden);};
  },[cancelFocusPress]);
  useEffect(()=>{
    if(!liveMeetingActive||!canEditCanvas||(tool!=="select"&&tool!=="pan"))cancelFocusPress();
  },[liveMeetingActive,canEditCanvas,tool,cancelFocusPress]);
  useEffect(()=>()=>{cancelFocusPress();if(focusCoachTimerRef.current!==undefined)window.clearTimeout(focusCoachTimerRef.current);},[cancelFocusPress]);

  const [boardGestureActive,setBoardGestureActive]=useState(false);

  const vertexDragRef=useRef<{pointerId:number;objectId:string;vertexIndex:number;before:Annotation[];moved:boolean}|null>(null);
  const transformDragRef=useRef<{pointerId:number;mode:"resize"|"rotate";before:Annotation[];startItems:Annotation[];pivot:{x:number;y:number};startDistance:number;startAngle:number;moved:boolean}|null>(null);
  const dragRef = useRef<{ pointerId:number; anchorId:string; startClientX:number; startClientY:number; ids:string[]; before:Annotation[]; startItems:Annotation[]; moved:boolean } | null>(null);
  const clipboardRef = useRef<Annotation[]>([]);
  const panRef = useRef<{ pointerId: number; x: number; y: number; offsetX: number; offsetY: number; buttonMask?: number; spacePan?: boolean; moved?: boolean } | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number; pointerType: string }>());
  const gestureEpochRef=useRef(0);
  const gestureEpochByPointerRef=useRef(new Map<number,number>());
  const drawPointerRef = useRef<number | null>(null);
  const eraserPointerRef=useRef<number|null>(null);
  const eraserPointsRef=useRef<{x:number;y:number}[]>([]);
  const eraserPreviewIdRef=useRef<string|null>(null);
  const eraserPreviewLastSentAtRef=useRef(0);
  const drawPointsRef = useRef<{x:number;y:number;pressure?:number}[]>([]);
  const pinchRef = useRef<{ distance: number; zoom: number; offsetX: number; offsetY: number; centerX: number; centerY: number; originX:number; originY:number } | null>(null);
  const touchTapRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const spacePanRef = useRef(false);
  const pointerInsideViewportRef=useRef(false);
  const cameraPaintSchedulerRef=useRef<ReturnType<typeof createStratMeetFrameCoalescer>|null>(null);
  if(!cameraPaintSchedulerRef.current)cameraPaintSchedulerRef.current=createStratMeetFrameCoalescer(
    callback=>window.requestAnimationFrame(callback),
    frameId=>window.cancelAnimationFrame(frameId),
    ()=>{const latest=cameraStateRef.current;setZoom(latest.zoom);setOffset(latest.offset);},
  );
  const scheduleCameraPaint=useCallback(()=>cameraPaintSchedulerRef.current?.schedule(),[]);
  useEffect(()=>()=>cameraPaintSchedulerRef.current?.cancel(),[map?.id,screen]);
  const clearPointerTracking=(pointerId:number)=>{
    pointersRef.current.delete(pointerId);
    gestureEpochByPointerRef.current.delete(pointerId);
    if(touchTapRef.current?.pointerId===pointerId)touchTapRef.current=null;
    if(panRef.current?.pointerId===pointerId)panRef.current=null;
    // Rebase from the current camera whenever pointer membership changes. If a
    // pinch drops to one remaining touch, that finger gets a fresh single-pointer
    // pan baseline rather than inheriting a stale pinch distance or offset.
    // Flush a pending visual camera frame before rebasing pointer membership.
    // The camera ref is authoritative; synchronizing the rendered transform here
    // prevents a queued wheel/pinch paint from appearing as a jump after rebasing.
    cameraPaintSchedulerRef.current?.flush();
    const camera=cameraStateRef.current,viewport=viewportRef.current,stage=stageRef.current;
    const origin=viewport&&stage?getStratMeetMapLayoutCenter(viewport,stage):{x:0,y:0};
    const remainingTouchPointers=[...pointersRef.current.entries()].filter(([,point])=>point.pointerType==="touch");
    pinchRef.current=createStratMeetPinchBaseline(remainingTouchPointers.map(([,point])=>point),camera.zoom,camera.offset,origin);
    if(remainingTouchPointers.length===1){
      const [remainingId,point]=remainingTouchPointers[0];
      panRef.current={pointerId:remainingId,x:point.x,y:point.y,offsetX:camera.offset.x,offsetY:camera.offset.y};
    }
  };
  const cancelPointerGestures=useCallback(()=>{
    // Commit the last already-accepted camera sample before retiring its pointer
    // owner. Otherwise a queued RAF can paint after blur/Escape and make a
    // cancelled gesture appear to keep moving (or leave the camera ref ahead
    // of the rendered stage).
    cameraPaintSchedulerRef.current?.flush();
    gestureEpochRef.current+=1;
    spacePanRef.current=false;
    const cancelledBefore=dragRef.current?.before??transformDragRef.current?.before??vertexDragRef.current?.before;
    if(cancelledBefore){
      annotationsRef.current=cancelledBefore;
      setAnnotations(cancelledBefore);
      const last=undoStackRef.current.at(-1);
      if(last?.before===cancelledBefore)undoStackRef.current.pop();
    }
    panRef.current=null;pinchRef.current=null;touchTapRef.current=null;
    pointersRef.current.clear();gestureEpochByPointerRef.current.clear();
    cancelFocusPress();
    selectionBoxRef.current=null;setSelectionBox(null);setSelectionLasso([]);
    if(drawPreviewIdRef.current&&liveMeetingActiveRef.current){const tail=drawPointsRef.current.at(-1)??{x:0,y:0};ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points:[],color:"#72d8ee",variant:"straight",intent:"gesture"});}
    drawPointerRef.current=null;drawPointsRef.current=[];drawPreviewIdRef.current=null;setDrawPreview([]);
    if(eraserPreviewIdRef.current&&liveMeetingActiveRef.current&&liveSessionId)ephemeralPublisherRef.current({event_type:"preview",object_id:eraserPreviewIdRef.current,label:"Eraser path",points:[],x:0,y:0,color:"#ff6b78",intent:"gesture"});eraserPreviewIdRef.current=null;
    eraserPointerRef.current=null;eraserPointsRef.current=[];
    vertexDragRef.current=null;transformDragRef.current=null;dragRef.current=null;setBoardGestureActive(false);
  },[cancelFocusPress,liveSessionId]);
  useEffect(()=>()=> {
    // Unmount cleanup is ref-only: never schedule React state updates while the
    // workspace is being removed. Roll back any live preview in the local draft
    // before the component disappears; durable collaborative ops are committed
    // only on pointer-up, so an interrupted live gesture remains uncommitted.
    const cancelledBefore=dragRef.current?.before??transformDragRef.current?.before??vertexDragRef.current?.before;
    if(cancelledBefore){
      annotationsRef.current=cancelledBefore;
      if(!liveMeetingActiveRef.current&&map&&teamId&&userId){
        try{window.localStorage.setItem(draftKey(teamId,userId,map.id),JSON.stringify({annotations:cancelledBefore,updatedAt:Date.now()}));}catch{}
      }
    }
    gestureEpochRef.current+=1;
    pointersRef.current.clear();gestureEpochByPointerRef.current.clear();
    panRef.current=null;pinchRef.current=null;touchTapRef.current=null;
    if(drawPreviewIdRef.current&&liveMeetingActiveRef.current){const tail=drawPointsRef.current.at(-1)??{x:0,y:0};ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points:[],color:"#72d8ee",variant:"straight",intent:"gesture"});}
    drawPointerRef.current=null;drawPointsRef.current=[];drawPreviewIdRef.current=null;
    if(eraserPreviewIdRef.current&&liveMeetingActiveRef.current)ephemeralPublisherRef.current({event_type:"preview",object_id:eraserPreviewIdRef.current,label:"Eraser path",points:[],x:0,y:0,color:"#ff6b78",intent:"gesture"});eraserPreviewIdRef.current=null;
    eraserPointerRef.current=null;eraserPointsRef.current=[];
    selectionBoxRef.current=null;vertexDragRef.current=null;transformDragRef.current=null;dragRef.current=null;
    if(focusPressTimerRef.current!==undefined)window.clearTimeout(focusPressTimerRef.current);
    focusPressTimerRef.current=undefined;focusPressStartRef.current=null;
  },[map?.id,teamId,userId]);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [followPaused,setFollowPaused]=useState(true);
  const [sharedFocus,setSharedFocus]=useState<{x:number;y:number;width:number;height:number}|null>(null);
  const followPausedRef=useRef(followPaused);followPausedRef.current=followPaused;
  const sharedFocusRef=useRef(sharedFocus);sharedFocusRef.current=sharedFocus;
  const maxZoomRef=useRef(maxZoom);maxZoomRef.current=maxZoom;
  const getFocusOffset=useCallback((camera:{center:{x:number;y:number};zoom:number},dimensions:{mapWidth:number;mapHeight:number;viewWidth:number;viewHeight:number})=>{
    const offset=focusCameraOffset(camera,dimensions),viewport=viewportRef.current,stage=stageRef.current;
    if(!viewport||!stage)return offset;
    const delta=getStratMeetMapCenterDelta(viewport,stage);
    return {x:offset.x-delta.x,y:offset.y-delta.y};
  },[]);
  const followAnimationRef=useRef<number|undefined>(undefined);
  const followCameraRef=useRef({zoom,offset});
  const followMapCenterRef=useRef<TacticalPoint>({x:.5,y:.5});
  const followTargetRef=useRef<{region:{x:number;y:number;width:number;height:number};intent:"gesture"|"settled-camera";zoom?:number}|null>(null);
  const followFrameTimeRef=useRef<number|undefined>(undefined);
  useEffect(()=>{followCameraRef.current={zoom,offset};},[zoom,offset]);
  const getNormalizedViewport=useCallback(()=>{
    const stage=stageRef.current,viewport=viewportRef.current;
    if(!stage||!viewport)return null;
    const map=stage.getBoundingClientRect(),view=viewport.getBoundingClientRect();
    if(map.width<=0||map.height<=0)return null;
    // Share only the map area that is actually visible inside this device's viewport.
    // Using the full viewport size overstates the region when the map is edge-clipped
    // or smaller than the viewport, which makes followers frame the wrong tactical area.
    const left=Math.max(map.left,view.left),right=Math.min(map.right,view.right);
    const top=Math.max(map.top,view.top),bottom=Math.min(map.bottom,view.bottom);
    if(right<=left||bottom<=top)return null;
    const x=clamp((left-map.left)/map.width,0,1),y=clamp((top-map.top)/map.height,0,1);
    const width=clamp((right-left)/map.width,.001,1-x),height=clamp((bottom-top)/map.height,.001,1-y);
    return {x,y,width,height};
  },[]);
  const applySharedFocus=useCallback((region:{x:number;y:number;width:number;height:number}|null,intent?:"gesture"|"settled-camera",force=false,sourceZoom?:number)=>{
    if(!region||![region.x,region.y,region.width,region.height].every(Number.isFinite)
      ||region.width<=0||region.height<=0||region.x<0||region.y<0||region.x+region.width>1.000001||region.y+region.height>1.000001)return;
    setSharedFocus(region);
    if(followPausedRef.current&&!force)return;
    const stage=stageRef.current,viewport=viewportRef.current;
    if(!stage||!viewport)return;
    const dimensions={mapWidth:stage.offsetWidth,mapHeight:stage.offsetHeight,viewWidth:viewport.clientWidth,viewHeight:viewport.clientHeight};
    if(!dimensions.mapWidth||!dimensions.mapHeight||!dimensions.viewWidth||!dimensions.viewHeight)return;
    const target=focusCameraForRegion(region,dimensions,maxZoomRef.current);
    if(Number.isFinite(sourceZoom))target.zoom=clamp(sourceZoom!,1,maxZoomRef.current);
    const visible=getNormalizedViewport();
    if(followAnimationRef.current===undefined&&visible){
      followMapCenterRef.current={x:visible.x+visible.width/2,y:visible.y+visible.height/2};
    }
    followTargetRef.current={region,intent:intent??"settled-camera",zoom:sourceZoom};
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
      const targetOffset=getFocusOffset(target,dimensions);
      followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;followTargetRef.current=null;
      followMapCenterRef.current=target.center;
      followCameraRef.current={zoom:target.zoom,offset:targetOffset};
      cameraStateRef.current={zoom:target.zoom,offset:targetOffset};
      setZoom(target.zoom);setOffset(targetOffset);return;
    }
    // One RAF controller consumes the newest coalesced target. New previews never
    // restart the loop, so the follower does not repeatedly chase stale camera frames.
    if(followAnimationRef.current!==undefined)return;
    const animate=(now:number)=>{
      const nextTarget=followTargetRef.current;
      if(!nextTarget){followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;return;}
      const activeStage=stageRef.current,activeViewport=viewportRef.current;
      if(!activeStage||!activeViewport){followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;return;}
      const activeDimensions={mapWidth:activeStage.offsetWidth,mapHeight:activeStage.offsetHeight,viewWidth:activeViewport.clientWidth,viewHeight:activeViewport.clientHeight};
      if(!activeDimensions.mapWidth||!activeDimensions.mapHeight||!activeDimensions.viewWidth||!activeDimensions.viewHeight){followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;return;}
      const targetCamera=focusCameraForRegion(nextTarget.region,activeDimensions,maxZoomRef.current);
      if(Number.isFinite(nextTarget.zoom))targetCamera.zoom=clamp(nextTarget.zoom!,1,maxZoomRef.current);
      if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        const finalOffset=getFocusOffset(targetCamera,activeDimensions);
        followMapCenterRef.current=targetCamera.center;
        followCameraRef.current={zoom:targetCamera.zoom,offset:finalOffset};
        cameraStateRef.current={zoom:targetCamera.zoom,offset:finalOffset};
        setZoom(targetCamera.zoom);setOffset(finalOffset);
        followTargetRef.current=null;followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;return;
      }
      const previous=followFrameTimeRef.current??now;
      const delta=Math.min(48,Math.max(0,now-previous));
      followFrameTimeRef.current=now;
      const smoothingMs=nextTarget.intent==="gesture"?24:64;
      const current={center:followMapCenterRef.current,zoom:followCameraRef.current.zoom};
      const next=interpolateFocusCamera(current,targetCamera,delta,smoothingMs);
      const nextOffset=getFocusOffset(next,activeDimensions);
      const settled=Math.abs(targetCamera.center.x-next.center.x)<0.0005
        &&Math.abs(targetCamera.center.y-next.center.y)<0.0005
        &&Math.abs(targetCamera.zoom-next.zoom)<0.001;
      if(settled){
        const finalOffset=getFocusOffset(targetCamera,activeDimensions);
        followMapCenterRef.current=targetCamera.center;
        followCameraRef.current={zoom:targetCamera.zoom,offset:finalOffset};
        cameraStateRef.current={zoom:targetCamera.zoom,offset:finalOffset};
        setZoom(targetCamera.zoom);setOffset(finalOffset);
        followTargetRef.current=null;followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;return;
      }
      followMapCenterRef.current=next.center;
      followCameraRef.current={zoom:next.zoom,offset:nextOffset};
      cameraStateRef.current={zoom:next.zoom,offset:nextOffset};
      setZoom(next.zoom);setOffset(nextOffset);
      followAnimationRef.current=requestAnimationFrame(animate);
    };
    followAnimationRef.current=requestAnimationFrame(animate);
  },[followPaused,getNormalizedViewport,getFocusOffset]);
  const applySharedFocusRef=useRef(applySharedFocus);applySharedFocusRef.current=applySharedFocus;
  const handlePlayerStateChange=useCallback((state:{actor_id:string;tool:string;zoom:number;region:NormalizedFocusRegion|null;camera:SharedCameraState|null;activity:string;sent_at:string})=>{
    setPlayerLiveStates(current=>({...current,[state.actor_id]:state}));
    if(state.actor_id!==followedPlayerIdRef.current)return;
    const region=state.region??(state.camera?{x:state.camera.center.x-.5/state.zoom,y:state.camera.center.y-.5/state.zoom,width:1/state.zoom,height:1/state.zoom}:null);
    if(region)applySharedFocus(region,"gesture",true,state.camera?.zoom??state.zoom);
  },[applySharedFocus]);
  useEffect(()=>{
    if(!liveMeetingActive||followedPlayerId||!playerStatePublisherRef.current)return;
    // Camera follow is a live stream, not a React-effect side effect. Sample the
    // latest committed camera at 30 Hz so fast wheel/pinch zooms cannot be lost
    // by the old leading-edge throttle (which dropped the final update).
    let frame=0;
    let disposed=false;
    let lastSentAt=0;
    let lastSent:{zoom:number;region:NormalizedFocusRegion|null;tool:string}|null=null;
    const publishLatest=(now:number)=>{
      if(disposed)return;
      const camera=cameraStateRef.current;
      const region=getNormalizedViewport();
      const previous=lastSent;
      const changed=!previous
        ||previous.tool!==tool
        ||Math.abs(previous.zoom-camera.zoom)>.001
        ||(!previous.region)!==(!region)
        ||Boolean(previous.region&&region&&(
          Math.abs(previous.region.x-region.x)>.00035
          ||Math.abs(previous.region.y-region.y)>.00035
          ||Math.abs(previous.region.width-region.width)>.00035
          ||Math.abs(previous.region.height-region.height)>.00035
        ));
      if(changed&&now-lastSentAt>=33){
        const activity=tool==="pan"?"Moving map view":tool==="select"?"Selecting board objects":"Using "+tool+" tool";
        playerStatePublisherRef.current?.({tool,zoom:camera.zoom,region,camera:region?{center:{x:region.x+region.width/2,y:region.y+region.height/2},zoom:camera.zoom}:null,activity});
        lastSent={zoom:camera.zoom,region:region?{...region}:null,tool};
        lastSentAt=now;
        lastPlayerStateSentAtRef.current=now;
      }
      frame=window.requestAnimationFrame(publishLatest);
    };
    frame=window.requestAnimationFrame(publishLatest);
    return()=>{disposed=true;window.cancelAnimationFrame(frame);};
  },[tool,liveMeetingActive,followedPlayerId,playerStatePublisherReady,getNormalizedViewport]);
  const pauseSharedFollow=useCallback(()=>{
    // Update the ref synchronously so a Realtime preview or ResizeObserver callback
    // in the same frame cannot restart following before React commits the state.
    followPausedRef.current=true;
    if(followedPlayerId){
      setFollowedPlayerId(null);setOverviewPlayerId(null);
      const saved=personalCameraBeforeFollowRef.current;
      if(saved){cameraStateRef.current={zoom:saved.zoom,offset:{...saved.offset}};setZoom(saved.zoom);setOffset({...saved.offset});}
      personalCameraBeforeFollowRef.current=null;
    }
    const visible=getNormalizedViewport();
    if(visible)followMapCenterRef.current={x:visible.x+visible.width/2,y:visible.y+visible.height/2};
    setFollowPaused(true);followTargetRef.current=null;
    if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
    followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;
    followCameraRef.current={...cameraStateRef.current,offset:{...cameraStateRef.current.offset}};
  },[getNormalizedViewport,followedPlayerId]);
  useEffect(()=>{
    if(!liveMeetingActive){
      setFollowPanelOpen(false);followedPlayerIdRef.current=null;setFollowedPlayerId(null);setFollowPaused(true);followPausedRef.current=true;setOverviewPlayerId(null);setJoinedMeetingMembers([]);setPlayerLiveStates({});personalCameraBeforeFollowRef.current=null;
      return;
    }
    if(!followedPlayerId||joinedMeetingMembers.some(member=>member.user_id===followedPlayerId))return;
    followedPlayerIdRef.current=null;setFollowedPlayerId(null);setFollowPaused(true);followPausedRef.current=true;setOverviewPlayerId(null);followTargetRef.current=null;
    if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
    followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;
    const saved=personalCameraBeforeFollowRef.current;if(saved){cameraStateRef.current={zoom:saved.zoom,offset:{...saved.offset}};setZoom(saved.zoom);setOffset({...saved.offset});}
    personalCameraBeforeFollowRef.current=null;
  },[liveMeetingActive,followedPlayerId,joinedMeetingMembers]);
  useEffect(()=>{
    followPausedRef.current=true;setFollowPaused(true);setSharedFocus(null);followTargetRef.current=null;
    if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
    followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;
    followCameraRef.current={zoom,offset};
    const visible=getNormalizedViewport();
    followMapCenterRef.current=visible?{x:visible.x+visible.width/2,y:visible.y+visible.height/2}:{x:.5,y:.5};
    return()=>{
      if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
      followAnimationRef.current=undefined;followTargetRef.current=null;followFrameTimeRef.current=undefined;
    };
  },[map?.id,liveMeetingActive,liveSessionId,getNormalizedViewport]);
  useEffect(()=>{
    const viewport=viewportRef.current,stage=stageRef.current;
    if(!viewport||typeof ResizeObserver==="undefined")return;
    let previousViewportRect=viewport.getBoundingClientRect();
    let previousStageRect=stage?.getBoundingClientRect()??null;
    const refreshGeometry=()=>{
      const viewportRect=viewport.getBoundingClientRect(),stageRect=stage?.getBoundingClientRect()??null;
      const geometryChanged=viewportRect.left!==previousViewportRect.left||viewportRect.top!==previousViewportRect.top
        ||viewportRect.width!==previousViewportRect.width||viewportRect.height!==previousViewportRect.height
        ||stageRect?.left!==previousStageRect?.left||stageRect?.top!==previousStageRect?.top
        ||stageRect?.width!==previousStageRect?.width||stageRect?.height!==previousStageRect?.height;
      previousViewportRect=viewportRect;previousStageRect=stageRect;
      if(geometryChanged){
        cancelPointerGestures();
        const width=viewport.clientWidth,height=viewport.clientHeight,stageWidth=stage?.clientWidth??0,stageHeight=stage?.clientHeight??0;
        if(stage&&width>0&&height>0&&stageWidth>0&&stageHeight>0){
          const current=cameraStateRef.current,nextZoom=current.zoom;
          const nextOffset=clampOffset(current.offset.x,current.offset.y,nextZoom);
          cameraStateRef.current={zoom:nextZoom,offset:nextOffset};setOffset(nextOffset);
        }
      }
      const region=sharedFocusRef.current;
      if(region&&!followPausedRef.current)applySharedFocusRef.current(region,"settled-camera");
    };
    const observer=new ResizeObserver(refreshGeometry);
    observer.observe(viewport);if(stage)observer.observe(stage);
    window.addEventListener("resize",refreshGeometry);
    return()=>{observer.disconnect();window.removeEventListener("resize",refreshGeometry);};
  },[map?.id,cancelPointerGestures]);


  const selected = annotations.find((item) => item.id === selectedId) ?? null;
  const selectedTransformItems=annotations.filter(item=>(selectedIds.includes(item.id)||item.id===selectedId)&&!item.locked&&item.visible!==false);
  // Every durable selected object family supports the same transform affordances.
  // Locked/hidden metadata and unsupported internal records never receive handles.
  const selectedTransformHandles=tool==="select"&&canEditCanvas&&selectedTransformItems.length>0&&
    selectedTransformItems.length===selectedIds.length&&selectedTransformItems.every(canTransformAnnotation)
    ?(()=>{
      if(selectedTransformItems.length===1)return{...annotationTransformHandlePoints(selectedTransformItems[0],stageRef.current),canResize:true};
      const bounds=selectedTransformItems.map(item=>annotationStageBounds(item,stageRef.current));
      const left=Math.min(...bounds.map(item=>item.left)),right=Math.max(...bounds.map(item=>item.right));
      const top=Math.min(...bounds.map(item=>item.top)),bottom=Math.max(...bounds.map(item=>item.bottom));
      const pivot={x:(left+right)/2,y:(top+bottom)/2};
      const resizePoint={x:right,y:bottom};
      const rotatePoint={x:pivot.x,y:clamp(top-.055,0,1)};
      return{pivot,resizePoint,rotatePoint,canResize:true};
    })():null;
  const beginTransformGesture=(mode:"resize"|"rotate",event:React.PointerEvent<SVGCircleElement>)=>{
    if((event.pointerType==="mouse"&&(event.button!==0||spacePanRef.current))||tool!=="select"||!canEditCanvas||!selectedTransformHandles)return;
    const bounds=stageRef.current?.getBoundingClientRect();if(!bounds||bounds.width<=0||bounds.height<=0)return;
    const point={x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)};
    const pivot=selectedTransformHandles.pivot;
    const startItems=selectedTransformItems.map(item=>({...item,points:item.points?.map(vertex=>({...vertex}))}));
    const startDistance=Math.max(.001,Math.hypot(point.x-pivot.x,point.y-pivot.y));
    transformDragRef.current={pointerId:event.pointerId,mode,before:annotationsRef.current,startItems,pivot,startDistance,startAngle:Math.atan2(point.y-pivot.y,point.x-pivot.x),moved:false};
    setBoardGestureActive(true);
    event.stopPropagation();event.preventDefault();
    // Capture on the board stage itself so the shared stage pointer-move/up
    // handlers own the full transform gesture even when the handle is an SVG child.
    try{stageRef.current?.setPointerCapture(event.pointerId);}catch{}
  };
  const livePointerHueByActor=useMemo(()=>getStratMeetParticipantHueMap(ephemeralEvents),[ephemeralEvents]);
  const contextMenuObject=contextMenu?.targetId?annotations.find(item=>item.id===contextMenu.targetId)??null:null;
  const annotationsRef = useRef<Annotation[]>(annotations);
  useEffect(()=>{annotationsRef.current=annotations;},[annotations]);
  const liveAssetPaths=annotations.map(item=>item.asset_path).filter((path):path is string=>typeof path==="string"&&path.length>0);
  const liveAssetPathKey=[...new Set(liveAssetPaths)].sort().join("|");
  useEffect(()=>{
    if(!supabase)return;
    const client=supabase;
    let active=true;
    const paths=liveAssetPathKey?liveAssetPathKey.split("|"):[];
    void Promise.all(paths.filter(path=>!imageAssetUrls[path]).map(async path=>{
      const {data,error}=await client.storage.from("strat-meet-assets").createSignedUrl(path,86400);
      if(!error&&data?.signedUrl&&active)setImageAssetUrls(current=>({...current,[path]:data.signedUrl}));
    }));
    return()=>{active=false;};
  },[liveAssetPathKey]);

  useEffect(()=>{
    const ids=new Set(annotations.map(item=>item.id));
    setSelectedIds(current=>{const next=current.filter(id=>ids.has(id));return next.length===current.length?current:next;});
    setSelectedId(current=>current&&ids.has(current)?current:null);
  },[annotations]);
  const undoStackRef = useRef<AnnotationHistoryEntry[]>([]);
  const redoStackRef = useRef<AnnotationHistoryEntry[]>([]);
  const commitAnnotations = (updater: (current: Annotation[]) => Annotation[]) => {
    const current=annotationsRef.current;
    const next=updater(current);
    if(JSON.stringify(current)===JSON.stringify(next))return;
    undoStackRef.current=[...undoStackRef.current.slice(-39),{before:current,after:next}];
    redoStackRef.current=[];
    annotationsRef.current=next;
    setAnnotations(next);
  };
  const undoAnnotations = () => {
    if(liveMeetingActive&&historyActionsRef.current?.undo){historyActionsRef.current.undo();return;}
    if(!canEditCanvas){setStatus("Undo is unavailable while this board is read-only.");return;}
    const entry=undoStackRef.current.pop();
    if(!entry)return;
    const result=reconcileHistorySnapshot(annotationsRef.current,entry.after,entry.before);
    if(!result.appliedIds.length){setStatus("Undo blocked: the affected objects have newer edits or are locked.");return;}
    redoStackRef.current.push(entry);
    annotationsRef.current=result.objects as Annotation[];
    setAnnotations(result.objects as Annotation[]);
    setSelectedIds((current)=>current.filter(id=>result.objects.some(item=>item.id===id)));
    setSelectedId((current)=>result.objects.some(item=>item.id===current)?current:null);
    setStatus(result.conflicts.length?"Undo applied to unchanged objects only. Newer conflicting edits were preserved.":"Undo applied as a collaborative compensating edit.");
  };
  const redoAnnotations = () => {
    if(liveMeetingActive&&historyActionsRef.current?.redo){historyActionsRef.current.redo();return;}
    if(!canEditCanvas){setStatus("Redo is unavailable while this board is read-only.");return;}
    const entry=redoStackRef.current.pop();
    if(!entry)return;
    const result=reconcileHistorySnapshot(annotationsRef.current,entry.before,entry.after);
    if(!result.appliedIds.length){setStatus("Redo blocked: the affected objects have newer edits or are locked.");return;}
    undoStackRef.current=[...undoStackRef.current.slice(-39),entry];
    annotationsRef.current=result.objects as Annotation[];
    setAnnotations(result.objects as Annotation[]);
    setStatus(result.conflicts.length?"Redo applied to unchanged objects only. Newer conflicting edits were preserved.":"Redo applied as a collaborative compensating edit.");
  };

  const selectedPlayer = members.find((member) => member.user_id === selectedPlayerId) ?? null;
  const startSharedImageUpload = async (source:string,label:string,x:number,y:number) => {
    const uploader=assetUploaderRef.current;
    if(!uploader){setStatus("Reconnect to the meeting before adding a shared image.");return;}
    if(imageUploadControllerRef.current){setStatus("An image upload is already running.");return;}
    const controller=new AbortController();
    imageUploadControllerRef.current=controller;
    imageUploadRetryRef.current={source,label,x,y};
    setImageUploadBusy(true);setImageUploadRetry(false);
    try{
      const response=await fetch(source,{signal:controller.signal});
      if(!response.ok)throw new Error("The prepared image could not be read. Choose it again and retry.");
      const blob=await response.blob();
      if(controller.signal.aborted)throw new DOMException("Image upload cancelled.","AbortError");
      const file=new File([blob],label+".webp",{type:"image/webp"});
      const uploaded=await uploader(file,controller.signal);
      if(controller.signal.aborted){await uploaded.cleanup?.();throw new DOMException("Image upload cancelled.","AbortError");}
      setImageAssetUrls(current=>({...current,[uploaded.asset_path]:uploaded.signed_url}));
      const item:Annotation={id:makeId(),kind:"image",x,y,label,imageAlt:label,asset_path:uploaded.asset_path,size:1,imageWidth:1,imageHeight:1,aspectRatioLocked:true,cropX:.5,cropY:.5,rotation:0,layer:"Images"};
      commitAnnotations(items=>[...items,item]);setSelectedId(item.id);setSelectedIds([item.id]);setImageDraft(null);setImageUploadRetry(false);imageUploadRetryRef.current=null;
      setStatus("Private team image uploaded and added to the shared board.");
      
    }catch(error){
      if(controller.signal.aborted||(error instanceof DOMException&&error.name==="AbortError")){
        setImageUploadRetry(false);setStatus("Image upload cancelled. The board was not changed.");
      }else{
        setImageUploadRetry(true);setStatus((error instanceof Error?error.message:"The team image could not be uploaded.")+" The image is still ready; retry is available.");
      }
    }finally{
      if(imageUploadControllerRef.current===controller){imageUploadControllerRef.current=null;setImageUploadBusy(false);}
    }
  };
  const cancelImageUpload = () => {
    imageUploadControllerRef.current?.abort();
    imageUploadControllerRef.current=null;
    imageUploadRetryRef.current=null;
    setImageUploadBusy(false);setImageUploadRetry(false);setImageDraft(null);
    setStatus("Image upload cancelled.");
  };
  const retryImageUpload = () => {
    const pending=imageUploadRetryRef.current;
    if(pending)void startSharedImageUpload(pending.source,pending.label,pending.x,pending.y);
  };
  const handleImageUpload = async (file?: File) => {
    if (!file) return;
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
      setStatus("Choose a PNG, JPG or WebP image under 4 MB.");
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image processing is unavailable.");
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      let compressed = canvas.toDataURL("image/webp",.84);
      if (compressed.length > 480_000) compressed = canvas.toDataURL("image/webp",.68);
      if (compressed.length > 480_000) throw new Error("This image is too detailed. Choose a smaller image.");
      setImageDraft(compressed);
      setImageDraftName(file.name.replace(/\.[^.]+$/,"").slice(0,48) || "Team image");
      setTool("image");
      setStatus("Image ready · tap the map to place it.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Image could not be processed.");
    }
  };
  const calculateMaxZoom = useCallback(() => {
    if (!map) return 1;
    // Respect the real source pixel density: a 1024px map must not be advertised
    // as equally detailed at 4× as the 4096px Solara source.
    return getStratMeetMapMaxZoom(map, stageRef.current?.clientWidth ?? 760);
  }, [map]);
  const clampOffset = useCallback((x: number, y: number, nextZoom: number) => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return { x, y };
    // Keep the map fully inside the viewport while allowing a zoom-anchored
    // offset when a responsive square map is still smaller than a wide viewport.
    // At fit zoom it remains centered; above fit, the available whitespace is
    // the legal travel range, so cursor-anchored zoom does not snap back to center.
    const scaledWidth=stage.clientWidth*nextZoom,scaledHeight=stage.clientHeight*nextZoom;
    const maxX=scaledWidth<viewport.clientWidth&&nextZoom>1.001
      ?(viewport.clientWidth-scaledWidth)/2:Math.max(0,(scaledWidth-viewport.clientWidth)/2);
    const maxY=scaledHeight<viewport.clientHeight&&nextZoom>1.001
      ?(viewport.clientHeight-scaledHeight)/2:Math.max(0,(scaledHeight-viewport.clientHeight)/2);
    const centerDelta=getStratMeetMapCenterDelta(viewport,stage);
    // Offset is relative to the stage's actual layout center, which can differ
    // from the viewport center when responsive sizing constrains its square height.
    return {
      x:clamp(x,-maxX-centerDelta.x,maxX-centerDelta.x),
      y:clamp(y,-maxY-centerDelta.y,maxY-centerDelta.y),
    };
  }, []);

  const getCenteredMapOffset=useCallback((nextZoom:number)=>{
    const viewport=viewportRef.current,stage=stageRef.current;
    if(!viewport||!stage)return {x:0,y:0};
    const delta=getStratMeetMapCenterDelta(viewport,stage);
    return clampOffset(-delta.x,-delta.y,nextZoom);
  },[clampOffset]);

  const handleStratMeetCameraChange = useCallback((nextCamera: { zoom: number; x: number; y: number }) => {
    if(followedPlayerIdRef.current)return;
    const nextZoom=clamp(nextCamera.zoom,1,maxZoomRef.current);
    const nextOffset=clampOffset(nextCamera.x,nextCamera.y,nextZoom);
    cameraStateRef.current={zoom:nextZoom,offset:nextOffset};
    setZoom(nextZoom);setOffset(nextOffset);
  },[clampOffset]);

  const zoomAt = useCallback((nextZoom: number, clientX?: number, clientY?: number, deferPaint=false) => {
    if(followedPlayerIdRef.current)return;
    pauseSharedFollow();
    const viewport=viewportRef.current;
    if(!viewport)return;
    const stage=stageRef.current;
    if(!stage)return;
    const {x:layoutCenterX,y:layoutCenterY}=getStratMeetMapLayoutCenter(viewport,stage);
    const focusX=clientX??layoutCenterX;
    const focusY=clientY??layoutCenterY;
    const current=cameraStateRef.current;
    // The stage is centered by the viewport grid. Use that untransformed layout
    // center so rapid wheel events never mix a fresh camera ref with a stale DOM rect.
    const mapX=(focusX-layoutCenterX-current.offset.x)/current.zoom;
    const mapY=(focusY-layoutCenterY-current.offset.y)/current.zoom;
    const boundedZoom=clamp(nextZoom,1,maxZoomRef.current);
    const nextOffset=clampOffset(focusX-layoutCenterX-mapX*boundedZoom,focusY-layoutCenterY-mapY*boundedZoom,boundedZoom);
    cameraStateRef.current={zoom:boundedZoom,offset:nextOffset};
    if(deferPaint)scheduleCameraPaint();
    else{setZoom(boundedZoom);setOffset(nextOffset);}
  },[clampOffset,pauseSharedFollow,scheduleCameraPaint]);

  // React delegates wheel events through a passive root listener in supported
  // browsers. A native non-passive listener is required to reliably suppress
  // browser page zoom for Ctrl/Meta+trackpad pinch while keeping normal scrolling.
  const handleBoardWheel=useCallback((event:WheelEvent)=>{
    if(followedPlayerIdRef.current){if(event.cancelable)event.preventDefault();return;}
    const viewport=viewportRef.current;
    if(!viewport)return;
    const normalized=normalizeStratMeetWheelDelta(
      event.deltaX,event.deltaY,event.deltaMode,
      viewport.clientWidth||1,viewport.clientHeight||1,
    );
    if(event.ctrlKey||event.metaKey){
      if(event.cancelable)event.preventDefault();
      const current=cameraStateRef.current;
      const factor=getStratMeetWheelZoomFactor(normalized.y);
      zoomAt(clamp(current.zoom*factor,1,maxZoomRef.current),event.clientX,event.clientY,true);
      return;
    }
    const current=cameraStateRef.current;
    const isMouseWheel=event.deltaMode!==WheelEvent.DOM_DELTA_PIXEL||(Math.abs(normalized.y)>=40&&Math.abs(normalized.x)<2);
    if(isMouseWheel){
      const factor=getStratMeetWheelZoomFactor(normalized.y);
      const nextZoom=clamp(current.zoom*factor,1,maxZoomRef.current);
      if(Math.abs(nextZoom-current.zoom)<.001)return;
      if(event.cancelable)event.preventDefault();
      zoomAt(nextZoom,event.clientX,event.clientY,true);
      return;
    }
    if(current.zoom<=1.001)return;
    let deltaX=normalized.x,deltaY=normalized.y;
    if(event.shiftKey&&Math.abs(deltaX)<.5){deltaX=deltaY;deltaY=0;}
    const next=clampOffset(current.offset.x-deltaX,current.offset.y-deltaY,current.zoom);
    if(Math.abs(next.x-current.offset.x)<.1&&Math.abs(next.y-current.offset.y)<.1)return;
    if(event.cancelable)event.preventDefault();
    pauseSharedFollow();
    cameraStateRef.current={zoom:current.zoom,offset:next};
    scheduleCameraPaint();
  },[clampOffset,pauseSharedFollow,scheduleCameraPaint,zoomAt]);

  useEffect(()=>{
    const viewport=viewportRef.current;
    if(!viewport)return;
    viewport.addEventListener("wheel",handleBoardWheel,{passive:false});
    return()=>viewport.removeEventListener("wheel",handleBoardWheel);
  },[handleBoardWheel,map?.id,screen]);

  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => (a.player_number ?? 99) - (b.player_number ?? 99)),
    [members],
  );

  useEffect(() => {
    if (!map || screen !== "workstation") return;
    const stage = stageRef.current;
    if (!stage) return;
    const updateZoomLimit = () => {
      const nextLimit = calculateMaxZoom();
      setMaxZoom(nextLimit);
      const current=cameraStateRef.current;
      const nextZoom=Math.min(current.zoom,nextLimit);
      const nextOffset=current.zoom<=1.001?getCenteredMapOffset(nextZoom):clampOffset(current.offset.x,current.offset.y,nextZoom);
      cameraStateRef.current={zoom:nextZoom,offset:nextOffset};
      setZoom(nextZoom);setOffset(nextOffset);
    };
    updateZoomLimit();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateZoomLimit) : null;
    observer?.observe(stage);
    if(viewportRef.current)observer?.observe(viewportRef.current);
    return () => observer?.disconnect();
  }, [calculateMaxZoom, map?.id, screen,clampOffset,getCenteredMapOffset]);

  useEffect(() => {
    setMapImageReady(false);
    if (!map || !teamId) return;
    let cancelled = false;
    const key = draftKey(teamId, userId, map.id);
    const readLocal = () => {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        const value: unknown = JSON.parse(raw);
        if (Array.isArray(value)) return { annotations: value as Annotation[], updatedAt: 0 };
        if (value && typeof value === "object" && Array.isArray((value as { annotations?: unknown }).annotations)) {
          return { annotations: (value as { annotations: Annotation[] }).annotations, updatedAt: Number((value as { updatedAt?: number }).updatedAt) || 0 };
        }
      } catch { /* Keep the remote copy available if a local cache is corrupt. */ }
      return null;
    };
    const valid = (items: unknown): Annotation[] => Array.isArray(items) ? items.filter((item): item is Annotation =>
      item && typeof item === "object" &&
      typeof (item as Annotation).id === "string" &&
      typeof (item as Annotation).x === "number" &&
      typeof (item as Annotation).y === "number" &&
      typeof (item as Annotation).label === "string" &&
      ["pin", "player", "text", "route", "draw", "shape", "zone", "marker", "image"].includes((item as Annotation).kind),
    ).slice(0, 250) : [];
    const local = readLocal();
    setHydratedMapKey("");
    setSelectedId(null);
    // A meeting lifecycle transition must not reset the user's map camera.
    // This effect also runs when liveMeetingActive changes; only a real map switch
    // should return the viewport to Fit. Otherwise hydration/follow-focus can fight
    // the user's zoomed tactical area and repeatedly snap the map back out.
    if(cameraResetMapIdRef.current!==map.id){
      cameraResetMapIdRef.current=map.id;
      const fitOffset=getCenteredMapOffset(1);
      cameraStateRef.current={zoom:1,offset:fitOffset};
      setZoom(1);
      setOffset(fitOffset);
    }
    setStatus("Loading saved map…");
    if (endedBoard && endedBoard.session.map_id===map.id) {
      setAnnotations(valid(endedBoard.snapshot));
      setHydratedMapKey(key);
      setSelectedId(null);setSelectedIds([]);
      setStatus("Ended meeting plan · read-only · export available for 24 hours after the meeting.");
      return () => { cancelled = true; };
    }
    if (liveMeetingActive) {
      // The shared board owns annotations during a meeting; do not leave the personal draft
      // hydration gate closed for viewers joining an already-running session.
      // StratMeetLiveControls owns the shared-board hydration and will publish its
      // authoritative projection. Clearing here can race a fast initial load and
      // overwrite the freshly hydrated board with an empty personal-draft state.
      setHydratedMapKey(key);
      setStatus("Loading live board…");
      return () => { cancelled = true; };
    }
    void (async () => {
      let remote: { snapshot: unknown; client_updated_at: string; deleted_at: string | null } | null = null;
      const cloud = supabase as unknown as CloudDraftClient | null;
      if (cloud) {
        const { data, error } = await cloud.from("strat_meet_drafts")
          .select("snapshot,client_updated_at,deleted_at")
          .eq("team_id", teamId).eq("user_id", userId).eq("map_id", map.id).maybeSingle();
        if (error) {
          if (cancelled || liveMeetingActiveRef.current) return;
          setAnnotations(valid(local?.annotations ?? []));
          setHydratedMapKey(key);
          setStatus(local ? "Offline · local draft restored; cloud sync will retry." : "Cloud draft unavailable. You can still work offline.");
          return;
        }
        remote = data;
      }
      if (cancelled || liveMeetingActiveRef.current) return;
      const remoteTime = remote ? new Date(remote.client_updated_at).getTime() : -1;
      if (local && local.updatedAt > remoteTime && !remote?.deleted_at) {
        setAnnotations(valid(local.annotations));
        setStatus("Pending sync · restoring this device's newer draft.");
      } else {
        setAnnotations(remote && !remote.deleted_at ? valid(remote.snapshot) : []);
        if (remote) {
          try { window.localStorage.removeItem(key); } catch { /* no-op */ }
          setStatus("Cloud draft restored.");
        } else {
          setAnnotations(valid(local?.annotations ?? []));
          setStatus(local ? "Local draft restored · waiting for cloud sync." : "New map draft.");
        }
      }
      setHydratedMapKey(key);
    })();
    return () => { cancelled = true; };
  }, [map?.id, teamId, userId, liveMeetingActive, endedBoard,getCenteredMapOffset]);

  useEffect(() => {
    if (isArchivedPreview) return;
    if (liveMeetingActive) { liveMeetingTouchedRef.current = true; return; }
    if (liveMeetingTouchedRef.current) { liveMeetingTouchedRef.current = false; return; }
    if (!map || !teamId || hydratedMapKey !== draftKey(teamId, userId, map.id)) return;
    const key = draftKey(teamId, userId, map.id);
    const serialized = JSON.stringify(annotations);
    const localEnvelope = JSON.stringify({ annotations, updatedAt: Date.now() });
    try {
      window.localStorage.setItem(key, localEnvelope);
    } catch {
      setStatus("Device storage is full. Keep this map open until cloud save confirms.");
    }
    const cloud = supabase as unknown as CloudDraftClient | null;
    if (!cloud) {
      setStatus("Saved on this device · cloud unavailable.");
      return;
    }
    setStatus("Saved on device · cloud sync pending.");
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (annotations.length > 250 || serialized.length > 500000) {
            setStatus("Draft is too large to sync. Remove some markers or shorten notes.");
            return;
          }
          const { error } = await cloud.from("strat_meet_drafts").upsert({
            team_id: teamId,
            user_id: userId,
            map_id: map.id,
            snapshot: annotations,
            revision: Date.now(),
            client_updated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: annotations.length === 0 ? new Date().toISOString() : null,
          }, { onConflict: "team_id,user_id,map_id" });
          if (error) throw error;
          if (window.localStorage.getItem(key) === localEnvelope) window.localStorage.removeItem(key);
          setStatus("Cloud saved · device draft cleaned up.");
        } catch {
          setStatus("Cloud sync pending · local backup kept; retrying when you edit or reopen.");
        }
      })();
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [annotations, hydratedMapKey, map?.id, teamId, userId, syncRetryToken, liveMeetingActive, isArchivedPreview]);

  useEffect(() => {
    const retry = () => setSyncRetryToken((value) => value + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  useEffect(() => {
    if (!map || hydratedMapKey !== draftKey(teamId, userId, map.id)) return;
    const persistBeforeExit = () => {
      try { window.localStorage.setItem(draftKey(teamId, userId, map.id), JSON.stringify({ annotations, updatedAt: Date.now() })); }
      catch { /* Local backup is best effort; normal save status reports failures. */ }
    };
    const onVisibilityChange = () => { if (document.visibilityState === "hidden") persistBeforeExit(); };
    window.addEventListener("pagehide", persistBeforeExit);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", persistBeforeExit);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [annotations, hydratedMapKey, map?.id, teamId, userId]);

  const startMapMeeting = useCallback(async (target: StratMeetMap) => {
    const existing = await supabase!.from("strat_meet_sessions_v2").select("id,map_id").eq("team_id", teamId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing.error) { setStatus("Meeting status is temporarily unavailable."); return; }
    const existingSession = existing.data;
    const activeMap = existingSession ? STRAT_MEET_MAPS.find(item => item.id === existingSession.map_id) : null;
    if (existing.data && !activeMap) {
      setStatus("The active meeting uses a map that is no longer available. Ask the team to end that session before starting another.");
      return;
    }
    const enterWorkspace = (destination: StratMeetMap) => {
      setMap(destination);
      setMapImageReady(false);
      setTool("select");
      setSelectedId(null);setSelectedIds([]);
      setAutoJoinLiveMeeting(true);
      setScreen("workstation");
    };
    try {
      if (!existing.data) {
        const started = await startStratMeetV2(supabase!, teamId, target.id) as { map_id?: string };
        const startedMap = STRAT_MEET_MAPS.find(item => item.id === started.map_id);
        if (startedMap) {
          enterWorkspace(startedMap);
          return;
        }
      }
      enterWorkspace(activeMap ?? target);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("duplicate") || message.includes("unique")) {
        const latest = await supabase!.from("strat_meet_sessions_v2").select("id,map_id").eq("team_id", teamId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
        const latestSession = latest.data;
        const latestMap = latestSession ? STRAT_MEET_MAPS.find(item => item.id === latestSession.map_id) : null;
        if (latestMap) enterWorkspace(latestMap);
        else setStatus("A team meeting is already active. Refresh and join the active board.");
      } else {
        setStatus("Could not start the meeting.");
      }
    }
  }, [teamId]);

  const openMap = useCallback((nextMap: StratMeetMap) => {
    if(endedBoard&&endedBoard.session.map_id!==nextMap.id){
      setEndedBoardDismissedId(endedBoard.session.id);
      setEndedBoard(null);
      liveMeetingTouchedRef.current=false;
      setHydratedMapKey("");
    }
    setMapImageReady(false);
    setMap(nextMap);
    setScreen("overview");
    setTool("select");
    setSelectedId(null);setSelectedIds([]);
    undoStackRef.current=[];redoStackRef.current=[];
  }, [endedBoard?.session.id,endedBoard?.session.map_id]);

  const handleEndedBoardAvailable=useCallback((session:StratMeetSession,snapshot:unknown[])=>{
    const safeSnapshot=Array.isArray(snapshot)?snapshot.filter((item):item is Annotation=>!!item&&typeof item==="object"
      &&typeof (item as Annotation).id==="string"&&typeof (item as Annotation).x==="number"
      &&typeof (item as Annotation).y==="number"&&typeof (item as Annotation).label==="string"
      &&["pin","player","text","route","draw","shape","zone","marker","image"].includes((item as Annotation).kind)).slice(0,250):[];
    if(!safeSnapshot.length)return;
    const target=STRAT_MEET_MAPS.find(item=>item.id===session.map_id);
    if(target&&map?.id!==target.id)openMap(target);
    liveMeetingTouchedRef.current=false;
    setEndedBoard({session,snapshot:safeSnapshot});
    setEndedBoardDismissedId(null);
    setSelectedId(null);setSelectedIds([]);
    const fitOffset=getCenteredMapOffset(1);
    cameraStateRef.current={zoom:1,offset:fitOffset};
    setZoom(1);setOffset(fitOffset);
    setStatus("Ended meeting plan · read-only · export available for 24 hours after the meeting.");
  },[map?.id,openMap,getCenteredMapOffset]);

  const addAnnotation = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!canEditCanvas || !map || tool === "select" || tool === "pan") return;
    if (annotations.length >= 250) { setStatus("Map limit reached · remove a marker before adding another."); return; }
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || bounds.height === 0) return;
    const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    let next: Annotation;
    if (tool === "route" || tool === "arrow") {
      if(routeDraft.length>=100){setStatus("Route limit reached · use at most 100 waypoints.");return;}
      const updated=[...routeDraft,{x,y}];
      setRouteDraft(updated);
      publishRouteDraftPreview(updated);
      setStatus(updated.length<2?(tool==="arrow"?"Arrow start set · add its next waypoint.":"Route start set · add another waypoint."):String(updated.length)+" connected route points · finish when the path is complete.");
      return;
    } else if ((tool === "shape" && shapeType === "polygon") || (tool === "zone" && zoneBoundary === "polygon")) {
      if(shapeDraft.length>=100){setStatus("Polygon limit reached · use at most 100 vertices.");return;}const last=shapeDraft.at(-1),first=shapeDraft[0];if(last&&Math.hypot(last.x-x,last.y-y)<.003){setStatus("Move farther from the previous vertex.");return;}if(shapeDraft.length>=3&&first&&Math.hypot(first.x-x,first.y-y)<.003){setStatus("Polygon closes automatically · use Finish instead of repeating the first point.");return;}const updated=[...shapeDraft,{x,y}];setShapeDraft(updated);publishShapeDraftPreview(updated,"polygon");setStatus(String(updated.length)+" polygon vertices · add at least 3, then finish.");
      return;
    } else if (tool === "shape" || tool === "zone") {
      const shape=tool==="zone"?zoneBoundary:shapeType;
      if(shapeDraft.length===0){setShapeDraft([{x,y}]);publishShapeDraftPreview([{x,y}],shape);setStatus("Start point set · tap the opposite corner to size this object.");return;}
      const first=shapeDraft[0];
      const dx=x-first.x,dy=y-first.y,side=Math.min(Math.abs(dx),Math.abs(dy),dx>=0?1-first.x:first.x,dy>=0?1-first.y:first.y);
      const end=shape==="circle"?{x:clamp(first.x+Math.sign(dx||1)*side,0,1),y:clamp(first.y+Math.sign(dy||1)*side,0,1)}:{x,y};
      const item:Annotation={id:makeId(),kind:tool,x:first.x,y:first.y,points:[first,end],shape,variant:tool==="zone"?zoneType:undefined,label:tool==="zone"?zoneType.toUpperCase():shape,color:objectColor,fill:fillColor,opacity:.2,width:strokeWidth,layer:tool==="zone"?"Zones":"Shapes"};
      clearShapeDraftPreview();commitAnnotations(items=>[...items,item]);setSelectedId(item.id);setSelectedIds([item.id]);setShapeDraft([]);setTool("select");setStatus(tool==="zone"?"Tactical zone added.":"Shape added.");
      if(liveMeetingActive){}
      return;
    } else if (tool === "draw") {
      if(routeDraft.length===0){setRouteDraft([{x,y}]);setStatus("Line start set · tap its end point.");return;}
      const first=routeDraft[0],item:Annotation={id:makeId(),kind:"draw",x:first.x,y:first.y,points:[first,{x,y}],label:"Line",color:objectColor,width:strokeWidth,layer:"Drawings"};
      commitAnnotations(items=>[...items,item]);setSelectedId(item.id);setSelectedIds([item.id]);setRouteDraft([]);setTool("select");
      if(liveMeetingActive){}
      return;
    } else if (tool === "marker") {
      if(markerType==="character"){
        const character=STRAT_MEET_CHARACTER_PORTRAITS.find(entry=>entry.id===selectedCharacterId); if(!character){setStatus("Choose a character portrait first.");return;} next={id:makeId(),kind:"marker",x,y,label:character.label,variant:"character",assetUrl:character.imageUrl,assetSource:character.sourceUrl,assetSourceLabel:character.sourceLabel,assetCategory:"character",assetVerified:false,assetCropMode:character.cropMode,color:objectColor,layer:"Characters"};
      }else{
        const marker=TACTICAL_MARKERS.find(entry=>entry.id===markerType);
        if(!marker){setStatus("Choose a valid tactical marker.");return;}
        next={id:makeId(),kind:"marker",x,y,label:marker.label,variant:marker.id,assetSource:marker.sourceUrl,assetSourceLabel:marker.sourceLabel,assetCategory:marker.category??"tactical",assetVerified:false,color:objectColor,layer:"Markers"};
      }
    } else if (tool === "eraser") {
      return;
    } else if (tool === "image") {
      if (!imageDraft) { setStatus("Choose an image before placing it."); return; }
      const imageCount = annotations.filter((item)=>item.kind==="image").length;
      if (imageCount >= 8) { setStatus("Image limit reached · remove an image before adding another."); return; }
      if(liveMeetingActive){
        void startSharedImageUpload(imageDraft,imageDraftName||"Team image",x,y);
        return;
      }
      next = { id:makeId(),kind:"image",x,y,label:imageDraftName || "Team image",imageData:imageDraft,imageAlt:imageDraftName || "Team image",size:1,imageWidth:1,imageHeight:1,aspectRatioLocked:true,cropX:.5,cropY:.5,rotation:0,layer:"Images" };
      setImageDraft(null);
    } else if (tool === "player") {
      if (!selectedPlayer) {
        setStatus("Choose a team player before placing their marker.");
        return;
      }
      next = { id: makeId(), kind: "player", x, y, playerId: selectedPlayer.user_id, label: selectedPlayer.display_name, size: 1 };
    } else if (tool === "text") {
      const label = textDraft.trim();
      if (!label) {
        setStatus("Enter a short label before placing it.");
        return;
      }
      next = { id: makeId(), kind: "text", x, y, label: label.slice(0, 180), fontSize: 14, variant: textVariant, color: objectColor, fill: fillColor };
      setTextDraft("");
    } else {
      next = { id: makeId(), kind: "pin", x, y, label: pinType, pinType };
    }
    commitAnnotations((current) => [...current, next]);
    setSelectedId(next.id); setSelectedIds([next.id]);
    if (next.kind === "player") setAnnotationLabelVisibleId(next.id);
    // Object placement never publishes focus or changes any participant's camera.
    
    setStatus("Saved locally · cloud sync queued.");
    setTool("select");
  }, [annotations, annotations.length, canEditCanvas, fillColor, liveMeetingActive, map, markerType, objectColor, pinType, routeDraft, publishRouteDraftPreview, routeArrow, routeDash, routeStyle, selectedPlayer, shapeDraft, shapeType, strokeWidth, textDraft, tool, zoneBoundary, zoneType, publishShapeDraftPreview, clearShapeDraftPreview]);

  const finishRoute = useCallback(() => {
    if(routePattern==="branch"&&routeDraft.length<3){setStatus("Branching needs a start point and at least two exit points.");return;}
    if(routeDraft.length<2){setStatus("Add at least two route points.");return;}
    let routes:Annotation[]=[];
    if(routePattern==="branch"){
      const groupId=makeId(),hub=routeDraft[0];
      routes=routeDraft.slice(1).map((point,index)=>({id:makeId(),kind:"route",x:hub.x,y:hub.y,points:[hub,point],label:"Branch "+(index+1),color:objectColor,width:strokeWidth,variant:routeStyle,dash:routeDash,arrowhead:routeArrow,layer:"Routes",groupId} as Annotation));
    }else if(routePattern==="parallel"){
      const bounds=stageRef.current?.getBoundingClientRect(),width=Math.max(1,bounds?.width??1000),height=Math.max(1,bounds?.height??1000);
      const first=routeDraft[0],last=routeDraft[routeDraft.length-1],dx=(last.x-first.x)*width,dy=(last.y-first.y)*height,length=Math.max(1,Math.hypot(dx,dy));
      const ox=(-dy/length)*16/width,oy=(dx/length)*16/height,groupId=makeId();
      routes=[-1,1].map((sign,index)=>{
        const points=routeDraft.map(point=>({x:clamp(point.x+ox*sign,0,1),y:clamp(point.y+oy*sign,0,1)}));
        return{id:makeId(),kind:"route",x:points[0].x,y:points[0].y,points,label:index===0?"Parallel A":"Parallel B",color:objectColor,width:strokeWidth,variant:routeStyle,dash:routeDash,arrowhead:routeArrow,layer:"Routes",groupId} as Annotation;
      });
    }else{
      const points=routePattern==="retreat"?[...routeDraft].reverse():routeDraft;
      routes=[{id:makeId(),kind:"route",x:points[0].x,y:points[0].y,points,label:tool==="arrow"?"Direction":routePattern==="retreat"?"Retreat":"Rotation",color:objectColor,width:strokeWidth,variant:routeStyle,dash:routeDash,arrowhead:tool==="arrow"?true:routeArrow,layer:"Routes"}];
    }
    const draftRouteId=routeDraftIdRef.current;
    if(routePattern==="single"||routePattern==="retreat") routes=routes.map(route=>({...route,id:draftRouteId??route.id}));
    clearRouteDraftPreview(routePattern!=="single"&&routePattern!=="retreat");
    commitAnnotations(items=>[...items,...routes]);
    setSelectedId(routes.at(-1)?.id??null);setSelectedIds(routes.map(route=>route.id));
    setRouteDraft([]);setTool("select");setStatus(tool==="arrow"?"Arrow path added.":routePattern==="branch"?"Branching routes added.":routePattern==="parallel"?"Parallel lanes added.":routePattern==="retreat"?"Return / retreat route added.":"Route added.");
    
  },[routeDraft,routePattern,objectColor,strokeWidth,routeStyle,routeDash,routeArrow,liveMeetingActive,tool,clearRouteDraftPreview]);

  const finishPolygon = useCallback(() => {
    const validation=validatePolygonGeometry(shapeDraft);
    if(!validation.valid){const messages:Record<string,string>={"too-few-vertices":"A polygon needs at least three vertices.","too-many-vertices":"A polygon can contain at most 100 vertices.","non-finite":"Polygon coordinates are invalid.","out-of-bounds":"Every polygon vertex must stay inside the map.","duplicate-vertices":"Polygon vertices must be distinct and separated.","zero-area":"Polygon needs a visible, non-zero area.","self-intersection":"Polygon edges cannot cross or overlap."};setStatus(messages[validation.reason]);return;}
    const isZone = tool === "zone";
    const polygon: Annotation = { id: makeId(), kind: isZone ? "zone" : "shape", x: shapeDraft[0].x, y: shapeDraft[0].y, points: shapeDraft, shape: "polygon", variant: isZone ? zoneType : undefined, label: isZone ? zoneType.toUpperCase() : "Polygon", color: objectColor, fill: fillColor, opacity: .2, width: strokeWidth, layer: isZone ? "Zones" : "Shapes" };
    clearShapeDraftPreview(); commitAnnotations((items) => [...items, polygon]); setSelectedId(polygon.id); setSelectedIds([polygon.id]); setShapeDraft([]); setTool("select"); setStatus(isZone ? "Tactical zone added." : "Polygon added.");
    
  }, [shapeDraft, objectColor, fillColor, strokeWidth, tool, zoneType, clearShapeDraftPreview]);

  const groupSelected = () => { if (selectedIds.length < 2) return; const groupId=makeId(); commitAnnotations((items)=>items.map((item)=>selectedIds.includes(item.id)&&!item.locked?{...item,groupId}:item)); setStatus("Selected objects grouped."); };
  const ungroupSelected = () => { const groups=new Set(annotations.filter((item)=>selectedIds.includes(item.id)&&item.groupId&&!item.locked).map((item)=>item.groupId)); if(!groups.size)return; commitAnnotations((items)=>items.map((item)=>groups.has(item.groupId)&&!item.locked?{...item,groupId:undefined}:item)); setStatus("Unlocked group members released."); };
  const alignSelected = (axis:"x"|"y",edge:"start"|"center"|"end") => {
    const picked=annotations.filter(item=>selectedIds.includes(item.id)&&!item.locked);
    if(picked.length<2)return;
    const bounds=picked.map(item=>({item,bounds:annotationBounds(item)}));
    const start=axis==="x"?"left":"top",end=axis==="x"?"right":"bottom";
    const low=Math.min(...bounds.map(entry=>entry.bounds[start]));
    const high=Math.max(...bounds.map(entry=>entry.bounds[end]));
    const target=edge==="start"?low:edge==="end"?high:(low+high)/2;
    const deltas=new Map(bounds.map(entry=>[entry.item.id,target-(edge==="start"?entry.bounds[start]:edge==="end"?entry.bounds[end]:(entry.bounds[start]+entry.bounds[end])/2)]));
    commitAnnotations(items=>items.map(item=>{const delta=deltas.get(item.id);return delta===undefined?item:translateAnnotation(item,axis==="x"?delta:0,axis==="y"?delta:0);}));
    setStatus("Selected objects aligned by their visible bounds.");
  };
  const distributeSelected = (axis:"x"|"y") => {
    const picked=annotations.filter(item=>selectedIds.includes(item.id)&&!item.locked)
      .map(item=>({item,bounds:annotationBounds(item)}))
      .sort((a,b)=>(axis==="x"?a.bounds.left-b.bounds.left:a.bounds.top-b.bounds.top));
    if(picked.length<3)return;
    const start=axis==="x"?picked[0].bounds.left:picked[0].bounds.top;
    const finish=axis==="x"?picked[picked.length-1].bounds.right:picked[picked.length-1].bounds.bottom;
    const extent=picked.reduce((sum,entry)=>sum+(axis==="x"?entry.bounds.right-entry.bounds.left:entry.bounds.bottom-entry.bounds.top),0);
    const gap=(finish-start-extent)/(picked.length-1);
    let cursor=start;
    const deltas=new Map<string,number>();
    for(const entry of picked){
      const edge=axis==="x"?entry.bounds.left:entry.bounds.top;
      deltas.set(entry.item.id,cursor-edge);
      cursor+=(axis==="x"?entry.bounds.right-entry.bounds.left:entry.bounds.bottom-entry.bounds.top)+gap;
    }
    commitAnnotations(items=>items.map(item=>{const delta=deltas.get(item.id);return delta===undefined?item:translateAnnotation(item,axis==="x"?delta:0,axis==="y"?delta:0);}));
    setStatus("Selected objects evenly distributed by their visible bounds.");
  };
  const moveSelectedStack = (direction:-1|1) => { const movable=annotations.filter(item=>selectedIds.includes(item.id)&&!item.locked).map(item=>item.id);if(!movable.length)return;commitAnnotations((items)=>{const next=[...items],picked=new Set(movable);if(direction>0){for(let i=next.length-2;i>=0;i--)if(picked.has(next[i].id)&&!picked.has(next[i+1].id))[next[i],next[i+1]]=[next[i+1],next[i]];}else{for(let i=1;i<next.length;i++)if(picked.has(next[i].id)&&!picked.has(next[i-1].id))[next[i],next[i-1]]=[next[i-1],next[i]];}return next;}); };
  const rotateSelected = (degrees:number) => { if(!selectedIds.length)return;commitAnnotations((items)=>items.map((item)=>selectedIds.includes(item.id)&&!item.locked?{...item,rotation:((Number(item.rotation??0)+degrees)%360+360)%360}:item)); };
  const overlappingZoneIds=useMemo(()=>new Set(detectZoneOverlaps(annotations.filter(item=>item.kind==="zone"&&item.visible!==false) as TacticalObject[]).flat()),[annotations]);
  const legendMeta=annotations.find(item=>item.id===STRAT_MEET_LEGEND_META_ID);
  const legendItems=useMemo<TacticalLegendItem[]>(()=>{
    if(!legendMeta)return TACTICAL_LEGEND_DEFAULTS.map(item=>({...item}));
    try{
      const parsed=JSON.parse(legendMeta.label);
      if(!Array.isArray(parsed))return TACTICAL_LEGEND_DEFAULTS.map(item=>({...item}));
      return parsed.filter((item):item is TacticalLegendItem=>!!item&&typeof item.id==="string"&&typeof item.label==="string"&&typeof item.color==="string"&&typeof item.symbol==="string")
        .map((item,index)=>({...item,visible:item.visible!==false,includeInExport:item.includeInExport!==false,order:Number.isFinite(item.order)?item.order:index}))
        .sort((a,b)=>a.order-b.order);
    }catch{return TACTICAL_LEGEND_DEFAULTS.map(item=>({...item}));}
  },[legendMeta?.label]);
  const updateLegendItems=(update:(items:TacticalLegendItem[])=>TacticalLegendItem[])=>{
    if(!canEditCanvas){setStatus("Legend editing is read-only for this participant.");return;}
    const next=update(legendItems).slice(0,8).map((item,index)=>({...item,order:index}));
    const label=JSON.stringify(next);
    commitAnnotations(items=>{
      const meta:Annotation={id:STRAT_MEET_LEGEND_META_ID,kind:"text",x:0,y:0,label,visible:false,layer:"Objects",variant:"plain"};
      return items.some(item=>item.id===STRAT_MEET_LEGEND_META_ID)
        ?items.map(item=>item.id===STRAT_MEET_LEGEND_META_ID?meta:item)
        :[...items,meta];
    });
  };
  const layerNames=Array.from(new Set(annotations.filter(item=>item.id!==STRAT_MEET_LEGEND_META_ID).map(item=>item.layer??"Objects")));
  const layerObjects=(layer:string)=>annotations.filter(item=>isStratMeetBoardObject(item)&&(item.layer??"Objects")===layer);
  const makeLayerMeta=(name:string):Annotation=>({id:STRAT_MEET_LAYER_META_PREFIX+makeId(),kind:"text",x:0,y:0,label:name,visible:false,layer:name,variant:"layer-meta"});
  const layerIsVisible=(layer:string)=>layerObjects(layer).every(item=>item.visible!==false);
  const getCurrentExportLayerInspection=(snapshot?:Annotation[],snapshotPlayerLabelId?:string|null,sourceOverride?:HTMLImageElement|HTMLCanvasElement|null,legendSnapshot?:TacticalLegendItem[],savedLayerSnapshots?:StratMeetExportLayerSnapshotRecord[])=>{
    const source=sourceOverride??imageRef.current;
    const sourceAnnotations=snapshot??annotations;
    const playerLabelId=snapshotPlayerLabelId===undefined?annotationLabelVisibleId:snapshotPlayerLabelId;
    const visibleObjects=sourceAnnotations.filter(item=>isStratMeetBoardObject(item)&&item.visible!==false)
      .map(item=>({...item,labelVisible:item.kind!=="player"||playerLabelId===item.id}));
    return inspectStratMeetExportLayers(map?.id,[...createStratMeetBuiltinExportLayerAdapters(map?.id,source,visibleObjects,legendSnapshot??legendItems),...(savedLayerSnapshots?createStratMeetExportSnapshotAdapters(savedLayerSnapshots):[])]);
  };
  const getStudioExportObjects=()=>getCurrentExportLayerInspection().layers.flatMap(layer=>layer.objects.map(item=>({...item,layer:item.layer??layer.label})));
  const getStudioExportRegions=()=>detectStratMeetExportRegions(getStudioExportObjects());
  useEffect(()=>{
    if(!exportStudioOpen||!teamId||!supabase)return;
    let active=true;
    setExportHistoryLoading(true);
    void listStratMeetExportJobs(supabase!,teamId).then(rows=>{if(active)setExportJobHistory(rows);}).catch(error=>{if(active)setStatus(error instanceof Error?error.message:"Export history could not be loaded.");}).finally(()=>{if(active)setExportHistoryLoading(false);});
    return()=>{active=false;};
  },[exportStudioOpen,teamId]);
  const downloadSavedExport=async(job:StratMeetExportJob)=>{
    if(!supabase||!job.artifact_path)return;
    try{
      const url=await getStratMeetExportDownloadUrl(supabase!,job.artifact_path);
      const link=document.createElement("a");link.href=url;link.download=job.file_name;link.rel="noopener";link.click();
    }catch(error){setStatus(error instanceof Error?error.message:"The saved export could not be downloaded.");}
  };
  const clearExportPreview=()=>{
    exportPreviewRequestIdRef.current++;
    exportPreviewLoadingRef.current=false;
    if(exportPreviewUrlRef.current)URL.revokeObjectURL(exportPreviewUrlRef.current);
    exportPreviewUrlRef.current=null;
    setExportPreviewUrl(null);setExportPreviewCanvases([]);setExportPreviewIndex(0);setExportPreviewSnapshotKey(null);setExportPreviewOpen(false);setExportPreviewLoading(false);
  };
  const loadExportPreviewPage=async(index:number)=>{
    if(exportPreviewLoadingRef.current)return;
    const page=exportPreviewCanvases[index];
    if(!page)return;
    const requestId=++exportPreviewRequestIdRef.current;
    exportPreviewLoadingRef.current=true;
    setExportPreviewLoading(true);
    try{
      const blob=await new Promise<Blob|null>((resolve,reject)=>{try{page.toBlob(resolve,"image/png");}catch(error){reject(error);}});
      if(requestId!==exportPreviewRequestIdRef.current)return;
      if(!blob||blob.size<=0||blob.type!=="image/png")throw new Error("This preview page could not be prepared.");
      const bitmap=await createImageBitmap(blob);
      const valid=bitmap.width===page.width&&bitmap.height===page.height;bitmap.close();
      if(requestId!==exportPreviewRequestIdRef.current)return;
      if(!valid)throw new Error("This preview page failed image validation.");
      const nextUrl=URL.createObjectURL(blob);
      if(exportPreviewUrlRef.current)URL.revokeObjectURL(exportPreviewUrlRef.current);
      exportPreviewUrlRef.current=nextUrl;setExportPreviewUrl(nextUrl);setExportPreviewIndex(index);
    }catch(error){if(requestId===exportPreviewRequestIdRef.current)setStatus(error instanceof Error?error.message:"This preview page could not be prepared.");}
    finally{if(requestId===exportPreviewRequestIdRef.current){exportPreviewLoadingRef.current=false;setExportPreviewLoading(false);}}
  };
  const getCurrentExportSnapshotKey=()=>JSON.stringify({
    mapId:map?.id,
    currentViewport:exportLayout==="current"?(()=>{const stage=stageRef.current?.getBoundingClientRect(),viewport=viewportRef.current?.getBoundingClientRect();return stage&&viewport?getStratMeetExportViewport(stage,viewport):null;})():null,
    regionOverrides:{split:exportSplitRegionIds,merge:exportMergeGroups},
    layers:getCurrentExportLayerInspection().layers.map(layer=>({id:layer.id,mapId:layer.mapId,implemented:layer.implemented,visible:layer.visible,dataAvailable:layer.dataAvailable,exportSupported:layer.exportSupported,renderer:layer.renderer,objects:layer.objects})),
    objects:getStudioExportObjects(),
    legend:legendItems.filter(item=>item.visible&&item.includeInExport).sort((a,b)=>a.order-b.order),
    format:exportFormat,layout:exportLayout,compressed:exportFormat!=="pdf"&&exportCompressed,
  });
  const toggleLayerVisibility=(layer:string)=>{const visible=!layerIsVisible(layer);commitAnnotations(items=>items.map(item=>isStratMeetBoardObject(item)&&(item.layer??"Objects")===layer?{...item,visible}:item));};
  const isolateLayer=(layer:string)=>commitAnnotations(items=>items.map(item=>isStratMeetBoardObject(item)?{...item,visible:(item.layer??"Objects")===layer}:item));
  const createLayer=()=>{const name=newLayerName.trim().slice(0,32);if(!name)return;if(name.toLowerCase()==="objects"||layerNames.some(item=>item.toLowerCase()===name.toLowerCase())){setStatus("Choose a unique layer name other than Objects.");return;}if(annotations.length>=250){setStatus("The board has reached its 250-item limit.");return;}commitAnnotations(items=>[...items,makeLayerMeta(name)]);setNewLayerName("");setStatus("Empty layer created and saved with the board.");};
  const renameLayer=(layer:string)=>{const name=layerNameDraft.trim().slice(0,32);if(!name||name===layer){setEditingLayer(null);return;}if(layer==="Objects"||name.toLowerCase()==="objects"||layerNames.some(item=>item.toLowerCase()===name.toLowerCase()&&item!==layer)){setStatus("Choose a unique layer name other than Objects.");return;}commitAnnotations(items=>items.map(item=>(item.layer??"Objects")===layer?{...item,layer:name,...(isStratMeetLayerMeta(item)?{label:name}:{})}:item));setEditingLayer(null);setLayerNameDraft("");};
  const duplicateLayer=(layer:string)=>{const source=layerObjects(layer);const name=(layer+" copy").slice(0,32);if(layerNames.some(item=>item.toLowerCase()===name.toLowerCase())||annotations.length+source.length+1>250){setStatus("This layer cannot be duplicated.");return;}const copies=duplicateTacticalObjects(source,source.map(item=>item.id),makeId,.02) as Annotation[];const duplicated=copies.map(item=>({...item,layer:name,visible:true}));commitAnnotations(items=>[...items,makeLayerMeta(name),...duplicated]);setSelectedIds(duplicated.map(item=>item.id));setSelectedId(duplicated.at(-1)?.id??null);setStatus(source.length?"Layer duplicated with its objects.":"Empty layer duplicated.");};
  const deleteLayer=(layer:string)=>{if(layer==="Objects"){setStatus("The default Objects layer cannot be deleted.");return;}const count=layerObjects(layer).length;if(!layerNames.includes(layer))return;commitAnnotations(items=>items.filter(item=>!isStratMeetLayerMeta(item)||item.layer!==layer).map(item=>isStratMeetBoardObject(item)&&(item.layer??"Objects")===layer?{...item,layer:"Objects"}:item));setSelectedIds(current=>current.filter(id=>annotations.some(item=>item.id===id&&(item.layer??"Objects")!==layer)));setStatus(count?count+" object"+(count===1?"":"s")+" reassigned to Objects; layer deleted.":"Empty layer deleted.");};
  const toggleLayerLock=(layer:string)=>{const objects=layerObjects(layer);if(!objects.length)return;const lock=objects.some(item=>!item.locked);commitAnnotations(items=>items.map(item=>isStratMeetBoardObject(item)&&(item.layer??"Objects")===layer?{...item,locked:lock}:item));};
  const moveSelectionToNewLayer=()=>{const name=newLayerName.trim().slice(0,32);if(!name||!selectedIds.length)return;if(name.toLowerCase()==="objects"||layerNames.some(item=>item.toLowerCase()===name.toLowerCase())){setStatus("Choose a unique layer name other than Objects.");return;}const movable=annotations.filter(item=>selectedIds.includes(item.id)&&!item.locked&&isStratMeetBoardObject(item));if(!movable.length)return;if(annotations.length+1>250){setStatus("The board has reached its 250-item limit.");return;}commitAnnotations(items=>[...items,makeLayerMeta(name),...items.filter(item=>selectedIds.includes(item.id)&&!item.locked&&isStratMeetBoardObject(item)).map(item=>({...item,layer:name}))]);setNewLayerName("");setStatus("Selected objects moved to the new layer.");};
  const moveLayerStack = (layer:string,direction:-1|1) => { const names=Array.from(new Set(annotations.map((item)=>item.layer??"Objects")));const i=names.indexOf(layer),n=i+direction;if(i<0||n<0||n>=names.length)return;[names[i],names[n]]=[names[n],names[i]];const rank=new Map(names.map((name,index)=>[name,index]));commitAnnotations((items)=>items.map((item,index)=>({item,index})).sort((a,b)=>(rank.get(a.item.layer??"Objects")??0)-(rank.get(b.item.layer??"Objects")??0)||a.index-b.index).map((entry)=>entry.item)); };

  const beginAnnotationDrag = (id:string,event:React.PointerEvent<Element>) => {
    if (tool !== "select") return;
    const clicked=annotations.find(item=>item.id===id);
    if(!clicked)return;
    const additive=event.shiftKey||multiSelectMode;
    const groupIds=clicked.groupId?annotations.filter(item=>item.groupId===clicked.groupId).map(item=>item.id):[id];
    const togglingOff=event.shiftKey&&selectedIds.includes(id);
    const ids=togglingOff?selectedIds.filter(value=>value!==id):additive?[...new Set([...selectedIds,...groupIds])]:groupIds;
    setSelectedId(ids.includes(id)?id:(ids.at(-1)??null));
    setSelectedIds(ids);
    if(!canEditCanvas||!ids.includes(id))return;
    // A locked object remains selectable so its lock can be removed, but it never
    // acquires a drag owner or pointer capture.
    if(clicked.locked){setStatus("Object selected · unlock it before moving.");return;}
    const startItems = annotations.filter((item)=>ids.includes(item.id)&&!item.locked);
    if (!startItems.some((item)=>item.id===id)) {setStatus("Object selected · unlock it before moving.");return;}
    dragRef.current = { pointerId:event.pointerId,anchorId:id,startClientX:event.clientX,startClientY:event.clientY,ids:startItems.map((item)=>item.id),before:annotations,startItems,moved:false };
    setBoardGestureActive(true);
  };
  const moveAnnotation = useCallback((_id: string, event: React.PointerEvent<Element>) => {
    const activeDrag = dragRef.current;
    if (!canEditCanvas || tool !== "select" || !activeDrag || activeDrag.pointerId !== event.pointerId) return;
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || bounds.height === 0) return;
    const pixelDx = event.clientX - activeDrag.startClientX;
    const pixelDy = event.clientY - activeDrag.startClientY;
    if (!activeDrag.moved && Math.hypot(pixelDx,pixelDy) < 3) return;
    const rawDx = pixelDx / bounds.width;
    const rawDy = pixelDy / bounds.height;
    const latestById=new Map(annotationsRef.current.map(item=>[item.id,item]));
    const latestAnchor=latestById.get(activeDrag.anchorId);
    // If the object that owns this pointer becomes locked mid-gesture, retire
    // the drag immediately instead of letting the old pointer owner move peers.
    if(!latestAnchor||latestAnchor.locked)return;
    const movableStartItems=activeDrag.startItems.filter(item=>{const latest=latestById.get(item.id);return !!latest&&!latest.locked;});
    if(!movableStartItems.length)return;
    const previewItem=movableStartItems.find(item=>item.id===activeDrag.anchorId)??movableStartItems[0];
    const snapAxis=(value:number)=>{const grid=0.02,nearest=Math.round(value/grid)*grid;return Math.abs(nearest-value)<=0.006?nearest:value;};
    const groupBounds=movableStartItems.map(annotationBounds);
    const minX=Math.min(...groupBounds.map(bounds=>bounds.left)),maxX=Math.max(...groupBounds.map(bounds=>bounds.right));
    const minY=Math.min(...groupBounds.map(bounds=>bounds.top)),maxY=Math.max(...groupBounds.map(bounds=>bounds.bottom));
    let dx=snapToGrid&&previewItem?snapAxis(previewItem.x+rawDx)-previewItem.x:rawDx;
    let dy=snapToGrid&&previewItem?snapAxis(previewItem.y+rawDy)-previewItem.y:rawDy;
    // Clamp the group as one rigid selection; never distort polygons or routes at map edges.
    dx=clamp(dx,-minX,1-maxX);dy=clamp(dy,-minY,1-maxY);
    if(Math.abs(dx)<1e-9&&Math.abs(dy)<1e-9)return;
    const starts = new Map(movableStartItems.map((item)=>[item.id,item]));
    setAnnotations((current)=>{
      // Re-check lock state on every pointer sample. A remote or concurrent lock
      // that lands after pointer-down must immediately stop that object's motion.
      if(!current.some(item=>item.id===activeDrag.anchorId&&!item.locked))return current;
      const movableStarts=new Map([...starts].filter(([id])=>current.some(item=>item.id===id&&!item.locked)));
      if(!movableStarts.size)return current;
      const next=current.map((item)=>{
        const original=movableStarts.get(item.id);
        if(!original||item.locked)return item;
        return translateAnnotation(original,dx,dy);
      });
      if(next.every((item,index)=>item===current[index]))return current;
      // If an object became locked during this gesture, rebase its undo snapshot
      // to the locked current value so undo cannot silently unlock or move it.
      const currentById=new Map(current.map(item=>[item.id,item]));
      const historyBefore=activeDrag.before.map(item=>{const latest=currentById.get(item.id);return latest?.locked?latest:item;});
      activeDrag.before=historyBefore;
      if(!activeDrag.moved){
        activeDrag.moved=true;
        undoStackRef.current=[...undoStackRef.current.slice(-39),{before:historyBefore,after:next}];
        redoStackRef.current=[];
      }else{
        const previous=undoStackRef.current.at(-1);
        if(previous)undoStackRef.current[undoStackRef.current.length-1]={...previous,before:historyBefore,after:next};
      }
      annotationsRef.current=next;
      return next;
    });
    if(liveMeetingActive&&previewItem)ephemeralPublisherRef.current({event_type:"object-preview",object_id:previewItem.id,label:previewItem.label,x:clamp(previewItem.x+dx,0,1),y:clamp(previewItem.y+dy,0,1)});
  }, [canEditCanvas, tool, liveMeetingActive, snapToGrid]);
  const endAnnotationDrag = (pointerId:number) => {
    const activeDrag=dragRef.current;
    if(activeDrag?.pointerId!==pointerId)return;
    dragRef.current=null;
    setBoardGestureActive(false);
    
  };
  const cancelAnnotationGesture = (pointerId:number) => {
    const activeDrag=dragRef.current?.pointerId===pointerId?dragRef.current:null;
    const activeTransform=transformDragRef.current?.pointerId===pointerId?transformDragRef.current:null;
    const activeVertex=vertexDragRef.current?.pointerId===pointerId?vertexDragRef.current:null;
    const before=activeDrag?.before??activeTransform?.before??activeVertex?.before;
    if(activeDrag){dragRef.current=null;}
    if(activeTransform)transformDragRef.current=null;
    if(activeVertex)vertexDragRef.current=null;
    if(before){
      annotationsRef.current=before;
      setAnnotations(before);
      const last=undoStackRef.current.at(-1);
      if(last?.before===before)undoStackRef.current.pop();
    }
    if(activeDrag||activeTransform||activeVertex)setBoardGestureActive(false);
  };

  useEffect(()=>{
    // A tool/map/permission transition invalidates the in-flight pointer sequence.
    // The epoch check on pointer-up prevents the old gesture being reinterpreted
    // by the newly selected tool.
    cancelPointerGestures();
    setContextMenu(null);
  },[tool,map?.id,screen,canEditCanvas,liveSessionId,cancelPointerGestures]);

  const runTacticalExport = useCallback(async (preferCompressed=exportCompressed,requestedFormat: "pdf"|"png-pages"|"complete-image"=exportFormat,requestedLayout: "smart"|"overview"|"current"=exportLayout,previewOnly=false,resumeJob?:StratMeetExportJob) => {
    if (!map || exportBusyRef.current) return;
    exportBusyRef.current=true;
    const abortController=new AbortController();
    exportAbortControllerRef.current=abortController;
    const assertExportActive=()=>{if(abortController.signal.aborted)throw new DOMException("Export cancelled","AbortError");};
    // Progress advances from completed layer, object, region, page and file tasks; elapsed time is never used.
    let lastProgress=0,lastStage="",lastStatus:"processing"|"complete"|"error"|"cancelled"="processing";
    let persistentJobId:string|null=null;
    exportJobIdRef.current=null;
    exportJobWriteRef.current=Promise.resolve();
    const updateProgress=(stage:string,percent:number,status:"processing"|"complete"|"error"|"cancelled"="processing",message?:string)=>{
      const previousProgress=lastProgress;
      const bounded=status==="error"||status==="cancelled"?0:Math.max(lastProgress,Math.max(0,Math.min(100,Math.round(percent))));
      if(stage===lastStage&&bounded===previousProgress&&status===lastStatus&&message===undefined)return;
      if(status!=="error")lastProgress=bounded;
      lastStage=stage;lastStatus=status;
      setExportProgress({stage,percent:bounded,status,message});
      const exportClient=supabase;
      if(persistentJobId&&exportClient){
        const jobStatus:StratMeetExportJob["status"]=status==="error"?"failed":status==="cancelled"?"cancelled":"processing";
        const patch:Partial<Pick<StratMeetExportJob,"status"|"progress"|"stage"|"error_message"|"completed_at">>={status:jobStatus,progress:bounded,stage,error_message:status==="error"?(message??null):null};
        exportJobWriteRef.current=exportJobWriteRef.current.then(()=>updateStratMeetExportJob(exportClient,persistentJobId!,userId,patch)).catch(error=>{setStatus(error instanceof Error?error.message:"Export recovery state could not be saved.");});
      }
    };
    updateProgress("Checking map content…",0);
    setExportRetryConfig({compressed:preferCompressed,format:requestedFormat,layout:requestedLayout,previewOnly});
    if(previewOnly)setExportStudioNotice(null);
    const useCompressed=requestedFormat!=="pdf"&&preferCompressed;
    try {
    if(exportReadyPreviewUrlRef.current){URL.revokeObjectURL(exportReadyPreviewUrlRef.current);exportReadyPreviewUrlRef.current=null;}
    setExportReadyInfo(null);
    // Capture every user-visible input before the first asynchronous handoff.
    const source=imageRef.current;
    const savedSnapshot=resumeJob?.snapshot;
    const savedLayers=Array.isArray(savedSnapshot?.layers)?savedSnapshot.layers as StratMeetExportLayerSnapshotRecord[]:[];
    const savedAnnotations=savedLayers.find(layer=>layer.id==="tactical-annotations")?.objects??[];
    if(resumeJob&&savedSnapshot?.mapId!==map.id)throw new Error("This saved export belongs to a different map. Open that map before resuming it.");
    if(resumeJob&&typeof savedSnapshot?.mapSource==="string"&&savedSnapshot.mapSource!==map.src)throw new Error("The source map has changed since this export was queued. Start a new export to capture the current map.");
    const snapshotAnnotations=resumeJob?JSON.parse(JSON.stringify(savedAnnotations)) as Annotation[]:JSON.parse(JSON.stringify(annotations)) as Annotation[];
    const snapshotLegend=resumeJob&&Array.isArray(savedSnapshot?.legend)?JSON.parse(JSON.stringify(savedSnapshot.legend)) as TacticalLegendItem[]:JSON.parse(JSON.stringify(legendItems)) as TacticalLegendItem[];
    const snapshotMembers=resumeJob&&Array.isArray(savedSnapshot?.members)?savedSnapshot.members as Member[]:[...members];
    const snapshotImageAssetUrls={...imageAssetUrls};
    const savedStage=savedSnapshot?.stage&&typeof savedSnapshot.stage==="object"?savedSnapshot.stage as {width?:number;height?:number}:null;
    const snapshotStageRect=stageRef.current?.getBoundingClientRect();
    const snapshotPreviewStageWidth=Math.max(1,Number(savedStage?.width??snapshotStageRect?.width??1000));
    const snapshotPreviewStageHeight=Math.max(1,Number(savedStage?.height??snapshotStageRect?.height??1000));
    const snapshotPlayerLabelVisibleId=resumeJob?(snapshotAnnotations.find(item=>item.labelVisible)?.id??null):annotationLabelVisibleId;
    const snapshotSplitRegionIds=resumeJob&&savedSnapshot?.regionOverrides&&typeof savedSnapshot.regionOverrides==="object"
      ?[...((savedSnapshot.regionOverrides as {split?:string[]}).split??[])]:[...exportSplitRegionIds];
    const snapshotMergeGroups=resumeJob&&savedSnapshot?.regionOverrides&&typeof savedSnapshot.regionOverrides==="object"
      ?JSON.parse(JSON.stringify((savedSnapshot.regionOverrides as {merge?:string[][]}).merge??[])) as string[][]
      :JSON.parse(JSON.stringify(exportMergeGroups)) as string[][];
    const exportViewportSnapshot=resumeJob?(savedSnapshot?.viewport as ReturnType<typeof getStratMeetExportViewport>|null??null)
      :requestedLayout==="current"
        ?(()=>{const stage=stageRef.current?.getBoundingClientRect(),viewport=viewportRef.current?.getBoundingClientRect();return stage&&viewport?getStratMeetExportViewport(stage,viewport):null;})()
        :null;
    if(requestedLayout==="current"&&!exportViewportSnapshot)throw new Error("The current visible map area could not be measured safely.");
    if (!source?.complete || !source.naturalWidth || !source.naturalHeight) {
      setStatus("Map is still loading. Try export again in a moment.");
      updateProgress("Map image is not ready",0,"error");
      return;
    }
    // Freeze the source map pixels before any asynchronous registration or
    // image-asset loading. Every export page now reads the same immutable map.
    const snapshotBaseMap=document.createElement("canvas");
    snapshotBaseMap.width=source.naturalWidth;snapshotBaseMap.height=source.naturalHeight;
    const snapshotMapContext=snapshotBaseMap.getContext("2d");
    if(!snapshotMapContext)throw new Error("The selected map could not be snapshotted for export.");
    snapshotMapContext.drawImage(source,0,0);
    const layerInspection=getCurrentExportLayerInspection(snapshotAnnotations,snapshotPlayerLabelVisibleId,snapshotBaseMap,snapshotLegend,resumeJob?savedLayers:undefined);
    if(layerInspection.issues.length)throw new Error(layerInspection.issues.map(issue=>issue.label+": "+issue.reason).join(" "));
    const registeredExportLayers=layerInspection.layers.map(layer=>({...layer,objects:JSON.parse(JSON.stringify(layer.objects)) as typeof layer.objects}));
    // Capture the authoritative board generation before rendering. Any edit or
    // Clear that races this export makes its later save confirmation stale.
    if(!previewOnly){
      if(pendingExport&&clearSharedBoardRef.current){try{await clearSharedBoardRef.current({type:"cancel-export",exportId:pendingExport.id});}catch{}}
      setPendingExport(null);
    }
    const exportId=crypto.randomUUID();
    let registeredExport:{generation:number;sequence:number}|undefined;
    if(!resumeJob&&!previewOnly&&liveMeetingActive&&clearSharedBoardRef.current){
      try{
        const registration=await clearSharedBoardRef.current({type:"register",exportId});
        if(!registration||!Number.isSafeInteger(registration.generation)||!Number.isSafeInteger(registration.sequence)){setStatus("Could not bind this export to the current board state.");updateProgress("Export could not be prepared",0,"error");return;}
        registeredExport=registration;
        setPendingExport({id:exportId,generation:registration.generation,sequence:registration.sequence,filename:"strat-meet-"+map.id+(requestedLayout==="smart"?"-tactical":requestedLayout==="current"?"-current-view":"-overview")+(requestedFormat==="pdf"?".pdf":requestedFormat==="png-pages"?"-pages.zip":"-complete.png"),handoffCompleted:false});
      }catch(error){setStatus(error instanceof Error?"Could not prepare a generation-bound export: "+error.message:"Could not prepare a generation-bound export.");updateProgress("Export could not be prepared",0,"error");return;}
    }
    updateProgress("Capturing visible layers…",2);
    if(!previewOnly&&teamId&&supabase){
      const fileName=resumeJob?.file_name??("strat-meet-"+map.id+(requestedLayout==="smart"?"-tactical":requestedLayout==="current"?"-current-view":"-overview")+(requestedFormat==="pdf"?".pdf":requestedFormat==="png-pages"?"-pages.zip":"-complete.png"));
      if(resumeJob){
        if(liveMeetingActive&&resumeJob.session_id!==liveSessionId)throw new Error("This saved export belongs to a different meeting.");
        persistentJobId=resumeJob.id;exportJobIdRef.current=resumeJob.id;
        await updateStratMeetExportJob(supabase!,resumeJob.id,userId,{status:"processing",progress:0,stage:"Resuming saved snapshot",error_message:null});
        updateProgress("Resuming saved export snapshot…",3);
      }else{
        const durableSnapshot={
          version:1,mapId:map.id,mapName:map.name,mapSource:map.src,format:requestedFormat,layout:requestedLayout,compressed:useCompressed,
          boardGeneration:registeredExport?.generation??null,operationSequence:registeredExport?.sequence??null,
          layers:registeredExportLayers.map(layer=>({id:layer.id,label:layer.label,mapId:layer.mapId,visible:layer.visible,implemented:layer.implemented,dataAvailable:layer.dataAvailable,exportSupported:layer.exportSupported,renderer:layer.renderer,objects:layer.objects.map(item=>({...item}))})),
          legend:snapshotLegend,members:snapshotMembers,viewport:exportViewportSnapshot,stage:{width:snapshotPreviewStageWidth,height:snapshotPreviewStageHeight},
          regionOverrides:{split:snapshotSplitRegionIds,merge:snapshotMergeGroups},capturedAt:new Date().toISOString(),
        };
        try{
          await createStratMeetExportJob(supabase!,{id:exportId,sessionId:liveMeetingActive?liveSessionId:null,teamId,actorId:userId,mapId:map.id,format:requestedFormat,layout:requestedLayout,fileName,snapshot:durableSnapshot});
          persistentJobId=exportId;exportJobIdRef.current=exportId;
          updateProgress("Saved a recoverable export job…",3);
        }catch(error){setStatus(error instanceof Error?error.message:"A durable export job could not be created.");}
      }
    }

    const exportObjects=registeredExportLayers.flatMap(layer=>layer.objects.map(item=>({...item,layer:item.layer??layer.label})));
    updateProgress("Analyzing tactical regions…",8);
    const detectedRegions=requestedLayout==="smart"?detectStratMeetExportRegions(exportObjects):[];
    const consumedRegionIds=new Set<string>();
    const composedRegions:TacticalExportRegion[]=[];
    for(const group of snapshotMergeGroups){
      const members=detectedRegions.filter(region=>group.includes(region.id));
      if(members.length>=2){
        members.forEach(region=>consumedRegionIds.add(region.id));
        composedRegions.push(combineStratMeetExportRegions(members));
      }
    }
    for(const region of detectedRegions)if(!consumedRegionIds.has(region.id))composedRegions.push(region);
    const splitRegions=composedRegions.flatMap(region=>snapshotSplitRegionIds.includes(region.id)?splitStratMeetExportRegion(region,exportObjects):[region]);
    const exportRegions=requestedLayout==="smart"
      ?attachCrossRegionTacticalContext(exportObjects,createStratMeetExportDetailViews(exportObjects,splitRegions)).map((region,index)=>({...region,regionNumber:index+1}))
      :[];
    const validationIssues=validateStratMeetExportSnapshot(exportObjects,exportRegions);
    if(validationIssues.length)throw new Error(validationIssues.map(issue=>issue.message).join(" "));
    updateProgress("Building the map overview…",16);
    const canvas = document.createElement("canvas");
    const exportScale = useCompressed?Math.min(1,1024/Math.max(source.naturalWidth,source.naturalHeight)):Math.max(1,2048/Math.max(source.naturalWidth,source.naturalHeight));
    canvas.width = Math.round(source.naturalWidth * exportScale);
    canvas.height = Math.round(source.naturalHeight * exportScale);
    const rawContext = canvas.getContext("2d");
    if (!rawContext) {
      setStatus("Tactical export rendering is not available in this browser.");
      updateProgress("Canvas rendering is unavailable",0,"error");
      return;
    }
    const exportDrawingRecorder=createStratMeetCanvasRecorder(rawContext);
    const context=exportDrawingRecorder.context;
    updateProgress("Rendering map features…",20);
    for(const [layerIndex,layer] of registeredExportLayers.entries()){
      assertExportActive();
      if(!layer.render&&layer.renderer!=="tactical-objects")throw new Error(layer.label+" has no compatible export renderer.");
      layer.render?.(context,canvas,layer.objects);
      assertExportActive();
      updateProgress("Rendering map features…",20+Math.round(4*((layerIndex+1)/Math.max(1,registeredExportLayers.length))));
    }
    const scale = canvas.width / 1000;
    const previewStageWidth=snapshotPreviewStageWidth;
    const previewStageHeight=snapshotPreviewStageHeight;
    const renderableAnnotations=registeredExportLayers.filter(layer=>layer.renderer==="tactical-objects").flatMap(layer=>layer.objects)
      .filter(item=>item.visible!==false&&item.id!==STRAT_MEET_LEGEND_META_ID&&!item.id.startsWith(STRAT_MEET_LAYER_META_PREFIX))
      .map(item=>({...item,label:item.label??""})) as Annotation[];
    const resolvedLabelPositions=resolveStratMeetExportLabelPositions(renderableAnnotations).positions;
    for (const [itemIndex,item] of renderableAnnotations.entries()) {
      assertExportActive();
      updateProgress("Rendering tactical annotations…",24+Math.round(34*(itemIndex/Math.max(1,renderableAnnotations.length))));
      if(itemIndex>0&&itemIndex%8===0){assertExportActive();await new Promise<void>(resolve=>{if(typeof requestAnimationFrame==="function")requestAnimationFrame(()=>resolve());else setTimeout(resolve,0);});}
      const x = item.x * canvas.width;
      const y = item.y * canvas.height;
      const isCharacterAsset=item.kind==="marker"&&item.assetCategory==="character"&&Boolean(item.assetUrl);
      if (item.kind === "image" || isCharacterAsset) {
        let imageSource=item.imageData||(item.asset_path?snapshotImageAssetUrls[item.asset_path]??"":item.assetUrl??"");
        if(!imageSource&&item.asset_path){
          if(!supabase){setStatus("Supabase is unavailable, so the shared image cannot be loaded for export. Your board is unchanged.");updateProgress("A shared image is unavailable",0,"error");return;}
          const client=supabase;
          const {data,error}=await client.storage.from("strat-meet-assets").createSignedUrl(item.asset_path,86400);
          if(error||!data?.signedUrl){setStatus("A shared image could not be loaded for export. Your board is unchanged; reconnect and retry.");updateProgress("A shared image could not be loaded",0,"error");return;}
          imageSource=data.signedUrl;
          setImageAssetUrls(current=>({...current,[item.asset_path!]:imageSource}));
        }
        if(!imageSource){setStatus("An image on this board has no usable source. Export was stopped; your board is unchanged.");updateProgress("A board image has no source",0,"error");return;}
        const image = new Image();
        image.crossOrigin="anonymous";
        image.src=imageSource;
        try{
          await image.decode();
          assertExportActive();
        }catch{
          setStatus("A board image could not be decoded for export. No image was silently omitted; your board is unchanged.");
          updateProgress("A board image could not be decoded",0,"error");
          return;
        }
        if(!image.naturalWidth||!image.naturalHeight){setStatus("A board image is unavailable for export. Your board is unchanged; retry after reconnecting.");updateProgress("A board image is unavailable",0,"error");return;}
        const width = canvas.width * 112 / previewStageWidth * (item.size ?? 1) * (item.imageWidth??1);
        const height = canvas.height * 112 / previewStageHeight * (item.size ?? 1) * (item.imageHeight??1);
        context.save();
        context.translate(x,y);
        context.rotate((item.rotation ?? 0) * Math.PI / 180);
        context.scale(item.flipX?-1:1,item.flipY?-1:1);
        const cropZoom=Math.max(1,Math.min(3,item.cropZoom??1));
        const fitScale=isCharacterAsset||cropZoom>1?Math.max(width/image.naturalWidth,height/image.naturalHeight):Math.min(width/image.naturalWidth,height/image.naturalHeight);
        const baseDrawWidth=image.naturalWidth*fitScale,baseDrawHeight=image.naturalHeight*fitScale;
        const drawWidth=baseDrawWidth*cropZoom,drawHeight=baseDrawHeight*cropZoom;
        const defaultCrop=item.assetCropMode==="left-top"?{x:0,y:0}:item.assetCropMode==="center-top"?{x:.5,y:0}:item.assetCropMode==="split-left"?{x:.25,y:.5}:item.assetCropMode==="split-right"?{x:.75,y:.5}:{x:.5,y:.5};
        const cropX=clamp(item.cropX??defaultCrop.x,0,1),cropY=clamp(item.cropY??defaultCrop.y,0,1);
        const drawX=-width/2+(width-baseDrawWidth)*cropX*cropZoom,drawY=-height/2+(height-baseDrawHeight)*cropY*cropZoom;
        const verificationCanvas=document.createElement("canvas");verificationCanvas.width=32;verificationCanvas.height=32;
        const verificationContext=verificationCanvas.getContext("2d");
        if(!verificationContext){setStatus("Image export verification is unavailable. Your board is unchanged.");updateProgress("Image validation is unavailable",0,"error");return;}
        try{
          verificationContext.drawImage(image,0,0,32,32);
          const verificationBlob=await new Promise<Blob|null>(resolve=>verificationCanvas.toBlob(resolve,"image/png"));
          if(!verificationBlob||verificationBlob.size<=0){setStatus("A board image failed raster verification. Export stopped; your board is unchanged.");updateProgress("A board image failed validation",0,"error");return;}
          const verifiedBitmap=await createImageBitmap(verificationBlob);
          const verified=verifiedBitmap.width===32&&verifiedBitmap.height===32;verifiedBitmap.close();
          if(!verified){setStatus("A board image failed raster verification. Export stopped; your board is unchanged.");updateProgress("A board image failed validation",0,"error");return;}
        }catch{setStatus("A board image failed raster verification. Export stopped; your board is unchanged.");updateProgress("A board image failed validation",0,"error");return;}
        context.beginPath();context.rect(-width/2,-height/2,width,height);context.clip();
        context.drawImage(image,drawX,drawY,drawWidth,drawHeight);
        context.restore();
        continue;
      }
      if (item.kind === "route" || item.kind === "draw") {
        const points=item.points??[];
        if(points.length<2)continue;
        const setDash=(dash?:string)=>{
          if(dash==="dashed")context.setLineDash([12*scale,8*scale]);
          else if(dash==="dotted")context.setLineDash([2*scale,8*scale]);
          else if(dash==="dash-dot")context.setLineDash([12*scale,6*scale,2*scale,6*scale]);
          else context.setLineDash([]);
        };
        const drawArrow=(point:{x:number;y:number},angle:number,color:string)=>{
          const px=point.x*canvas.width,py=point.y*canvas.height,size=12*scale;
          context.setLineDash([]);context.beginPath();context.moveTo(px,py);
          context.lineTo(px-size*Math.cos(angle-.48),py-size*Math.sin(angle-.48));
          context.lineTo(px-size*Math.cos(angle+.48),py-size*Math.sin(angle+.48));
          context.closePath();context.fillStyle=color;context.fill();
        };
        const drawSegment=(previous:{x:number;y:number},point:{x:number;y:number},segmentIndex:number)=>{
          const style=item.kind==="route"?(item.segmentStyles?.[segmentIndex]??{}):{};
          const color=style.color??item.color??"#72d8ee";
          context.save();context.beginPath();context.moveTo(previous.x*canvas.width,previous.y*canvas.height);
          if(item.variant==="orthogonal"){
            context.lineTo(point.x*canvas.width,previous.y*canvas.height);
            context.lineTo(point.x*canvas.width,point.y*canvas.height);
          }else if(item.variant==="curved"){
            context.quadraticCurveTo((previous.x+point.x)*canvas.width/2,(previous.y+point.y)*canvas.height/2-22*scale,point.x*canvas.width,point.y*canvas.height);
          }else context.lineTo(point.x*canvas.width,point.y*canvas.height);
          context.strokeStyle=color;context.globalAlpha=style.opacity??item.opacity??1;
          context.lineWidth=Math.max(2,(style.width??item.width??3)*scale);
          context.lineCap="round";context.lineJoin="round";setDash(style.dash??item.dash);context.stroke();
          if(item.kind==="route"&&item.arrowhead!==false){
            const direction=style.direction??item.direction??"forward";
            const angle=Math.atan2((point.y-previous.y)*canvas.height,(point.x-previous.x)*canvas.width);
            if(item.segmentStyles?.length){
              if(direction==="forward"||direction==="both")drawArrow(point,angle,color);
              if(direction==="reverse"||direction==="both")drawArrow(previous,angle+Math.PI,color);
            }else{
              if(segmentIndex===points.length-2&&(direction==="forward"||direction==="both"))drawArrow(point,angle,color);
              if(segmentIndex===0&&(direction==="reverse"||direction==="both"))drawArrow(previous,angle+Math.PI,color);
            }
          }
          context.restore();
        };
        if(item.kind==="route"&&item.segmentStyles?.length){
          for(let index=1;index<points.length;index++)drawSegment(points[index-1],points[index],index-1);
        }else{
          for(let index=1;index<points.length;index++)drawSegment(points[index-1],points[index],index-1);
        }
        continue;
      }
      if (item.kind === "shape" || item.kind === "zone") {
        const points=item.points??[];
        const first=points[0]??{x:item.x,y:item.y};
        const second=points[1]??first;
        const left=Math.min(first.x,second.x)*canvas.width;
        const top=Math.min(first.y,second.y)*canvas.height;
        const width=Math.max(1,Math.abs(second.x-first.x)*canvas.width);
        const height=Math.max(1,Math.abs(second.y-first.y)*canvas.height);
        context.save();
        context.translate(x,y);context.rotate((item.rotation??0)*Math.PI/180);context.translate(-x,-y);
        context.beginPath();
        if(item.shape==="polygon"&&points.length>=3){
          context.moveTo(points[0].x*canvas.width,points[0].y*canvas.height);
          for(const point of points.slice(1))context.lineTo(point.x*canvas.width,point.y*canvas.height);
          context.closePath();
        } else if(item.shape==="rectangle"||item.shape==="rounded-rectangle"){
          context.roundRect(left,top,width,height,item.shape==="rounded-rectangle"?12*scale:0);
        } else if(item.shape==="triangle"){
          context.moveTo(left+width/2,top);context.lineTo(left+width,top+height);context.lineTo(left,top+height);context.closePath();
        } else {
          context.ellipse((first.x+second.x)*canvas.width/2,(first.y+second.y)*canvas.height/2,Math.max(1,width/2),Math.max(1,height/2),0,0,Math.PI*2);
        }
        context.globalAlpha=item.opacity??.2;
        context.fillStyle=item.fill??"#72d8ee";
        context.fill();
        context.globalAlpha=1;
        context.strokeStyle=item.color??"#72d8ee";
        context.lineWidth=Math.max(2,(item.width??3)*scale);
        context.stroke();
        context.restore();
        continue;
      }
      if (item.kind === "text") {
        context.save();
        context.translate(x,y);context.rotate((item.rotation??0)*Math.PI/180);context.translate(-x,-y);
        context.font = "700 " + Math.max(18,(item.fontSize??14)*scale) + "px Arial, sans-serif";
        const labelWidth=context.measureText(item.label).width;
        const resolvedLabel=resolvedLabelPositions.get(item.id);
        const labelX=resolvedLabel?resolvedLabel.x*canvas.width:clamp(x+14*scale,8*scale,canvas.width-labelWidth-8*scale);
        const labelY=resolvedLabel?resolvedLabel.y*canvas.height:clamp(y-12*scale,20*scale,canvas.height-8*scale);
        if(item.fill&&item.variant!=="plain"&&item.variant!=="heading"){
          context.fillStyle=item.fill;context.fillRect(labelX-7*scale,labelY-20*scale,labelWidth+14*scale,28*scale);
        }
        context.lineWidth=Math.max(3,4*scale);
        context.strokeStyle="rgba(5,8,16,.92)";
        context.fillStyle=item.color??"#f4fbff";
        context.strokeText(item.label,labelX,labelY);
        context.fillText(item.label,labelX,labelY);
        context.restore();
        continue;
      }
      const radius=Math.max(12,17*scale*(item.kind==="player"?item.size??1:1));
      if(item.kind==="marker"){
        const definition=TACTICAL_MARKERS.find(marker=>marker.id===item.variant)??TACTICAL_MARKERS[1];
        context.save();context.beginPath();
        for(let side=0;side<6;side++){const angle=-Math.PI/2+side*Math.PI/3,px=x+Math.cos(angle)*radius,py=y+Math.sin(angle)*radius;if(side===0)context.moveTo(px,py);else context.lineTo(px,py);}
        context.closePath();context.fillStyle=definition.fill;context.strokeStyle=definition.stroke;context.lineWidth=Math.max(2,1.8*scale);context.fill();context.stroke();
        context.beginPath();context.arc(x,y,radius*.51,0,Math.PI*2);context.strokeStyle=definition.stroke;context.globalAlpha=.55;context.lineWidth=Math.max(1,scale);context.stroke();context.globalAlpha=1;
        context.fillStyle="#f4fbff";context.font="800 "+Math.max(9,11*scale)+"px Arial, sans-serif";context.textAlign="center";context.textBaseline="middle";context.fillText(definition.symbol,x,y+1*scale);context.restore();
      }else{
        context.save();context.beginPath();
        if(item.kind==="pin"&&item.pinType==="DANGER"){
          context.moveTo(x,y-radius);context.lineTo(x+radius,y+radius*.78);context.lineTo(x-radius,y+radius*.78);context.closePath();
        }else if(item.kind==="pin"&&item.pinType==="HOLD"){
          for(let side=0;side<6;side++){const angle=-Math.PI/2+side*Math.PI/3,px=x+Math.cos(angle)*radius,py=y+Math.sin(angle)*radius;if(side===0)context.moveTo(px,py);else context.lineTo(px,py);}context.closePath();
        }else context.arc(x,y,radius,0,Math.PI*2);
        context.fillStyle=item.kind==="player"?"#70d8ed":item.pinType==="DANGER"?"#ff8999":item.pinType==="HOLD"?"#9b86f4":"#79d9b2";
        context.fill();context.lineWidth=Math.max(2,3*scale);context.strokeStyle="#07101c";context.stroke();
        if(item.kind==="pin"){
          context.fillStyle="#07101c";context.font="900 "+Math.max(10,14*scale)+"px Arial, sans-serif";context.textAlign="center";context.textBaseline="middle";
          context.fillText(item.pinType==="DANGER"?"⚠":item.pinType==="HOLD"?"⬟":"⚑",x,y+1*scale);
        }
        if(item.kind==="player"){
          const member=snapshotMembers.find(candidate=>candidate.user_id===item.playerId);
          const playerTag=member?.player_number?"P"+member.player_number:item.label.slice(0,1).toUpperCase();
          context.fillStyle="#07101c";context.font="900 "+Math.max(10,13*scale)+"px Arial, sans-serif";context.textAlign="center";context.textBaseline="middle";context.fillText(playerTag,x,y+1*scale);
        }
        context.restore();
      }
      const label=item.kind==="player"?(snapshotPlayerLabelVisibleId===item.id?item.label:""):item.kind==="marker"?item.label:item.kind==="pin"?(item.pinType==="HOLD"?"Hold":item.pinType==="DANGER"?"Danger":"Plan"):"";
      if(label){
        context.font="800 "+Math.max(13,15*scale)+"px Arial, sans-serif";
        const labelWidth=context.measureText(label).width;
        const resolvedLabel=resolvedLabelPositions.get(item.id);
        const labelX=resolvedLabel?resolvedLabel.x*canvas.width:clamp(x+radius+7*scale,8*scale,canvas.width-labelWidth-8*scale);
        const labelY=resolvedLabel?resolvedLabel.y*canvas.height:clamp(y+5*scale,20*scale,canvas.height-8*scale);
        context.lineWidth=Math.max(3,4*scale);context.strokeStyle="rgba(5,8,16,.94)";context.fillStyle="#ffffff";
        context.strokeText(label,labelX,labelY);context.fillText(label,labelX,labelY);
      }
    }
    updateProgress("Finishing tactical annotations…",58);
    const detailPages:HTMLCanvasElement[]=[];
    if(requestedLayout==="smart"&&exportRegions.length){
      updateProgress("Composing regional detail views…",60);
      for(let index=0;index<exportRegions.length;index++){
        detailPages.push(createStratMeetDetailPageFromCommands(canvas,exportDrawingRecorder.commands,exportRegions[index],map.name,index+2));
        assertExportActive();
        await new Promise<void>(resolve=>{if(typeof requestAnimationFrame==="function")requestAnimationFrame(()=>resolve());else setTimeout(resolve,0);});
        updateProgress("Composing regional detail views…",60+Math.round(18*((index+1)/exportRegions.length)));
      }
      // The detail pages now own their rendered pixels; release recorded image
      // and path references before file encoding to keep mobile memory bounded.
      exportDrawingRecorder.commands.length=0;
    }else{
      updateProgress("Composing export layout…",78);
    }
    let exportBaseCanvas=canvas;
    if(requestedLayout==="current"){
      const crop=exportViewportSnapshot;
      if(!crop)throw new Error("The current visible map area could not be measured safely.");
      exportBaseCanvas=cropStratMeetCanvasToViewport(canvas,crop);
    }
    const overviewPage=requestedLayout==="smart"
      ?createStratMeetOverviewPage(canvas,exportRegions,map.name)
      :requestedLayout==="current"?exportBaseCanvas:canvas;
    const pdfPages=requestedLayout==="smart"?[overviewPage,...detailPages]:[overviewPage];
    const renderedPageIssues=pdfPages.flatMap(page=>validateStratMeetRenderedPage(page,requestedLayout==="smart"?8:0));
    if(renderedPageIssues.length)throw new Error(renderedPageIssues.map(issue=>issue.message).join(" "));
    let completeImage:HTMLCanvasElement|null=null;
    let completeImageSegmented=false;
    if(requestedFormat==="complete-image"){
      try{
        completeImage=requestedLayout==="smart"
          ?composeStratMeetSmartPng(overviewPage,detailPages,useCompressed?Math.max(1024,canvas.width):Math.max(2048,canvas.width),exportRegions,map.name)
          :overviewPage;
      }catch(error){
        if(error instanceof Error&&error.message.includes("exceeds the safe single-image size")){
          // Preserve full detail by packaging the overview and regional pages
          // as individually lossless PNGs rather than silently downscaling.
          completeImageSegmented=true;
        }else throw error;
      }
    }
    if(completeImage){
      const imageIssues=validateStratMeetRenderedPage(completeImage,requestedLayout==="smart"?8:0);
      if(imageIssues.length)throw new Error(imageIssues.map(issue=>issue.message).join(" "));
    }
    if(previewOnly){
      const previewCanvases=requestedFormat==="complete-image"&&!completeImageSegmented?[completeImage!]:pdfPages;
      updateProgress("Preparing your preview…",96);
      const firstPage=previewCanvases[0];
      const previewBlob=await new Promise<Blob|null>((resolve,reject)=>{try{firstPage.toBlob(resolve,"image/png");}catch(error){reject(error);}});
      if(!previewBlob||previewBlob.size<=0||previewBlob.type!=="image/png")throw new Error("The export preview could not be prepared.");
      const bitmap=await createImageBitmap(previewBlob);
      const valid=bitmap.width===firstPage.width&&bitmap.height===firstPage.height;bitmap.close();
      if(!valid)throw new Error("The export preview failed image validation.");
      const nextPreviewUrl=URL.createObjectURL(previewBlob);
      if(exportPreviewUrlRef.current)URL.revokeObjectURL(exportPreviewUrlRef.current);
      exportPreviewUrlRef.current=nextPreviewUrl;
      setExportPreviewSnapshotKey(JSON.stringify({mapId:map.id,layers:registeredExportLayers.map(layer=>({id:layer.id,mapId:layer.mapId,implemented:layer.implemented,visible:layer.visible,dataAvailable:layer.dataAvailable,exportSupported:layer.exportSupported,renderer:layer.renderer,objects:layer.objects})),objects:exportObjects,legend:snapshotLegend.filter(item=>item.visible&&item.includeInExport).sort((a,b)=>a.order-b.order),format:requestedFormat,layout:requestedLayout,compressed:useCompressed,currentViewport:exportViewportSnapshot,regionOverrides:{split:snapshotSplitRegionIds,merge:snapshotMergeGroups}}));
      setExportPreviewCanvases(previewCanvases);setExportPreviewUrl(nextPreviewUrl);
      setExportPreviewIndex(0);setExportPreviewZoom(1);setExportPreviewOpen(true);setExportStudioOpen(false);setExportProgress(null);
      setStatus("Tactical export preview is ready.");
      return;
    }
    let outputBlob:Blob|null=null;
    const outputFilename="strat-meet-"+map.id+(requestedLayout==="smart"?"-tactical":requestedLayout==="current"?"-current-view":"-overview")+(requestedFormat==="pdf"?".pdf":requestedFormat==="png-pages"?"-pages.zip":completeImageSegmented?"-complete-tiles.zip":"-complete.png");
    assertExportActive();
    updateProgress("Preparing high-resolution export…",80);
    if(requestedFormat==="pdf"){
      outputBlob=await createStratMeetPdfBlob(pdfPages,(completed,total)=>{assertExportActive();updateProgress("Preparing presentation pages…",80+Math.round(12*(completed/total)));},abortController.signal);
      updateProgress("Validating final export…",94);
      const bytes=new Uint8Array(await outputBlob.slice(0,8).arrayBuffer());
      if(outputBlob.size<32||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw new Error("The generated PDF did not pass file validation.");
    }else if(requestedFormat==="png-pages"){
      outputBlob=await createStratMeetPngPagesZip(pdfPages,(completed,total)=>{assertExportActive();updateProgress("Preparing image pages…",80+Math.round(12*(completed/total)));},abortController.signal);
      updateProgress("Validating final export…",94);
      if(!outputBlob||outputBlob.size<=0||outputBlob.type!=="application/zip")throw new Error("PNG pages archive could not be prepared.");
      const archiveIssues=await validateStratMeetPngArchive(outputBlob,pdfPages.length);
      if(archiveIssues.length)throw new Error(archiveIssues.map(issue=>issue.message).join(" "));
    }else if(completeImageSegmented){
      outputBlob=await createStratMeetPngPagesZip(pdfPages,(completed,total)=>{assertExportActive();updateProgress("Preparing full-resolution image tiles…",80+Math.round(12*(completed/total)));},abortController.signal);
      updateProgress("Validating final export…",94);
      if(!outputBlob||outputBlob.size<=0||outputBlob.type!=="application/zip")throw new Error("The segmented complete image could not be prepared.");
      const archiveIssues=await validateStratMeetPngArchive(outputBlob,pdfPages.length);
      if(archiveIssues.length)throw new Error(archiveIssues.map(issue=>issue.message).join(" "));
    }else{
      const outputCanvas=completeImage??overviewPage;
      outputBlob=await new Promise<Blob|null>((resolve,reject)=>{try{outputCanvas.toBlob(resolve,"image/png");}catch(error){reject(error);}});
      updateProgress("Validating final export…",94);
      if(!outputBlob||outputBlob.size<=0||outputBlob.type!=="image/png")throw new Error("Complete tactical image could not be encoded.");
      const bitmap=await createImageBitmap(outputBlob);
      const valid=bitmap.width===outputCanvas.width&&bitmap.height===outputCanvas.height;
      bitmap.close();
      if(!valid)throw new Error("Complete tactical image failed dimension validation.");
    }
    if(!outputBlob||outputBlob.size<=0)throw new Error("The export file is empty.");
    const mimeType=requestedFormat==="pdf"?"application/pdf":requestedFormat==="png-pages"||completeImageSegmented?"application/zip":"image/png";
    assertExportActive();
    const file=new File([outputBlob],outputFilename,{type:mimeType});
    updateProgress("Preparing final preview…",96);
    const readyCanvas=requestedFormat==="complete-image"&&completeImage?completeImage:pdfPages[0];
    // Capture the ready preview before releasing the large render surfaces.
    const readyPreviewWidth=readyCanvas.width,readyPreviewHeight=readyCanvas.height;
    const readyPreviewBlob=await new Promise<Blob|null>((resolve,reject)=>{try{readyCanvas.toBlob(resolve,"image/png");}catch(error){reject(error);}});
    assertExportActive();
    if(!readyPreviewBlob||readyPreviewBlob.size<=0||readyPreviewBlob.type!=="image/png")throw new Error("The final export preview could not be prepared.");
    const readyBitmap=await createImageBitmap(readyPreviewBlob);
    const readyPreviewValid=readyBitmap.width===readyPreviewWidth&&readyBitmap.height===readyPreviewHeight;readyBitmap.close();
    if(!readyPreviewValid)throw new Error("The final export preview failed validation.");
    // Release large page canvases only after both the export file and its ready
    // preview have been encoded and dimension-checked.
    for(const page of new Set([...pdfPages,...detailPages,...(completeImage?[completeImage]:[]),exportBaseCanvas,canvas])){
      try{page.width=1;page.height=1;}catch{}
    }
    const readyPreviewUrl=URL.createObjectURL(readyPreviewBlob);
    exportReadyPreviewUrlRef.current=readyPreviewUrl;
    let persistenceWarning:string|null=null;
    if(persistentJobId&&supabase){
      await exportJobWriteRef.current;
      const contentType=requestedFormat==="pdf"?"application/pdf":requestedFormat==="png-pages"||completeImageSegmented?"application/zip":"image/png";
      try{
        const saved=await persistStratMeetExportArtifact(supabase!,persistentJobId,userId,outputBlob,outputFilename,contentType);
        const completedJob:StratMeetExportJob={id:persistentJobId!,session_id:liveMeetingActive?liveSessionId:null,map_id:map.id,format:requestedFormat,layout:requestedLayout,status:"complete",progress:100,stage:"Export saved",file_name:outputFilename,content_type:contentType,artifact_path:saved.path,artifact_size:outputBlob!.size,error_message:null,snapshot:{},created_at:new Date().toISOString(),completed_at:new Date().toISOString()};
        setExportJobHistory(current=>[completedJob,...current.filter(job=>job.id!==persistentJobId)].slice(0,8));
      }catch(error){
        persistenceWarning=error instanceof Error?error.message:"Secure export history could not be saved.";
        void updateStratMeetExportJob(supabase!,persistentJobId,userId,{status:"failed",progress:94,stage:"Local export ready · secure save failed",error_message:persistenceWarning}).catch(()=>{});
        setExportJobHistory(current=>current.map(job=>job.id===persistentJobId?{...job,status:"failed",progress:94,stage:"Local export ready · secure save failed",error_message:persistenceWarning}:job));
      }
    }
    setExportReadyInfo({
      file,filename:outputFilename,
      format:requestedFormat==="pdf"?"PDF":requestedFormat==="png-pages"?"PNG Pages":completeImageSegmented?"Complete Tactical Image · Segmented PNG":"Complete Tactical Image",
      pages:pdfPages.length,previewUrl:readyPreviewUrl,exportId,mapName:map.name,
      generation:registeredExport?.generation,sequence:registeredExport?.sequence,
    });
    setStatus(persistenceWarning?"Your export is ready on this device. Secure export history could not be saved: "+persistenceWarning:"Your tactical plan is ready. Save or share the validated export when you are ready.");
    updateProgress("Export ready",100,"complete");
  } catch(error) {
    const cancelled=abortController.signal.aborted||(error instanceof Error&&error.name==="AbortError");
    if(cancelled){
      const message="Export cancelled. Your board remains unchanged.";
      setStatus(message);
      updateProgress("Export cancelled",0,"cancelled","No incomplete file was saved.");
    }else{
      const message=error instanceof Error?error.message:"Export could not be completed.";
      setStatus(message+" Your shared board remains unchanged. Retry when ready.");
      updateProgress("Export couldn’t be completed",0,"error",message);
    }
  } finally {
    if(exportAbortControllerRef.current===abortController)exportAbortControllerRef.current=null;
    exportBusyRef.current=false;
  }
  }, [annotations, map, imageAssetUrls, legendItems, members, liveMeetingActive, liveSessionId, teamId, userId, pendingExport, exportCompressed, exportFormat, exportLayout, exportSplitRegionIds, exportMergeGroups]);
  const resumeSavedExport=async(job:StratMeetExportJob)=>{
    if(!supabase)return;
    try{
      const saved=await getStratMeetExportJobSnapshot(supabase!,job.id,userId);
      if(!saved.snapshot||typeof saved.snapshot!=="object")throw new Error("This export has no recoverable snapshot. Start a new export from the current board.");
      await runTacticalExport(Boolean(saved.snapshot.compressed),saved.format,saved.layout,false,saved);
    }catch(error){setStatus(error instanceof Error?error.message:"The saved export could not be resumed.");}
  };

  const saveOrShareTacticalExport=useCallback(async()=>{
    const ready=exportReadyInfo;
    if(!ready||exportHandoffBusy)return;
    setExportHandoffBusy(true);
    try{
      let handedOff=false;
      if(navigator.share&&navigator.canShare?.({files:[ready.file]})){
        try{
          await navigator.share({files:[ready.file],title:"Strat Meet · "+ready.mapName});
          handedOff=true;
        }catch(error){
          if(error instanceof Error&&error.name==="AbortError"){
            setStatus("Sharing was cancelled. Your export is still ready.");
            return;
          }
        }
      }
      if(!handedOff){
        const url=URL.createObjectURL(ready.file);
        const link=document.createElement("a");
        link.href=url;link.download=ready.filename;link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),1000);
        handedOff=true;
      }
      if(ready.generation!==undefined&&ready.sequence!==undefined){
        setPendingExport({id:ready.exportId,generation:ready.generation,sequence:ready.sequence,filename:ready.filename,handoffCompleted:true});
        
      }
      setStatus(handedOff?"Export handoff started. Check Downloads or the selected share destination; device Gallery storage is not independently verified.":"Export is ready.");
    }catch(error){
      setStatus(error instanceof Error?error.message:"The export could not be handed off. It remains available to retry.");
    }finally{setExportHandoffBusy(false);}
  },[exportReadyInfo,exportHandoffBusy]);

  useEffect(() => {
    if (!annotationLabelVisibleId) return;
    const timer = window.setTimeout(() => setAnnotationLabelVisibleId(null), 2200);
    return () => window.clearTimeout(timer);
  }, [annotationLabelVisibleId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target=event.target as HTMLElement|null;
      if(target&&(target.tagName==="INPUT"||target.tagName==="TEXTAREA"||target.isContentEditable))return;
      const viewportActive=!!target?.closest(".strat-map-viewport")||!!document.activeElement?.closest(".strat-map-viewport")||pointerInsideViewportRef.current||pointersRef.current.size>0;
      if(event.code==="Space"&&viewportActive){event.preventDefault();spacePanRef.current=true;return;}
      if(event.key==="Escape"&&viewportActive){event.preventDefault();cancelPointerGestures();setRouteDraft([]);setShapeDraft([]);setSelectedId(null);setSelectedIds([]);setMoreToolsOpen(false);setTool("select");return;}
      if(!target?.closest(".strat-map-viewport"))return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"){event.preventDefault();if(event.shiftKey)redoAnnotations();else undoAnnotations();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="y"){event.preventDefault();redoAnnotations();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="c"){event.preventDefault();copySelected();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="v"){event.preventDefault();pasteClipboard();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="d"){event.preventDefault();duplicateSelected();return;}
      if(event.key==="Delete"||event.key==="Backspace"){if(selectedIds.length&&canEditCanvas){event.preventDefault();removeSelected();}return;}
      const shortcuts:Record<string,Tool>={v:"select",h:"pan",r:"route",p:"draw",b:"brush",u:"highlighter",a:"arrow",s:"shape",z:"zone",m:"marker",i:"image",t:"text",e:"eraser"};
      const next=shortcuts[event.key.toLowerCase()];
      if(next&&!event.ctrlKey&&!event.metaKey&&canEditCanvas){setTool(next);if(next==="route")setRouteDraft([]);if(next==="shape"||next==="zone")setShapeDraft([]);}
    };
    const onKeyUp=(event:KeyboardEvent)=>{if(event.code==="Space")spacePanRef.current=false;};
    window.addEventListener("keydown",onKeyDown);
    window.addEventListener("keyup",onKeyUp);
    return()=>{
      window.removeEventListener("keydown",onKeyDown);
      window.removeEventListener("keyup",onKeyUp);
      spacePanRef.current=false;
    };
  },[annotations,selected,selectedIds,canEditCanvas,cancelPointerGestures]);

  // Keep lifecycle cancellation listeners stable while annotations and selection rerender.
  useEffect(()=>{
    const cancelOnBlur=()=>{pointerInsideViewportRef.current=false;cancelPointerGestures();};
    const cancelWhenHidden=()=>{if(document.visibilityState!=="visible"){pointerInsideViewportRef.current=false;cancelPointerGestures();}};
    window.addEventListener("blur",cancelOnBlur);
    document.addEventListener("visibilitychange",cancelWhenHidden);
    return()=>{window.removeEventListener("blur",cancelOnBlur);document.removeEventListener("visibilitychange",cancelWhenHidden);};
  },[cancelPointerGestures]);

  const handleRemoteBoardClear=useCallback(()=>{
    cancelPointerGestures();
    clearRouteDraftPreview();
    clearShapeDraftPreview();
    setRouteDraft([]);
    setShapeDraft([]);
    setEphemeralEvents([]);
  },[cancelPointerGestures,clearRouteDraftPreview,clearShapeDraftPreview]);

  const clearCurrentMap = async() => {
    if(!canEditCanvas||clearBusyRef.current)return;
    clearBusyRef.current=true;setClearBusy(true);
    try{
      if(imageUploadControllerRef.current||imageUploadRetryRef.current)cancelImageUpload();
      if(liveMeetingActive){
        // Temporary cursors, pen strokes, routes and shape drafts are Realtime-only;
        // clear their visible state for every connected participant before deleting committed objects.
        ephemeralPublisherRef.current({event_type:"clear-previews",x:0,y:0});
        setEphemeralEvents([]);
        commitAnnotations(()=>[]);
        setStatus("Shared board cleared for everyone. The original map is untouched; temporary previews and committed map objects were cleared.");
      }else{
        // Preserve internal legend/layer metadata only. Every visible item, including locked
        // and hidden-layer objects, is removed so Clear always means a truly blank map.
        commitAnnotations(current=>current.filter(item=>!isStratMeetBoardObject(item)));
        setStatus("Map cleared. The original map is restored with no tactical items.");
      }
      undoStackRef.current=[];redoStackRef.current=[];
      setSelectedId(null);setSelectedIds([]);
      clearRouteDraftPreview();clearShapeDraftPreview();setRouteDraft([]);setShapeDraft([]);
      setSelectionBox(null);setSelectionLasso([]);setContextMenu(null);
      setImageDraft(null);setImageDraftName("");setTool("select");setMoreToolsOpen(false);
      setZoom(1);setOffset({x:0,y:0});cameraStateRef.current={zoom:1,offset:{x:0,y:0}};
      setPendingExport(null);setClearConfirmOpen(false);
    }catch(error){setStatus(error instanceof Error?error.message:"The map could not be cleared. Nothing was changed.");}
    finally{clearBusyRef.current=false;setClearBusy(false);}
  };

  const replaceSelectedImage=async(file?:File)=>{
    if(!file||!selected||selected.kind!=="image"||!canEditCanvas)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>4*1024*1024){setStatus("Choose a PNG, JPG or WebP image under 4 MB.");return;}
    try{
      if(liveMeetingActive){
        const uploader=assetUploaderRef.current;if(!uploader)throw new Error("Reconnect to replace a shared image.");
        const controller=new AbortController();imageUploadControllerRef.current=controller;setImageUploadBusy(true);
        try{
          const uploaded=await uploader(file,controller.signal);
          if(controller.signal.aborted){await uploaded.cleanup?.();throw new DOMException("Image replacement cancelled.","AbortError");}
          setImageAssetUrls(current=>({...current,[uploaded.asset_path]:uploaded.signed_url}));
          commitAnnotations(items=>items.map(item=>{if(item.id!==selected.id)return item;const next={...item,asset_path:uploaded.asset_path,label:file.name.slice(0,48),imageAlt:file.name.slice(0,100)};delete next.imageData;return next;}));
        }finally{if(imageUploadControllerRef.current===controller){imageUploadControllerRef.current=null;setImageUploadBusy(false);}}
      }else{
        const bitmap=await createImageBitmap(file),scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
        const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        const context=canvas.getContext("2d");if(!context)throw new Error("Image processing is unavailable.");
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        let data=canvas.toDataURL("image/webp",.84);if(data.length>480000)data=canvas.toDataURL("image/webp",.68);
        if(data.length>480000)throw new Error("This image is too detailed. Choose a smaller image.");
        commitAnnotations(items=>items.map(item=>{if(item.id!==selected.id)return item;const next={...item,imageData:data,label:file.name.slice(0,48),imageAlt:file.name.slice(0,100)};delete next.asset_path;return next;}));
      }
      setStatus("Image replaced.");
    }catch(error){setStatus(error instanceof Error?error.message:"Image replacement failed.");}
  };
  const updateSelected = (patch: Partial<Annotation>) => {
    if (!selected || !canEditCanvas) return;
    const unlocking=Object.keys(patch).length===1&&patch.locked===false;
    if(selected.locked&&!unlocking){setStatus("This object is locked. Unlock it before editing.");return;}
    commitAnnotations((current) => current.map((item) => item.id === selected.id ? { ...item, ...patch } : item));
  };

  const removeSelected = () => {
    if (!canEditCanvas) return;
    const ids=selectedIds.length?selectedIds:(selected?[selected.id]:[]);
    const removable=annotations.filter(item=>ids.includes(item.id)&&!item.locked).map(item=>item.id);
    if(!removable.length){setStatus("Unlock the selected object before removing it.");return;}
    commitAnnotations((current) => current.filter((item) => !removable.includes(item.id)));
    setSelectedIds(current=>current.filter(id=>!removable.includes(id)));
    setSelectedId(current=>removable.includes(current??"")?null:current);
    if(removable.length<ids.length)setStatus("Unlocked objects removed. Locked objects were preserved.");
  };
  const duplicateSelected = () => {
    if (!canEditCanvas) return;
    const ids=selectedIds.length?selectedIds:(selected?[selected.id]:[]);
    const copies=duplicateTacticalObjects(annotations,ids,makeId,.025) as Annotation[];
    if(!copies.length){setStatus("Select at least one unlocked object to duplicate.");return;}
    if(annotations.length+copies.length>250){setStatus("Map limit reached · remove an object before duplicating.");return;}
    commitAnnotations((current) => [...current, ...copies]);
    setSelectedId(copies[0].id);setSelectedIds(copies.map(item=>item.id));
    setStatus(copies.length===1?"Object duplicated with its layer and geometry.":`${copies.length} objects duplicated with their grouping and layer properties.`);
  };

  const copySelected=()=>{
    const ids=selectedIds.length?selectedIds:(selected?[selected.id]:[]);
    const copied=copyTacticalObjects(annotations,ids) as Annotation[];
    if(!copied.length){setStatus("Select at least one unlocked object to copy.");return;}
    clipboardRef.current=copied;
    setStatus(copied.length===1?"Object copied to the Strat Meet clipboard.":copied.length+" objects copied with their group, layer and image metadata.");
  };
  const pasteClipboard=()=>{
    if(!canEditCanvas||!clipboardRef.current.length)return;
    const copies=pasteTacticalObjects(clipboardRef.current,makeId,.025) as Annotation[];
    if(!copies.length)return;
    if(annotations.length+copies.length>250){setStatus("Map limit reached · remove an object before pasting.");return;}
    commitAnnotations(items=>[...items,...copies]);setSelectedId(copies[0].id);setSelectedIds(copies.map(item=>item.id));
    setStatus(copies.length===1?"Object pasted with a fresh identity.":copies.length+" objects pasted with remapped group identities.");
  };

  const joinSelectedRoutes=()=>{
    const routes=annotations.filter(item=>selectedIds.includes(item.id)&&item.kind==="route");
    if(routes.length!==2){setStatus("Select exactly two routes to join.");return;}
    const [originalA,originalB]=routes;
    if((originalA.points??[]).length<2||(originalB.points??[]).length<2){setStatus("Both routes need at least two waypoints.");return;}
    const candidates=[
      {a:originalA,b:originalB},
      {a:originalA,b:reverseRouteAnnotation(originalB)},
      {a:reverseRouteAnnotation(originalA),b:originalB},
      {a:reverseRouteAnnotation(originalA),b:reverseRouteAnnotation(originalB)},
    ].map(candidate=>({...candidate,distance:Math.hypot(
      (candidate.a.points??[]).at(-1)!.x-(candidate.b.points??[])[0].x,
      (candidate.a.points??[]).at(-1)!.y-(candidate.b.points??[])[0].y,
    )})).sort((a,b)=>a.distance-b.distance);
    const best=candidates[0];
    if(best.distance>.04){setStatus("Move the closest route endpoints nearer before joining.");return;}
    const styleFor=(route:Annotation)=>Array.from({length:Math.max(0,(route.points??[]).length-1)},(_,index)=>{
      const style=route.segmentStyles?.[index]??{};
      return{color:style.color??route.color,width:style.width??route.width,dash:style.dash??route.dash,opacity:style.opacity??route.opacity,direction:style.direction??route.direction??(route.arrowhead===false?"none":"forward")};
    });
    const aPoints=best.a.points??[],bPoints=best.b.points??[];
    const joined:Annotation={...best.a,id:makeId(),x:aPoints[0].x,y:aPoints[0].y,points:[...aPoints,...bPoints.slice(1)],label:"Joined route",groupId:undefined,segmentStyles:[...styleFor(best.a),...styleFor(best.b)]};
    commitAnnotations(items=>[...items.filter(item=>!selectedIds.includes(item.id)),joined]);
    setSelectedId(joined.id);setSelectedIds([joined.id]);setStatus("Routes joined with endpoint orientation and segment styling preserved.");
  };

  if (screen === "gallery") {
    return (
      <section className="strat-meet">
        <header className="strat-meet-heading strat-gallery-heading strat-library-heading">
          <div className="strat-library-copy"><span className="strat-kicker">STRAT MEET</span><h2>Choose a map</h2><p>Open a map to edit privately. Start a team session only when you need everyone live together.</p></div>
          <span className="strat-map-count">07 MAPS</span>
        </header>
        <StratMeetV2MeetingPanel
          teamId={teamId}
          mapId=""
          userId={userId}
          members={members}
          placement="entry"
          onCursorPublisherReady={registerCursorPublisher}
          onCursorEvent={receiveSharedCursor}
          onOpenMap={(mapId) => {
            const target = STRAT_MEET_MAPS.find(item => item.id === mapId);
            if (target) {
              setAutoJoinLiveMeeting(true);
              setMap(target);
              setScreen("workstation");
            } else {
              setStatus("This meeting uses an unavailable map. Refresh the map library and try again.");
            }
          }}
        />
        {status && <p className="strat-map-gallery-notice" role="status">{status}</p>}
        <div className="strat-map-gallery" onWheel={(event) => { if (window.matchMedia("(min-width: 1101px)").matches && Math.abs(event.deltaY) > Math.abs(event.deltaX)) { event.preventDefault(); event.currentTarget.scrollBy({ left: event.deltaY, behavior: "smooth" }); } }}>
          {STRAT_MEET_MAPS.map((item) => (
            <div className="strat-map-card-shell" key={item.id}>
              <button className="strat-map-card" type="button" aria-label={"Open " + item.name + " map"} onClick={() => openMap(item)}>
                <span className="strat-map-image-wrap"><StratMeetMapAssetCard map={item} /></span>
                <span className="strat-map-card-name">{item.name}</span>
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (screen === "overview" && map) {
    return (
      <section className="strat-meet strat-map-overview">
        <header className="strat-map-overview-header">
          <button className="strat-back-link" type="button" onClick={() => setScreen("gallery")}><span className="strat-icon-back"><StratBackGlyph /></span>All maps</button>
          <div className="strat-map-overview-heading"><span className="strat-kicker">STRAT MEET · FULL MAP</span><h2>{map.name}</h2><p>Personal map board · changes stay on this device</p></div>
          <div className="strat-map-overview-actions">
            <span className="strat-map-overview-index">{String(STRAT_MEET_MAPS.findIndex(item => item.id === map.id) + 1).padStart(2,"0")} <i>/ 07</i></span>
          </div>
        </header>
        <StratMeetV2MeetingPanel
          teamId={teamId}
          mapId={map.id}
          userId={userId}
          members={members}
          placement="map"
          onStartMap={() => void startMapMeeting(map)}
          onOpenMap={(mapId) => {
            const target = STRAT_MEET_MAPS.find(item => item.id === mapId);
            if (target) {
              setAutoJoinLiveMeeting(true);
              setMap(target);
              setMapImageReady(false);
              setScreen("workstation");
            }
          }}
        />
        <StratMeetPersonalEditor map={map} />
      </section>
    );
  }

  if (!map) return null;

  // Keep the currently staged collaboration hooks visible to TypeScript until their panel contracts are wired.
  void registerClearSharedBoard;
  void endedBoardDismissedId;
  void registerAssetUploader;
  void registerEphemeralPublisher;
  void registerSharedFocusPublisher;
  void registerHistoryActions;
  void boardGestureActive;
  void handleStratMeetCameraChange;
  void handleEndedBoardAvailable;

  return (
    <>
    <section className={`strat-meet strat-workstation${liveMeetingActive && !canEditLiveBoard ? " is-live-viewer" : ""}`}>
      <header className="strat-workstation-header">
        <div className="strat-workstation-title">
          <button className="strat-back-link" type="button" disabled={liveMeetingActive && !canEditLiveBoard} onClick={() => { setScreen("gallery"); setSelectedId(null); }}><span className="strat-icon-back"><StratBackGlyph /></span>Maps</button>
          <div><span className="strat-kicker">FULL MAP WORKSTATION</span><h2>{map.name}</h2></div>
        </div>
        <div className="strat-workstation-actions">
          <span className="strat-save-state"><i/>{liveMeetingActive?"Live board":"Cloud + offline autosave"}</span>
          {!isArchivedPreview && canEditCanvas && <button className="strat-clear-button" type="button" onClick={() => setClearConfirmOpen(true)}>{liveMeetingActive?"Clear Board":"Clear Map"}</button>}
          {!liveMeetingActive || canEditLiveBoard ? <button className="strat-export-button" type="button" onClick={() => {setExportProgress(null);setExportStudioOpen(true);}}><span className="strat-icon-export" aria-hidden="true" />Export</button> : null}
        </div>
      </header>
      <StratMeetV2MeetingPanel
        teamId={teamId}
        mapId={map.id}
        userId={userId}
        members={members}
        autoJoin={autoJoinLiveMeeting}
        annotations={annotations}
        onAnnotationsChange={handleV2AnnotationsChange}
        selectedObjectId={selectedId}
        onCursorPublisherReady={registerCursorPublisher}
        onCursorEvent={receiveSharedCursor}
        onEphemeralEventsChange={setEphemeralEvents}
        onEphemeralPublisherReady={registerEphemeralPublisher}
        onJoinedParticipantsChange={handleJoinedParticipantsChange}
        onPlayerStatePublisherReady={registerPlayerStatePublisher}
        onPlayerStateChange={handlePlayerStateChange}
        boardGestureActive={boardGestureActive}
        onBoardClear={handleRemoteBoardClear}
        onMeetingStateChange={handleV2WorkspaceMeetingStateChange}
      />
      {isArchivedPreview&&endedBoard&&<div className="strat-ended-board-banner" role="status"><div><strong>ENDED MEETING PLAN</strong><span>Read-only · export before {new Date(endedBoard.session.board_export_deadline??new Date(new Date(endedBoard.session.ended_at??new Date().toISOString()).getTime()+24*60*60*1000).toISOString()).toLocaleString()}. After this deadline, the shared plan and uploaded images are permanently cleared and cannot be restored from the server.</span></div><div className="strat-ended-board-actions"><button type="button" onClick={()=>{setExportProgress(null);setExportStudioOpen(true);}}>Export Plan</button><button type="button" onClick={()=>{setEndedBoardDismissedId(endedBoard.session.id);liveMeetingTouchedRef.current=false;setHydratedMapKey("");setEndedBoard(null);setSelectedId(null);setSelectedIds([]);setStatus("Returning to your personal map draft…");}}>Close archive</button></div></div>}
      <div className={"strat-workspace-layout"+(!mobileSettingsOpen?" touchpad-settings-collapsed":"")}>
        <aside className="strat-tool-rail" aria-label="Map tools">
          <button type="button" className={tool === "select" ? "active" : ""} onClick={() => setTool("select")} title="Select and move"><StratToolIcon tool="select" /><small>Select</small></button>
          <button type="button" className={tool === "pin" ? "active" : ""} onClick={() => setTool("pin")} title="Add pin"><StratToolIcon tool="pin" /><small>Pin</small></button>
          <button type="button" className={tool === "player" ? "active" : ""} onClick={() => setTool("player")} title="Assign player"><StratToolIcon tool="player" /><small>Player</small></button>
          <button type="button" className={tool === "route" ? "active" : ""} onClick={() => { clearRouteDraftPreview();setRouteDraft([]);setTool("route"); }} title="Draw route"><StratToolIcon tool="route" /><small>Route</small></button>
          <button type="button" className={tool === "draw" ? "active" : ""} onClick={() => setTool("draw")} title="Pen"><StratToolIcon tool="draw" /><small>Pen</small></button>
          <button type="button" className={moreToolsOpen ? "active" : ""} aria-expanded={moreToolsOpen} aria-pressed={moreToolsOpen} aria-controls="strat-desktop-more-panel" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setMoreToolsOpen((open)=>!open); }} title="More tools"><StratMoreGlyph /><small>More</small></button>
        </aside>
        {moreToolsOpen && <div id="strat-desktop-more-panel" className="strat-desktop-more-panel is-open" style={{display:"grid"}} aria-label="More tactical tools" onPointerDown={(event)=>event.stopPropagation()}>
          <strong className="strat-more-panel-heading">More tools</strong>
          {(["pan","text","shape","zone","highlighter","brush","arrow","marker","image","eraser"] as Tool[]).map((item)=><button type="button" key={item} className={tool===item?"active":""} onClick={()=>{if(item==="arrow") {clearRouteDraftPreview();setRouteDraft([]);}setTool(item);setMoreToolsOpen(false);if(item==="shape"||item==="zone")setShapeDraft([]);}}><StratToolIcon tool={item} /><small>{item==="pan"?"Pan map":item==="text"?"Text label":item==="zone"?"Tactical zone":item==="highlighter"?"Highlight":item==="brush"?"Brush":item==="arrow"?"Arrow":item==="marker"?"Marker":item==="image"?"Image":item==="eraser"?"Eraser":"Shape"}</small></button>)}
        </div>}
        <div className="strat-canvas-column">
          <div className="strat-canvas-toolbar">
            <span>{liveMeetingActive && !canEditLiveBoard ? "Connecting to the shared board…" : tool === "pan" ? "Drag to move the map" : tool === "select" ? "Select a marker to move or edit" : "Tap the map to place your item"}</span>
            <div><button type="button" aria-label="Zoom out" disabled={!!followedPlayerId||zoom <= 1} onClick={() => zoomAt(clamp(Number((zoom - 0.05).toFixed(2)), 1, maxZoom))}><StratZoomGlyph mode="out" /></button><strong>{Math.round(zoom * 100)}%</strong><button type="button" aria-label="Zoom in" disabled={!!followedPlayerId||zoom >= maxZoom - 0.01} onClick={() => zoomAt(clamp(Number((zoom + 0.05).toFixed(2)), 1, maxZoom))}><StratZoomGlyph mode="in" /></button><button type="button" className="strat-camera-action" aria-label="Fit map to view" title="Fit map to view" disabled={!!followedPlayerId} onClick={() => { pauseSharedFollow();followMapCenterRef.current={x:.5,y:.5};const fitOffset=getCenteredMapOffset(1);cameraStateRef.current={zoom:1,offset:fitOffset};setZoom(1);setOffset(fitOffset);pinchRef.current=null; }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M8 8l-4-4m12 4 4-4m-4 12 4 4m-12-4-4 4"/></svg><span>Fit</span></button>{liveMeetingActive&&<button type="button" className={"strat-camera-action strat-touchpad-toggle"+(mobileTouchpadOpen?" is-active":"")} aria-label={mobileTouchpadOpen?"Close touchpad":"Open touchpad"} title="Touchpad" aria-pressed={mobileTouchpadOpen} disabled={!!followedPlayerId} onClick={()=>{if(mobileTouchpadOpen){setMobileTouchpadOpen(false);setMobileSettingsOpen(true);}else{const bounds=stageRef.current?.getBoundingClientRect();if(bounds){const point={x:.5,y:.5};mobileTouchpadCursorRef.current=point;cursorPublisherRef.current?.(point);}setMobileSettingsOpen(false);setMobileTouchpadOpen(true);}}}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M7 15.5h10M9 8.5h6M12 8.5v7"/></svg><span>Touchpad</span></button>}{liveMeetingActive&&<button type="button" className={"strat-camera-action strat-follow-toggle"+(followedPlayerId?" is-following":"")} aria-expanded={followPanelOpen} aria-controls="strat-player-follow-panel" aria-label="Follow a teammate" title="Follow a teammate" onClick={()=>setFollowPanelOpen(value=>!value)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="3"/><path d="M4.5 19c.5-3.2 2.3-4.8 5.5-4.8 1.5 0 2.7.4 3.6 1.2M17 11v8m-3-3 3 3 3-3"/></svg><span>Follow</span>{followedPlayerId&&<small>{joinedMeetingMembers.find(member=>member.user_id===followedPlayerId)?.display_name??"Player"}</small>}<StratChevronGlyph direction={followPanelOpen?"up":"down"} /></button>}<button type="button" className="strat-camera-action strat-history-action" aria-label="Undo last change" title="Undo" onClick={undoAnnotations}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4.5 12H14a5.5 5.5 0 0 1 0 11"/></svg><span>Undo</span></button><button type="button" className="strat-camera-action strat-history-action" aria-label="Redo last change" title="Redo" onClick={redoAnnotations}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 7 5 5-5 5m4.5-5H10a5.5 5.5 0 0 0 0 11"/></svg><span>Redo</span></button></div>
          </div>
          {liveMeetingActive&&followPanelOpen&&<div id="strat-player-follow-panel" className="strat-player-follow-panel">
            <div className="strat-player-follow-list">
              <div className="strat-player-follow-heading"><strong>Meeting players</strong><span>{joinedMeetingMembers.length} joined</span></div>
              {joinedMeetingMembers.filter(member=>member.user_id!==userId).map(member=><div className={"strat-player-follow-row"+(overviewPlayerId===member.user_id?" is-active":"")} key={member.user_id}>
                <button type="button" className="strat-player-overview-trigger" aria-pressed={overviewPlayerId===member.user_id} onClick={()=>setOverviewPlayerId(current=>current===member.user_id?null:member.user_id)}>
                  <span className="strat-player-presence-dot"/><span>{member.player_number?"P"+member.player_number+" · ":""}{member.display_name}</span>
                </button>
                <label className="strat-player-follow-check" title={"Follow "+member.display_name}>
                  <input type="checkbox" aria-label={"Follow "+member.display_name} checked={followedPlayerId===member.user_id} onChange={event=>{
                    if(event.target.checked){
                      if(!followedPlayerIdRef.current)personalCameraBeforeFollowRef.current={zoom:cameraStateRef.current.zoom,offset:{...cameraStateRef.current.offset}};
                      followedPlayerIdRef.current=member.user_id;setFollowedPlayerId(member.user_id);setOverviewPlayerId(member.user_id);
                      followPausedRef.current=false;setFollowPaused(false);setMobileTouchpadOpen(false);
                      const latest=playerLiveStates[member.user_id];if(latest?.region)applySharedFocus(latest.region,"gesture",true,latest.camera?.zoom??latest.zoom);
                    }else if(followedPlayerIdRef.current===member.user_id){
                      followedPlayerIdRef.current=null;setFollowedPlayerId(null);setOverviewPlayerId(null);followPausedRef.current=true;setFollowPaused(true);followTargetRef.current=null;
                      if(followAnimationRef.current!==undefined)cancelAnimationFrame(followAnimationRef.current);
                      followAnimationRef.current=undefined;followFrameTimeRef.current=undefined;
                      const saved=personalCameraBeforeFollowRef.current;if(saved){cameraStateRef.current={zoom:saved.zoom,offset:{...saved.offset}};setZoom(saved.zoom);setOffset({...saved.offset});}
                      personalCameraBeforeFollowRef.current=null;
                    }
                    setFollowPanelOpen(false);
                  }}/>
                </label>
              </div>)}
              {joinedMeetingMembers.length<=1&&<div className="strat-player-follow-empty">No other players are currently joined.</div>}
            </div>
            {overviewPlayerId&&(()=>{const member=joinedMeetingMembers.find(row=>row.user_id===overviewPlayerId);const state=playerLiveStates[overviewPlayerId];const recent=ephemeralEvents.filter(event=>event.actor_id===overviewPlayerId).sort((a,b)=>Date.parse(b.sent_at)-Date.parse(a.sent_at))[0];return <div className="strat-player-follow-overview">
              <div className="strat-player-overview-heading"><div><span>PLAYER OVERVIEW</span><strong>{member?.display_name??"Team member"}</strong></div><button type="button" aria-label="Close player overview" onClick={()=>setOverviewPlayerId(null)}><StratActionGlyph name="close" /></button></div>
              <div className="strat-player-overview-stats"><div><span>Current tool</span><strong>{state?.tool??"Waiting for activity"}</strong></div><div><span>Map zoom</span><strong>{state?Math.round(state.zoom*100)+"%":"—"}</strong></div><div><span>Live activity</span><strong>{state?.activity??"No recent state"}</strong></div><div><span>Board preview</span><strong>{recent?.label??(recent?recent.event_type.replace("-"," "):"No active preview")}</strong></div></div>
              {followedPlayerId===overviewPlayerId?<span className="strat-player-following-note">Following this player's live map view</span>:<span className="strat-player-following-note">Overview only · select the checkbox to follow</span>}
            </div>;})()}
          </div>}
          <div
            className="strat-map-viewport"
            ref={viewportRef}
            tabIndex={0}
            onPointerEnter={()=>{pointerInsideViewportRef.current=true;}}
            onPointerLeave={()=>{pointerInsideViewportRef.current=false;cursorPublisherRef.current?.(null);}}

          >
            <div
              className={"strat-map-stage" + (tool === "pan" || tool === "select" ? " is-panning" : "")}
              ref={stageRef}
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
              onPointerDownCapture={(event)=>{
                const pending=focusPressStartRef.current;
                if(event.pointerType==="touch"&&pending&&pending.pointerId!==event.pointerId){cancelFocusPress();touchTapRef.current=null;}
              }}
              onContextMenu={(event)=>{
                // Suppress the browser menu inside the board for every role; only
                // editors receive the in-board tactical action menu.
                event.preventDefault();
                if(!canEditCanvas){setContextMenu(null);return;}
                const stage=stageRef.current,viewport=viewportRef.current;
                if(!stage||!viewport)return;
                const stageBounds=stage.getBoundingClientRect(),viewBounds=viewport.getBoundingClientRect();
                if(!stageBounds.width||!stageBounds.height)return;
                const mapX=clamp((event.clientX-stageBounds.left)/stageBounds.width,0,1);
                const mapY=clamp((event.clientY-stageBounds.top)/stageBounds.height,0,1);
                const hit=findTopmostHit(annotations.filter(item=>item.visible!==false),{x:mapX,y:mapY},.035/zoom,true);
                if(hit){setSelectedId(hit.id);setSelectedIds([hit.id]);}
                setContextMenu({left:clamp(event.clientX-viewBounds.left,8,Math.max(8,viewBounds.width-184)),top:clamp(event.clientY-viewBounds.top,8,Math.max(8,viewBounds.height-190)),mapX,mapY,targetId:hit?.id??null});
              }}
              onPointerLeave={(event)=>{
                // Captured drags are allowed to continue outside the stage. If capture
                // was unavailable, leaving the board invalidates the stale gesture.
                if(event.pointerType==="mouse"&&!event.currentTarget.hasPointerCapture(event.pointerId)&&pointersRef.current.has(event.pointerId))cancelPointerGestures();
              }}
              onPointerOut={(event)=>{
                // React's pointer-leave synthesis is not guaranteed for manually
                // dispatched PointerEvents. Treat an uncaptured pointerout to outside
                // the stage as the same cancellation boundary.
                const nextTarget=event.relatedTarget;
                if(nextTarget instanceof Node&&event.currentTarget.contains(nextTarget))return;
                if(event.pointerType==="mouse"&&!event.currentTarget.hasPointerCapture(event.pointerId)&&pointersRef.current.has(event.pointerId))cancelPointerGestures();
              }}
              onPointerDown={(event) => {
                const isCanvasBackground = event.target === event.currentTarget || event.target === imageRef.current;
                const inputMode=classifyStratMeetPointerInput({pointerType:event.pointerType,button:event.button,spaceKey:spacePanRef.current});
                const forcePan=inputMode==="pan";
                if(followedPlayerIdRef.current&&(forcePan||tool==="pan"||(tool==="select"&&isCanvasBackground))){event.preventDefault();return;}
                // Middle-button and Space+primary pan must work even when the pointer starts over an SVG route,
                // polygon handle, or HTML annotation. Child handlers deliberately let these gestures bubble.
                if (!isCanvasBackground && !forcePan) return;
                // Right-click is reserved for the in-board context interaction; it must never start a pan.
                if(inputMode==="context"){setContextMenu(null);return;}
                if(inputMode==="ignore")return;
                const inputFrameStartedAt=performance.now();
                requestAnimationFrame(()=>recordStratMeetMetric("local_input_to_paint_ms",performance.now()-inputFrameStartedAt));
                // Repeated pointerdown for an already-owned ID is malformed input,
                // not a second gesture. Retire the old owner before assigning this
                // physical pointer a fresh, single interaction mode.
                if(pointersRef.current.has(event.pointerId))cancelPointerGestures();
                // A mouse has one active pointer. If an earlier synthetic,
                // interrupted, or browser-lost sequence left another mouse ID behind,
                // retire that stale membership before classifying this fresh gesture.
                if(event.pointerType==="mouse"){
                  for(const [staleId,stalePointer] of pointersRef.current){
                    if(staleId===event.pointerId||stalePointer.pointerType!=="mouse")continue;
                    cancelAnnotationGesture(staleId);
                    pointersRef.current.delete(staleId);
                    gestureEpochByPointerRef.current.delete(staleId);
                    if(panRef.current?.pointerId===staleId)panRef.current=null;
                    if(drawPointerRef.current===staleId){drawPointerRef.current=null;drawPointsRef.current=[];drawPreviewIdRef.current=null;setDrawPreview([]);}
                    if(eraserPointerRef.current===staleId){eraserPointerRef.current=null;eraserPointsRef.current=[];setSelectionLasso([]);}
                    if(selectionBoxRef.current?.pointerId===staleId){selectionBoxRef.current=null;setSelectionBox(null);setSelectionLasso([]);}
                    if(vertexDragRef.current?.pointerId===staleId)vertexDragRef.current=null;
                    if(transformDragRef.current?.pointerId===staleId)transformDragRef.current=null;
                  }
                  pinchRef.current=null;
                }
                pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY, pointerType: event.pointerType });
                gestureEpochByPointerRef.current.set(event.pointerId,gestureEpochRef.current);
                try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic events cannot establish native capture. */ }
                const activeTouchEntries=[...pointersRef.current.entries()].filter(([,point])=>point.pointerType==="touch");
                if (event.pointerType==="touch" && activeTouchEntries.length >= 2) {
                  if(followedPlayerIdRef.current){event.preventDefault();pointersRef.current.delete(event.pointerId);gestureEpochByPointerRef.current.delete(event.pointerId);return;}
                  // Pinch becomes the sole owner of the board. Roll back any
                  // one-pointer draw/transform/selection gesture before rebasing
                  // the first two active touches against the current camera.
                  // Keep any pending wheel/pinch camera paint in sync with the new baseline.
                  cameraPaintSchedulerRef.current?.flush();
                  const pinchPointers=activeTouchEntries.slice(0,2);
                  cancelPointerGestures();
                  // Keep every active touch tracked, not just the baseline pair.
                  // If one finger leaves, the next two surviving IDs can become
                  // the new pinch pair instead of silently degrading to one-finger pan.
                  for(const [pointerId,point] of activeTouchEntries){
                    pointersRef.current.set(pointerId,point);
                    gestureEpochByPointerRef.current.set(pointerId,gestureEpochRef.current);
                  }
                  pauseSharedFollow();
                  const points=pinchPointers.map(([,point])=>point);
                  const camera=cameraStateRef.current,viewport=viewportRef.current,stage=stageRef.current;
                  const origin=viewport&&stage?getStratMeetMapLayoutCenter(viewport,stage):{x:0,y:0};
                  pinchRef.current=createStratMeetPinchBaseline(points,camera.zoom,camera.offset,origin);
                  panRef.current=null;
                  return;
                }
                if(canStartStratMeetFocusMarker({pointerType:event.pointerType,button:event.button,pointerCount:pointersRef.current.size,tool,liveMeetingActive,canEditCanvas,isCanvasBackground})){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  const point=bounds?normalizeStratMeetFocusPoint(event.clientX,event.clientY,bounds):null;
                  if(point){
                    const pointerId=event.pointerId;
                    const press:FocusMarkerPress={pointerId,x:event.clientX,y:event.clientY,mapX:point.x,mapY:point.y,startedAt:event.timeStamp};
                    focusPressStartRef.current=press;
                    if(focusPressTimerRef.current!==undefined)window.clearTimeout(focusPressTimerRef.current);
                    focusPressTimerRef.current=window.setTimeout(()=>{
                      const pending=focusPressStartRef.current;
                      if(!pending||pending.pointerId!==pointerId||!pointersRef.current.has(pointerId)||pointersRef.current.size!==1)return;
                      focusPressStartRef.current=null;focusPressTimerRef.current=undefined;panRef.current=null;touchTapRef.current=null;
                      publishFocusMarker(pending);
                    },STRAT_MEET_FOCUS_LONG_PRESS_MS);
                  }
                }
                if(tool==="eraser"&&canEditCanvas&&isCanvasBackground){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds&&bounds.width>0&&bounds.height>0){
                    eraserPointerRef.current=event.pointerId;
                    eraserPointsRef.current=[{x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)}];
                    setSelectionLasso([...eraserPointsRef.current]);publishEraserPreview(eraserPointsRef.current);
                    try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
                  }
                  return;
                }
                if(tool==="select"&&isCanvasBackground&&!forcePan){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  const point=bounds&&bounds.width>0&&bounds.height>0?{x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)}:null;
                  const hit=point?findTopmostHit(annotations.filter(item=>item.visible!==false),point,.035/zoom,true):null;
                  if(hit){beginAnnotationDrag(hit.id,event);return;}
                  if(event.shiftKey||multiSelectMode){
                    if(focusPressStartRef.current?.pointerId===event.pointerId)cancelFocusPress();
                    if(point){
                      selectionBoxRef.current={pointerId:event.pointerId,startX:point.x,startY:point.y,x:point.x,y:point.y,baseIds:selectedIds,mode:selectionMode,points:[point]};
                      if(selectionMode==="lasso"){setSelectionBox(null);setSelectionLasso([point]);}
                      else{setSelectionLasso([]);setSelectionBox({left:point.x,top:point.y,right:point.x,bottom:point.y});}
                      return;
                    }
                  }else{setSelectedId(null);setSelectedIds([]);}
                }
                if (forcePan || tool === "pan" || (tool === "select" && isCanvasBackground)) {
                  if(forcePan||(tool==="pan"&&event.pointerType==="mouse"))pauseSharedFollow();
                  event.preventDefault();
                  const camera=cameraStateRef.current;
                  const nextPan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, offsetX: camera.offset.x, offsetY: camera.offset.y, buttonMask: event.pointerType==="mouse"?(event.button===1?4:1):0, spacePan:forcePan&&event.button===0, moved: false };
                  panRef.current = nextPan;
                  return;
                }
                if (!canEditCanvas) return;
                if ((tool === "draw" || tool === "highlighter" || tool === "brush") && isCanvasBackground) {
                  const bounds = stageRef.current?.getBoundingClientRect();
                  if (bounds && bounds.width > 0 && bounds.height > 0) {
                    drawPointerRef.current = event.pointerId;
                    drawPointsRef.current = [{ x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1), y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1), pressure: event.pressure>0?clamp(event.pressure,0.1,1):0.5 }];
                    drawPreviewIdRef.current=makeId();drawPreviewLastSentAtRef.current=0;
                    setDrawPreview([...drawPointsRef.current]);
                    touchTapRef.current = null;
                    return;
                  }
                }
                if (event.pointerType === "touch") {
                  touchTapRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
                  return;
                }
                if (event.target === event.currentTarget || event.target === imageRef.current) addAnnotation(event);
              }}
              onPointerMove={(event) => {
                if(followedPlayerIdRef.current&&panRef.current?.pointerId===event.pointerId)return;
                // Publish the physical mouse location before tool-specific handlers
                // return early (draw, lasso, eraser, vertex and transform gestures).
                // Camera pan owns the pointer exclusively and must not emit a false
                // moving crosshair trail.
                if(event.pointerType==="mouse"&&liveMeetingActive&&!(panRef.current?.pointerId===event.pointerId)){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds){const point=normalizeStratMeetPointer(event.clientX,event.clientY,bounds);if(point)cursorPublisherRef.current?.(point);}
                }
                if(pointersRef.current.has(event.pointerId)){
                  const tracked=pointersRef.current.get(event.pointerId)!;
                  pointersRef.current.set(event.pointerId,{...tracked,x:event.clientX,y:event.clientY});
                }
                const focusPress=focusPressStartRef.current;
                if(focusPress&&shouldCancelStratMeetFocusPress(focusPress,event.pointerId,event.clientX,event.clientY)){cancelFocusPress();touchTapRef.current=null;}
                // Camera pan owns its pointer before tool-specific handlers. This
                // prevents a stale draw/selection ref from consuming a reused ID.
                const activePan=panRef.current;
                if(activePan?.pointerId===event.pointerId){
                  if(focusPressStartRef.current?.pointerId===event.pointerId)return;
                  const trackedPointer=pointersRef.current.get(event.pointerId);
                  if(trackedPointer?.pointerType==="mouse"&&activePan.buttonMask&&(event.buttons&activePan.buttonMask)===0&&!activePan.spacePan){panRef.current=null;return;}
                  const deltaX=event.clientX-activePan.x,deltaY=event.clientY-activePan.y;
                  if(!activePan.moved&&Math.hypot(deltaX,deltaY)<=3)return;
                  activePan.moved=true;
                  pauseSharedFollow();
                  const currentZoom=cameraStateRef.current.zoom;
                  const nextOffset=clampOffset(activePan.offsetX+deltaX,activePan.offsetY+deltaY,currentZoom);
                  cameraStateRef.current={zoom:currentZoom,offset:nextOffset};
                  scheduleCameraPaint();
                  return;
                }
                const box=selectionBoxRef.current;
                if(box?.pointerId===event.pointerId){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds&&bounds.width>0&&bounds.height>0){
                    const x=clamp((event.clientX-bounds.left)/bounds.width,0,1),y=clamp((event.clientY-bounds.top)/bounds.height,0,1);
                    box.x=x;box.y=y;
                    if(box.mode==="lasso"){
                      const last=box.points.at(-1);
                      if(!last||Math.hypot(x-last.x,y-last.y)>.004)box.points.push({x,y});
                      setSelectionLasso([...box.points]);
                    }else setSelectionBox({left:Math.min(box.startX,x),top:Math.min(box.startY,y),right:Math.max(box.startX,x),bottom:Math.max(box.startY,y)});
                  }
                  return;
                }
                const transformDrag=transformDragRef.current;
                if(transformDrag?.pointerId===event.pointerId){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds&&bounds.width>0&&bounds.height>0){
                    const point={x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)};
                    const pivot=transformDrag.pivot;
                    const deltaAngle=transformDrag.mode==="rotate"?(Math.atan2(point.y-pivot.y,point.x-pivot.x)-transformDrag.startAngle)*180/Math.PI:0;
                    let factor=transformDrag.mode==="resize"?clamp(Math.hypot(point.x-pivot.x,point.y-pivot.y)/transformDrag.startDistance,.2,4):1;
                    if(transformDrag.mode==="resize"){
                      const startBounds=transformDrag.startItems.map(annotationBounds);
                      const minX=Math.min(...startBounds.map(item=>item.left)),maxX=Math.max(...startBounds.map(item=>item.right));
                      const minY=Math.min(...startBounds.map(item=>item.top)),maxY=Math.max(...startBounds.map(item=>item.bottom));
                      const limits=[
                        minX<pivot.x?(pivot.x/(pivot.x-minX)):Infinity,
                        maxX>pivot.x?((1-pivot.x)/(maxX-pivot.x)):Infinity,
                        minY<pivot.y?(pivot.y/(pivot.y-minY)):Infinity,
                        maxY>pivot.y?((1-pivot.y)/(maxY-pivot.y)):Infinity,
                      ];
                      factor=Math.min(factor,...limits.filter(Number.isFinite));
                    }
                    const radians=deltaAngle*Math.PI/180;
                    const rotateAround=(value:{x:number;y:number},center:{x:number;y:number},angle:number)=>{const dx=value.x-center.x,dy=value.y-center.y;return{x:center.x+dx*Math.cos(angle)-dy*Math.sin(angle),y:center.y+dx*Math.sin(angle)+dy*Math.cos(angle)};};
                    const nextById=new Map(transformDrag.startItems.map(start=>{
                      const center=transformDrag.mode==="rotate"?rotateAround({x:start.x,y:start.y},pivot,radians):{x:pivot.x+(start.x-pivot.x)*factor,y:pivot.y+(start.y-pivot.y)*factor};
                      const points=start.points?.map(vertex=>transformDrag.mode==="rotate"?({ ...vertex,x:vertex.x+(center.x-start.x),y:vertex.y+(center.y-start.y) }):({ ...vertex,x:pivot.x+(vertex.x-pivot.x)*factor,y:pivot.y+(vertex.y-pivot.y)*factor }));
                      const resizePatch:Partial<Annotation>=transformDrag.mode==="resize"
                        ? start.kind==="text"||start.kind==="image"||start.kind==="pin"||start.kind==="player"||start.kind==="marker"
                          // Text/image wrappers and point markers use their visual size.
                          // Intrinsic image dimensions remain untouched so crop/aspect
                          // metadata is not scaled twice.
                          ?{size:clamp((start.size??1)*factor,.2,4)}
                          : start.kind==="route"||start.kind==="draw"
                            // Paths scale through normalized vertices. Scale stroke width
                            // by sqrt(scale) to keep line weight visually balanced.
                            ?{width:clamp((start.width??3)*Math.sqrt(factor),.5,32),...(start.segmentStyles?{segmentStyles:start.segmentStyles.map(style=>({...style,width:style.width===undefined?undefined:clamp(style.width*Math.sqrt(factor),.5,32)}))}:{})}
                            // Shape/zone geometry scales through normalized vertices.
                            :{}
                        :{};
                      const next:Annotation={...start,...resizePatch,x:center.x,y:center.y,points,rotation:transformDrag.mode==="rotate"?((Number(start.rotation??0)+deltaAngle)%360+360)%360:start.rotation};
                      return[start.id,next] as const;
                    }));
                    const transformed=[...nextById.values()];
                    if(transformed.some(item=>item.shape==="polygon"&&item.points&&!validatePolygonGeometry(item.points).valid)){setStatus("Transform blocked · keep polygon geometry valid.");return;}
                    const transformedBounds=transformed.map(annotationBounds);
                    const minX=Math.min(...transformedBounds.map(item=>item.left)),maxX=Math.max(...transformedBounds.map(item=>item.right));
                    const minY=Math.min(...transformedBounds.map(item=>item.top)),maxY=Math.max(...transformedBounds.map(item=>item.bottom));
                    const correctionX=clamp(0,-minX,1-maxX),correctionY=clamp(0,-minY,1-maxY);
                    if(correctionX||correctionY)for(const [id,item] of nextById)nextById.set(id,translateAnnotation(item,correctionX,correctionY));
                    setAnnotations(current=>{
                      const next=current.map(row=>nextById.get(row.id)??row);
                      if(!transformDrag.moved){undoStackRef.current=[...undoStackRef.current.slice(-39),{before:transformDrag.before,after:next}];redoStackRef.current=[];transformDrag.moved=true;}
                      else{const previous=undoStackRef.current.at(-1);if(previous)undoStackRef.current[undoStackRef.current.length-1]={...previous,after:next};}
                      annotationsRef.current=next;return next;
                    });
                  }
                  return;
                }
                const vertexDrag=vertexDragRef.current;
                if(vertexDrag?.pointerId===event.pointerId){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  const item=annotationsRef.current.find(row=>row.id===vertexDrag.objectId);
                  if(bounds&&bounds.width>0&&bounds.height>0&&item?.points?.[vertexDrag.vertexIndex]){
                    const screenX=clamp((event.clientX-bounds.left)/bounds.width,0,1),screenY=clamp((event.clientY-bounds.top)/bounds.height,0,1);
                    const radians=-(Number(item.rotation??0)*Math.PI/180),dx=screenX-item.x,dy=screenY-item.y;
                    const point={x:clamp(item.x+dx*Math.cos(radians)-dy*Math.sin(radians),0,1),y:clamp(item.y+dx*Math.sin(radians)+dy*Math.cos(radians),0,1)};
                    const candidatePoints=(item.points??[]).map((p,index)=>index===vertexDrag.vertexIndex?point:p);
                    if(item.shape==="polygon"&&!validatePolygonGeometry(candidatePoints).valid){setStatus("Vertex move blocked · keep polygon edges from crossing and preserve a valid boundary.");return;}
                    setAnnotations(current=>{const next=current.map(row=>row.id===vertexDrag.objectId?{...row,...(vertexDrag.vertexIndex===0?{x:point.x,y:point.y}:{}),points:(row.points??[]).map((p,index)=>index===vertexDrag.vertexIndex?point:p)}:row);if(!vertexDrag.moved){undoStackRef.current=[...undoStackRef.current.slice(-39),{before:vertexDrag.before,after:next}];redoStackRef.current=[];vertexDrag.moved=true;}else{const previous=undoStackRef.current.at(-1);if(previous)undoStackRef.current[undoStackRef.current.length-1]={...previous,after:next};}annotationsRef.current=next;return next;});
                  }
                  return;
                }
                if(eraserPointerRef.current===event.pointerId){
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds&&bounds.width>0&&bounds.height>0){
                    const point={x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)};
                    const last=eraserPointsRef.current.at(-1);
                    if((!last||Math.hypot(point.x-last.x,point.y-last.y)>.006)&&eraserPointsRef.current.length<512){eraserPointsRef.current.push(point);setSelectionLasso([...eraserPointsRef.current]);publishEraserPreview(eraserPointsRef.current);}
                  }
                  return;
                }
                const activeAnnotationDrag=dragRef.current;
                if(activeAnnotationDrag?.pointerId===event.pointerId)moveAnnotation(activeAnnotationDrag.anchorId,event);
                const activeTouchPointers=[...pointersRef.current.values()].filter(point=>point.pointerType==="touch");
                if (pinchRef.current && activeTouchPointers.length >= 2) {
                  const points = activeTouchPointers.slice(0, 2);
                  const dx = points[1].x - points[0].x;
                  const dy = points[1].y - points[0].y;
                  const distance = Math.max(1, Math.hypot(dx, dy));
                  const centerX = (points[0].x + points[1].x) / 2;
                  const centerY = (points[0].y + points[1].y) / 2;
                  const viewport = viewportRef.current?.getBoundingClientRect();
                  if (viewport) {
                    const base = pinchRef.current;
                    const nextZoom = clamp(base.zoom * distance / base.distance, 1, maxZoomRef.current);
                    const mapX=(base.centerX-base.originX-base.offsetX)/base.zoom;
                    const mapY=(base.centerY-base.originY-base.offsetY)/base.zoom;
                    const nextOffset=clampOffset(centerX-base.originX-mapX*nextZoom,centerY-base.originY-mapY*nextZoom,nextZoom);
                    cameraStateRef.current={zoom:nextZoom,offset:nextOffset};
                    scheduleCameraPaint();
                  }
                  return;
                }
                if (drawPointerRef.current === event.pointerId) {
                  const bounds = stageRef.current?.getBoundingClientRect();
                  if (bounds && bounds.width > 0 && bounds.height > 0) {
                    const point = { x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1), y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1), pressure: event.pressure>0?clamp(event.pressure,0.1,1):0.5 };
                    const last = drawPointsRef.current[drawPointsRef.current.length - 1];
                    if ((!last || Math.hypot(point.x - last.x, point.y - last.y) > .0025) && drawPointsRef.current.length<2048) {
                      drawPointsRef.current.push(point);
                      setDrawPreview([...drawPointsRef.current]);
                      const now=performance.now();
                      if(liveMeetingActiveRef.current&&drawPreviewIdRef.current&&now-drawPreviewLastSentAtRef.current>=20){
                        const points=simplifyStrokePoints(drawPointsRef.current,.001,120).map(({x,y})=>({x,y})),tail=points.at(-1)??drawPointsRef.current[0]??{x:0,y:0};
                        ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points,color:objectColor,variant:"straight",intent:"gesture"});
                        drawPreviewLastSentAtRef.current=now;
                      }
                    }
                  }
                  return;
                }
              }}
              onPointerUp={(event) => {
                const gestureEpoch=gestureEpochByPointerRef.current.get(event.pointerId);
                gestureEpochByPointerRef.current.delete(event.pointerId);
                if(gestureEpoch!==undefined&&gestureEpoch!==gestureEpochRef.current){pointersRef.current.delete(event.pointerId);return;}
                const box=selectionBoxRef.current;
                if(box?.pointerId===event.pointerId){
                  const selectionPolygon=box.mode==="lasso"?box.points:[
                    {x:Math.min(box.startX,box.x),y:Math.min(box.startY,box.y)},
                    {x:Math.max(box.startX,box.x),y:Math.min(box.startY,box.y)},
                    {x:Math.max(box.startX,box.x),y:Math.max(box.startY,box.y)},
                    {x:Math.min(box.startX,box.x),y:Math.max(box.startY,box.y)}
                  ];
                  const picked=selectionPolygon.length>=3?annotationsRef.current.filter(item=>item.visible!==false&&annotationIntersectsSelection(item,selectionPolygon)).map(item=>item.id):[];
                  const ids=[...new Set([...box.baseIds,...picked])];selectionBoxRef.current=null;setSelectionBox(null);setSelectionLasso([]);setSelectedIds(ids);setSelectedId(ids.at(-1)??null);
                  if(focusPressStartRef.current?.pointerId===event.pointerId)cancelFocusPress();
                  clearPointerTracking(event.pointerId);touchTapRef.current=null;return;
                }
                if(transformDragRef.current?.pointerId===event.pointerId){
                  transformDragRef.current=null;
                  
                  setBoardGestureActive(false);clearPointerTracking(event.pointerId);
                  return;
                }
                if(vertexDragRef.current?.pointerId===event.pointerId){vertexDragRef.current=null;setBoardGestureActive(false);clearPointerTracking(event.pointerId);return;}
                if(focusPressStartRef.current?.pointerId===event.pointerId){
                  const pending=focusPressStartRef.current;
                  const elapsed=hasStratMeetFocusLongPressElapsed(pending.startedAt,event.timeStamp);
                  cancelFocusPress();
                  if(elapsed&&pointersRef.current.size===1){touchTapRef.current=null;publishFocusMarker(pending);}
                }
                if(eraserPointerRef.current===event.pointerId){
                  const path=simplifyStrokePoints(eraserPointsRef.current,.001,100);
                  const bounds=stageRef.current?.getBoundingClientRect();
                  if(bounds&&bounds.width>0&&bounds.height>0){
                    const point={x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)};
                    const last=path.at(-1);if(!last||Math.hypot(point.x-last.x,point.y-last.y)>.002){if(path.length<100)path.push(point);else path[path.length-1]=point;}
                    if(eraserMode==="lasso"){const lassoPath=path.length>3&&Math.hypot(path[0].x-path.at(-1)!.x,path[0].y-path.at(-1)!.y)<.008?path.slice(0,-1):path;const validation=validatePolygonGeometry(lassoPath,100);if(validation.valid){
                      const next=annotations.filter(item=>item.kind!=="draw"||item.locked||!annotationIntersectsSelection(item,lassoPath));
                      const removed=annotations.length-next.length;
                      if(removed){commitAnnotations(()=>next);setSelectedId(null);setSelectedIds([]);setStatus(removed+" drawing stroke"+(removed===1?"":"s")+" erased · tactical objects were protected.");}
                    }else{setStatus("Lasso must be a closed, non-crossing loop with at least three distinct points.");}}
                    else{
                    const radius=Math.max(.004,14/Math.max(bounds.width,bounds.height));
                    let changed=false;
                    const next=annotations.flatMap(item=>{
                      const strokePoints=item.points;
                      if(item.kind!=="draw"||item.locked||!strokePoints?.length)return [item];
                      const fragments=eraseStrokeAlongPath(strokePoints,path,radius).map(fragment=>simplifyStrokePoints(fragment,.0008,100)).filter(fragment=>fragment.length>=2);
                      if(fragments.length===1&&fragments[0].length===strokePoints.length&&fragments[0].every((p,i)=>p.x===strokePoints[i].x&&p.y===strokePoints[i].y))return [item];
                      changed=true;
                      return fragments.map((points,index)=>({...item,id:index===0?item.id:makeId(),x:points[0].x,y:points[0].y,points}));
                    });
                    if(changed){commitAnnotations(()=>next);setSelectedId(null);setSelectedIds([]);setStatus("Stroke segments erased · tactical objects were protected.");}
                    }
                  }
                  clearEraserPreview();eraserPointerRef.current=null;eraserPointsRef.current=[];setSelectionLasso([]);clearPointerTracking(event.pointerId);
                  return;
                }
                if(dragRef.current?.pointerId===event.pointerId)endAnnotationDrag(event.pointerId);
                if (drawPointerRef.current === event.pointerId) {
                  const rawPoints=[...drawPointsRef.current];
                  const drawBounds=stageRef.current?.getBoundingClientRect();
                  if(drawBounds&&drawBounds.width>0&&drawBounds.height>0){const endpoint={x:clamp((event.clientX-drawBounds.left)/drawBounds.width,0,1),y:clamp((event.clientY-drawBounds.top)/drawBounds.height,0,1),pressure:event.pressure>0?clamp(event.pressure,.1,1):.5};const last=rawPoints.at(-1);if(!last||Math.hypot(endpoint.x-last.x,endpoint.y-last.y)>.0025){if(rawPoints.length<2048)rawPoints.push(endpoint);else rawPoints[rawPoints.length-1]=endpoint;}}
                  const points = simplifyStrokePoints(rawPoints,.0012,100);
                  if (points.length >= 2) {
                    const variant = tool === "highlighter" ? "highlighter" : tool === "brush" ? "brush" : "pen";
                    const averagePressure=points.reduce((sum,point)=>sum+(point.pressure??0.5),0)/points.length;
                    const pressureWidth=tool==="brush"?Math.max(2,strokeWidth*1.8*(.5+averagePressure)):Math.max(4,strokeWidth*1.8);
                    const item: Annotation = { id: makeId(), kind: "draw", x: points[0].x, y: points[0].y, points, label: variant, variant, color: objectColor, width: tool === "highlighter" ? Math.max(8, strokeWidth * 3.5) : tool === "brush" ? pressureWidth : strokeWidth, opacity: tool === "highlighter" ? .28 : 1, layer: "Drawings" };
                    commitAnnotations((items) => [...items, item]); setSelectedId(item.id); setSelectedIds([item.id]); setStatus("Stroke added.");
                  }
                  if(liveMeetingActiveRef.current&&drawPreviewIdRef.current){
                    const tail=points.at(-1)??{x:0,y:0};
                    ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points:[],color:objectColor,variant:"straight",intent:"gesture"});
                  }
                  drawPointerRef.current = null; drawPointsRef.current = [];drawPreviewIdRef.current=null;setDrawPreview([]);
                }
                const touchTap = touchTapRef.current;
                if (touchTap?.pointerId === event.pointerId && pointersRef.current.size === 1 && !pinchRef.current && tool !== "pan" && Math.hypot(event.clientX - touchTap.x, event.clientY - touchTap.y) < 12) {
                  if (event.target === event.currentTarget || event.target === imageRef.current) addAnnotation(event);
                }
                if (touchTap?.pointerId === event.pointerId) touchTapRef.current = null;
                clearPointerTracking(event.pointerId);
              }}
              onPointerCancel={(event) => {
                gestureEpochByPointerRef.current.delete(event.pointerId);
                cancelAnnotationGesture(event.pointerId);
                if(selectionBoxRef.current?.pointerId===event.pointerId){selectionBoxRef.current=null;setSelectionBox(null);setSelectionLasso([]);}
                if(eraserPointerRef.current===event.pointerId){clearEraserPreview();eraserPointerRef.current=null;eraserPointsRef.current=[];setSelectionLasso([]);}
                if(focusPressStartRef.current?.pointerId===event.pointerId)cancelFocusPress();
                if(drawPointerRef.current===event.pointerId){if(liveMeetingActiveRef.current&&drawPreviewIdRef.current){const tail=drawPointsRef.current.at(-1)??{x:0,y:0};ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points:[],color:"#72d8ee",variant:"straight",intent:"gesture"});}drawPointerRef.current=null;drawPointsRef.current=[];drawPreviewIdRef.current=null;setDrawPreview([]);}
                // WebKit may dispatch pointercancel immediately before the
                // matching Space keyup. Defer only a trusted active Space-pan
                // cancellation by one frame: preserve it if Space has actually
                // been released, otherwise perform normal cancellation.
                if(event.isTrusted&&event.pointerType==="mouse"&&panRef.current?.pointerId===event.pointerId&&panRef.current.spacePan===true&&pointersRef.current.has(event.pointerId)){
                  const pointerId=event.pointerId;
                  window.requestAnimationFrame(()=>{
                    if(!spacePanRef.current&&panRef.current?.pointerId===pointerId&&pointersRef.current.has(pointerId)){
                      try{stageRef.current?.setPointerCapture(pointerId);}catch{/* Keep in-board pan; pointerleave/out remains the exit boundary. */}
                      return;
                    }
                    clearPointerTracking(pointerId);
                  });
                  return;
                }
                clearPointerTracking(event.pointerId);
              }}
              onLostPointerCapture={(event) => {
                gestureEpochByPointerRef.current.delete(event.pointerId);
                cancelAnnotationGesture(event.pointerId);
                if(selectionBoxRef.current?.pointerId===event.pointerId){selectionBoxRef.current=null;setSelectionBox(null);setSelectionLasso([]);}
                if(eraserPointerRef.current===event.pointerId){eraserPointerRef.current=null;eraserPointsRef.current=[];setSelectionLasso([]);}
                if(focusPressStartRef.current?.pointerId===event.pointerId)cancelFocusPress();
                if(drawPointerRef.current===event.pointerId){if(liveMeetingActiveRef.current&&drawPreviewIdRef.current){const tail=drawPointsRef.current.at(-1)??{x:0,y:0};ephemeralPublisherRef.current({event_type:"preview",object_id:drawPreviewIdRef.current,label:"Pen stroke",x:tail.x,y:tail.y,points:[],color:"#72d8ee",variant:"straight",intent:"gesture"});}drawPointerRef.current=null;drawPointsRef.current=[];drawPreviewIdRef.current=null;setDrawPreview([]);}
                // WebKit can drop mouse capture during an active Space-pan. Keep
                // its primary-button baseline while the pointer remains in-board.
                if(event.pointerType==="mouse"&&panRef.current?.pointerId===event.pointerId&&panRef.current.buttonMask===1&&pointersRef.current.has(event.pointerId)&&((event.buttons&1)!==0||(event.isTrusted&&!spacePanRef.current))){
                  try{event.currentTarget.setPointerCapture(event.pointerId);return;}catch{/* Keep the in-board baseline until pointerleave. */}
                  return;
                }
                clearPointerTracking(event.pointerId);
              }}
            >
              <img key={getStratMeetMapAssetKey(map)+"-"+mapImageRetryKey} data-asset-key={getStratMeetMapAssetKey(map)} data-source-resolution={getStratMeetMapSourceLabel(map)} ref={imageRef} src={map.src} alt={map.name + " original full map"} draggable={false} onLoad={() => {
                cancelPointerGestures();setMapImageReady(true);setMapImageFailed(false);setStatus("");
                const nextLimit=calculateMaxZoom();setMaxZoom(nextLimit);
                const current=cameraStateRef.current,nextZoom=Math.min(current.zoom,nextLimit);
                const nextOffset=current.zoom<=1.001?getCenteredMapOffset(nextZoom):clampOffset(current.offset.x,current.offset.y,nextZoom);
                cameraStateRef.current={zoom:nextZoom,offset:nextOffset};
                setZoom(nextZoom);setOffset(nextOffset);
              }} onError={() => { setMapImageReady(false);setMapImageFailed(true);setStatus("This map image could not be loaded. Saved annotations are being kept safely."); }}/>
              {mapImageReady && hydratedMapKey === draftKey(teamId, userId, map.id) && <div className="strat-annotation-layer">
                <svg aria-label="Tactical routes and zones" viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:"absolute",inset:0,width:"100%",height:"100%",overflow:"visible",pointerEvents:"none"}}><defs><marker id="strat-route-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto-start-reverse"><path d="M0,0 L0,6 L7,3 z" fill="#72d8ee"/></marker></defs>
                  {(tool==="route"||tool==="arrow")&&routeDraft.length>0&&<g className="strat-route-draft-preview" aria-label="Live route preview"><polyline points={routeDraft.map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill="none" stroke={objectColor} strokeWidth={Math.max(4,strokeWidth*2)} strokeDasharray={routeDash==="dashed"?"12 8":routeDash==="dotted"?"2 8":routeDash==="dash-dot"?"12 6 2 6":undefined} strokeLinecap="round" strokeLinejoin="round" markerEnd={tool==="arrow"||routeArrow?"url(#strat-route-arrow)":undefined} vectorEffect="non-scaling-stroke"/>{routeDraft.map((point,index)=><circle key={"draft-"+index} cx={point.x*1000} cy={point.y*1000} r="9" fill="#07111d" stroke={objectColor} strokeWidth="3" vectorEffect="non-scaling-stroke"/> )}</g>}
                  {drawPreview.length>1&&<polyline className="strat-pen-live-preview" aria-label="Pen drawing preview" points={drawPreview.map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill="none" stroke={objectColor} strokeWidth={Math.max(3,strokeWidth*1.8)} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
                  {ephemeralEvents.filter(event=>event.event_type==="preview"&&!!event.object_id&&!!event.points?.length).map(event=><polyline key={event.event_id} className="strat-pen-live-preview strat-pen-live-preview-remote" aria-label={event.display_name+" live pen stroke"} points={(event.points??[]).map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill="none" stroke={event.color??"#72d8ee"} strokeWidth={Math.max(3,strokeWidth*1.8)} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
                  {ephemeralEvents.filter(event=>event.event_type==="shape-preview"&&!!event.object_id&&!!event.points?.length).map(event=>{const pts=event.points??[],a=pts[0],b=pts[1]??a,left=Math.min(a.x,b.x)*1000,top=Math.min(a.y,b.y)*1000,width=Math.abs(b.x-a.x)*1000,height=Math.abs(b.y-a.y)*1000;return <g key={event.event_id} className="strat-live-shape-preview" opacity=".82"><text x={a.x*1000} y={a.y*1000-14} fill={event.color??"#72d8ee"} fontSize="16" fontWeight="700">{event.display_name} · LIVE</text>{event.shape==="rectangle"||event.shape==="rounded-rectangle"?<rect x={left} y={top} width={Math.max(1,width)} height={Math.max(1,height)} rx={event.shape==="rounded-rectangle"?12:0} fill={event.fill??"#72d8ee"} fillOpacity={event.opacity??.2} stroke={event.color??"#72d8ee"} strokeWidth={event.width??3}/>:event.shape==="triangle"?<polygon points={((left+width/2)+","+top+" "+(left+width)+","+(top+height)+" "+left+","+(top+height))} fill={event.fill??"#72d8ee"} fillOpacity={event.opacity??.2} stroke={event.color??"#72d8ee"} strokeWidth={event.width??3}/>:event.shape==="polygon"?<polygon points={pts.map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill={event.fill??"#72d8ee"} fillOpacity={event.opacity??.2} stroke={event.color??"#72d8ee"} strokeWidth={event.width??3}/>:<ellipse cx={(a.x+b.x)*500} cy={(a.y+b.y)*500} rx={Math.max(2,(event.shape==="circle"?Math.min(Math.abs(b.x-a.x),Math.abs(b.y-a.y)):Math.abs(b.x-a.x))*500)} ry={Math.max(2,(event.shape==="circle"?Math.min(Math.abs(b.x-a.x),Math.abs(b.y-a.y)):Math.abs(b.y-a.y))*500)} fill={event.fill??"#72d8ee"} fillOpacity={event.opacity??.2} stroke={event.color??"#72d8ee"} strokeWidth={event.width??3}/>}</g>;})}
                  {ephemeralEvents.filter(event=>event.event_type==="route-preview"&&!!event.object_id&&!!event.points?.length).map(event=><g key={event.event_id} className="strat-live-route-preview" aria-label={event.display_name+" live route draft"}><polyline points={(event.points??[]).map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill="none" stroke={event.color??"#72d8ee"} strokeWidth={Math.max(4,strokeWidth*2)} strokeDasharray={event.dash==="dashed"?"12 8":event.dash==="dotted"?"2 8":event.dash==="dash-dot"?"12 6 2 6":undefined} strokeLinecap="round" strokeLinejoin="round" markerEnd={event.arrowhead===false?undefined:"url(#strat-route-arrow)"} vectorEffect="non-scaling-stroke"/>{(event.points??[]).map((point,index)=><circle key={index} cx={point.x*1000} cy={point.y*1000} r="8" fill="#07111d" stroke={event.color??"#72d8ee"} strokeWidth="3" vectorEffect="non-scaling-stroke"/>)}<text x={(event.points?.at(-1)?.x??0)*1000} y={(event.points?.at(-1)?.y??0)*1000-16} fill={event.color??"#72d8ee"} fontSize="18" fontWeight="700">{event.display_name} · LIVE</text></g>)}
                  {annotations.filter((item)=>item.visible!==false&&["route","draw","shape","zone"].includes(item.kind)).map((item)=><g key={item.id} data-strat-annotation-id={item.id} data-locked={item.locked?"true":"false"} className={[selectedIds.includes(item.id)||selectedId===item.id?"is-selected":"",item.kind==="zone"&&overlappingZoneIds.has(item.id)?"is-overlapping":""] .filter(Boolean).join(" ")} transform={item.rotation ? "rotate(" + item.rotation + " " + item.x*1000 + " " + item.y*1000 + ")" : undefined} style={{pointerEvents:"auto",cursor:item.locked?"not-allowed":"move"}} onPointerDown={(event)=>{if(event.pointerType==="mouse"&&(event.button!==0||spacePanRef.current))return;event.stopPropagation();if(tool==="eraser"){if(item.kind==="draw"&&!item.locked&&canEditCanvas){const bounds=stageRef.current?.getBoundingClientRect();if(bounds&&bounds.width>0&&bounds.height>0){eraserPointerRef.current=event.pointerId;eraserPointsRef.current=[{x:clamp((event.clientX-bounds.left)/bounds.width,0,1),y:clamp((event.clientY-bounds.top)/bounds.height,0,1)}];setSelectionLasso([...eraserPointsRef.current]);publishEraserPreview(eraserPointsRef.current);try{stageRef.current?.setPointerCapture(event.pointerId);}catch{}}}return;}if(tool!=="select")return;if(canEditCanvas&&!item.locked)event.currentTarget.setPointerCapture(event.pointerId);beginAnnotationDrag(item.id,event);}} onPointerCancel={(event)=>{cancelAnnotationGesture(event.pointerId);clearPointerTracking(event.pointerId);}} onLostPointerCapture={(event)=>{cancelAnnotationGesture(event.pointerId);clearPointerTracking(event.pointerId);}} onClick={(event)=>{if(event.detail===0){setSelectedId(item.id);setSelectedIds([item.id]);}}}>
                    {item.kind==="route" ? <>{(item.points??[]).slice(1).map((point,index)=>{const points=item.points??[],start=points[index],style=item.segmentStyles?.[index]??{},direction=style.direction??item.direction??(item.arrowhead===false?"none":"forward"),dash=style.dash??item.dash;const d="M "+(start.x*1000)+" "+(start.y*1000)+(item.variant==="orthogonal"?" L "+(point.x*1000)+" "+(start.y*1000)+" L "+(point.x*1000)+" "+(point.y*1000):item.variant==="curved"?" Q "+((start.x+point.x)*500)+" "+((start.y+point.y)*500-22)+" "+(point.x*1000)+" "+(point.y*1000):" L "+(point.x*1000)+" "+(point.y*1000));return <path key={"route-segment-"+index} d={d} fill="none" stroke={style.color??item.color??"#72d8ee"} strokeWidth={style.width??item.width??3} strokeOpacity={style.opacity??item.opacity??1} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash==="dashed"?"12 8":dash==="dotted"?"2 8":dash==="dash-dot"?"12 6 2 6":undefined} markerStart={direction==="reverse"||direction==="both"?"url(#strat-route-arrow)":undefined} markerEnd={direction==="forward"||direction==="both"?"url(#strat-route-arrow)":undefined}/>;})}
                    {item.kind==="route"&&tool==="select"&&selectedId===item.id&&!item.locked&&canEditCanvas&&(item.points??[]).map((point,index)=><g key={"route-wp-"+index}><circle className="strat-route-waypoint-hit" cx={point.x*1000} cy={point.y*1000} r={9} fill="transparent" stroke="transparent" strokeWidth={44} vectorEffect="non-scaling-stroke" pointerEvents="stroke" onPointerDown={event=>{if((event.pointerType==="mouse"&&(event.button!==0||spacePanRef.current))||tool!=="select"||!canEditCanvas||item.locked)return;event.stopPropagation();event.preventDefault();setBoardGestureActive(true);vertexDragRef.current={pointerId:event.pointerId,objectId:item.id,vertexIndex:index,before:annotationsRef.current,moved:false};try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}}}/><circle className="strat-route-waypoint" cx={point.x*1000} cy={point.y*1000} r={9} pointerEvents="none"/></g>)}</> : item.kind==="draw" ? <path d={(()=>{const pts=item.points??[];if(!pts.length)return "";const first=pts[0];let d="M "+(first.x*1000)+" "+(first.y*1000);for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(item.variant==="orthogonal")d+=" L "+(b.x*1000)+" "+(a.y*1000)+" L "+(b.x*1000)+" "+(b.y*1000);else if(item.variant==="curved")d+=" Q "+((a.x+b.x)*500)+" "+((a.y+b.y)*500-22)+" "+(b.x*1000)+" "+(b.y*1000);else d+=" L "+(b.x*1000)+" "+(b.y*1000);}return d;})()} fill="none" stroke={item.color??"#72d8ee"} strokeWidth={item.width??3} strokeOpacity={item.opacity??1} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={item.dash==="dashed"?"12 8":item.dash==="dotted"?"2 8":item.dash==="dash-dot"?"12 6 2 6":undefined}/> :
                    item.shape==="rectangle"||item.shape==="rounded-rectangle" ? <rect x={Math.min(item.points?.[0]?.x??item.x,item.points?.[1]?.x??item.x)*1000} y={Math.min(item.points?.[0]?.y??item.y,item.points?.[1]?.y??item.y)*1000} width={Math.abs((item.points?.[1]?.x??item.x)-(item.points?.[0]?.x??item.x))*1000} height={Math.abs((item.points?.[1]?.y??item.y)-(item.points?.[0]?.y??item.y))*1000} rx={item.shape==="rounded-rectangle"?12:0} fill={item.fill??"#72d8ee"} fillOpacity={item.opacity??.2} stroke={item.color??"#72d8ee"} strokeWidth={item.width??3}/> :
                    item.shape==="polygon" ? <polygon points={(item.points??[]).map((point)=>String(point.x*1000)+","+String(point.y*1000)).join(" ")} fill={item.fill??"#72d8ee"} fillOpacity={item.opacity??.2} stroke={item.color??"#72d8ee"} strokeWidth={item.width??3}/> :
                    item.shape==="triangle" ? <polygon points={(()=>{const a=item.points?.[0]??{x:item.x,y:item.y},b=item.points?.[1]??a;const l=Math.min(a.x,b.x)*1000,r=Math.max(a.x,b.x)*1000,t=Math.min(a.y,b.y)*1000,bt=Math.max(a.y,b.y)*1000;return ((l+r)/2)+","+t+" "+r+","+bt+" "+l+","+bt;})()} fill={item.fill??"#72d8ee"} fillOpacity={item.opacity??.2} stroke={item.color??"#72d8ee"} strokeWidth={item.width??3}/> :
                    <ellipse cx={((item.points?.[0]?.x??item.x)+(item.points?.[1]?.x??item.x))*500} cy={((item.points?.[0]?.y??item.y)+(item.points?.[1]?.y??item.y))*500} rx={Math.max(5,(item.shape==="circle"?Math.min(Math.abs((item.points?.[1]?.x??item.x)-(item.points?.[0]?.x??item.x)),Math.abs((item.points?.[1]?.y??item.y)-(item.points?.[0]?.y??item.y))):Math.abs((item.points?.[1]?.x??item.x)-(item.points?.[0]?.x??item.x)))*500)} ry={Math.max(5,(item.shape==="circle"?Math.min(Math.abs((item.points?.[1]?.x??item.x)-(item.points?.[0]?.x??item.x)),Math.abs((item.points?.[1]?.y??item.y)-(item.points?.[0]?.y??item.y))):Math.abs((item.points?.[1]?.y??item.y)-(item.points?.[0]?.y??item.y)))*500)} fill={item.fill??"#72d8ee"} fillOpacity={item.opacity??.2} stroke={item.color??"#72d8ee"} strokeWidth={item.width??3}/>}
                    {item.shape==="polygon"&&tool==="select"&&selectedId===item.id&&!item.locked&&canEditCanvas&&(item.points??[]).map((point,index)=><g key={index}><circle className="strat-polygon-vertex-hit" cx={point.x*1000} cy={point.y*1000} r={8} fill="transparent" stroke="transparent" strokeWidth={44} vectorEffect="non-scaling-stroke" pointerEvents="stroke" onPointerDown={event=>{if((event.pointerType==="mouse"&&(event.button!==0||spacePanRef.current))||tool!=="select"||!canEditCanvas||item.locked)return;event.stopPropagation();event.preventDefault();setBoardGestureActive(true);vertexDragRef.current={pointerId:event.pointerId,objectId:item.id,vertexIndex:index,before:annotationsRef.current,moved:false};try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}}}/><circle className="strat-polygon-vertex" cx={point.x*1000} cy={point.y*1000} r={8} pointerEvents="none"/></g>)}
                  </g>)}
                </svg>
                {annotations.filter((item)=>item.visible!==false&&item.kind!=="route"&&item.kind!=="draw"&&item.kind!=="shape"&&item.kind!=="zone").map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    data-strat-annotation-id={item.id}
                    data-locked={item.locked?"true":"false"}
                    className={`strat-annotation strat-annotation-${item.kind} ${["player","pin","marker"].includes(item.kind) ? "strat-annotation-collapsible-label" : ""} ${annotationLabelVisibleId===item.id ? "is-label-visible" : ""} ${item.kind === "pin" ? "pin-" + (item.pinType ?? "PLAN").toLowerCase() : ""} ${selectedIds.includes(item.id) || selectedId === item.id ? "is-selected" : ""}`}
                    style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, transform: `translate(-50%, -50%) rotate(${item.rotation ?? 0}deg) scale(${(item.size??1) / zoom})` }}
                    aria-label={item.kind === "player" ? "Player " + item.label : item.kind === "pin" ? (item.pinType ?? "PLAN") + " marker" : item.label}
                    title={["player","pin","marker"].includes(item.kind) ? undefined : item.label}
                    onPointerDown={(event) => {
                      if (event.pointerType === "mouse" && (event.button !== 0 || spacePanRef.current)) return;
                      event.stopPropagation();
                      if (["player","pin","marker"].includes(item.kind)) setAnnotationLabelVisibleId(item.id);
                      if (tool !== "select") return;
                      if (canEditCanvas&&!item.locked)event.currentTarget.setPointerCapture(event.pointerId);
                      beginAnnotationDrag(item.id,event);
                    }}
                    onClick={(event) => { if(["player","pin","marker"].includes(item.kind))setAnnotationLabelVisibleId(item.id);if(event.detail===0){setSelectedId(item.id);setSelectedIds([item.id]);} }}
                  >
                    {item.kind === "image" ? <img className="strat-image-marker" src={item.imageData??(item.asset_path?imageAssetUrls[item.asset_path]??"": "")} alt={item.imageAlt ?? item.label} draggable={false} style={{width:112*(item.imageWidth??1),height:112*(item.imageHeight??1),maxWidth:"min(90vw,280px)",maxHeight:"min(90vw,280px)",objectFit:(item.cropZoom??1)>1?"cover":"contain",objectPosition:(clamp(item.cropX??.5,0,1)*100)+"% "+(clamp(item.cropY??.5,0,1)*100)+"%",transform:"scaleX("+(item.flipX?-1:1)+") scaleY("+(item.flipY?-1:1)+") scale("+(item.cropZoom??1)+")"}}/> : item.kind==="marker"&&item.assetCategory==="character"&&item.assetUrl ? <><span className={`strat-character-marker-art strat-character-marker-art--${item.assetCropMode??"center-top"}`} role="img" aria-label={item.label+" face portrait"} style={{backgroundImage:`url("${item.assetUrl}")`}}/><span className="strat-pin-caption">{item.label}</span></> : item.kind === "text" ? <span className={`strat-text-marker strat-text-${item.variant??"plain"}`} style={{ fontSize: `${item.fontSize ?? 14}px`, color:item.color??"#f4fbff", background:item.variant==="plain"||item.variant==="heading"?"transparent":item.fill??"rgba(7,16,28,.88)" }}>{item.label}</span> : item.kind === "player" ? (() => { const member = members.find((candidate) => candidate.user_id === item.playerId); const playerTag = member?.player_number ? `P${member.player_number}` : item.label.slice(0, 1).toUpperCase(); return <><i className="strat-player-token">{playerTag}</i>{annotationLabelVisibleId === item.id && <span className="strat-player-name" title={item.label}>{item.label}</span>}</>; })() : <>{item.kind==="marker"?<TacticalMarkerGlyph type={item.variant??"checkpoint"}/>:<StratPinGlyph type={item.pinType??"PLAN"}/> }{annotationLabelVisibleId===item.id&&<span className="strat-pin-caption">{item.kind==="marker"?item.label:item.pinType==="HOLD"?"Hold":item.pinType==="DANGER"?"Danger":"Plan"}</span>}</>}
                  </button>
                ))}
                {ephemeralEvents.filter(event=>event.event_type==="cursor"||event.event_type==="focus").map(event=>{
                  const hue=livePointerHueByActor.get(event.actor_id)??stableParticipantHue(event.actor_id||event.user_id);
                  return <div key={event.event_id} role="group" className={"strat-live-pointer strat-live-pointer-"+event.event_type} style={{left:String(event.x*100)+"%",top:String(event.y*100)+"%",transform:"translate3d(-50%,-50%,0) scale("+String(event.event_type==="cursor"?1/Math.max(1,zoom):1)+")",borderColor:"hsl("+hue+" 86% 68%)",color:"hsl("+hue+" 86% 74%)"}} aria-label={event.display_name+" shared "+event.event_type}>
                    {event.event_type==="cursor"?<svg className="strat-live-cursor-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6"/></svg>:<span className="strat-live-focus-ring"/>}
                    <span className="strat-live-pointer-name">{event.player_number?"P"+event.player_number+" · ":""}{event.display_name}</span>
                    {event.event_type==="focus"&&<button type="button" className="strat-live-pointer-dismiss" aria-label={"Dismiss "+event.display_name+" focus marker"} onClick={()=>setEphemeralEvents(current=>current.filter(row=>row.event_id!==event.event_id))}><StratActionGlyph name="close" /></button>}
                  </div>;
                })}
                {ephemeralEvents.filter(event=>event.event_type==="object-preview"&&!!event.object_id).map(event=>{
                  const hue=livePointerHueByActor.get(event.actor_id)??stableParticipantHue(event.actor_id||event.user_id);
                  return <div key={event.event_id} className="strat-live-object-preview" style={{left:String(event.x*100)+"%",top:String(event.y*100)+"%",color:"hsl("+hue+" 88% 76%)",borderColor:"hsl("+hue+" 88% 68%)"}} aria-label={event.display_name+" moving "+(event.label||"object")}>
                    <span className="strat-live-object-preview-dot"/>
                    <span className="strat-live-object-preview-name">{event.player_number?"P"+event.player_number+" · ":""}{event.display_name} · {event.label||"Moving object"}</span>
                  </div>;
                })}
                {selectionBox&&<div className="strat-selection-box" style={{left:selectionBox.left*100+"%",top:selectionBox.top*100+"%",width:(selectionBox.right-selectionBox.left)*100+"%",height:(selectionBox.bottom-selectionBox.top)*100+"%"}} aria-hidden="true"/>}
                {selectionLasso.length>1&&<svg className="strat-selection-lasso" data-eraser-preview={tool==="eraser"} viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><polyline points={selectionLasso.map(point=>(point.x*1000)+","+(point.y*1000)).join(" ")} fill="none" stroke="rgba(114,216,238,.95)" strokeWidth="2.5" strokeDasharray="7 5" vectorEffect="non-scaling-stroke"/></svg>}
                {annotations.some(isStratMeetBoardObject)&&legendItems.some(item=>item.visible)&&<div className="strat-map-legend" aria-label="Tactical legend">{legendItems.filter(item=>item.visible).sort((a,b)=>a.order-b.order).map(item=><div className="strat-map-legend-item" key={item.id}><span className={"strat-map-legend-symbol strat-map-legend-"+item.symbol} style={{color:item.color,borderColor:item.color,backgroundColor:item.symbol==="zone"?item.color+"33":"transparent"}}/><span>{item.label}</span></div>)}</div>}
                {focusCoachMarkVisible&&<><div className="strat-focus-coach-scrim" aria-hidden="true"><span className="strat-focus-coach-demo"><i/></span></div><div className="strat-focus-coach" role="status" aria-live="polite"><strong>Quick focus</strong><span>Press and hold the map to share a focus point with your team.</span><button type="button" onClick={()=>dismissFocusCoachMark("dismissed")}>Skip</button></div></>}
                {selectedTransformHandles&&<svg className="strat-transform-handle-layer" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Selected object transform handles">
                  <line className="strat-transform-handle-stem" x1={selectedTransformHandles.pivot.x*1000} y1={selectedTransformHandles.pivot.y*1000} x2={selectedTransformHandles.rotatePoint.x*1000} y2={selectedTransformHandles.rotatePoint.y*1000}/>
                  {selectedTransformHandles.canResize&&<><circle className="strat-transform-hit-target" cx={selectedTransformHandles.resizePoint.x*1000} cy={selectedTransformHandles.resizePoint.y*1000} r={18} fill="transparent" stroke="transparent" strokeWidth={44} vectorEffect="non-scaling-stroke" pointerEvents="stroke" aria-label="Resize selected object" onPointerDown={event=>beginTransformGesture("resize",event)}/><circle className="strat-transform-handle strat-transform-resize-handle" cx={selectedTransformHandles.resizePoint.x*1000} cy={selectedTransformHandles.resizePoint.y*1000} r={10} pointerEvents="all" onPointerDown={event=>beginTransformGesture("resize",event)}/></>}
                  <circle className="strat-transform-hit-target" cx={selectedTransformHandles.rotatePoint.x*1000} cy={selectedTransformHandles.rotatePoint.y*1000} r={18} fill="transparent" stroke="transparent" strokeWidth={44} vectorEffect="non-scaling-stroke" pointerEvents="stroke" aria-label="Rotate selected object" onPointerDown={event=>beginTransformGesture("rotate",event)}/><circle className="strat-transform-handle strat-transform-rotate-handle" cx={selectedTransformHandles.rotatePoint.x*1000} cy={selectedTransformHandles.rotatePoint.y*1000} r={10} pointerEvents="all" onPointerDown={event=>beginTransformGesture("rotate",event)}/>
                </svg>}
              </div>}
              
              {sharedCursors.map(cursor=><div key={cursor.user_id} className="strat-shared-cursor" style={{left:(cursor.x*100)+"%",top:(cursor.y*100)+"%",color:cursor.color,"--cursor-color":cursor.color} as import("react").CSSProperties} aria-label={cursor.display_name+" cursor"}><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M3 2.5 20.5 16l-7.1 1.2-3.2 6.2L3 2.5Z" fill="currentColor" stroke="#07111d" strokeWidth="1.6" strokeLinejoin="round"/></svg></div>)}
            </div>
            {contextMenu&&<div className="strat-board-context-menu" role="menu" aria-label="Map context actions" style={{left:contextMenu.left,top:contextMenu.top}} onPointerDown={event=>event.stopPropagation()} onContextMenu={event=>event.preventDefault()}>
              {contextMenuObject?<>
                <button type="button" role="menuitem" disabled={!!contextMenuObject.locked} onClick={()=>{clipboardRef.current=copyTacticalObjects(annotations,[contextMenuObject.id]) as Annotation[];setStatus("Object copied to the Strat Meet clipboard.");setContextMenu(null);}}>Copy</button>
                <button type="button" role="menuitem" disabled={!canEditCanvas||!clipboardRef.current.length} onClick={()=>{pasteClipboard();setContextMenu(null);}}>Paste</button>
                <button type="button" role="menuitem" disabled={!!contextMenuObject.locked} onClick={()=>{const copy=duplicateTacticalObjects(annotations,[contextMenuObject.id],makeId)[0];if(copy){commitAnnotations(items=>[...items,copy]);setSelectedId(copy.id);setSelectedIds([copy.id]);}setContextMenu(null);}}>Duplicate</button>
                <button type="button" role="menuitem" onClick={()=>{commitAnnotations(items=>items.map(item=>item.id===contextMenuObject.id?{...item,locked:!item.locked}:item));setContextMenu(null);}}>{contextMenuObject.locked?"Unlock":"Lock"}</button>
                <button type="button" role="menuitem" disabled={!!contextMenuObject.locked} onClick={()=>{commitAnnotations(items=>items.filter(item=>item.id!==contextMenuObject.id));setSelectedId(null);setSelectedIds([]);setContextMenu(null);}}>Delete</button>
              </>:<>
                <button type="button" role="menuitem" onClick={()=>{const pin:Annotation={id:makeId(),kind:"pin",x:contextMenu.mapX,y:contextMenu.mapY,label:"PLAN",pinType:"PLAN"};commitAnnotations(items=>[...items,pin]);setSelectedId(pin.id);setSelectedIds([pin.id]);setContextMenu(null);}}>Add PLAN pin here</button>
                {liveMeetingActive&&<button type="button" role="menuitem" onClick={()=>{const region=focusRegionForAnnotations([{id:"focus",kind:"pin",x:contextMenu.mapX,y:contextMenu.mapY,label:"Focus"}]);if(region)sharedFocusPublisherRef.current?.(region);ephemeralPublisherRef.current({event_type:"focus",x:contextMenu.mapX,y:contextMenu.mapY});setContextMenu(null);}}>Share focus at this point</button>}
              </>}
              <button type="button" role="menuitem" onClick={()=>setContextMenu(null)}>Cancel</button>
            </div>}
          </div>
          {mapImageFailed ? <div className="strat-map-load-error" role="alert"><strong>Map image unavailable</strong><span>The map could not be loaded. Your saved discussion and annotations have not been cleared.</span><button type="button" onClick={()=>{setMapImageFailed(false);setMapImageReady(false);setMapImageRetryKey(value=>value+1);}}>Retry map</button></div> : !mapImageReady ? <p className="strat-map-loading" role="status">Loading {map.name}…</p> : hydratedMapKey !== draftKey(teamId, userId, map.id) ? <p className="strat-map-loading" role="status">{liveWorkspaceError ? "Saved discussion needs attention. See the meeting recovery notice above." : "Loading saved discussion…"}</p> : null}
          {status && <p className="strat-status" role="status">{status}</p>}
          {!canEditCanvas && <p className="strat-readonly-note">{liveMeetingActive ? "LIVE · CONNECTING — Preparing the shared board." : "This personal map is read-only for your current team role."}</p>}
          <StratMeetMobileTouchpad
            open={mobileTouchpadOpen}
            cursorColor={sharedCursors.find(cursor=>cursor.user_id===userId)?.color??"hsl(198 85% 66%)"}
            penActive={tool==="draw"}
            allowPen={canEditCanvas}
            onMove={delta=>{const current=mobileTouchpadCursorRef.current;if(!current)return {x:.5,y:.5};const next={x:clamp(current.x+delta.x,0,1),y:clamp(current.y+delta.y,0,1)};mobileTouchpadCursorRef.current=next;cursorPublisherRef.current?.(next);return next;}}
            onPenActivate={()=>{touchpadPenActivationRef.current=true;setTool("draw");setStatus("Pen activated from Touchpad · hold and drag to draw.");}}
            onClose={()=>{cursorPublisherRef.current?.(null);setMobileTouchpadOpen(false);setMobileSettingsOpen(true);}}
            onDrawStart={point=>{const stage=stageRef.current;if(!stage)return;const bounds=stage.getBoundingClientRect();const common={bubbles:true,cancelable:true,clientX:bounds.left+point.x*bounds.width,clientY:bounds.top+point.y*bounds.height,button:0,buttons:1,pointerId:991,pointerType:"mouse",isPrimary:true};stage.dispatchEvent(new PointerEvent("pointerdown",common));}}
            onDrawMove={point=>{const stage=stageRef.current;if(!stage)return;const bounds=stage.getBoundingClientRect();const common={bubbles:true,cancelable:true,clientX:bounds.left+point.x*bounds.width,clientY:bounds.top+point.y*bounds.height,button:0,buttons:1,pointerId:991,pointerType:"mouse",isPrimary:true};stage.dispatchEvent(new PointerEvent("pointermove",common));}}
            onDrawEnd={point=>{const stage=stageRef.current;if(!stage)return;const bounds=stage.getBoundingClientRect();const common={bubbles:true,cancelable:true,clientX:bounds.left+point.x*bounds.width,clientY:bounds.top+point.y*bounds.height,button:0,buttons:0,pointerId:991,pointerType:"mouse",isPrimary:true};stage.dispatchEvent(new PointerEvent("pointerup",common));}}
          />
        </div>
        <button type="button" className="strat-settings-edge-tab" onClick={()=>{setMobileSettingsOpen(value=>!value);if(!mobileSettingsOpen)setMobileTouchpadOpen(false);}} aria-expanded={mobileSettingsOpen}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M5.99 5.99l1.42 1.42M16.59 16.59l1.42 1.42M18.01 5.99l-1.42 1.42M7.41 16.59l-1.42 1.42"/><circle cx="12" cy="12" r="5.2"/></svg><span>{mobileSettingsOpen?"Hide settings":"Tool settings"}</span></button>
        <aside className={"strat-properties"+(!mobileSettingsOpen?" is-collapsed":"")}>
          <div className="strat-panel-heading"><span className="strat-kicker">TOOL SETTINGS</span><strong>{tool==="select"?(selected?(selectedIds.length>1?selectedIds.length+" selected":"Selected item"):"Select & edit"):tool==="pan"?"Pan map":tool==="highlighter"?"Highlighter":tool==="draw"?"Pen":tool.charAt(0).toUpperCase()+tool.slice(1)}</strong></div>
          {tool==="select"&&<label className="strat-multiselect-toggle"><input type="checkbox" checked={multiSelectMode} onChange={(event)=>{setMultiSelectMode(event.target.checked);if(!event.target.checked&&selectedId)setSelectedIds([selectedId]);}}/> Multi-select</label>}
          {tool==="select"&&<label className="strat-multiselect-toggle"><input type="checkbox" checked={snapToGrid} onChange={event=>setSnapToGrid(event.target.checked)}/> Snap to grid</label>}
          {tool==="select"&&<label className="strat-selection-mode">Selection shape<select value={selectionMode} onChange={(event)=>setSelectionMode(event.target.value as "box"|"lasso")}><option value="box">Rectangle</option><option value="lasso">Freehand</option></select></label>}
          {tool==="select"&&liveMeetingActive&&canEditCanvas&&selectedIds.length>0&&<button className="strat-share-focus-button" type="button" onClick={()=>{const region=focusRegionForAnnotations(annotations.filter(item=>selectedIds.includes(item.id)));if(region)sharedFocusPublisherRef.current?.(region);}}>Share focus on selection</button>}
          {tool==="select"&&selectedIds.length>1 && <div className="strat-object-actions strat-selection-actions"><button type="button" onClick={()=>{const picked=annotations.filter(item=>selectedIds.includes(item.id));const unlock=picked.length>0&&picked.every(item=>item.locked);commitAnnotations(items=>items.map(item=>selectedIds.includes(item.id)?{...item,locked:!unlock}:item));setStatus(unlock?"Selected objects unlocked.":"Selected objects locked.");}}>{annotations.filter(item=>selectedIds.includes(item.id)).every(item=>item.locked)?"Unlock all":"Lock selected"}</button><button type="button" onClick={groupSelected}>Group</button><button type="button" onClick={ungroupSelected}>Ungroup</button><button type="button" onClick={()=>alignSelected("x","start")}>Align left</button><button type="button" onClick={()=>alignSelected("x","center")}>Center X</button><button type="button" onClick={()=>alignSelected("x","end")}>Align right</button><button type="button" onClick={()=>alignSelected("y","start")}>Align top</button><button type="button" onClick={()=>alignSelected("y","center")}>Center Y</button><button type="button" onClick={()=>alignSelected("y","end")}>Align bottom</button><button type="button" onClick={()=>distributeSelected("x")}>Distribute X</button><button type="button" onClick={()=>distributeSelected("y")}>Distribute Y</button><button type="button" onClick={()=>moveSelectedStack(-1)}>Send backward</button><button type="button" onClick={()=>moveSelectedStack(1)}>Bring forward</button><button type="button" onClick={()=>rotateSelected(-15)}>Rotate −15°</button><button type="button" onClick={()=>rotateSelected(15)}>Rotate +15°</button></div>}
          {tool === "pin" && <div className="strat-control-group"><label htmlFor="strat-pin-type">Pin type</label><select id="strat-pin-type" value={pinType} onChange={(event) => setPinType(event.target.value as typeof pinType)}><option value="PLAN">Plan</option><option value="HOLD">Hold</option><option value="DANGER">Danger</option></select><small>Choose Pin, then tap the map.</small></div>}
          {tool === "player" && <div className="strat-control-group"><label htmlFor="strat-player">Team player</label><select id="strat-player" value={selectedPlayerId} onChange={(event) => setSelectedPlayerId(event.target.value)}><option value="">Choose player</option>{sortedMembers.map((member) => <option key={member.user_id} value={member.user_id}>{member.player_number ? `P${member.player_number} · ` : ""}{member.display_name}</option>)}</select><small>Choose Player, then tap their map position.</small></div>}
          {tool === "text" && <div className="strat-control-group"><label htmlFor="strat-text">Text label</label><textarea id="strat-text" value={textDraft} maxLength={180} onChange={(event) => setTextDraft(event.target.value)} placeholder="Write a map note…" rows={3}/><label>Text style<select value={textVariant} onChange={(event)=>setTextVariant(event.target.value)}><option value="plain">Plain text</option><option value="heading">Heading</option><option value="instruction">Numbered instruction</option><option value="callout">Callout bubble</option><option value="sticky">Sticky note</option></select></label><StratMeetColorPicker label="Text color" value={objectColor} onChange={setObjectColor}/><StratMeetColorPicker label="Background" value={fillColor} onChange={setFillColor}/><small>{textDraft.length}/180 · Choose Text, then tap the map.</small></div>}
          {(tool === "shape" || tool === "zone") && <div className="strat-control-group">{tool === "zone" ? <><label>Zone type<select value={zoneType} onChange={(event)=>setZoneType(event.target.value)}>{["safe","danger","contested","hold","loot","regroup","observation","custom"].map((value)=><option key={value} value={value}>{value}</option>)}</select></label><label>Boundary<select value={zoneBoundary} onChange={(event)=>setZoneBoundary(event.target.value)}>{["circle","ellipse","rectangle","polygon"].map((value)=><option key={value} value={value}>{value}</option>)}</select></label></> : <label>Shape type<select value={shapeType} onChange={(event)=>setShapeType(event.target.value)}>{["circle","ellipse","rectangle","triangle","polygon"].map((value)=><option key={value} value={value}>{value}</option>)}</select></label>}{((tool === "shape" && shapeType === "polygon") || (tool === "zone" && zoneBoundary === "polygon")) && shapeDraft.length >= 3 && <button type="button" onClick={finishPolygon}>Finish {tool === "zone" ? "zone" : "polygon"} · {shapeDraft.length} vertices</button>}</div>}
          {tool === "marker" && <div className="strat-control-group"><label>Free Fire map-reference marker library</label><select value={markerType} onChange={event=>setMarkerType(event.target.value)}><optgroup label="Tactical callout symbols">{STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS.map(marker=><option key={marker.id} value={marker.id}>{marker.label}</option>)}</optgroup><optgroup label="Map and object markers">{STRAT_MEET_OBJECT_MARKERS.map(marker=><option key={marker.id} value={marker.id}>{marker.label}</option>)}</optgroup><option value="character">Character portrait marker</option></select>{markerType==="character"&&<><label>Character portrait</label><select value={selectedCharacterId} onChange={event=>setSelectedCharacterId(event.target.value)}>{STRAT_MEET_CHARACTER_PORTRAITS.map(character=><option key={character.id} value={character.id}>{character.label}</option>)}</select><small>{STRAT_MEET_CHARACTER_PORTRAITS.length} character portraits · sourced from the existing Character Database.</small></>}<small>Map-reference symbols are original Squad OS vectors mapped to concepts documented in Garena patch notes; they are not extracted official game artwork. Character portraits reuse the existing Character Database image catalogue; Nulla and Primis use separately cropped panels from a credited community reference. The Character Database itself is unchanged.</small><div className="strat-trusted-asset-sources"><strong>Trusted source registry</strong>{STRAT_MEET_TRUSTED_ASSET_SOURCES.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>)}</div></div>}
          {tool === "image" && <div className="strat-control-group"><label>Team image / logo</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event)=>handleImageUpload(event.target.files?.[0])}/><small>PNG, JPG or WebP · source up to 4 MB · compressed before saving.</small>{imageDraft && <button type="button" onClick={()=>setStatus("Image ready · tap the map to place it.")}>Ready to place · {imageDraftName}</button>}</div>}
          {["draw","highlighter","brush"].includes(tool) && <div className="strat-control-group"><StratMeetColorPicker label="Stroke color" value={objectColor} onChange={setObjectColor}/><label>Stroke width<input type="range" min="1" max="10" value={strokeWidth} onChange={event=>setStrokeWidth(Number(event.target.value))}/></label></div>}
          {(tool==="route"||tool==="arrow") && <div className="strat-control-group"><StratMeetColorPicker label="Route color" value={objectColor} onChange={setObjectColor}/><label>Line width<input type="range" min="1" max="10" value={strokeWidth} onChange={event=>setStrokeWidth(Number(event.target.value))}/></label></div>}
          {(tool==="shape"||tool==="zone") && <div className="strat-control-group"><StratMeetColorPicker label="Border color" value={objectColor} onChange={setObjectColor}/><StratMeetColorPicker label="Fill color" value={fillColor} onChange={setFillColor}/><label>Border width<input type="range" min="1" max="10" value={strokeWidth} onChange={event=>setStrokeWidth(Number(event.target.value))}/></label></div>}
          {tool==="marker" && <div className="strat-control-group"><StratMeetColorPicker label="Marker color" value={objectColor} onChange={setObjectColor}/></div>}
          {(tool === "route" || tool === "arrow") && <div className="strat-control-group"><details className="strat-settings-advanced"><summary>Advanced route options</summary><div className="strat-advanced-fields"><label>Route pattern<select value={routePattern} onChange={(event)=>setRoutePattern(event.target.value as "single"|"branch"|"parallel"|"retreat")}><option value="single">Single path</option><option value="branch">Branching from start</option><option value="parallel">Parallel lanes</option><option value="retreat">Return / retreat</option></select></label><small>{routePattern==="branch"?"First point is the hub; each later point is a branch exit.":routePattern==="parallel"?"Draw one path; two offset lanes will be created.":routePattern==="retreat"?"The route direction is reversed toward its starting point.":"Draw a single route with optional waypoints."}</small><label>Route shape<select value={routeStyle} onChange={(event)=>setRouteStyle(event.target.value as typeof routeStyle)}><option value="straight">Straight / Multi-waypoint</option><option value="curved">Curved</option><option value="orthogonal">Right-angle</option></select></label><label>Line pattern<select value={routeDash} onChange={(event)=>setRouteDash(event.target.value as typeof routeDash)}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="dash-dot">Dash-dot</option></select></label><label><input type="checkbox" checked={routeArrow} onChange={(event)=>setRouteArrow(event.target.checked)}/> Arrowhead</label><small>{routeDraft.length ? String(routeDraft.length) + " points · add waypoints, then finish." : "Tap the map to set the route start, then add waypoints."}</small></div></details><div className="strat-route-draft-actions">{routeDraft.length >= 2 && <button type="button" className="strat-route-finish" onClick={finishRoute}>Finish route</button>}<button type="button" className="strat-route-cancel" onClick={() => { clearRouteDraftPreview();setRouteDraft([]);setTool("select"); }}>Cancel route</button></div></div>}
          {tool==="select"&&selected && <div className="strat-selected-editor">
            <span className="strat-selected-type">{selected.kind.toUpperCase()}</span>
            {["route","draw","shape","zone","marker"].includes(selected.kind) && <>
              <label>Label<input value={selected.label} maxLength={48} onChange={(event)=>updateSelected({label:event.target.value})}/></label>
              <StratMeetColorPicker label="Stroke color" value={selected.color??"#72d8ee"} onChange={color=>updateSelected({color})}/>
              {(selected.kind==="shape"||selected.kind==="zone")&&<><StratMeetColorPicker label="Fill color" value={selected.fill??"#72d8ee"} onChange={color=>updateSelected({fill:color})}/><label>Fill opacity<input type="range" min=".05" max=".8" step=".05" value={selected.opacity??.2} onChange={(event)=>updateSelected({opacity:Number(event.target.value)})}/></label>{selected.kind==="zone"&&<label>Zone type<select value={selected.variant??"hold"} onChange={(event)=>updateSelected({variant:event.target.value,label:event.target.value.toUpperCase()})}>{["safe","danger","contested","hold","loot","regroup","observation","custom"].map((value)=><option key={value} value={value}>{value}</option>)}</select></label>}</>}
              <label>Line width<input type="range" min="1" max="10" value={selected.width??3} onChange={(event)=>updateSelected({width:Number(event.target.value)})}/></label>
              <label>Line style<select value={selected.dash??"solid"} onChange={(event)=>updateSelected({dash:event.target.value})}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="dash-dot">Dash-dot</option></select></label>
              {selected.shape==="polygon"&&(selected.kind==="shape"||selected.kind==="zone")&&<div className="strat-object-actions"><button type="button" disabled={(selected.points??[]).length<=3} onClick={()=>{const points=removePolygonVertex(selected.points??[],(selected.points??[]).length-1);if(points)updateSelected({points,x:points[0].x,y:points[0].y});else setStatus("At least three valid polygon vertices must remain.");}}>Remove vertex</button><button type="button" disabled={(selected.points??[]).length>=100} onClick={()=>{const points=selected.points??[];let best=0,length=-1;for(let i=0;i<points.length;i++){const next=(i+1)%points.length,d=Math.hypot(points[next].x-points[i].x,points[next].y-points[i].y);if(d>length){length=d;best=i;}}const updated=insertPolygonVertex(points,best);if(updated)updateSelected({points});else setStatus("Vertex could not be added without creating an invalid polygon.");}}>Add vertex</button><small>Drag a vertex handle on the map. Invalid crossings are blocked.</small></div>}{selected.kind==="route"&&<>
                <label>Path variant<select value={selected.variant??"straight"} onChange={(event)=>updateSelected({variant:event.target.value})}><option value="straight">Straight</option><option value="curved">Curved</option><option value="orthogonal">Right-angle</option></select></label>
                <label>Route opacity<input type="range" min="0" max="1" step=".05" value={selected.opacity??1} onChange={event=>updateSelected({opacity:Number(event.target.value)})}/><small>{Math.round((selected.opacity??1)*100)}%</small></label>
                <label>Direction<select value={selected.direction??(selected.arrowhead===false?"none":"forward")} onChange={event=>updateSelected({direction:event.target.value as "forward"|"reverse"|"both"|"none",arrowhead:event.target.value!=="none"})}><option value="forward">Forward</option><option value="reverse">Reverse</option><option value="both">Both ends</option><option value="none">No arrowheads</option></select></label>
                <label><input type="checkbox" checked={selected.arrowhead!==false} onChange={(event)=>updateSelected({arrowhead:event.target.checked,direction:event.target.checked?(selected.direction??"forward"):"none"})}/> Arrowhead</label>
                <details className="strat-settings-advanced strat-route-segment-details"><summary>Per-segment styling</summary><div className="strat-route-segment-editor"><label>Segment<select value={Math.min(selectedSegmentIndex,Math.max(0,(selected.points??[]).length-2))} onChange={event=>setSelectedSegmentIndex(Number(event.target.value))}>{(selected.points??[]).slice(1).map((_,index)=><option key={index} value={index}>Segment {index+1}</option>)}</select></label>{(()=>{const activeIndex=Math.min(selectedSegmentIndex,Math.max(0,(selected.points??[]).length-2)),style=selected.segmentStyles?.[activeIndex]??{};const patch=(change:NonNullable<Annotation["segmentStyles"]>[number])=>{const count=Math.max(0,(selected.points??[]).length-1),styles=Array.from({length:count},(_,index)=>({...selected.segmentStyles?.[index]}));styles[activeIndex]={...styles[activeIndex],...change};updateSelected({segmentStyles:styles});};return <><StratMeetColorPicker label="Segment color" value={style.color??selected.color??"#72d8ee"} onChange={color=>patch({color})}/><label>Segment width<input type="range" min="1" max="10" value={style.width??selected.width??3} onChange={event=>patch({width:Number(event.target.value)})}/></label><label>Segment pattern<select value={style.dash??selected.dash??"solid"} onChange={event=>patch({dash:event.target.value})}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="dash-dot">Dash-dot</option></select></label><label>Segment opacity<input type="range" min="0" max="1" step=".05" value={style.opacity??selected.opacity??1} onChange={event=>patch({opacity:Number(event.target.value)})}/></label><label>Segment direction<select value={style.direction??selected.direction??(selected.arrowhead===false?"none":"forward")} onChange={event=>patch({direction:event.target.value as "forward"|"reverse"|"both"|"none"})}><option value="forward">Forward</option><option value="reverse">Reverse</option><option value="both">Both</option><option value="none">None</option></select></label></>;})()}</div></details>
                <div className="strat-object-actions"><button type="button" onClick={()=>{const points=[...(selected.points??[])];if(points.length>=100)return;let best=0,length=-1;for(let i=0;i<points.length-1;i++){const distance=Math.hypot(points[i+1].x-points[i].x,points[i+1].y-points[i].y);if(distance>length){length=distance;best=i;}}const next=points[best+1];points.splice(best+1,0,{x:(points[best].x+next.x)/2,y:(points[best].y+next.y)/2});updateSelected({points});}}>Add waypoint</button><button type="button" onClick={()=>updateSelected(reverseRouteAnnotation(selected))}>Reverse</button><button type="button" disabled={(selected.points??[]).length<3} onClick={()=>{const points=selected.points??[],middle=Math.floor((points.length-1)/2);const first:Annotation={...selected,id:makeId(),x:points[0].x,y:points[0].y,points:points.slice(0,middle+1),segmentStyles:selected.segmentStyles?.slice(0,middle),label:selected.label+" A"};const second:Annotation={...selected,id:makeId(),x:points[middle].x,y:points[middle].y,points:points.slice(middle),segmentStyles:selected.segmentStyles?.slice(middle),label:selected.label+" B"};commitAnnotations(items=>items.flatMap(item=>item.id===selected.id?[first,second]:[item]));setSelectedId(first.id);setSelectedIds([first.id,second.id]);}}>Split route</button></div>
                {(selected.points??[]).map((point,index)=><div className="strat-waypoint-row" key={index}><span>WP {index+1}</span><label>X<input type="number" min="0" max="1" step=".001" value={point.x.toFixed(3)} onChange={(event)=>updateSelected({points:(selected.points??[]).map((p,i)=>i===index?{...p,x:clamp(Number(event.target.value),0,1)}:p),...(index===0?{x:clamp(Number(event.target.value),0,1)}:{})})}/></label><label>Y<input type="number" min="0" max="1" step=".001" value={point.y.toFixed(3)} onChange={(event)=>updateSelected({points:(selected.points??[]).map((p,i)=>i===index?{...p,y:clamp(Number(event.target.value),0,1)}:p),...(index===0?{y:clamp(Number(event.target.value),0,1)}:{})})}/></label><button type="button" disabled={(selected.points??[]).length<=2} onClick={()=>updateSelected({points:(selected.points??[]).filter((_,i)=>i!==index)})}><StratActionGlyph name="close" /></button></div>)}
              </>}
            </>}
            {tool==="select"&&selectedIds.length===2&&annotations.filter(item=>selectedIds.includes(item.id)&&item.kind==="route").length===2&&<button type="button" onClick={joinSelectedRoutes}>Join routes</button>}
            <div className="strat-object-actions"><button type="button" onClick={duplicateSelected}>Duplicate</button><button type="button" onClick={()=>updateSelected({locked:!selected.locked})}>{selected.locked?"Unlock":"Lock"}</button><button type="button" onClick={()=>moveSelectedStack(-1)}>Send back</button><button type="button" onClick={()=>moveSelectedStack(1)}>Bring forward</button><button type="button" onClick={()=>rotateSelected(-15)}><StratActionGlyph name="rotate-left" /> 15°</button><button type="button" onClick={()=>rotateSelected(15)}><StratActionGlyph name="rotate-right" /> 15°</button></div>
            {selected.kind === "image" ? <><label>Image label<input value={selected.label} maxLength={48} onChange={(event)=>updateSelected({label:event.target.value,imageAlt:event.target.value})}/></label><label>Image scale<input type="range" min=".25" max="2.5" step=".05" value={selected.size??1} onChange={(event)=>updateSelected({size:Number(event.target.value)})}/><small>{Math.round((selected.size??1)*100)}%</small></label><label>Rotation<input type="range" min="-180" max="180" value={selected.rotation??0} onChange={(event)=>updateSelected({rotation:Number(event.target.value)})}/></label><label><input type="checkbox" checked={selected.aspectRatioLocked!==false} onChange={event=>updateSelected({aspectRatioLocked:event.target.checked,...(event.target.checked?{imageHeight:selected.imageWidth??1}:{})})}/> Lock aspect ratio</label><label>Image width<input type="range" min=".25" max="2.5" step=".05" value={selected.imageWidth??1} onChange={event=>{const value=Number(event.target.value);updateSelected({imageWidth:value,...(selected.aspectRatioLocked!==false?{imageHeight:value}:{})});}}/><small>{Math.round((selected.imageWidth??1)*100)}%</small></label><label>Image height<input type="range" min=".25" max="2.5" step=".05" disabled={selected.aspectRatioLocked!==false} value={selected.imageHeight??1} onChange={event=>updateSelected({imageHeight:Number(event.target.value)})}/><small>{Math.round((selected.imageHeight??1)*100)}%</small></label><details className="strat-settings-advanced"><summary>Crop &amp; orientation</summary><div className="strat-advanced-fields"><label>Crop zoom<input type="range" min="1" max="3" step=".1" value={selected.cropZoom??1} onChange={event=>updateSelected({cropZoom:Number(event.target.value)})}/></label><label>Crop horizontal<input type="range" min="0" max="1" step=".01" value={selected.cropX??.5} onChange={event=>updateSelected({cropX:Number(event.target.value)})}/></label><label>Crop vertical<input type="range" min="0" max="1" step=".01" value={selected.cropY??.5} onChange={event=>updateSelected({cropY:Number(event.target.value)})}/></label><div className="strat-object-actions"><button type="button" onClick={()=>updateSelected({cropZoom:1,cropX:.5,cropY:.5})}>Reset crop</button><button type="button" onClick={()=>updateSelected({flipX:!selected.flipX})}>Flip horizontal</button><button type="button" onClick={()=>updateSelected({flipY:!selected.flipY})}>Flip vertical</button></div></div></details><label>Replace image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={imageUploadBusy} onChange={event=>{void replaceSelectedImage(event.target.files?.[0]);event.currentTarget.value="";}}/></label>{imageUploadBusy&&<button type="button" onClick={cancelImageUpload}>Cancel replacement upload</button>}</> : selected.kind === "text" ? <><label>Label<textarea value={selected.label} maxLength={180} rows={3} onChange={(event) => updateSelected({ label: event.target.value })}/></label><label>Text size<input aria-label="Text size" type="range" min="10" max="28" step="1" value={selected.fontSize ?? 14} onChange={(event) => updateSelected({ fontSize: Number(event.target.value) })}/><small>{selected.fontSize ?? 14}px</small></label><label>Text style<select value={selected.variant??"plain"} onChange={(event)=>updateSelected({variant:event.target.value})}><option value="plain">Plain</option><option value="heading">Heading</option><option value="instruction">Instruction</option><option value="callout">Callout</option><option value="sticky">Sticky note</option></select></label><StratMeetColorPicker label="Text color" value={selected.color??"#f4fbff"} onChange={color=>updateSelected({color})}/><StratMeetColorPicker label="Background" value={selected.fill??"#07101c"} onChange={color=>updateSelected({fill:color})}/></> : selected.kind === "pin" ? <label>Pin type<select value={selected.pinType ?? "PLAN"} onChange={(event) => updateSelected({ pinType: event.target.value as Annotation["pinType"], label: event.target.value })}><option value="PLAN">Plan</option><option value="HOLD">Hold</option><option value="DANGER">Danger</option></select></label> : selected.kind === "player" ? <><label>Player<select value={selected.playerId ?? ""} onChange={(event) => { const member = members.find((item) => item.user_id === event.target.value); updateSelected({ playerId: member?.user_id, label: member?.display_name ?? selected.label }); }}><option value="">Choose player</option>{sortedMembers.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select></label><label>Marker size<input aria-label="Player marker size" type="range" min="0.6" max="1.6" step="0.1" value={selected.size ?? 1} onChange={(event) => updateSelected({ size: Number(event.target.value) })}/><small>{Math.round((selected.size ?? 1) * 100)}%</small></label></> : null}
            <button type="button" className="strat-delete-button" onClick={removeSelected}>Remove item</button>
          </div>}
          {tool==="select"&&!selected && <div className="strat-empty-properties"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5"/></svg><p>Select a tool, then tap the map to add a marker.</p></div>}
          {tool==="image"&&imageDraft&&<div className="strat-image-upload-state"><strong>{imageUploadBusy?"UPLOADING TEAM IMAGE":imageUploadRetry?"UPLOAD FAILED · RETRY READY":"IMAGE READY"}</strong><small>{imageUploadBusy?"Cancel stops this placement and removes the uploaded asset when the request settles.":imageUploadRetry?"Retry the same placement, or cancel it.":"Tap the map to place the image."}</small><div>{imageUploadBusy?<button type="button" onClick={cancelImageUpload}>Cancel upload</button>:<><button type="button" onClick={()=>{setTool("select");setImageDraft(null);setImageUploadRetry(false);imageUploadRetryRef.current=null;}}>Cancel image</button>{imageUploadRetry&&<button type="button" onClick={retryImageUpload}>Retry upload</button>}</>}</div></div>}
          {overlappingZoneIds.size>0&&<p className="strat-zone-overlap-warning" role="status">Zone overlap warning · {overlappingZoneIds.size} zone boundaries intersect. Review the highlighted areas.</p>}
          {tool==="eraser"&&<div className="strat-eraser-mode"><label>Erase mode<select aria-label="Erase mode" value={eraserMode} onChange={event=>setEraserMode(event.target.value as "stroke"|"lasso")}><option value="stroke">Partial stroke</option><option value="lasso">Freehand erase</option></select></label><small>{eraserMode==="stroke"?"Erase only the stroke segments under your path.":"Draw a closed loop to remove intersecting drawing strokes only."}</small></div>}
          {tool==="select"&&<><details className="strat-settings-advanced strat-board-management"><summary>Board management <span>Legend &amp; layers</span></summary><div className="strat-board-management-content"><div className="strat-legend-manager">
            <strong>TACTICAL LEGEND</strong>
            <p>Shared symbols shown on the board and included in tactical exports when enabled.</p>
            {legendItems.map((item,index)=><div className="strat-legend-row" key={item.id}>
              <label>Label<input aria-label={"Legend label "+item.label} disabled={!canEditCanvas} value={item.label} maxLength={40} onChange={event=>updateLegendItems(items=>items.map(row=>row.id===item.id?{...row,label:event.target.value}:row))}/></label>
              <StratMeetColorPicker label={"Legend color "+item.label} value={item.color} onChange={color=>updateLegendItems(items=>items.map(row=>row.id===item.id?{...row,color}:row))}/>
              <label>Symbol<select aria-label={"Legend symbol "+item.label} disabled={!canEditCanvas} value={item.symbol} onChange={event=>updateLegendItems(items=>items.map(row=>row.id===item.id?{...row,symbol:event.target.value}:row))}><option value="arrow">Arrow</option><option value="dashed-arrow">Dashed arrow</option><option value="zone">Zone</option><option value="circle">Circle</option><option value="square">Square</option><option value="triangle">Triangle</option></select></label>
              <label className="strat-legend-check"><input type="checkbox" disabled={!canEditCanvas} checked={item.visible} onChange={event=>updateLegendItems(items=>items.map(row=>row.id===item.id?{...row,visible:event.target.checked}:row))}/> Show</label>
              <label className="strat-legend-check"><input type="checkbox" disabled={!canEditCanvas} checked={item.includeInExport} onChange={event=>updateLegendItems(items=>items.map(row=>row.id===item.id?{...row,includeInExport:event.target.checked}:row))}/> Export</label>
              <button type="button" disabled={!canEditCanvas||index===0} aria-label={"Move legend item "+item.label+" up"} onClick={()=>updateLegendItems(items=>{const next=[...items];[next[index-1],next[index]]=[next[index],next[index-1]];return next;})}><StratActionGlyph name="up" /></button>
              <button type="button" disabled={!canEditCanvas||index===legendItems.length-1} aria-label={"Move legend item "+item.label+" down"} onClick={()=>updateLegendItems(items=>{const next=[...items];[next[index+1],next[index]]=[next[index],next[index+1]];return next;})}><StratActionGlyph name="down" /></button>
              <button type="button" disabled={!canEditCanvas} aria-label={"Remove legend item "+item.label} onClick={()=>updateLegendItems(items=>items.filter(row=>row.id!==item.id))}>Remove</button>
            </div>)}
            <button type="button" className="strat-legend-add" disabled={!canEditCanvas||legendItems.length>=8} onClick={()=>updateLegendItems(items=>[...items,{id:makeId(),label:"New tactical marker",color:"#72d8ee",symbol:"circle",visible:true,includeInExport:true,order:items.length}])}>Add legend item</button>
            <button type="button" className="strat-legend-reset" disabled={!canEditCanvas} onClick={()=>updateLegendItems(()=>TACTICAL_LEGEND_DEFAULTS.map(item=>({...item})))}>Reset default legend</button>
          </div>
          <div className="strat-layer-manager">
            <strong>LAYERS</strong>
            <input aria-label="Search layers" placeholder="Search layers…" value={layerSearch} onChange={event=>setLayerSearch(event.target.value)}/>
            {layerNames.filter(layer=>layer.toLowerCase().includes(layerSearch.toLowerCase())).map(layer=><div className="strat-layer-row" key={layer}>
              <button type="button" aria-label={(layerIsVisible(layer)?"Hide ":"Show ")+layer} onClick={()=>toggleLayerVisibility(layer)}><StratActionGlyph name={layerIsVisible(layer)?"layer-visible":"layer-hidden"}/></button>
              {editingLayer===layer?<><input aria-label="Layer name" value={layerNameDraft} maxLength={32} onChange={event=>setLayerNameDraft(event.target.value)}/><button type="button" onClick={()=>renameLayer(layer)}>Save</button><button type="button" onClick={()=>setEditingLayer(null)}>Cancel</button></>:<button type="button" className="strat-layer-select" aria-label={"Select all objects in "+layer} onClick={()=>{const ids=layerObjects(layer).filter(item=>item.visible!==false).map(item=>item.id);setSelectedIds(ids);setSelectedId(ids.at(-1)??null);}}>{layer}</button>}
              <small>{layerObjects(layer).length}</small>
              <button type="button" aria-label={(layerObjects(layer).some(item=>!item.locked)?"Lock ":"Unlock ")+layer} onClick={()=>toggleLayerLock(layer)}>{layerObjects(layer).every(item=>item.locked)?"Unlock":"Lock"}</button>
              <button type="button" aria-label={"Isolate "+layer} onClick={()=>isolateLayer(layer)}>Isolate</button>
              <button type="button" aria-label={"Rename "+layer} onClick={()=>{setEditingLayer(layer);setLayerNameDraft(layer);}}>Rename</button>
              <button type="button" aria-label={"Duplicate "+layer} onClick={()=>duplicateLayer(layer)}>Duplicate</button>
              <button type="button" aria-label={"Delete "+layer+" and reassign its objects"} disabled={layer==="Objects"} onClick={()=>deleteLayer(layer)}>Delete</button>
              <button type="button" aria-label={"Move "+layer+" up"} onClick={()=>moveLayerStack(layer,-1)}><StratActionGlyph name="up"/></button>
              <button type="button" aria-label={"Move "+layer+" down"} onClick={()=>moveLayerStack(layer,1)}><StratActionGlyph name="down"/></button>
            </div>)}
            <div className="strat-layer-create"><input aria-label="New layer name" placeholder="Layer name" value={newLayerName} maxLength={32} onChange={event=>setNewLayerName(event.target.value)}/><button type="button" disabled={!newLayerName.trim()} onClick={createLayer}>Create</button><button type="button" disabled={!selectedIds.length||!newLayerName.trim()} onClick={moveSelectionToNewLayer}>Move selected</button></div>
          </div></div></details>
          </>}
          <div className="strat-panel-foot"><span>{annotations.filter(isStratMeetBoardObject).length} items</span><span>Saved on this device</span></div>
        </aside>
      </div>
      {clearConfirmOpen && <div className="strat-confirm-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!clearBusy)setClearConfirmOpen(false);}}>
        <section className="strat-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="strat-clear-title">
          <span className="strat-confirm-kicker">RESET MAP</span>
          <h3 id="strat-clear-title">{liveMeetingActive?"Clear shared board?":"Clear "+map.name+"?"}</h3>
          <p>{liveMeetingActive?"Every tactical item will be removed for all meeting participants. The original map image stays in place. Old offline edits cannot return.":"Every tactical item on this map will be removed, including locked or hidden items. The original map image stays in place; other maps are not affected."}</p>
          <div className="strat-confirm-actions">
            <button type="button" className="strat-confirm-cancel" disabled={clearBusy} onClick={()=>setClearConfirmOpen(false)}>Cancel</button>
            <button type="button" className="strat-confirm-danger" disabled={clearBusy} onClick={()=>void clearCurrentMap()}>{clearBusy?"Clearing…":"Clear entire map"}</button>
          </div>
        </section>
      </div>}
      {exportProgress&&<div className="strat-export-studio-backdrop" role="presentation"><section ref={exportDialogRef} tabIndex={-1} className="strat-export-progress" role="dialog" aria-modal="true" aria-busy={exportProgress.status==="processing"} aria-labelledby="strat-export-progress-title">
        <span className="strat-export-kicker">STRAT MEET · EXPORT</span><h3 id="strat-export-progress-title">{exportProgress.status==="complete"?"Your export is ready":exportProgress.status==="cancelled"?"Export cancelled":exportProgress.status==="error"?"Export needs attention":"Preparing your tactical plan"}</h3>
        <div className="strat-export-progress-value">{exportProgress.status==="error"||exportProgress.status==="cancelled"?"—":exportProgress.percent+"%"}</div>
        <div className="strat-export-progress-track" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={exportProgress.percent} aria-valuetext={exportProgress.stage}><span style={{width:exportProgress.percent+"%"}}/></div>
        <div className="strat-export-progress-stage" aria-live="polite"><i className={exportProgress.status==="processing"?"is-active":exportProgress.status==="complete"?"is-complete":"is-error"}/><span key={exportProgress.stage}>{exportProgress.stage}</span></div>
        {exportProgress.status==="error"&&exportProgress.message&&<p className="strat-export-progress-note">{exportProgress.message}</p>}
        {exportProgress.status==="complete"&&exportReadyInfo?<><div className="strat-export-ready-preview"><img src={exportReadyInfo.previewUrl} alt="First page of the completed tactical export"/></div><div className="strat-export-ready-meta"><strong>{exportReadyInfo.filename}</strong><span>{exportReadyInfo.format} · {exportReadyInfo.pages} {exportReadyInfo.pages===1?"page":"pages"} · {exportReadyInfo.file.size<1024*1024?(exportReadyInfo.file.size/1024).toFixed(0)+" KB":(exportReadyInfo.file.size/(1024*1024)).toFixed(2)+" MB"}</span></div><button type="button" className="strat-export-start" disabled={exportHandoffBusy} onClick={()=>void saveOrShareTacticalExport()}>{exportHandoffBusy?"Preparing…":"Save / Share Export"}</button><button type="button" className="strat-export-cancel" onClick={()=>{if(exportReadyPreviewUrlRef.current)URL.revokeObjectURL(exportReadyPreviewUrlRef.current);exportReadyPreviewUrlRef.current=null;setExportReadyInfo(null);setExportProgress(null);setExportStudioOpen(false);}}>Done</button></>:exportProgress.status==="complete"?<button type="button" className="strat-export-start" onClick={()=>{setExportProgress(null);setExportStudioOpen(false);}}>Done</button>:exportProgress.status==="cancelled"?<button type="button" className="strat-export-start" onClick={()=>{setExportProgress(null);setExportStudioOpen(true);}}>Back to Studio</button>:exportProgress.status==="error"?<div className="strat-export-progress-actions"><button type="button" onClick={()=>{setExportProgress(null);setExportStudioOpen(true);}}>Back to settings</button><button type="button" className="strat-export-start" onClick={()=>void runTacticalExport(exportRetryConfig.compressed,exportRetryConfig.format,exportRetryConfig.layout,exportRetryConfig.previewOnly)}>{exportRetryConfig.previewOnly?"Retry Preview":"Retry Export"}</button></div>:<><p className="strat-export-progress-note">Your board stays unchanged while this export is prepared.</p><button type="button" className="strat-export-cancel" onClick={()=>exportAbortControllerRef.current?.abort()}>Cancel Export</button></>}
      </section></div>}
      {(exportStudioOpen&&!exportProgress)&&<div className="strat-export-studio-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setExportStudioOpen(false);}}><section ref={exportDialogRef} tabIndex={-1} className="strat-export-studio" role="dialog" aria-modal="true" aria-labelledby="strat-export-title">
        <header className="strat-export-studio-header"><div><span className="strat-export-kicker">STRAT MEET · EXPORT STUDIO</span><h3 id="strat-export-title">Export Tactical Plan</h3><p>{map.name} · Full map and tactical planning</p></div><button type="button" className="strat-export-close" aria-label="Close export studio" onClick={()=>setExportStudioOpen(false)}><svg className="strat-action-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg></button></header>
        <div className="strat-export-map-preview"><img src={map.src} alt={map.name+" full map preview"}/><div><strong>{map.name}</strong><span>Adaptive overview and regional details</span></div></div>
        <div className="strat-export-choice-group"><span className="strat-export-choice-label">LAYOUT</span><div className="strat-export-choice-grid strat-export-layout-grid"><button type="button" className={exportLayout==="smart"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportLayout("smart");}}><strong>Smart Tactical</strong><small>Full map + adaptive regional details</small></button><button type="button" className={exportLayout==="overview"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportLayout("overview");}}><strong>Full Map</strong><small>Complete map and visible edits</small></button><button type="button" className={exportLayout==="current"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportLayout("current");}}><strong>Current View</strong><small>Only the visible map area</small></button></div></div>
        <div className="strat-export-choice-group"><span className="strat-export-choice-label">OUTPUT</span><div className="strat-export-format-row strat-export-output-grid"><button type="button" className={exportFormat==="pdf"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportFormat("pdf");}}>PDF <small>Multi-page presentation</small></button><button type="button" className={exportFormat==="png-pages"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportFormat("png-pages");}}>PNG Pages <small>Separate images · ZIP bundle</small></button><button type="button" className={exportFormat==="complete-image"?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportFormat("complete-image");}}>Complete Image <small>One long composition</small></button></div></div>
        {exportFormat!=="pdf"&&<div className="strat-export-quality-row"><span>Image quality</span><div><button type="button" className={!exportCompressed?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportCompressed(false);}}>High Resolution</button><button type="button" className={exportCompressed?"is-selected":""} onClick={()=>{setExportStudioNotice(null);setExportCompressed(true);}}>Compressed</button></div></div>}
        {exportStudioNotice&&<div className="strat-export-notice" role="status">{exportStudioNotice}</div>}
        <details className="strat-export-region-adjust"><summary>Adjust regional details <span>Optional</span></summary>
          {(()=>{const regions=getStudioExportRegions();return <><p>Split a dense region into separate views, or select nearby regions to combine them when the tactical context is shared.</p>
            <div className="strat-export-region-list">{regions.map(region=><div className="strat-export-region-row" key={region.id}>
              <label><input type="checkbox" checked={exportMergeSelection.includes(region.id)} onChange={event=>setExportMergeSelection(current=>event.target.checked?[...current,region.id]:current.filter(id=>id!==region.id))}/><span>{region.label}</span><small>{region.objectIds.length} edits</small></label>
              <button type="button" disabled={splitStratMeetExportRegion(region,getStudioExportObjects()).length!==2} onClick={()=>{setExportMergeGroups(groups=>groups.filter(group=>!group.includes(region.id)));setExportSplitRegionIds(current=>current.includes(region.id)?current.filter(id=>id!==region.id):[...current,region.id]);}}>{exportSplitRegionIds.includes(region.id)?"Undo Split":"Split"}</button>
            </div>)}</div>
            <div className="strat-export-region-actions"><button type="button" disabled={!canCombineStratMeetExportRegions(getStudioExportRegions().filter(region=>exportMergeSelection.includes(region.id)))} onClick={()=>{setExportMergeGroups(current=>[...current.filter(group=>!group.some(id=>exportMergeSelection.includes(id))),exportMergeSelection]);setExportSplitRegionIds(current=>current.filter(id=>!exportMergeSelection.includes(id)));setExportMergeSelection([]);}}>Combine Selected</button><button type="button" onClick={()=>{setExportSplitRegionIds([]);setExportMergeGroups([]);setExportMergeSelection([]);}}>Reset Automatic</button></div>
          </>;})()}
        </details>
        <div className="strat-export-included"><span className="strat-export-choice-label">INCLUDED LAYERS</span><div className="strat-export-layer-chips">{(()=>{const inspection=getCurrentExportLayerInspection();const layers=buildStratMeetExportManifest(inspection.layers.flatMap(layer=>layer.objects.map(item=>({...item,layer:item.layer??layer.label}))));return <>{inspection.layers.some(layer=>layer.id==="base-map")&&<span>Base Map</span>}{inspection.layers.some(layer=>layer.id==="tactical-legend")&&<span>Tactical Legend</span>}{layers.map(layer=><span key={layer.id}>{layer.label} <i>{layer.count}</i></span>)}{inspection.layers.filter(layer=>!["base-map","tactical-legend","tactical-annotations"].includes(layer.id)&&!layers.some(item=>item.label===layer.label)).map(layer=><span key={layer.id}>{layer.label}</span>)}{!layers.length&&!inspection.layers.some(layer=>!["base-map","tactical-legend","tactical-annotations"].includes(layer.id))&&<span className="strat-export-empty-layers">No visible tactical edits</span>}</>;})()}</div><small>Only implemented and currently visible map layers and annotations are included.</small></div>
        {teamId&&supabase&&<section className="strat-export-history" aria-label="Saved export history"><div className="strat-export-history-heading"><strong>Saved exports</strong><span>{exportHistoryLoading?"Syncing…":exportJobHistory.length+" recent"}</span></div>{exportJobHistory.length===0&&!exportHistoryLoading?<p>No saved exports for this meeting yet.</p>:exportJobHistory.map(job=><div className="strat-export-history-row" key={job.id}><div><strong>{job.file_name}</strong><span>{job.status==="complete"?"Ready to download":job.status==="processing"?"Processing · "+job.progress+"%":job.status==="queued"?"Queued":job.status==="cancelled"?"Cancelled":job.error_message??"Needs retry"}</span></div>{job.status==="complete"&&job.artifact_path?<button type="button" onClick={()=>void downloadSavedExport(job)}>Download</button>:["queued","processing","failed","cancelled"].includes(job.status)&&<button type="button" onClick={()=>void resumeSavedExport(job)}>Resume</button>}</div>)}</section>}
        <button type="button" className="strat-export-preview-button" onClick={()=>{setExportStudioNotice(null);void runTacticalExport(exportCompressed,exportFormat,exportLayout,true);}}>Preview Full Layout</button><button type="button" className="strat-export-start" onClick={()=>{setExportStudioNotice(null);setExportConfirmOpen(true);}}>Export Tactical Plan</button>
      </section></div>}
      {exportConfirmOpen&&<div className="strat-export-studio-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setExportConfirmOpen(false);}}><section ref={exportDialogRef} tabIndex={-1} className="strat-export-confirm" role="dialog" aria-modal="true" aria-labelledby="strat-export-confirm-title">
        <header className="strat-export-studio-header"><div><span className="strat-export-kicker">STRAT MEET · EXPORT</span><h3 id="strat-export-confirm-title">Export visible map state?</h3><p>{map.name} · Visible layers and tactical edits</p></div><button type="button" className="strat-export-close" aria-label="Close export confirmation" onClick={()=>setExportConfirmOpen(false)}><svg className="strat-action-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></header>
        <p className="strat-export-confirm-copy">Only implemented and currently visible map features and tactical annotations will be included. Hidden layers remain excluded.</p>
        <div className="strat-export-included"><span className="strat-export-choice-label">AVAILABLE CONTENT</span><div className="strat-export-layer-chips">{(()=>{const inspection=getCurrentExportLayerInspection();const layers=buildStratMeetExportManifest(inspection.layers.flatMap(layer=>layer.objects.map(item=>({...item,layer:item.layer??layer.label}))));return <>{inspection.layers.some(layer=>layer.id==="base-map")&&<span>Base Map</span>}{inspection.layers.some(layer=>layer.id==="tactical-legend")&&<span>Tactical Legend</span>}{layers.map(layer=><span key={layer.id}>{layer.label} <i>{layer.count}</i></span>)}{inspection.layers.filter(layer=>!["base-map","tactical-legend","tactical-annotations"].includes(layer.id)&&!layers.some(item=>item.label===layer.label)).map(layer=><span key={layer.id}>{layer.label}</span>)}{!layers.length&&!inspection.layers.some(layer=>!["base-map","tactical-legend","tactical-annotations"].includes(layer.id))&&<span className="strat-export-empty-layers">No visible tactical edits</span>}</>;})()}</div>
          {getCurrentExportLayerInspection().issues.length>0&&<div className="strat-export-notice" role="alert">{getCurrentExportLayerInspection().issues.map(issue=>issue.label+": "+issue.reason).join(" ")}</div>}
        </div>
        <div className="strat-export-confirm-actions"><button type="button" onClick={()=>setExportConfirmOpen(false)}>Back</button><button type="button" className="strat-export-start" disabled={getCurrentExportLayerInspection().issues.length>0} onClick={()=>{setExportConfirmOpen(false);void runTacticalExport(exportCompressed,exportFormat,exportLayout,false);}}>Confirm &amp; Export</button></div>
      </section></div>}
      {exportPreviewOpen&&exportPreviewCanvases.length>0&&exportPreviewUrl&&<div className="strat-export-studio-backdrop" role="presentation"><section ref={exportDialogRef} tabIndex={-1} className="strat-export-preview" role="dialog" aria-modal="true" aria-busy={exportPreviewLoading} aria-labelledby="strat-export-preview-title">
        <header className="strat-export-studio-header"><div><span className="strat-export-kicker">STRAT MEET · PREVIEW</span><h3 id="strat-export-preview-title">Review your tactical plan</h3><p>{map.name} · {exportFormat==="pdf"?"PDF":exportFormat==="png-pages"?"PNG Pages":"Complete Image"} layout</p></div><button type="button" className="strat-export-close" aria-label="Close preview" onClick={()=>{clearExportPreview();setExportStudioOpen(true);}}><svg className="strat-action-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg></button></header>
        <div className="strat-export-preview-tools"><button type="button" aria-label="Zoom out" disabled={exportPreviewZoom<=0.6} onClick={()=>setExportPreviewZoom(value=>Math.max(.6,Number((value-.2).toFixed(2))))}><StratZoomGlyph mode="out" /></button><button type="button" onClick={()=>setExportPreviewZoom(1)}>Fit to Screen</button><button type="button" aria-label="Zoom in" disabled={exportPreviewZoom>=2.4} onClick={()=>setExportPreviewZoom(value=>Math.min(2.4,Number((value+.2).toFixed(2))))}><StratZoomGlyph mode="in" /></button></div><div className="strat-export-preview-page"><img style={{width:(exportPreviewZoom*100)+"%",maxWidth:"none"}} src={exportPreviewUrl??undefined} alt={"Tactical export preview page "+(exportPreviewIndex+1)}/></div>
        <div className="strat-export-preview-navigation"><button type="button" disabled={exportPreviewIndex===0||exportPreviewLoading} onClick={()=>void loadExportPreviewPage(Math.max(0,exportPreviewIndex-1))}>Previous</button><span aria-live="polite">Page {exportPreviewLoading?"Preparing preview page…":"Page "+(exportPreviewIndex+1)+" of "+exportPreviewCanvases.length}</span><button type="button" disabled={exportPreviewIndex>=exportPreviewCanvases.length-1||exportPreviewLoading} onClick={()=>void loadExportPreviewPage(Math.min(exportPreviewCanvases.length-1,exportPreviewIndex+1))}>Next</button></div>
        <div className="strat-export-preview-actions"><button type="button" onClick={()=>{clearExportPreview();setExportStudioOpen(true);}}>Back to settings</button><button type="button" className="strat-export-start" onClick={()=>{
          if(getCurrentExportSnapshotKey()!==exportPreviewSnapshotKey){
            setExportStudioNotice("The board changed after this preview. Preview the latest plan before exporting.");
            clearExportPreview();setExportStudioOpen(true);return;
          }
          clearExportPreview();setExportStudioOpen(true);setExportConfirmOpen(true);
        }}>Export this plan</button></div>
      </section></div>}
    </section>
    {typeof document !== "undefined" && !(liveMeetingActive && !canEditLiveBoard) && createPortal(
      <>
        <div className="strat-mobile-tools" aria-label="Primary map tools">
          {(["select", "pan", "pin", "player", "route", "text"] as Tool[]).map((item) => <button type="button" key={item} aria-label={"Select " + item + " tool"} className={tool === item ? "active" : ""} onClick={() => { setTool(item); setMoreToolsOpen(false); }}><StratToolIcon tool={item} /><small>{item}</small></button>)}
          <button type="button" className={moreToolsOpen ? "active" : ""} aria-expanded={moreToolsOpen} aria-pressed={moreToolsOpen} aria-controls="strat-mobile-more-panel" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setMoreToolsOpen((open) => !open); }}><StratMoreGlyph /><small>More</small></button>
        </div>
        {moreToolsOpen && <div id="strat-mobile-more-panel" className="strat-mobile-more-panel" aria-label="More map tools">
          {(["draw", "highlighter", "brush", "arrow", "shape", "zone", "marker", "image", "eraser"] as Tool[]).map((item) => <button type="button" key={item} aria-label={"Select " + item + " tool"} className={tool === item ? "active" : ""} onClick={() => { setTool(item); setMoreToolsOpen(false); if (item === "shape" || item === "zone") setShapeDraft([]); if (item === "arrow" || item === "route") setRouteDraft([]); }}><StratToolIcon tool={item} /><small>{item}</small></button>)}
        </div>}
        {tool==="select"&&selected&&selectedIds.length>0&&canEditCanvas&&<div className="strat-mobile-selection-sheet" role="region" aria-label="Selected object actions">
          <header><strong>{selectedIds.length>1?selectedIds.length+" objects selected":selected.label||selected.kind}</strong><button type="button" aria-label="Close selection actions" onClick={()=>{setSelectedId(null);setSelectedIds([]);}}>Close</button></header>
          <div className="strat-mobile-selection-actions">
            <button type="button" onClick={copySelected}>Copy</button>
            <button type="button" disabled={!clipboardRef.current.length} onClick={pasteClipboard}>Paste</button>
            <button type="button" onClick={duplicateSelected}>Duplicate</button>
            <button type="button" onClick={()=>{const ids=new Set(selectedIds);const picked=annotations.filter(item=>ids.has(item.id));const unlock=picked.length>0&&picked.every(item=>item.locked);commitAnnotations(items=>items.map(item=>ids.has(item.id)?{...item,locked:!unlock}:item));}}>{annotations.filter(item=>selectedIds.includes(item.id)).every(item=>item.locked)?"Unlock":"Lock"}</button>
            <button type="button" onClick={removeSelected}>Delete</button>
            {selectedIds.length>1&&<><button type="button" onClick={groupSelected}>Group</button><button type="button" onClick={()=>alignSelected("x","center")}>Center X</button><button type="button" onClick={()=>alignSelected("y","center")}>Center Y</button><button type="button" onClick={()=>distributeSelected("x")}>Space X</button><button type="button" onClick={()=>distributeSelected("y")}>Space Y</button></>}
            {annotations.some(item=>selectedIds.includes(item.id)&&item.groupId)&&<button type="button" onClick={ungroupSelected}>Ungroup</button>}
          </div>
          {selectedIds.length===1&&selected.kind==="route"&&<div className="strat-mobile-route-controls">
            <label>Path variant<select value={selected.variant??"straight"} onChange={event=>updateSelected({variant:event.target.value})}><option value="straight">Straight</option><option value="curved">Curved</option><option value="orthogonal">Right-angle</option></select></label>
            <StratMeetColorPicker label="Route color" value={selected.color??"#72d8ee"} onChange={color=>updateSelected({color})}/>
            <label>Route width<input type="range" min="1" max="10" value={selected.width??3} onChange={event=>updateSelected({width:Number(event.target.value)})}/></label>
            <label>Line pattern<select value={selected.dash??"solid"} onChange={event=>updateSelected({dash:event.target.value})}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="dash-dot">Dash-dot</option></select></label>
            <label>Opacity<input type="range" min="0" max="1" step=".05" value={selected.opacity??1} onChange={event=>updateSelected({opacity:Number(event.target.value)})}/></label>
            <button type="button" onClick={()=>{const points=[...(selected.points??[])];if(points.length>=100)return;let best=0,length=-1;for(let i=0;i<points.length-1;i++){const distance=Math.hypot(points[i+1].x-points[i].x,points[i+1].y-points[i].y);if(distance>length){length=distance;best=i;}}const next=points[best+1];points.splice(best+1,0,{x:(points[best].x+next.x)/2,y:(points[best].y+next.y)/2});updateSelected({points});}}>Add waypoint</button>
            <button type="button" onClick={()=>updateSelected(reverseRouteAnnotation(selected))}>Reverse route</button>
            <label>Direction<select value={selected.direction??(selected.arrowhead===false?"none":"forward")} onChange={event=>updateSelected({direction:event.target.value as "forward"|"reverse"|"both"|"none",arrowhead:event.target.value!=="none"})}><option value="forward">Forward</option><option value="reverse">Reverse</option><option value="both">Both</option><option value="none">None</option></select></label>
            <label>Segment<select value={Math.min(selectedSegmentIndex,Math.max(0,(selected.points??[]).length-2))} onChange={event=>setSelectedSegmentIndex(Number(event.target.value))}>{(selected.points??[]).slice(1).map((_,index)=><option key={index} value={index}>Segment {index+1}</option>)}</select></label>
            {(()=>{const activeIndex=Math.min(selectedSegmentIndex,Math.max(0,(selected.points??[]).length-2)),style=selected.segmentStyles?.[activeIndex]??{},count=Math.max(0,(selected.points??[]).length-1);const patch=(change:NonNullable<Annotation["segmentStyles"]>[number])=>{const styles=Array.from({length:count},(_,index)=>({...selected.segmentStyles?.[index]}));styles[activeIndex]={...styles[activeIndex],...change};updateSelected({segmentStyles:styles});};return <details className="strat-settings-advanced strat-mobile-segment-details"><summary>Per-segment styling</summary><div className="strat-mobile-segment-controls"><StratMeetColorPicker label="Segment color" value={style.color??selected.color??"#72d8ee"} onChange={color=>patch({color})}/><label>Width<input type="range" min="1" max="10" value={style.width??selected.width??3} onChange={event=>patch({width:Number(event.target.value)})}/></label><label>Pattern<select value={style.dash??selected.dash??"solid"} onChange={event=>patch({dash:event.target.value})}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option><option value="dash-dot">Dash-dot</option></select></label><label>Opacity<input type="range" min="0" max="1" step=".05" value={style.opacity??selected.opacity??1} onChange={event=>patch({opacity:Number(event.target.value)})}/></label><label>Direction<select value={style.direction??selected.direction??"forward"} onChange={event=>patch({direction:event.target.value as "forward"|"reverse"|"both"|"none"})}><option value="forward">Forward</option><option value="reverse">Reverse</option><option value="both">Both</option><option value="none">None</option></select></label></div></details>;})()}
          </div>}
          {selectedIds.length===2&&annotations.filter(item=>selectedIds.includes(item.id)&&item.kind==="route").length===2&&<button type="button" onClick={joinSelectedRoutes}>Join routes</button>}
          {selected.assetSourceLabel&&<small className="strat-mobile-asset-source">{selected.assetCategory==="character"?"Character Database portrait":selected.assetVerified?"Verified Garena artwork":"Squad OS original vector"} · {selected.assetSourceLabel}</small>}
        </div>}
      </>,
      document.body
    )}
    </>
  );
}
