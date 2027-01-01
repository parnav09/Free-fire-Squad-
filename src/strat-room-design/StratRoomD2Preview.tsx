import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { STRAT_MEET_MAPS } from "../data/stratMeetMaps";
import "./strat-room-d2-preview.css";

type Tool = "select" | "pen" | "zone" | "marker" | "route" | "eraser";
const tools: {id:Tool;label:string;shortcut:string;icon:string}[] = [
  {id:"select",label:"Select",shortcut:"V",icon:"select"},
  {id:"pen",label:"Pen",shortcut:"P",icon:"pen"},
  {id:"zone",label:"Zone",shortcut:"Z",icon:"zone"},
  {id:"marker",label:"Marker",shortcut:"M",icon:"marker"},
  {id:"route",label:"Route",shortcut:"R",icon:"route"},
  {id:"eraser",label:"Eraser",shortcut:"E",icon:"eraser"},
];
const people=[{name:"Oscar",role:"IGL · Rusher",color:"#70d8ed",initial:"O"},{name:"Chrono",role:"Support",color:"#9b86f4",initial:"C"},{name:"Nades",role:"Flank",color:"#e6bd79",initial:"N"},{name:"Sniper",role:"Long range",color:"#8bd6ad",initial:"S"}];
function ToolIcon({name}:{name:string}) {
 const common={fill:"none",stroke:"currentColor",strokeWidth:1.7,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};
 return <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">{name==="select"?<path {...common} d="M5 3l13 11-6 .7-2.8 5.3L5 3z"/>:name==="pen"?<><path {...common} d="M4 20l4.2-1 10.9-10.9a2.4 2.4 0 0 0-3.4-3.4L4.8 15.6 4 20z"/><path {...common} d="M14.5 6.5l3 3"/></>:name==="zone"?<><circle {...common} cx="12" cy="12" r="8.5"/><path {...common} d="M12 3.5v17M3.5 12h17"/></>:name==="marker"?<><path {...common} d="M12 21s7-6.4 7-12a7 7 0 1 0-14 0c0 5.6 7 12 7 12z"/><circle {...common} cx="12" cy="9" r="2.2"/></>:name==="route"?<><path {...common} d="M5 18c0-7 14-5 14-12"/><circle {...common} cx="5" cy="18" r="2"/><path {...common} d="M15 6l4 0 0 4"/></>:<><circle {...common} cx="8" cy="8" r="3"/><path {...common} d="M10.2 10.2L20 20"/></>}</svg>;
}
export default function StratRoomD2Preview(){
 const [tool,setTool]=useState<Tool>("select"),[mapIndex,setMapIndex]=useState(0),[panelOpen,setPanelOpen]=useState(true),[followOpen,setFollowOpen]=useState(false),[following,setFollowing]=useState(false),[zoom,setZoom]=useState(1),[color,setColor]=useState("#70d8ed"),[notice,setNotice]=useState("Room ready · local design preview"),[marks,setMarks]=useState<{x:number;y:number;tool:Tool;id:number}[]>([]);
 const [camera,setCamera]=useState({x:0,y:0}),[activePerson,setActivePerson]=useState("Oscar");
 const spaceHeld=useRef(false);
 const stage=useRef<HTMLDivElement>(null),gesture=useRef<{kind:"draw"|"pan"|"pinch";pointer:number;startX:number;startY:number;lastX:number;lastY:number;startZoom:number;startDistance:number;startCenter:{x:number;y:number};points:{x:number;y:number}[]}|null>(null),pointers=useRef(new Map<number,{x:number;y:number}>());
 const map=STRAT_MEET_MAPS[mapIndex]??STRAT_MEET_MAPS[0];
 const coords=(x:number,y:number)=>{const r=stage.current?.getBoundingClientRect();if(!r)return{x:50,y:50};return{x:Math.max(0,Math.min(100,(x-r.left-camera.x)/zoom/r.width*100)),y:Math.max(0,Math.min(100,(y-r.top-camera.y)/zoom/r.height*100))};};
 const zoomAt=(factor:number,x?:number,y?:number)=>{const r=stage.current?.getBoundingClientRect();const cx=x??(r?.left??0)+(r?.width??0)/2,cy=y??(r?.top??0)+(r?.height??0)/2;setZoom(old=>{const next=Math.max(.7,Math.min(4,old*factor));setCamera(c=>({x:cx-(cx-c.x)*next/old,y:cy-(cy-c.y)*next/old}));return next;});};
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const target=e.target as HTMLElement|null;if(target&&(target.tagName==="INPUT"||target.tagName==="TEXTAREA"||target.isContentEditable))return;
 const key=e.key.toLowerCase();if(e.code==="Space")spaceHeld.current=true;if((e.ctrlKey||e.metaKey)&&key==="z"){e.preventDefault();setNotice(e.shiftKey?"Redo · preview state":"Undo · preview state");return;}
 if(key==="escape"){setFollowing(false);setFollowOpen(false);setNotice("Follow stopped");return;}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 const found=tools.find(t=>t.shortcut.toLowerCase()===key);if(found){setTool(found.id);setNotice(found.label+" selected");}
 if(key==="+")zoomAt(1.2);if(key==="-")zoomAt(.83);if(key==="0"){setZoom(1);setCamera({x:0,y:0});}
 if(key==="f")setFollowOpen(v=>!v);
 };const onUp=(e:KeyboardEvent)=>{if(e.code==="Space")spaceHeld.current=false;};window.addEventListener("keydown",onKey);window.addEventListener("keyup",onUp);return()=>{window.removeEventListener("keydown",onKey);window.removeEventListener("keyup",onUp);};},[]);
 const down=(e:ReactPointerEvent<HTMLDivElement>)=>{if((e.target as HTMLElement).closest("button"))return;e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.current.size>=2){const p=[...pointers.current.values()],dx=p[1].x-p[0].x,dy=p[1].y-p[0].y;gesture.current={kind:"pinch",pointer:e.pointerId,startX:0,startY:0,lastX:0,lastY:0,startZoom:zoom,startDistance:Math.hypot(dx,dy),startCenter:{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2},points:[]};return;}
 const p=coords(e.clientX,e.clientY);gesture.current={kind:e.button===1||spaceHeld.current?"pan":tool==="pen"||tool==="route"?"draw":"draw",pointer:e.pointerId,startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,startZoom:zoom,startDistance:0,startCenter:{x:0,y:0},points:[p]};
 };
 const move=(e:ReactPointerEvent<HTMLDivElement>)=>{if(!pointers.current.has(e.pointerId))return;pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const g=gesture.current;if(!g)return;
 if(g.kind==="pinch"&&pointers.current.size>=2){const p=[...pointers.current.values()],dx=p[1].x-p[0].x,dy=p[1].y-p[0].y,dist=Math.hypot(dx,dy),center={x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2};setZoom(Math.max(.7,Math.min(4,g.startZoom*dist/Math.max(1,g.startDistance))));setCamera(c=>({x:c.x+center.x-g.startCenter.x,y:c.y+center.y-g.startCenter.y}));}
 else if(g.kind==="pan"||e.buttons===4||spaceHeld.current)setCamera(c=>({x:c.x+e.clientX-g.lastX,y:c.y+e.clientY-g.lastY}));
 else if(g.pointer===e.pointerId)gesture.current={...g,points:[...g.points,coords(e.clientX,e.clientY)]};gesture.current={...gesture.current!,lastX:e.clientX,lastY:e.clientY};
 };
 const up=(e:ReactPointerEvent<HTMLDivElement>)=>{const g=gesture.current;pointers.current.delete(e.pointerId);if(g&&g.kind!=="pinch"&&g.pointer===e.pointerId&&pointers.current.size===0){const p=coords(e.clientX,e.clientY);if(!following&&g.kind==="draw")setMarks(v=>[...v,{id:Date.now(),x:p.x,y:p.y,tool}]);gesture.current=null;}else if(pointers.current.size<2)gesture.current=null;};
 const wheel=(e:ReactWheelEvent<HTMLDivElement>)=>{e.preventDefault();zoomAt(e.deltaY<0?1.1:.91,e.clientX,e.clientY);};
 const selectTool=(next:Tool)=>{setTool(next);setNotice(next+" tool selected");};
 return <main className="sr-d2">
  <header className="sr-topbar"><a href="/" className="sr-brandmark" aria-label="Back to Squad OS">S</a><div className="sr-brand"><small>SQUAD OS / STRAT ROOM</small><strong>TACTICAL WORKSPACE</strong></div><div className="sr-map-select"><span>MAP</span><select aria-label="Select map" value={mapIndex} onChange={e=>setMapIndex(Number(e.target.value))}>{STRAT_MEET_MAPS.map((m,i)=><option key={m.id} value={i}>{m.name}</option>)}</select></div><div className="sr-status"><i/> READY <b>42 ms</b></div><button className="sr-top-button" onClick={()=>setFollowOpen(v=>!v)} title="Follow list · F">Follow <kbd>F</kbd></button><button className="sr-top-button sr-panel-toggle" onClick={()=>setPanelOpen(v=>!v)} aria-expanded={panelOpen}>Panel</button><button className="sr-end-button" onClick={()=>setNotice("Leave confirmation · preview only")}>Leave room</button></header>
  <div className="sr-workspace">
   <nav className="sr-toolrail" aria-label="Tactical tools">{tools.map(t=><button key={t.id} className={tool===t.id?"active":""} onClick={()=>selectTool(t.id)} aria-pressed={tool===t.id} title={t.label+" · "+t.shortcut}><ToolIcon name={t.icon}/><span>{t.label}</span><kbd>{t.shortcut}</kbd></button>)}<div className="sr-rail-divider"/><button onClick={()=>setNotice("Undo · preview only")} title="Undo · Ctrl+Z"><span className="sr-rail-glyph">↶</span><span>Undo</span><kbd>⌃Z</kbd></button><button onClick={()=>setNotice("Redo · preview only")} title="Redo · Ctrl+Shift+Z"><span className="sr-rail-glyph">↷</span><span>Redo</span><kbd>⇧Z</kbd></button></nav>
   <section className="sr-canvas-column"><div className="sr-canvas-head"><div><strong>{map.name}</strong><span>Shared tactical board · 4 squad members</span></div><div className="sr-canvas-actions"><span className="sr-live"><i/> LOCAL PREVIEW</span><button onClick={()=>zoomAt(1.2)} aria-label="Zoom in">＋</button><button onClick={()=>zoomAt(.83)} aria-label="Zoom out">−</button><button onClick={()=>{setZoom(1);setCamera({x:0,y:0});}}>Reset <kbd>0</kbd></button></div></div>
    <div className="sr-map-frame"><div ref={stage} className={"sr-map-stage"+(following?" readonly":"")} tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} role="application" aria-label={map.name+" tactical map"}><div className="sr-map-world" style={{transform:"translate("+camera.x+"px,"+camera.y+"px) scale("+zoom+")"}}><img src={map.src} alt="" draggable={false}/>{marks.map(m=><span key={m.id} className={"sr-mark sr-mark-"+m.tool} style={{left:m.x+"%",top:m.y+"%",borderColor:color}}/>)}</div><div className="sr-map-watermark">STRAT ROOM · GRID VIEW</div><div className="sr-map-hint">Space + drag to pan · wheel to zoom · two fingers to pan / pinch</div></div></div>
    <footer className="sr-canvas-footer"><span><i/> All squad members can edit in the planned room</span><span>{Math.round(zoom*100)}% zoom · {marks.length} local marks</span></footer>
   </section>
   {panelOpen&&<aside className="sr-sidepanel"><div className="sr-panel-tabs"><button className="selected">Tool options</button><button onClick={()=>setFollowOpen(true)}>Squad</button></div><section className="sr-panel-section"><div className="sr-section-heading"><div><small>ACTIVE TOOL</small><strong>{tools.find(t=>t.id===tool)?.label}</strong></div><span className="sr-keycap">{tools.find(t=>t.id===tool)?.shortcut}</span></div><label className="sr-field-label">Stroke colour</label><div className="sr-colours">{["#70d8ed","#9b86f4","#e6bd79","#8bd6ad","#f28b9b"].map(c=><button key={c} style={{background:c}} className={color===c?"chosen":""} onClick={()=>setColor(c)} aria-label={"Choose "+c}/>)}</div><label className="sr-field-label">Line weight <b>3 px</b></label><input type="range" min="1" max="12" defaultValue="3"/><p className="sr-help">Options are a visual shell in D2. Shared object editing arrives in later phases.</p></section>
    <section className="sr-panel-section"><div className="sr-section-heading"><div><small>ROOM MEMBERS</small><strong>Squad presence</strong></div><span className="sr-count">4 / 5</span></div>{people.map(p=><div className="sr-member" key={p.name}><span style={{background:p.color}}>{p.initial}</span><div><strong>{p.name}</strong><small>{p.role}</small></div><i className="online-dot"/></div>)}</section>
    <section className="sr-panel-section sr-panel-bottom"><span className="sr-help">Preview only · no server sync or shared persistence.</span></section>
   </aside>}
  </div>
  {followOpen&&<div className="sr-follow-popover" role="dialog" aria-label="Follow squad member"><div className="sr-follow-head"><strong>Follow a teammate</strong><button onClick={()=>setFollowOpen(false)} aria-label="Close follow list">×</button></div>{people.map(p=><button key={p.name} className={activePerson===p.name&&following?"is-following":""} onClick={()=>{setActivePerson(p.name);setFollowing(true);setFollowOpen(false);setNotice("Watching "+p.name+" · preview only");}}><span style={{background:p.color}}>{p.initial}</span><span><b>{p.name}</b><small>{p.role}</small></span><i>{activePerson===p.name&&following?"Watching":"Follow"}</i></button>)}{following&&<button className="sr-stop-follow" onClick={()=>{setFollowing(false);setNotice("Follow stopped");}}>Stop following</button>}</div>}
  <div className="sr-toast" role="status">{notice}</div>
 </main>;
}
