import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import "./StratMeetPersonalEditor.css";

type Tool = "select" | "pan" | "marker" | "text" | "route" | "draw" | "shape" | "eraser";
type ShapeKind = "rectangle" | "circle" | "triangle" | "diamond" | "arrow" | "hexagon" | "pentagon" | "star" | "zone";
type ExportResolution = "original" | "1080p" | "2k" | "4k";
const EXPORT_RESOLUTIONS: {id:ExportResolution;label:string;maxEdge:number|null;detail:string}[] = [{id:"original",label:"Original",maxEdge:null,detail:"Native map pixels"},{id:"1080p",label:"1080p",maxEdge:1920,detail:"Up to 1920 px"},{id:"2k",label:"2K",maxEdge:2560,detail:"Up to 2560 px"},{id:"4k",label:"4K",maxEdge:3840,detail:"Up to 3840 px"}];
type Point = { x: number; y: number };
type Item = { scale?: number; id: string; tool: Exclude<Tool,"select"|"pan"|"eraser"> | "rectangle" | "circle" | "zone"; points: Point[]; color: string; label?: string; size: number; fillOpacity?: number; opacity?: number; locked?: boolean; phase?: number; shape?: ShapeKind };
const COLORS = ["#70d8ed","#8ce0ad","#f3ca79","#f28f9d","#b8a5ff","#f3f5fa","#ff8a3d","#ff5d73","#4d9dff","#43d6b5","#d5e45c","#ffffff"];
const toolNames: Record<Tool | "rectangle" | "circle" | "zone",string> = {select:"Select",pan:"Pan",marker:"Marker",text:"Text",route:"Route",draw:"Pencil",shape:"Shapes",rectangle:"Rectangle",circle:"Circle",zone:"Zone ring",eraser:"Eraser"};
const SHAPES: {id:ShapeKind;label:string}[]=[{id:"rectangle",label:"Rectangle"},{id:"circle",label:"Circle"},{id:"triangle",label:"Triangle"},{id:"diamond",label:"Diamond"},{id:"arrow",label:"Arrow"},{id:"hexagon",label:"Hexagon"},{id:"pentagon",label:"Pentagon"},{id:"star",label:"Star"},{id:"zone",label:"Zone ring"}];
const shapePath=(kind:ShapeKind,a:Point,b:Point)=>{const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y),cx=(left+right)/2,cy=(top+bottom)/2,w=right-left,h=bottom-top;const pts=(n:number,ratio=1,rotation=-Math.PI/2)=>Array.from({length:n},(_,i)=>({x:cx+Math.cos(rotation+i*Math.PI*2/n)*w*.5*ratio,y:cy+Math.sin(rotation+i*Math.PI*2/n)*h*.5*ratio}));const path=(p:Point[])=>`M${p.map(q=>`${q.x} ${q.y}`).join(" L")} Z`;switch(kind){case"rectangle":return `M${left} ${top}H${right}V${bottom}H${left}Z`;case"circle":{const rx=w/2,ry=h/2;return `M${cx-rx} ${cy} a${rx} ${ry} 0 1 0 ${2*rx} 0 a${rx} ${ry} 0 1 0 -${2*rx} 0`;}case"triangle":return path(pts(3));case"diamond":return path([{x:cx,y:top},{x:right,y:cy},{x:cx,y:bottom},{x:left,y:cy}]);case"arrow":return path([{x:left,y:cy-h*.16},{x:cx+w*.08,y:cy-h*.16},{x:cx+w*.08,y:top},{x:right,y:cy},{x:cx+w*.08,y:bottom},{x:cx+w*.08,y:cy+h*.16},{x:left,y:cy+h*.16}]);case"hexagon":return path(pts(6));case"pentagon":return path(pts(5));case"star":return path(pts(10,.48));case"zone":{const rx=w/2,ry=h/2;return `M${cx-rx} ${cy} a${rx} ${ry} 0 1 0 ${2*rx} 0 a${rx} ${ry} 0 1 0 -${2*rx} 0`;}}};
const keyFor = (mapId:string) => `squad-os:personal-map:v1:${mapId}`;
const uid = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
const clamp = (n:number) => Math.max(0,Math.min(1000,n));
const segmentDistance=(p:Point,a:Point,b:Point)=>{const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;if(!len)return Math.hypot(p.x-a.x,p.y-a.y);const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len));return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));};
const itemDistance=(p:Point,item:Item)=>{const pts=item.points;if(!pts.length)return Infinity;if(pts.length===1)return Math.hypot(p.x-pts[0].x,p.y-pts[0].y);let best=Infinity;for(let i=1;i<pts.length;i++)best=Math.min(best,segmentDistance(p,pts[i-1],pts[i]));if(item.tool==="shape"||item.tool==="rectangle"||item.tool==="circle"||item.tool==="zone"){const a=pts[0],b=pts[pts.length-1];if(p.x>=Math.min(a.x,b.x)&&p.x<=Math.max(a.x,b.x)&&p.y>=Math.min(a.y,b.y)&&p.y<=Math.max(a.y,b.y))best=0;}return best;};
const smoothStrokePath = (points:Point[]) => { if(!points.length)return ""; if(points.length===1)return `M${points[0].x} ${points[0].y}`; let d=`M${points[0].x} ${points[0].y}`; for(let i=1;i<points.length-1;i++){const mid={x:(points[i].x+points[i+1].x)/2,y:(points[i].y+points[i+1].y)/2};d+=` Q${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;} const last=points[points.length-1];d+=` L${last.x} ${last.y}`;return d; };


type PersonalMapImageProps = { src:string; alt:string; onReady:(width:number,height:number)=>void; onError:()=>void };
const PersonalMapImage = memo(function PersonalMapImage({src,alt,onReady,onError}:PersonalMapImageProps) {
  return <img src={src} alt={alt} draggable={false} onLoad={event=>onReady(event.currentTarget.naturalWidth,event.currentTarget.naturalHeight)} onError={onError}/>;
});

function PersonalToolGlyph({tool}:{tool:Tool}) {
  const paths:Record<Tool | "rectangle" | "circle" | "zone",string>={
    select:"M5 3l14 11-6 1.5L10 22 5 3z",
    pan:"M12 2v20M2 12h20M12 2l-3 3m3-3 3 3M22 12l-3-3m3 3-3 3M12 22l-3-3m3 3 3-3M2 12l3-3m-3 3 3 3",
    marker:"M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12z M12 9a2.2 2.2 0 1 0 0 .1",
    text:"M4 5h16M12 5v14M8 19h8",
    route:"M3 18L9 12L14 14L21 5M16 5h5v5",
    draw:"M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20zM13.5 7.5l3 3",
    shape:"M12 3l9 18H3L12 3z",
    rectangle:"M4 5h16v14H4z",
    circle:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    zone:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
    eraser:"M4 14l8-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-6 6H9zM9 19l5-5"
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[tool]}/></svg>;
}

export default function StratMeetPersonalEditor({map}:{map:StratMeetMap}) {
  const [tool,setTool]=useState<Tool>("select");
  const [spacePan,setSpacePan]=useState(false);
  const autoSelectTimer=useRef<number|null>(null);
  const textStudioRef=useRef<HTMLDivElement>(null);
  const textInputRef=useRef<HTMLInputElement>(null);
  const [items,setItems]=useState<Item[]>([]);
  const [selected,setSelected]=useState<string|null>(null);
  const [actionsVisibleFor,setActionsVisibleFor]=useState<string|null>(null);
  const lastObjectTap=useRef<{id:string;time:number}|null>(null);
  const [editingTextId,setEditingTextId]=useState<string|null>(null);
  const [textEditValue,setTextEditValue]=useState("");
  const [,setHovered]=useState<string|null>(null);
  const [shortcutsOpen,setShortcutsOpen]=useState(false);
  const [color,setColor]=useState(COLORS[0]);
  const [size,setSize]=useState(3);
  const [fillOpacity,setFillOpacity]=useState(18);
  const [opacitySettingsOpen,setOpacitySettingsOpen]=useState(false);
  const [shapeKind,setShapeKind]=useState<ShapeKind>("rectangle");
  const [shapePickerOpen,setShapePickerOpen]=useState(false);
  const [zoom,setZoom]=useState(1);
  const [offset,setOffset]=useState<Point>({x:0,y:0});
  const [draft,setDraft]=useState<Item|null>(null);
  const [notice,setNotice]=useState("Changes are saved only on this device.");
  const [loadedMapId,setLoadedMapId]=useState<string|null>(null);
  const [mapImageReady,setMapImageReady]=useState(false);
  const [sourceDimensions,setSourceDimensions]=useState<{width:number;height:number}|null>(null);
  const handleMapReady=useCallback((width:number,height:number)=>{setSourceDimensions({width,height});setMapImageReady(true);setNotice("Map ready · edits stay on this device");},[]);
  const handleMapError=useCallback(()=>setMapImageReady(false),[]);
  const [exportOpen,setExportOpen]=useState(false);
  const [clearConfirm,setClearConfirm]=useState(false);
  const [exportMode,setExportMode]=useState<"full"|"view"|"region">("full");
  const [exportResolution,setExportResolution]=useState<ExportResolution>("original");
  const [exportBusy,setExportBusy]=useState(false);
  const [exportStage,setExportStage]=useState("");
  const [region,setRegion]=useState<{x:number;y:number;width:number;height:number}|null>(null);
  const [regionSelecting,setRegionSelecting]=useState(false);
  const regionStart=useRef<Point|null>(null);

  const [history,setHistory]=useState<Item[][]>([]);
  const [future,setFuture]=useState<Item[][]>([]);
  const boardRef=useRef<HTMLDivElement>(null);
  const annotationSvgRef=useRef<SVGSVGElement>(null);
  const gesture=useRef<{pointer:number;start:Point;last:Point;mode:"draw"|"move"|"pan"|"resize"|"point";itemId?:string;origin?:Item;handle?:string;pointIndex?:number} | null>(null);
  const activePointers=useRef<Map<number,{x:number;y:number}>>(new Map());
  const pinch=useRef<{distance:number;zoom:number;center:Point;offset:Point}|null>(null);
  const selectedItem=useMemo(()=>items.find(item=>item.id===selected)??null,[items,selected]);
  const activeShape=selectedItem?.tool==="shape"?selectedItem:null;
  const activeColor=selectedItem?.color??color;
  const activeSize=selectedItem?.size??size;
  const activeFillOpacity=activeShape?.fillOpacity!==undefined?Math.round(activeShape.fillOpacity*100):fillOpacity;
  const activeOpacity=selectedItem?.opacity!==undefined?Math.round(selectedItem.opacity*100):100;

  useEffect(()=>{
    setMapImageReady(false);setLoadedMapId(null);setItems([]);setSelected(null);setActionsVisibleFor(null);lastObjectTap.current=null;setEditingTextId(null);setHovered(null);setHistory([]);setFuture([]);setZoom(1);setOffset({x:0,y:0});
    try { const raw=localStorage.getItem(keyFor(map.id)); if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed))setItems(parsed.filter((x)=>x&&typeof x.id==="string"&&Array.isArray(x.points)));} } catch { setNotice("Saved board could not be read. You can start a fresh board."); }
    setLoadedMapId(map.id);
  },[map.id]);
  useEffect(()=>{
    if(loadedMapId!==map.id)return;
    // Persist in-progress strokes as recoverable annotations too. A reload turns
    // the last in-progress shape into a normal editable item.
    const snapshot=draft?[...items,draft]:items;
    if(!snapshot.length){localStorage.removeItem(keyFor(map.id));return;}
    const save=window.setTimeout(()=>{
      try { localStorage.setItem(keyFor(map.id),JSON.stringify(snapshot));setNotice("Draft saved on this device"); }
      catch { setNotice("Device storage is full. Export your board to keep a copy."); }
    },180);
    return()=>window.clearTimeout(save);
  },[items,draft,map.id,loadedMapId]);

  const commit = useCallback((next:Item[])=>{setHistory(old=>[...old.slice(-39),items]);setFuture([]);setItems(next);},[items]);
  const armAutoSelect=(activeTool:Tool=tool)=>{if(autoSelectTimer.current!==null)window.clearTimeout(autoSelectTimer.current);if(activeTool==="select"||activeTool==="pan")return;autoSelectTimer.current=window.setTimeout(()=>{if(!gesture.current){setTool("select");setShapePickerOpen(false);}},6000);};
  useEffect(()=>()=>{if(autoSelectTimer.current!==null)window.clearTimeout(autoSelectTimer.current);},[]);
  useEffect(()=>{if(!editingTextId||!textStudioRef.current)return;const frame=window.requestAnimationFrame(()=>{textStudioRef.current?.scrollIntoView({behavior:"smooth",block:"nearest"});textInputRef.current?.focus({preventScroll:true});textInputRef.current?.select();});return()=>window.cancelAnimationFrame(frame);},[editingTextId]);
  const beginPropertyEdit=()=>{setHistory(old=>[...old.slice(-39),items]);setFuture([]);};
  const editSelectedText=()=>{if(!selectedItem||selectedItem.tool!=="text")return;setEditingTextId(selectedItem.id);setTextEditValue(selectedItem.label??"Label");};
  const saveSelectedText=()=>{if(!selectedItem||selectedItem.tool!=="text"||selectedItem.locked)return;commit(items.map(item=>item.id===selectedItem.id?{...item,label:textEditValue.trim().slice(0,40)||"Label"}:item));setEditingTextId(null);};
  const undo=()=>{if(!history.length)return;setFuture(old=>[items,...old]);setItems(history[history.length-1]);setHistory(old=>old.slice(0,-1));setSelected(null);};
  const redo=()=>{if(!future.length)return;setHistory(old=>[...old,items]);setItems(future[0]);setFuture(old=>old.slice(1));setSelected(null);};
  const editorRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const root=editorRef.current;if(!root)return;
    const onKeyDown=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement|null;
      if(target?.closest("input,textarea,select,[contenteditable=true]"))return;
      if(event.code==="Space"&&!event.repeat){event.preventDefault();setSpacePan(true);}
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="z"){event.preventDefault();if(event.shiftKey)redo();else undo();}
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="y"){event.preventDefault();redo();}
      if((event.key==="Delete"||event.key==="Backspace")&&selected&&!items.find(item=>item.id===selected)?.locked){event.preventDefault();commit(items.filter(item=>item.id!==selected));setSelected(null);}
      if(event.key==="Escape"){if(exportOpen){setExportOpen(false);setRegionSelecting(false);}setSelected(null);setDraft(null);gesture.current=null;setShapePickerOpen(false);}
      if(!event.metaKey&&!event.ctrlKey&&!event.altKey){const hotkeys:Record<string,Tool>={v:"select",h:"pan",m:"marker",t:"text",l:"route",d:"draw",s:"shape",e:"eraser"};const nextTool=hotkeys[event.key.toLowerCase()];if(nextTool){setTool(nextTool);setSelected(null);setShapePickerOpen(nextTool==="shape");if(nextTool==="select"||nextTool==="pan"){if(autoSelectTimer.current!==null)window.clearTimeout(autoSelectTimer.current);}else armAutoSelect(nextTool);}if(event.key==="0"){setZoom(1);setOffset({x:0,y:0});}}
      if(event.key==="+"||event.key==="=")setZoom(z=>Math.min(5,Math.round((z+.2)*10)/10));
      if(event.key==="-")setZoom(z=>Math.max(.25,Math.round((z-.2)*10)/10));
    };
    const onKeyUp=(event:KeyboardEvent)=>{if(event.code==="Space")setSpacePan(false);};
    root.addEventListener("keydown",onKeyDown);root.addEventListener("keyup",onKeyUp);
    return()=>{root.removeEventListener("keydown",onKeyDown);root.removeEventListener("keyup",onKeyUp);};
  },[selected,items,history,future]);
  const onBoardWheel=(event:ReactWheelEvent<HTMLDivElement>)=>{
    // Desktop mouse-wheel zoom works without Ctrl/⌘. Prevent the page from
    // scrolling while the pointer is over the map so the gesture is predictable.
    if(event.deltaY===0)return;
    event.preventDefault();
    const factor=Math.exp(-event.deltaY*.002);
    setZoom(z=>Math.max(.25,Math.min(5,Math.round(z*factor*100)/100)));
  };
  const localPoint=(event:ReactPointerEvent<HTMLDivElement>):Point=>{
    // Convert the real screen pointer through the SVG screen matrix. Bounding
    // client rectangles are unreliable for a zoomed, centered CSS transform:
    // they describe the transformed box, not the annotation coordinate plane.
    const svg=annotationSvgRef.current;
    const matrix=svg?.getScreenCTM();
    if(svg&&matrix){const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(matrix.inverse());return{x:clamp(local.x),y:clamp(local.y)};}
    const rect=boardRef.current!.getBoundingClientRect();
    return{x:clamp((event.clientX-rect.left)/rect.width*1000),y:clamp((event.clientY-rect.top)/rect.height*1000)};
  };
  const onPointerDown=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(loadedMapId!==map.id)return;
    if(exportMode==="region"&&regionSelecting){
      event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
      const p=localPoint(event);regionStart.current=p;setRegion({x:p.x,y:p.y,width:0,height:0});return;
    }
    if(event.pointerType==="touch"){activePointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});if(activePointers.current.size===2){const pair=[...activePointers.current.values()];pinch.current={distance:Math.hypot(pair[0].x-pair[1].x,pair[0].y-pair[1].y),zoom,center:{x:(pair[0].x+pair[1].x)/2,y:(pair[0].y+pair[1].y)/2},offset};gesture.current=null;setDraft(null);event.preventDefault();return;}}
    if(event.pointerType==="mouse"&&event.button!==0&&event.button!==1&&event.button!==2)return;
    event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
    const point=localPoint(event);
    if(tool==="pan"||spacePan||event.button===1||event.button===2){gesture.current={pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},last:{x:event.clientX,y:event.clientY},mode:"pan"};return;}
    if(tool==="select"){const hit=[...items].reverse().find(item=>item.points.length>0&&itemDistance(point,item)<(item.tool==="text"?38:Math.max(18,item.size*3))/zoom);if(hit){const now=Date.now(),previous=lastObjectTap.current,isDoubleTap=previous?.id===hit.id&&now-previous.time<380;lastObjectTap.current=isDoubleTap?null:{id:hit.id,time:now};setSelected(hit.id);setActionsVisibleFor(isDoubleTap?hit.id:null);}else{setSelected(null);setActionsVisibleFor(null);lastObjectTap.current=null;}return;}
    if(tool!=="eraser"){
      const routePoint=(event.target as HTMLElement).closest?.("[data-route-point-index]") as HTMLElement|null;
      if(routePoint&&selectedItem?.tool==="route"&&!selectedItem.locked){const pointIndex=Number(routePoint.dataset.routePointIndex);setHistory(old=>[...old.slice(-39),items]);setFuture([]);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"point",itemId:selectedItem.id,origin:selectedItem,pointIndex};return;}
      const resizeHandle=(event.target as HTMLElement).closest?.("[data-resize-handle]") as HTMLElement|null;
      if(resizeHandle&&selectedItem&&!selectedItem.locked){setHistory(old=>[...old.slice(-39),items]);setFuture([]);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"resize",itemId:selectedItem.id,origin:selectedItem,handle:resizeHandle.dataset.resizeHandle};return;}
      const hit=[...items].reverse().find(item=>item.points.length>0&&itemDistance(point,item)<(item.tool==="text"?38:Math.max(18,item.size*3))/zoom);
      if(hit){const now=Date.now(),previous=lastObjectTap.current;const isDoubleTap=previous?.id===hit.id&&now-previous.time<380;lastObjectTap.current=isDoubleTap?null:{id:hit.id,time:now};setSelected(hit.id);setActionsVisibleFor(isDoubleTap?hit.id:null);if(event.button===0&&!hit.locked){setHistory(old=>[...old.slice(-39),items]);setFuture([]);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"move",itemId:hit.id,origin:hit};}return;}
      setSelected(null);setActionsVisibleFor(null);lastObjectTap.current=null;
    }
    if(tool==="eraser"){const hit=[...items].reverse().find(item=>!item.locked&&itemDistance(point,item)<Math.max(28,item.size*4)/zoom);if(hit)commit(items.filter(item=>item.id!==hit.id));return;}
    if(tool==="route"){
      if(draft?.tool==="route")setDraft(old=>old?.tool==="route"?{...old,points:[...old.points,point]}:old);
      else setDraft({id:uid(),tool:"route",points:[point],color,size,fillOpacity:fillOpacity/100,opacity:1,locked:false});
      return;
    }
    const item:Item={id:uid(),tool:tool==="shape"?"shape":tool as Item["tool"],points:[point],color,size,fillOpacity:fillOpacity/100,opacity:1,locked:false,label:tool==="text"?"Label":undefined,phase:undefined,shape:tool==="shape"?shapeKind:undefined};
    setDraft(item);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"draw"};
  };
  const moveFrame=useRef<number|null>(null);
  const pendingMove=useRef<{pointerId:number;pointerType:string;clientX:number;clientY:number}|null>(null);
  const processPointerMove=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(regionSelecting&&regionStart.current){const p=localPoint(event),a=regionStart.current;setRegion({x:Math.min(a.x,p.x),y:Math.min(a.y,p.y),width:Math.abs(p.x-a.x),height:Math.abs(p.y-a.y)});event.preventDefault();return;}
    if(event.pointerType==="touch"&&activePointers.current.has(event.pointerId)){activePointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});if(pinch.current&&activePointers.current.size>=2){const pair=[...activePointers.current.values()];const distance=Math.hypot(pair[0].x-pair[1].x,pair[0].y-pair[1].y);if(pinch.current.distance>0){setZoom(Math.max(.25,Math.min(5,pinch.current.zoom*distance/pinch.current.distance)));const center={x:(pair[0].x+pair[1].x)/2,y:(pair[0].y+pair[1].y)/2};setOffset({x:pinch.current.offset.x+center.x-pinch.current.center.x,y:pinch.current.offset.y+center.y-pinch.current.center.y});}event.preventDefault();return;}}
    const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;
    if(active.mode==="pan"){const dx=event.clientX-active.last.x,dy=event.clientY-active.last.y;setOffset(old=>({x:old.x+dx,y:old.y+dy}));active.last={x:event.clientX,y:event.clientY};return;}
    const point=localPoint(event);
    if(active.mode==="point"&&active.origin&&!active.origin.locked&&active.pointIndex!==undefined){setItems(old=>old.map(item=>item.id===active.itemId?{...item,points:item.points.map((p,index)=>index===active.pointIndex?point:p)}:item));return;}
    if(active.mode==="resize"&&active.origin&&!active.origin.locked){const original=active.origin.points;const xs=original.map(p=>p.x),ys=original.map(p=>p.y),anchor=original[0],pointScale=active.origin.scale??1,halfWidth=(active.origin.tool==="text"?Math.max(22,(active.origin.label??"Label").length*9):22)*pointScale,halfHeight=(active.origin.tool==="text"?20:22)*pointScale,left=original.length===1?anchor.x-halfWidth:Math.min(...xs),right=original.length===1?anchor.x+halfWidth:Math.max(...xs),top=original.length===1?anchor.y-halfHeight:Math.min(...ys),bottom=original.length===1?anchor.y+halfHeight:Math.max(...ys);const h=active.handle??"se",opposite={x:h.includes("w")?right:left,y:h.includes("n")?bottom:top};const sx=Math.max(.04,Math.abs(point.x-opposite.x)/Math.max(1,Math.abs((h.includes("w")?left:right)-opposite.x))),sy=Math.max(.04,Math.abs(point.y-opposite.y)/Math.max(1,Math.abs((h.includes("n")?top:bottom)-opposite.y)));setItems(old=>old.map(item=>item.id===active.itemId?(original.length===1?{...item,scale:Math.max(.12,Math.min(8,(item.scale??1)*Math.max(sx,sy)))}:{...item,points:original.map(p=>({x:clamp(opposite.x+(p.x-opposite.x)*sx),y:clamp(opposite.y+(p.y-opposite.y)*sy)}))}):item));return;}
    if(active.mode==="move"&&active.origin&&!active.origin.locked){const dx=point.x-active.last.x,dy=point.y-active.last.y;setItems(old=>old.map(item=>item.id===active.itemId&&!item.locked?{...item,points:item.points.map(p=>({x:clamp(p.x+dx),y:clamp(p.y+dy)}))}:item));active.last=point;return;}
    if(active.mode==="draw"&&draft){if(draft.tool==="draw"){const rect=boardRef.current?.getBoundingClientRect();const screenDistance=rect?Math.hypot((point.x-active.last.x)*rect.width/1000,(point.y-active.last.y)*rect.height/1000):Infinity;if(screenDistance>=1.5){setDraft(old=>old?{...old,points:[...old.points,point]}:old);active.last=point;}}else{setDraft(old=>old?{...old,points:[old.points[0],point]}:old);}}
  };
  // Coalesce high-frequency pointer events to one editor update per animation frame.
  // This prevents zoomed boards and long pencil paths from triggering redundant full-tree renders.
  const onPointerMove=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(regionSelecting||event.pointerType==="touch")event.preventDefault();
    pendingMove.current={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
    if(moveFrame.current!==null)return;
    moveFrame.current=requestAnimationFrame(()=>{
      moveFrame.current=null;
      const pending=pendingMove.current;
      if(!pending)return;
      processPointerMove({...pending,preventDefault:()=>{}} as ReactPointerEvent<HTMLDivElement>);
    });
  };
  const onPointerUp=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(moveFrame.current!==null)cancelAnimationFrame(moveFrame.current);
    moveFrame.current=null;pendingMove.current=null;
    if(regionSelecting&&regionStart.current){regionStart.current=null;setRegionSelecting(false);setExportOpen(true);event.preventDefault();return;}
    if(event.pointerType==="touch"){activePointers.current.delete(event.pointerId);if(activePointers.current.size<2)pinch.current=null;if(!gesture.current)return;}
    const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;
    if(active.mode==="draw"&&draft){let next={...draft};if(next.tool==="marker"||next.tool==="text")next.points=[active.start];if(next.tool==="text"){next.label="New label";}if(next.tool==="draw"&&next.points.length<2)next.points=[active.start,{x:active.start.x+1,y:active.start.y+1}];commit([...items,next]);setSelected(next.id);setActionsVisibleFor(null);if(next.tool==="text"){setEditingTextId(next.id);setTextEditValue("New label");if(autoSelectTimer.current!==null)window.clearTimeout(autoSelectTimer.current);}else armAutoSelect();setShapePickerOpen(false);}
    setDraft(null);gesture.current=null;
  };
  const finishRoute=()=>{if(!draft||draft.tool!=="route"||draft.points.length<2)return;const route={...draft};commit([...items,route]);setSelected(route.id);setDraft(null);setShapePickerOpen(false);armAutoSelect();};
  const clearRoute=()=>{if(draft?.tool==="route")setDraft(null);};
  const clear=()=>{if(!items.length&&!draft)return;setClearConfirm(true);};
  const confirmClear=()=>{setItems([]);setDraft(null);setSelected(null);setHistory([]);setFuture([]);gesture.current=null;localStorage.removeItem(keyFor(map.id));setNotice("Board cleared · draft removed");setClearConfirm(false);};

  const exportPng=async()=>{
    if(exportBusy)return;
    setExportBusy(true);setExportStage("Preparing map");
    try{
      const image=new Image();image.crossOrigin="anonymous";image.src=map.src;await image.decode();
      const board=boardRef.current,viewport=board?.closest(".sme-board-viewport") as HTMLElement|null;
      if(!viewport||!board)throw new Error("Map view unavailable");
      const br=board.getBoundingClientRect(),vr=viewport.getBoundingClientRect();
      let crop={x:0,y:0,width:1000,height:1000};
      if(exportMode==="view")crop={x:Math.max(0,Math.min(1000,(vr.left-br.left)/br.width*1000)),y:Math.max(0,Math.min(1000,(vr.top-br.top)/br.height*1000)),width:Math.min(1000,vr.width/br.width*1000),height:Math.min(1000,vr.height/br.height*1000)};
      if(exportMode==="region"){if(!region||region.width<2||region.height<2)throw new Error("Select a region on the map first");crop=region;}
      setExportStage("Rendering image");
      const sw=image.naturalWidth||2048,sh=image.naturalHeight||2048;
      // Custom-region coordinates are measured on the square editor board, not
      // directly in the source image's pixel space. The map is rendered with
      // object-fit:contain inside that square, so crop the same square image
      // plane first; otherwise non-square source maps export a shifted region.
      const regionPlane=exportMode==="region";
      const sourceSize=Math.max(sw,sh);
      const sourceCanvas=regionPlane?document.createElement("canvas"):null;
      if(sourceCanvas){
        sourceCanvas.width=sourceSize;sourceCanvas.height=sourceSize;
        const sourceCtx=sourceCanvas.getContext("2d");if(!sourceCtx)throw new Error("Canvas unavailable");
        sourceCtx.fillStyle="#000";sourceCtx.fillRect(0,0,sourceSize,sourceSize);
        const fit=Math.min(sourceSize/sw,sourceSize/sh),drawW=sw*fit,drawH=sh*fit;
        sourceCtx.drawImage(image,(sourceSize-drawW)/2,(sourceSize-drawH)/2,drawW,drawH);
      }
      const source=sourceCanvas??image;
      const sourceW=regionPlane?sourceSize:sw,sourceH=regionPlane?sourceSize:sh;
      const nativeW=Math.max(1,Math.round(crop.width/1000*sourceW)),nativeH=Math.max(1,Math.round(crop.height/1000*sourceH));
      const requested=EXPORT_RESOLUTIONS.find(option=>option.id===exportResolution);
      const targetEdge=requested?.maxEdge??Math.max(nativeW,nativeH);
      // Resolution presets set a real maximum long edge. Never upscale beyond
      // the pixels available in the selected source crop.
      const ratio=Math.min(1,targetEdge/Math.max(nativeW,nativeH));
      const w=Math.max(1,Math.round(nativeW*ratio)),h=Math.max(1,Math.round(nativeH*ratio));
      const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable");
      ctx.drawImage(source,crop.x/1000*sourceW,crop.y/1000*sourceH,crop.width/1000*sourceW,crop.height/1000*sourceH,0,0,w,h);
      const sx=w/crop.width,sy=h/crop.height,unit=Math.min(sx,sy);
      [...items,...(draft?[draft]:[])].forEach(item=>{
        if(!item.points.length)return;ctx.save();const a0=item.points[0];
        if(exportMode==="view"&&item.locked){ctx.translate((a0.x-crop.x)*sx,(a0.y-crop.y)*sy);ctx.scale(1/zoom,1/zoom);ctx.translate(-(a0.x-crop.x)*sx,-(a0.y-crop.y)*sy);}
        ctx.globalAlpha=Math.max(0,Math.min(1,item.opacity??1));ctx.strokeStyle=item.color;ctx.fillStyle=item.color;ctx.lineWidth=item.size*2*unit;ctx.lineCap="round";ctx.lineJoin="round";
        const pts=item.points.map(p=>({x:(p.x-crop.x)*sx,y:(p.y-crop.y)*sy})),a=pts[0],b=pts[pts.length-1];
        if(item.tool==="marker"){ctx.beginPath();ctx.arc(a.x,a.y,18*unit,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(a.x,a.y,7*unit,0,Math.PI*2);ctx.fillStyle="#08111d";ctx.fill();}
        else if(item.tool==="text"){ctx.font=`800 ${30*unit}px system-ui,sans-serif`;ctx.fillText(item.label??"Label",a.x,a.y);}
        else if(item.tool==="rectangle")ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
        else if(item.tool==="shape"){const path=new Path2D(shapePath(item.shape??"rectangle",a,b));const alpha=Math.max(0,Math.min(1,item.fillOpacity??.18));if(alpha){ctx.save();ctx.globalAlpha*=alpha;ctx.fill(path);ctx.restore();}ctx.stroke(path);}
        else if(item.tool==="circle"||item.tool==="zone"){ctx.beginPath();ctx.arc(a.x,a.y,Math.hypot(b.x-a.x,b.y-a.y),0,Math.PI*2);ctx.stroke();}
        else{ctx.beginPath();ctx.moveTo(a.x,a.y);if(item.tool==="draw"&&pts.length>2){for(let i=1;i<pts.length-1;i++){const mid={x:(pts[i].x+pts[i+1].x)/2,y:(pts[i].y+pts[i+1].y)/2};ctx.quadraticCurveTo(pts[i].x,pts[i].y,mid.x,mid.y);}ctx.lineTo(b.x,b.y);}else pts.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.stroke();}
        ctx.restore();
      });
      setExportStage("Preparing PNG");
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("PNG encoding failed")),"image/png"));
      const filename=`squad-os-${map.id}-${exportMode}.png`,file=new File([blob],filename,{type:"image/png"});
      setExportStage("Saving image");
      let shared=false;
      if(/Android|iPhone|iPad/i.test(navigator.userAgent)&&navigator.share&&navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file],title:"Squad OS map export"});shared=true;}
        catch(shareError){if(shareError instanceof Error&&shareError.name==="AbortError")throw shareError;}
      }
      if(!shared){const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=filename;link.style.display="none";document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
      setItems([]);setDraft(null);setSelected(null);setHistory([]);setFuture([]);gesture.current=null;localStorage.removeItem(keyFor(map.id));setNotice(`PNG saved · ${w.toLocaleString()} × ${h.toLocaleString()} px · ${(blob.size/1024/1024).toFixed(2)} MB · ${requested?.label??"Original"}`);setExportOpen(false);setRegion(null);setRegionSelecting(false);regionStart.current=null;setExportMode("full");
    }catch(error){const msg=error instanceof Error?error.message:"Export failed";if(!msg.toLowerCase().includes("abort"))setNotice(msg==="Select a region on the map first"?msg:"Export failed. Your edits are unchanged.");}
    finally{setExportBusy(false);setExportStage("");}
  };
  const renderItem=(item:Item)=>{const a=item.points[0],b=item.points[item.points.length-1];const common={stroke:item.color,strokeWidth:item.size*2,fill:"none",strokeLinecap:"round" as const,strokeLinejoin:"round" as const,vectorEffect:"non-scaling-stroke" as const};const shapeFill={fill:item.color,fillOpacity:Math.max(0,Math.min(1,item.fillOpacity??0.18))};
    return <g key={item.id} transform={`translate(${a.x} ${a.y}) scale(${(item.scale??1)*(item.locked?1/zoom:1)}) translate(${-a.x} ${-a.y})`} opacity={Math.max(0,Math.min(1,item.opacity??1))} onMouseEnter={()=>setHovered(item.id)} onClick={()=>{if(tool==="select")setSelected(item.id);}} className={selected===item.id?"sme-selected":""}>
      {item.tool==="marker"?<><circle cx={a.x} cy={a.y} r="18" fill={item.color}/><circle cx={a.x} cy={a.y} r="7" fill="#08111d"/></>
      :item.tool==="text"?<text x={a.x} y={a.y} fill={item.color} fontSize="30" fontWeight="800" paintOrder="stroke" stroke="#07101b" strokeWidth="5">{item.label}</text>
       :item.tool==="rectangle"?<rect x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(b.x-a.x)} height={Math.abs(b.y-a.y)} {...common}/>
      :item.tool==="shape"?<path d={shapePath(item.shape??"rectangle",a,b)} {...common} {...shapeFill}/> 
      :item.tool==="circle"||item.tool==="zone"?<circle cx={a.x} cy={a.y} r={Math.hypot(b.x-a.x,b.y-a.y)} {...common}/>
      :item.tool==="route"?<><path d={`M${item.points.map(p=>`${p.x} ${p.y}`).join(" L")}`} {...common}/><g className="sme-route-checkpoints">{item.points.map((point,index)=><g key={`${item.id}-checkpoint-${index}`} data-route-point-index={index}><circle cx={point.x} cy={point.y} r="18" fill={item.color}/><circle cx={point.x} cy={point.y} r="7" fill="#08111d"/></g>)}</g></>
      :<path d={item.tool==="draw"?smoothStrokePath(item.points):`M${item.points.map(p=>`${p.x} ${p.y}`).join(" L")}`} {...common}/> }
    </g>;
  };
  const selectedBounds=selectedItem?.points.length?(()=>{const xs=selectedItem.points.map(p=>p.x),ys=selectedItem.points.map(p=>p.y),anchor=selectedItem.points[0],scale=selectedItem.scale??1;let left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);if(selectedItem.points.length===1){const halfWidth=(selectedItem.tool==="text"?Math.max(22,(selectedItem.label??"Label").length*9):22)*scale,halfHeight=(selectedItem.tool==="text"?20:22)*scale;left=anchor.x-halfWidth;right=anchor.x+halfWidth;top=anchor.y-halfHeight;bottom=anchor.y+halfHeight;}else{left-=10;right+=10;top-=10;bottom+=10;}return{left:clamp(left),right:clamp(right),top:clamp(top),bottom:clamp(bottom)};})():null;
  // Keep committed annotation geometry stable while a live pencil stroke changes.
  // Rebuilding every saved SVG path on every pointer frame caused zoomed boards to
  // spend most of the frame budget recalculating geometry unrelated to the gesture.
  const committedItems=useMemo(()=>items.map(renderItem),[items,zoom,selected,tool]);
  const allItems=[...items,...(draft?[draft]:[])];
  const exportNativeEdge=(()=>{if(!sourceDimensions)return 0;const sw=sourceDimensions.width,sh=sourceDimensions.height;let crop={x:0,y:0,width:1000,height:1000};if(exportMode==="region"&&region)crop=region;else if(exportMode==="view"&&boardRef.current){const board=boardRef.current,viewport=board.closest(".sme-board-viewport") as HTMLElement|null;if(viewport){const br=board.getBoundingClientRect(),vr=viewport.getBoundingClientRect();crop={x:Math.max(0,Math.min(1000,(vr.left-br.left)/br.width*1000)),y:Math.max(0,Math.min(1000,(vr.top-br.top)/br.height*1000)),width:Math.min(1000,vr.width/br.width*1000),height:Math.min(1000,vr.height/br.height*1000)};}}const sourceW=exportMode==="region"?Math.max(sw,sh):sw,sourceH=exportMode==="region"?Math.max(sw,sh):sh;return Math.max(crop.width/1000*sourceW,crop.height/1000*sourceH);})();
  return <section ref={editorRef} className="sme-editor" aria-label={map.name+" personal map editor"}>
    {clearConfirm&&<div className="sme-export-backdrop sme-clear-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setClearConfirm(false);}}><section className="sme-clear-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sme-clear-title" aria-describedby="sme-clear-description"><span className="sme-clear-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m3 4v5m6-5v5"/></svg></span><h2 id="sme-clear-title">Clear this map?</h2><p id="sme-clear-description">All annotations on this map board and its saved browser draft will be permanently cleared. This cannot be undone.</p><div className="sme-clear-actions"><button type="button" className="sme-clear-cancel" onClick={()=>setClearConfirm(false)}>Keep my work</button><button type="button" className="sme-clear-confirm" onClick={confirmClear}>Clear board</button></div></section></div>}
    {exportOpen&&<div className="sme-export-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!exportBusy)setExportOpen(false);}}>
      <section className="sme-export-studio" role="dialog" aria-modal="true" aria-labelledby="sme-export-title">
        <header><div><span className="sme-export-eyebrow">PERSONAL MAP</span><h2 id="sme-export-title">Export Studio</h2><p>Choose what to include in your image.</p></div><button type="button" className="sme-export-close" aria-label="Close export studio" disabled={exportBusy} onClick={()=>setExportOpen(false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
        <div className="sme-export-modes" role="radiogroup" aria-label="Export area">
          <button type="button" role="radio" aria-checked={exportMode==="full"} className={exportMode==="full"?"is-active":""} onClick={()=>{setExportMode("full");setRegionSelecting(false);}}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M16 3v18M3 8h18M3 16h18"/></svg><strong>Full Map</strong><small>Entire map and annotations</small></button>
          <button type="button" role="radio" aria-checked={exportMode==="view"} className={exportMode==="view"?"is-active":""} onClick={()=>{setExportMode("view");setRegionSelecting(false);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/></svg><strong>Current View</strong><small>Visible map area</small></button>
          <button type="button" role="radio" aria-checked={exportMode==="region"} className={exportMode==="region"?"is-active":""} onClick={()=>{setExportMode("region");setRegion(null);setRegionSelecting(true);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg><strong>Custom Region</strong><small>Select an area on map</small></button>
        </div>
        {exportMode==="region"&&<div className="sme-export-region-note">{regionSelecting?"Drag on the map to select an area.":region?"Region selected.":"Select an area on the map."}<button type="button" onClick={()=>{setRegion(null);setRegionSelecting(true);setExportOpen(false);}}>Select region</button></div>}
        <div className="sme-export-resolution"><div className="sme-export-resolution-heading"><strong>Output resolution</strong><span>Actual pixels · no upscaling</span></div><div className="sme-export-resolution-options" role="radiogroup" aria-label="PNG output resolution">{EXPORT_RESOLUTIONS.map(option=><button type="button" key={option.id} role="radio" aria-checked={exportResolution===option.id} className={exportResolution===option.id?"is-active":""} disabled={option.maxEdge!==null&&exportNativeEdge>0&&option.maxEdge>exportNativeEdge+1} onClick={()=>setExportResolution(option.id)}><strong>{option.label}</strong><small>{option.detail}</small></button>)}</div><p>Final dimensions and exact PNG file size are shown after encoding. PNG is lossless, so 4K files can still be large.</p></div>
        <div className="sme-export-summary"><span>Format</span><strong>PNG · Lossless</strong><span>Included</span><strong>Visible annotations</strong></div>
        {exportBusy?<div className="sme-export-progress" role="status" aria-live="polite"><div className="sme-export-progress-track"><i/></div><span>{exportStage}</span></div>:<button className="sme-primary-action sme-export-submit" type="button" disabled={exportMode==="region"&&(!region||region.width<2||region.height<2||regionSelecting)} onClick={exportPng}>Export</button>}
        <p className="sme-export-footnote">Successful export clears this board. If saving fails, your edits remain.</p>
      </section>
    </div>}
    <div className="sme-toolbar" role="toolbar" aria-label="Map editing tools">
      {(["select","pan","marker","text","route","draw","shape","eraser"] as Tool[]).map(t=>{const shortcuts:Partial<Record<Tool,string>>={select:"V",pan:"H / Space + drag",marker:"M",text:"T",route:"L",draw:"D",shape:"S",eraser:"E"};return <button type="button" key={t} className={tool===t?"is-active":""} aria-pressed={tool===t} onClick={()=>{setTool(t);setShapePickerOpen(t==="shape"?!shapePickerOpen:false);if(t==="select"||t==="pan"){if(autoSelectTimer.current!==null)window.clearTimeout(autoSelectTimer.current);}else armAutoSelect(t);}} data-tooltip={toolNames[t]} data-shortcut={shortcuts[t]??""} aria-label={toolNames[t]+(shortcuts[t]?", shortcut "+shortcuts[t]:"")}><PersonalToolGlyph tool={t}/><small>{toolNames[t]}</small></button>})}
    </div>
    {shapePickerOpen&&<div className="sme-shape-picker" role="group" aria-label="Choose a map shape">{SHAPES.map(shape=><button type="button" key={shape.id} data-tooltip={shape.label} className={shapeKind===shape.id?"is-selected":""} onClick={()=>{setShapeKind(shape.id);setTool("shape");setShapePickerOpen(false);}}><svg viewBox="0 0 32 32" aria-hidden="true"><path d={shapePath(shape.id,{x:5,y:5},{x:27,y:27})}/></svg><span>{shape.label}</span></button>)}</div>}
    <div className="sme-editor-layout">
      <div className="sme-board-column">
        <div className="sme-board-actions"><span className="sme-tool-hint">{tool==="pan"?"Drag to move the map":tool==="select"?"Select and move an annotation":tool==="route"?"Tap map points to build a route":`Tap or drag to use ${toolNames[tool]}`}</span><div>{draft?.tool==="route"&&<><button type="button" onClick={clearRoute} aria-label="Cancel route">Cancel route</button><button type="button" onClick={finishRoute} disabled={draft.points.length<2} aria-label="Finish route">Finish route</button></>}<button type="button" onClick={()=>setZoom(z=>Math.max(.25,Math.round((z-.2)*10)/10))} aria-label="Zoom out" data-tooltip="Zoom out" data-shortcut="Mouse wheel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button><strong>{Math.round(zoom*100)}%</strong><button type="button" onClick={()=>setZoom(z=>Math.min(5,Math.round((z+.2)*10)/10))} aria-label="Zoom in" data-tooltip="Zoom in" data-shortcut="Ctrl / ⌘ + Scroll"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" onClick={()=>{setZoom(1);setOffset({x:0,y:0});}} data-tooltip="Restore original map view" data-shortcut="0">Fit</button></div></div>
        <div className="sme-board-viewport">
          <div className="sme-board-transform" style={{transform:`translate(${offset.x}px,${offset.y}px) scale(${zoom})`}}>
            <div ref={boardRef} tabIndex={0} className={`sme-board ${tool==="pan"||spacePan?"is-pan":""} ${tool==="select"?"is-select":""} ${tool==="draw"?"is-pencil":""}`} onWheel={onBoardWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={e=>{if(moveFrame.current!==null)cancelAnimationFrame(moveFrame.current);moveFrame.current=null;pendingMove.current=null;activePointers.current.delete(e.pointerId);pinch.current=null;gesture.current=null;setDraft(null);}} onMouseLeave={()=>setHovered(null)} onContextMenu={e=>e.preventDefault()}>
              <PersonalMapImage src={map.src} alt={map.name+" map"} onReady={handleMapReady} onError={handleMapError}/>
              {region&&exportMode==="region"&&<div className="sme-region-selection" style={{left:`${region.x/10}%`,top:`${region.y/10}%`,width:`${region.width/10}%`,height:`${region.height/10}%`}} aria-label="Selected export region"/>}
              <svg ref={annotationSvgRef} viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Map annotations">{committedItems}{draft&&renderItem(draft)}{selectedItem&&selectedBounds&&!selectedItem.locked&&<g className="sme-transform-handles" transform={`translate(${selectedBounds.left} ${selectedBounds.top}) scale(${1/zoom}) translate(${-selectedBounds.left} ${-selectedBounds.top})`}><rect x={selectedBounds.left-10} y={selectedBounds.top-10} width={Math.max(20,selectedBounds.right-selectedBounds.left+20)} height={Math.max(20,selectedBounds.bottom-selectedBounds.top+20)} fill="none" stroke="#a9eff8" strokeWidth="2" strokeDasharray="7 5" vectorEffect="non-scaling-stroke"/>{(["nw","n","ne","e","se","s","sw","w"] as const).map(handle=>{const x=handle.includes("w")?selectedBounds.left:handle.includes("e")?selectedBounds.right:(selectedBounds.left+selectedBounds.right)/2;const y=handle.includes("n")?selectedBounds.top:handle.includes("s")?selectedBounds.bottom:(selectedBounds.top+selectedBounds.bottom)/2;return <g key={handle} data-resize-handle={handle}><rect x={x-14} y={y-14} width="28" height="28" rx="5" fill="#0b1a2b" stroke="#a9eff8" strokeWidth="2" vectorEffect="non-scaling-stroke"/></g>;})}</g>}{allItems.filter(item=>item.locked).map(item=>{const a=item.points[0];return <g key={item.id+"-lock"} className="sme-map-lock" transform={`translate(${Math.min(960,a.x+18)} ${Math.max(24,a.y-28)}) scale(${1/zoom})`} role="button" tabIndex={0} aria-label="Unlock object" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();commit(items.map(entry=>entry.id===item.id?{...entry,locked:false}:entry));setSelected(item.id);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();commit(items.map(entry=>entry.id===item.id?{...entry,locked:false}:entry));setSelected(item.id);}}}><circle r="15" fill="#091522" stroke="#70d8ed" strokeWidth="2"/><path d="M-5 -2v-4a5 5 0 0 1 9-3M-7 -2h14v10H-7zM0 2v3" fill="none" stroke="#c9f7ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></g>})}</svg>
              {selectedItem&&actionsVisibleFor===selectedItem.id&&<div className="sme-object-actions" style={{left:`${Math.max(3,Math.min(82,selectedItem.points[0].x/10))}%`,top:`${Math.max(3,Math.min(88,selectedItem.points[0].y/10))}%`,transform:`translate(-8%,-115%) scale(${1/zoom})`}} onPointerDown={e=>e.stopPropagation()} onMouseEnter={()=>setHovered(selectedItem.id)}>
                <span>{toolNames[selectedItem.tool]}{selectedItem.locked?" · Locked":""}</span>
                 {selectedItem.tool==="text"&&(editingTextId===selectedItem.id?<span className="sme-text-edit-inline" onPointerDown={e=>e.stopPropagation()}><input autoFocus aria-label="Edit map label" maxLength={40} value={textEditValue} onChange={e=>setTextEditValue(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")saveSelectedText();if(e.key==="Escape")setEditingTextId(null);}}/><button type="button" aria-label="Save text" data-tooltip="Save text" disabled={selectedItem.locked} onPointerDown={e=>e.stopPropagation()} onClick={saveSelectedText}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg></button><button type="button" aria-label="Cancel text edit" data-tooltip="Cancel" onPointerDown={e=>e.stopPropagation()} onClick={()=>setEditingTextId(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></span>:<button type="button" className="sme-edit-text-action" aria-label="Edit text" data-tooltip="Edit text" disabled={selectedItem.locked} onClick={editSelectedText}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16.5V20h3.5L19 8.5 15.5 5 4 16.5zM13.8 6.7l3.5 3.5"/></svg></button>)}
                <button type="button" aria-label={selectedItem.locked?"Unlock object":"Lock object"} data-tooltip={selectedItem.locked?"Unlock object":"Lock object"} onClick={()=>commit(items.map(item=>item.id===selectedItem.id?{...item,locked:!item.locked}:item))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={selectedItem.locked?"M7 10V7a5 5 0 0 1 9.6-2":"M7 10V7a5 5 0 0 1 10 0v3"} /><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M12 14v3"/></svg></button>
                <button type="button" aria-label="Duplicate object" data-tooltip="Duplicate object" disabled={selectedItem.locked} onClick={()=>{const copy={...selectedItem,id:uid(),points:selectedItem.points.map(p=>({x:clamp(p.x+24),y:clamp(p.y+24)})),locked:false};commit([...items,copy]);setSelected(copy.id);setHovered(copy.id);}}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button>
                <button type="button" className="is-danger" aria-label="Delete object" data-tooltip="Delete object" disabled={selectedItem.locked} onClick={()=>{commit(items.filter(item=>item.id!==selectedItem.id));setSelected(null);setHovered(null);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m3 4v5m6-5v5"/></svg></button>
                <button type="button" className={opacitySettingsOpen?"is-active":""} aria-label="Open opacity settings" aria-pressed={opacitySettingsOpen} data-tooltip="Opacity settings" onClick={()=>setOpacitySettingsOpen(value=>!value)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 5.5 11a7 7 0 1 0 13 0L12 3.5Z"/><path d="M8.5 15.5a3.5 3.5 0 0 0 3.5 3.5"/></svg></button>
              </div>}
              {!mapImageReady&&<span className="sme-board-black"/>}
            </div>
          </div>
        </div>
        <div className="sme-history-row"><button type="button" onClick={undo} disabled={!history.length} data-tooltip="Undo last edit" data-shortcut="Ctrl / ⌘ + Z"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h9a7 7 0 0 1 0 14h-2"/></svg><span>Undo</span></button><button type="button" onClick={redo} disabled={!future.length} data-tooltip="Redo last edit" data-shortcut="Ctrl / ⌘ + Shift + Z"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5m5 5h-9a7 7 0 0 0 0 14h2"/></svg><span>Redo</span></button><button type="button" onClick={clear} disabled={!items.length} data-tooltip="Clear all annotations" data-shortcut="—">Clear board</button><span>{items.length} edits · {notice}</span></div>
      </div>
      <aside className="sme-properties">
        <div className="sme-property-heading"><strong>Tool settings</strong><span>PERSONAL BOARD</span></div>
        <div className="sme-setting-group"><span className="sme-setting-label">Colour</span><label className="sme-color-well" aria-label="Choose annotation colour"><input type="color" aria-label="Choose custom annotation colour" value={activeColor} onChange={e=>{const value=e.target.value;setColor(value);if(selectedItem&&!selectedItem.locked)commit(items.map(item=>item.id===selectedItem.id?{...item,color:value}:item));}}/><span className="sme-color-well-preview"><i style={{background:activeColor}}/></span><span className="sme-color-well-copy"><strong>Choose colour</strong><small>{activeColor.toUpperCase()} · Tap to open colour picker</small></span><span className="sme-color-well-action">CUSTOM</span></label></div>
         {selectedItem?.tool==="shape"&&<div className="sme-setting-group"><span className="sme-setting-label">Fill opacity</span><div className="sme-size-heading"><small>Transparent</small><strong>{activeFillOpacity}%</strong><small>Solid</small></div><input className="sme-stroke-range" type="range" min="0" max="100" step="1" value={activeFillOpacity} disabled={!!selectedItem?.locked} onPointerDown={beginPropertyEdit} onKeyDown={e=>{if(e.key.startsWith("Arrow"))beginPropertyEdit();}} onChange={e=>{const value=Number(e.target.value);setFillOpacity(value);if(selectedItem?.tool==="shape")setItems(old=>old.map(item=>item.id===selectedItem.id?{...item,fillOpacity:value/100}:item));}}/><span className="sme-fill-preview" aria-hidden="true"><i style={{background:activeColor,opacity:activeFillOpacity/100}}/></span></div>}
        {selectedItem?.tool==="text"&&<div className="sme-setting-group"><div className="sme-text-studio" ref={textStudioRef}><div className="sme-text-studio-top"><span className="sme-text-studio-icon">T</span><div><strong>Text label</strong><small>MAP ANNOTATION · {Math.max(0,40-textEditValue.length)} CHARACTERS LEFT</small></div></div><label className="sme-text-input-label" htmlFor="sme-map-label-input">Your label</label><input ref={textInputRef} id="sme-map-label-input" className="sme-text-studio-input" type="text" maxLength={40} value={editingTextId===selectedItem.id?textEditValue:(selectedItem.label??"")} onChange={e=>{setEditingTextId(selectedItem.id);setTextEditValue(e.target.value);}} onKeyDown={e=>{if(e.key==="Enter")saveSelectedText();}} placeholder="Type a map label…"/><div className="sme-text-studio-actions"><button type="button" onClick={()=>{setTextEditValue(selectedItem.label??"");setEditingTextId(null);}}>Cancel</button><button type="button" className="sme-text-apply" disabled={selectedItem.locked} onClick={saveSelectedText}>Apply label</button></div><p>Keep it short and clear so teammates can read it on the map.</p></div></div>}
        <div className="sme-setting-group"><span className="sme-setting-label">Outline thickness</span><div className="sme-size-heading"><small>Fine detail</small><strong>{Number(activeSize.toFixed(2))} px</strong><small>Bold marking</small></div><input className="sme-stroke-range" type="range" min="0.25" max="18" step="0.25" value={activeSize} disabled={!!selectedItem?.locked} onPointerDown={beginPropertyEdit} onKeyDown={e=>{if(e.key.startsWith("Arrow"))beginPropertyEdit();}} onChange={e=>{const value=Number(e.target.value);setSize(value);if(selectedItem)setItems(old=>old.map(item=>item.id===selectedItem.id?{...item,size:value}:item));}}/><span className="sme-stroke-preview" aria-hidden="true"><i style={{width:Math.max(2,Math.min(36,activeSize*1.8)),height:Math.max(2,Math.min(36,size*1.8)),background:activeColor}}/></span></div>
        
        {selectedItem&&actionsVisibleFor===selectedItem.id&&<div className="sme-selected-settings"><strong>Selected annotation</strong><span>{toolNames[selectedItem.tool]}{selectedItem.locked?" · Locked":""}</span><div className="sme-object-management"><button type="button" onClick={()=>commit(items.map(item=>item.id===selectedItem.id?{...item,locked:!item.locked}:item))}>{selectedItem.locked?"Unlock":"Lock"} object</button><button type="button" disabled={selectedItem.locked} onClick={()=>{const copy={...selectedItem,id:uid(),points:selectedItem.points.map(p=>({x:clamp(p.x+24),y:clamp(p.y+24)})),locked:false};commit([...items,copy]);setSelected(copy.id);}}>Duplicate</button><button type="button" className="is-danger" disabled={selectedItem.locked} onClick={()=>{commit(items.filter(item=>item.id!==selectedItem.id));setSelected(null);}}>Delete</button></div></div>}
        {selectedItem&&opacitySettingsOpen&&<div className="sme-setting-group sme-selected-opacity-setting"><span className="sme-setting-label">Selected object opacity</span><div className="sme-size-heading"><small>Transparent</small><strong>{activeOpacity}%</strong><small>Opaque</small></div><input className="sme-stroke-range" type="range" min="0" max="100" step="1" value={activeOpacity} disabled={!!selectedItem?.locked} onPointerDown={beginPropertyEdit} onKeyDown={e=>{if(e.key.startsWith("Arrow"))beginPropertyEdit();}} onChange={e=>{const value=Number(e.target.value);setItems(old=>old.map(item=>item.id===selectedItem.id?{...item,opacity:value/100}:item));}}/></div>}
    <div className="sme-shortcut-area"><button type="button" className="sme-shortcut-toggle" aria-expanded={shortcutsOpen} data-tooltip="Keyboard shortcuts" onClick={()=>setShortcutsOpen(v=>!v)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.1 1.9c-1 .8-1.7 1.2-1.7 2.6M12 17h.01"/></svg><span>Keyboard shortcuts</span></button>{shortcutsOpen&&<div className="sme-shortcut-panel"><div><span>Select / Move</span><kbd>V</kbd></div><div><span>Pan map</span><kbd>H / Space + drag</kbd></div><div><span>Auto-return to Select</span><kbd>6s idle</kbd></div><div><span>Marker</span><kbd>M</kbd></div><div><span>Text</span><kbd>T</kbd></div><div><span>Route · tap points, then finish</span><kbd>L</kbd></div><div><span>Pencil</span><kbd>D</kbd></div><div><span>Shapes</span><kbd>S</kbd></div><div><span>Eraser</span><kbd>E</kbd></div><div><span>Delete selected</span><kbd>Delete</kbd></div><div><span>Undo</span><kbd>Ctrl / ⌘ + Z</kbd></div><div><span>Redo</span><kbd>Ctrl / ⌘ + Shift + Z</kbd></div><div><span>Redo (alternate)</span><kbd>Ctrl / ⌘ + Y</kbd></div><div><span>Zoom</span><kbd>Mouse wheel</kbd></div><div><span>Zoom in / out</span><kbd>+ / −</kbd></div><div><span>Fit map</span><kbd>0</kbd></div></div>}</div>
        <div className="sme-property-spacer"/>
        <button className="sme-primary-action" type="button" onClick={()=>setExportOpen(true)}>Export</button>
        <p>Saved on this device. Desktop: Space + drag to pan · Mouse wheel to zoom · Delete to remove · Ctrl/⌘ + Z to undo. Mobile: drag to draw · pinch to zoom.</p>
      </aside>
    </div>
  </section>;
}
