import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import "./StratMeetPersonalEditor.css";

type Tool = "select" | "pan" | "marker" | "text" | "route" | "draw" | "rectangle" | "circle" | "zone" | "eraser";
type Point = { x: number; y: number };
type Item = { id: string; tool: Exclude<Tool,"select"|"pan"|"eraser">; points: Point[]; color: string; label?: string; size: number; phase?: number };
const COLORS = ["#70d8ed","#8ce0ad","#f3ca79","#f28f9d","#b8a5ff","#f3f5fa","#ff8a3d","#ff5d73","#4d9dff","#43d6b5","#d5e45c","#ffffff"];
const toolNames: Record<Tool,string> = {select:"Select",pan:"Pan",marker:"Marker",text:"Text",route:"Line",draw:"Pencil",rectangle:"Rectangle",circle:"Circle",zone:"Safe zone",eraser:"Eraser"};
const keyFor = (mapId:string) => `squad-os:personal-map:v1:${mapId}`;
const uid = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
const clamp = (n:number) => Math.max(0,Math.min(1000,n));
const smoothStrokePath = (points:Point[]) => { if(!points.length)return ""; if(points.length===1)return `M${points[0].x} ${points[0].y}`; let d=`M${points[0].x} ${points[0].y}`; for(let i=1;i<points.length-1;i++){const mid={x:(points[i].x+points[i+1].x)/2,y:(points[i].y+points[i+1].y)/2};d+=` Q${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;} const last=points[points.length-1];d+=` L${last.x} ${last.y}`;return d; };


function PersonalToolGlyph({tool}:{tool:Tool}) {
  const paths:Record<Tool,string>={
    select:"M5 3l14 11-6 1.5L10 22 5 3z",
    pan:"M12 2v20M2 12h20M12 2l-3 3m3-3 3 3M22 12l-3-3m3 3-3 3M12 22l-3-3m3 3 3-3M2 12l3-3m-3 3 3 3",
    marker:"M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12z M12 9a2.2 2.2 0 1 0 0 .1",
    text:"M4 5h16M12 5v14M8 19h8",
    route:"M4 19L20 5M4 19l1-6M4 19l6-1",
    draw:"M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20zM13.5 7.5l3 3",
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
  const [items,setItems]=useState<Item[]>([]);
  const [selected,setSelected]=useState<string|null>(null);
  const [color,setColor]=useState(COLORS[0]);
  const [size,setSize]=useState(3);
  const [phase,setPhase]=useState(1);
  const [zoom,setZoom]=useState(1);
  const [offset,setOffset]=useState<Point>({x:0,y:0});
  const [draft,setDraft]=useState<Item|null>(null);
  const [notice,setNotice]=useState("Changes are saved only on this device.");
  const [loadedMapId,setLoadedMapId]=useState<string|null>(null);\n  const [mapImageReady,setMapImageReady]=useState(false);
  const [history,setHistory]=useState<Item[][]>([]);
  const [future,setFuture]=useState<Item[][]>([]);
  const boardRef=useRef<HTMLDivElement>(null);
  const gesture=useRef<{pointer:number;start:Point;last:Point;mode:"draw"|"move"|"pan";itemId?:string;origin?:Item} | null>(null);
  const pointers=useRef(new Map<number,{x:number;y:number}>());
  const pinch=useRef<{distance:number;zoom:number}|null>(null);
  const selectedItem=useMemo(()=>items.find(item=>item.id===selected)??null,[items,selected]);

  useEffect(()=>{
    setMapImageReady(false);setLoadedMapId(null);setItems([]);setSelected(null);setHistory([]);setFuture([]);setZoom(1);setOffset({x:0,y:0});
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
  const undo=()=>{if(!history.length)return;setFuture(old=>[items,...old]);setItems(history[history.length-1]);setHistory(old=>old.slice(0,-1));setSelected(null);};
  const redo=()=>{if(!future.length)return;setHistory(old=>[...old,items]);setItems(future[0]);setFuture(old=>old.slice(1));setSelected(null);};
  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement|null;
      if(target?.closest("input,textarea,select,[contenteditable=true]"))return;
      if(event.code==="Space"&&!event.repeat){event.preventDefault();setSpacePan(true);}
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="z"){event.preventDefault();if(event.shiftKey)redo();else undo();}
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="y"){event.preventDefault();redo();}
      if((event.key==="Delete"||event.key==="Backspace")&&selected){event.preventDefault();commit(items.filter(item=>item.id!==selected));setSelected(null);}
      if(event.key==="Escape"){setSelected(null);setDraft(null);gesture.current=null;}
      if(!event.metaKey&&!event.ctrlKey&&!event.altKey){const hotkeys:Record<string,Tool>={v:"select",m:"marker",t:"text",l:"route",d:"draw",r:"rectangle",c:"circle",z:"zone",e:"eraser"};const nextTool=hotkeys[event.key.toLowerCase()];if(nextTool){setTool(nextTool);setSelected(null);}if(event.key==="0"){setZoom(1);setOffset({x:0,y:0});}}
      if(event.key==="+"||event.key==="=")setZoom(z=>Math.min(3,Math.round((z+.2)*10)/10));
      if(event.key==="-")setZoom(z=>Math.max(.6,Math.round((z-.2)*10)/10));
    };
    const onKeyUp=(event:KeyboardEvent)=>{if(event.code==="Space")setSpacePan(false);};
    window.addEventListener("keydown",onKeyDown);window.addEventListener("keyup",onKeyUp);
    return()=>{window.removeEventListener("keydown",onKeyDown);window.removeEventListener("keyup",onKeyUp);};
  },[selected,items,history,future]);
  const onBoardWheel=(event:ReactWheelEvent<HTMLDivElement>)=>{
    if(!event.ctrlKey&&!event.metaKey)return;
    event.preventDefault();const factor=Math.exp(-event.deltaY*.002);
    setZoom(z=>Math.max(.6,Math.min(3,Math.round(z*factor*100)/100)));
  };
  const localPoint=(event:ReactPointerEvent<HTMLDivElement>):Point=>{const rect=boardRef.current!.getBoundingClientRect();return{x:clamp((event.clientX-rect.left)/rect.width*1000),y:clamp((event.clientY-rect.top)/rect.height*1000)};};
  const onPointerDown=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(loadedMapId!==map.id)return;
    if(event.pointerType==="mouse"&&event.button!==0)return;
    event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
    const point=localPoint(event);
    if(tool==="pan"||spacePan){gesture.current={pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},last:{x:event.clientX,y:event.clientY},mode:"pan"};return;}
    if(tool==="select"){
      const hit=[...items].reverse().find(item=>{const p=item.points[0];return Math.hypot(point.x-p.x,point.y-p.y)<(item.tool==="text"?75:38);});
      if(hit){setSelected(hit.id);setHistory(old=>[...old.slice(-39),items]);setFuture([]);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"move",itemId:hit.id,origin:hit};}
      else setSelected(null);
      return;
    }
    if(tool==="eraser"){const hit=[...items].reverse().find(item=>Math.hypot(point.x-item.points[0].x,point.y-item.points[0].y)<48);if(hit)commit(items.filter(item=>item.id!==hit.id));return;}
    const item:Item={id:uid(),tool:tool as Item["tool"],points:[point],color,size,label:tool==="text"?"Label":undefined,phase:tool==="zone"?phase:undefined};
    setDraft(item);gesture.current={pointer:event.pointerId,start:point,last:point,mode:"draw"};
  };
  const onPointerMove=(event:ReactPointerEvent<HTMLDivElement>)=>{
    const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;
    if(active.mode==="pan"){const dx=event.clientX-active.last.x,dy=event.clientY-active.last.y;setOffset(old=>({x:old.x+dx,y:old.y+dy}));active.last={x:event.clientX,y:event.clientY};return;}
    const point=localPoint(event);
    if(active.mode==="move"&&active.origin){const dx=point.x-active.last.x,dy=point.y-active.last.y;setItems(old=>old.map(item=>item.id===active.itemId?{...item,points:item.points.map(p=>({x:clamp(p.x+dx),y:clamp(p.y+dy)}))}:item));active.last=point;return;}
    if(active.mode==="draw"&&draft){setDraft(old=>old?{...old,points:old.tool==="draw"?[...old.points,point]:[old.points[0],point]}:old);}
  };
  const onPointerUp=(event:ReactPointerEvent<HTMLDivElement>)=>{
    const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;
    if(active.mode==="draw"&&draft){let next={...draft};if(next.tool==="marker"||next.tool==="text")next.points=[active.start];if(next.tool==="text"){const label=window.prompt("Enter a short map label","Label");if(label===null){setDraft(null);gesture.current=null;return;}next.label=label.trim().slice(0,40)||"Label";}if(next.tool==="draw"&&next.points.length<2)next.points=[active.start,{x:active.start.x+1,y:active.start.y+1}];commit([...items,next]);}
    setDraft(null);gesture.current=null;
  };
  const clear=()=>{if(!items.length&&!draft)return;if(window.confirm("Clear every annotation and remove this map's saved draft?")){setItems([]);setDraft(null);setSelected(null);setHistory([]);setFuture([]);gesture.current=null;localStorage.removeItem(keyFor(map.id));setNotice("Board cleared · draft removed");}};
  const exportPng=async()=>{
    const image=new Image();image.src=map.src;image.crossOrigin="anonymous";
    try{await image.decode();const canvas=document.createElement("canvas");canvas.width=Math.max(2048,image.naturalWidth);canvas.height=Math.max(2048,image.naturalHeight);const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable");ctx.drawImage(image,0,0,canvas.width,canvas.height);const scale=canvas.width/1000;
      const drawItem=(item:Item)=>{ctx.save();ctx.strokeStyle=item.color;ctx.fillStyle=item.color;ctx.lineWidth=item.size*2*scale;ctx.lineCap="round";ctx.lineJoin="round";const pts=item.points.map(p=>({x:p.x*scale,y:p.y*scale}));const a=pts[0],b=pts[pts.length-1];
      if(item.tool==="marker"){ctx.beginPath();ctx.arc(a.x,a.y,12*scale,0,Math.PI*2);ctx.fill();}
      else if(item.tool==="text"){ctx.font=`bold ${22*scale}px sans-serif`;ctx.fillText(item.label??"Label",a.x,a.y);}
      else if(item.tool==="rectangle"){ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);}
      else if(item.tool==="circle"||item.tool==="zone"){const radius=Math.hypot(b.x-a.x,b.y-a.y);if(item.tool==="zone"){ctx.fillStyle="rgba(112,216,237,.13)";ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.arc(a.x,a.y,radius,0,Math.PI*2,true);ctx.fill("evenodd");}ctx.beginPath();ctx.arc(a.x,a.y,radius,0,Math.PI*2);ctx.stroke();if(item.tool==="zone"){ctx.fillStyle=item.color;ctx.font=`bold ${18*scale}px sans-serif`;ctx.fillText(`Z${item.phase??1}`,a.x+radius*.72,a.y-radius*.72);}}
      else{ctx.beginPath();ctx.moveTo(a.x,a.y);if(item.tool==="draw"&&pts.length>2){for(let i=1;i<pts.length-1;i++){const mid={x:(pts[i].x+pts[i+1].x)/2,y:(pts[i].y+pts[i+1].y)/2};ctx.quadraticCurveTo(pts[i].x,pts[i].y,mid.x,mid.y);}ctx.lineTo(b.x,b.y);}else pts.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.stroke();}
      ctx.restore();};
      [...items,...(draft?[draft]:[])].forEach(drawItem);const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("PNG export failed")),"image/png"));const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`squad-os-${map.id}-board.png`;a.click();URL.revokeObjectURL(url);
      // Export is the user's explicit "finish" action: remove the working draft
      // and clear the board only after the PNG has been generated successfully.
      setItems([]);setDraft(null);setSelected(null);setHistory([]);setFuture([]);gesture.current=null;localStorage.removeItem(keyFor(map.id));setNotice("PNG exported · draft cleared");
    }catch{setNotice("Could not export this map. Try again after it finishes loading.");}
  };
  const renderItem=(item:Item)=>{const a=item.points[0],b=item.points[item.points.length-1];const common={stroke:item.color,strokeWidth:item.size*2,fill:"none",strokeLinecap:"round" as const,strokeLinejoin:"round" as const,vectorEffect:"non-scaling-stroke" as const};
    return <g key={item.id} onClick={()=>{if(tool==="select")setSelected(item.id);}} className={selected===item.id?"sme-selected":""}>
      {item.tool==="marker"?<><circle cx={a.x} cy={a.y} r="18" fill={item.color}/><circle cx={a.x} cy={a.y} r="7" fill="#08111d"/></>
      :item.tool==="text"?<text x={a.x} y={a.y} fill={item.color} fontSize="30" fontWeight="800" paintOrder="stroke" stroke="#07101b" strokeWidth="5">{item.label}</text>
      :item.tool==="rectangle"?<rect x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(b.x-a.x)} height={Math.abs(b.y-a.y)} {...common}/>
      :item.tool==="circle"||item.tool==="zone"?<>{item.tool==="zone"&&<path d={`M0 0H1000V1000H0Z M${a.x} ${a.y} m-${Math.hypot(b.x-a.x,b.y-a.y)} 0 a${Math.hypot(b.x-a.x,b.y-a.y)} ${Math.hypot(b.x-a.x,b.y-a.y)} 0 1 0 ${Math.hypot(b.x-a.x,b.y-a.y)*2} 0 a${Math.hypot(b.x-a.x,b.y-a.y)} ${Math.hypot(b.x-a.x,b.y-a.y)} 0 1 0 -${Math.hypot(b.x-a.x,b.y-a.y)*2} 0`} fill="rgba(112,216,237,.12)" fillRule="evenodd"/>}<circle cx={a.x} cy={a.y} r={Math.hypot(b.x-a.x,b.y-a.y)} {...common}/>{item.tool==="zone"&&<text x={a.x+Math.hypot(b.x-a.x,b.y-a.y)*.7} y={a.y-Math.hypot(b.x-a.x,b.y-a.y)*.7} fill={item.color} fontSize="28" fontWeight="900">Z{item.phase??1}</text>}</>
      :<path d={item.tool==="draw"?smoothStrokePath(item.points):`M${item.points.map(p=>`${p.x} ${p.y}`).join(" L")}`} {...common}/> }
    </g>;
  };
  const allItems=[...items,...(draft?[draft]:[])];
  return <section className="sme-editor" aria-label={map.name+" personal map editor"}>
    <div className="sme-toolbar" role="toolbar" aria-label="Map editing tools">
      {(["select","pan","marker","text","route","draw","rectangle","circle","zone","eraser"] as Tool[]).map(t=>{const shortcuts:Partial<Record<Tool,string>>={select:"V",pan:"Space + drag",marker:"M",text:"T",route:"L",draw:"D",rectangle:"R",circle:"C",zone:"Z",eraser:"E"};return <button type="button" key={t} className={tool===t?"is-active":""} aria-pressed={tool===t} onClick={()=>setTool(t)} data-tooltip={toolNames[t]} data-shortcut={shortcuts[t]??""} aria-label={toolNames[t]+(shortcuts[t]?", shortcut "+shortcuts[t]:"")}><PersonalToolGlyph tool={t}/><small>{toolNames[t]}</small></button>})}
    </div>
    <div className="sme-editor-layout">
      <div className="sme-board-column">
        <div className="sme-board-actions"><span className="sme-tool-hint">{tool==="pan"?"Drag to move the map":tool==="select"?"Select and move an annotation":`Tap or drag to use ${toolNames[tool]}`}</span><div><button type="button" onClick={()=>setZoom(z=>Math.max(.6,Math.round((z-.2)*10)/10))} aria-label="Zoom out" data-tooltip="Zoom out" data-shortcut="Ctrl / ⌘ + Scroll">−</button><strong>{Math.round(zoom*100)}%</strong><button type="button" onClick={()=>setZoom(z=>Math.min(3,Math.round((z+.2)*10)/10))} aria-label="Zoom in" data-tooltip="Zoom in" data-shortcut="Ctrl / ⌘ + Scroll">+</button><button type="button" onClick={()=>{setZoom(1);setOffset({x:0,y:0});}} data-tooltip="Fit map to view" data-shortcut="0">Fit</button></div></div>
        <div className="sme-board-viewport">
          <div className="sme-board-transform" style={{transform:`translate(${offset.x}px,${offset.y}px) scale(${zoom})`}}>
            <div ref={boardRef} className={`sme-board ${tool==="pan"||spacePan?"is-pan":""} ${tool==="select"?"is-select":""} ${tool==="draw"?"is-pencil":""}`} onWheel={onBoardWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={e=>{pointers.current.delete(e.pointerId);pinch.current=null;gesture.current=null;setDraft(null);}} onContextMenu={e=>e.preventDefault()}>
              <img src={map.src} alt={map.name+" map"} draggable={false} onLoad={()=>{setMapImageReady(true);setNotice("Map ready · edits stay on this device");}} onError={()=>setMapImageReady(false)}/>
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Map annotations">{allItems.map(renderItem)}</svg>
              {!mapImageReady&&<span className="sme-board-black"/>}
            </div>
          </div>
        </div>
        <div className="sme-history-row"><button type="button" onClick={undo} disabled={!history.length} data-tooltip="Undo last edit" data-shortcut="Ctrl / ⌘ + Z">↶ Undo</button><button type="button" onClick={redo} disabled={!future.length} data-tooltip="Redo last edit" data-shortcut="Ctrl / ⌘ + Shift + Z">↷ Redo</button><button type="button" onClick={clear} disabled={!items.length} data-tooltip="Clear all annotations" data-shortcut="—">Clear board</button><span>{items.length} edits · {notice}</span></div>
      </div>
      <aside className="sme-properties">
        <div className="sme-property-heading"><strong>Tool settings</strong><span>PERSONAL BOARD</span></div>
        <div className="sme-setting-group"><span className="sme-setting-label">Colour</span><div className="sme-color-picker"><div className="sme-colors">{COLORS.map(c=><button type="button" key={c} aria-label={"Use "+c} className={color.toLowerCase()===c?"is-picked":""} style={{background:c}} onClick={()=>setColor(c)}/>)}</div><label className="sme-custom-color"><input type="color" aria-label="Choose custom stroke colour" value={color} onChange={e=>setColor(e.target.value)}/><span><i style={{background:color}}/>Custom colour</span></label></div></div>
        <div className="sme-setting-group"><span className="sme-setting-label">Stroke size</span><div className="sme-size-heading"><small>Fine detail</small><strong>{Number(size.toFixed(2))} px</strong><small>Bold marking</small></div><input className="sme-stroke-range" type="range" min="0.25" max="18" step="0.25" value={size} onChange={e=>setSize(Number(e.target.value))}/><span className="sme-stroke-preview" aria-hidden="true"><i style={{width:Math.max(2,Math.min(36,size*1.8)),height:Math.max(2,Math.min(36,size*1.8)),background:color}}/></span></div>
        {tool==="zone"&&<label>Safe zone phase <select value={phase} onChange={e=>setPhase(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>Zone {n}</option>)}</select></label>}
        {selectedItem&&<div className="sme-selected-settings"><strong>Selected annotation</strong><span>{toolNames[selectedItem.tool]}</span><button type="button" onClick={()=>{commit(items.filter(item=>item.id!==selectedItem.id));setSelected(null);}}>Delete selected</button></div>}
        <div className="sme-property-spacer"/>
        <button className="sme-primary-action" type="button" onClick={exportPng}>Export PNG</button>
        <p>Autosaved on this device only. Desktop: Space + drag to pan, Ctrl/⌘ + wheel to zoom, Delete to remove, Ctrl/⌘ + Z to undo. Mobile: drag to draw, two fingers to zoom.</p>
      </aside>
    </div>
  </section>;
}
