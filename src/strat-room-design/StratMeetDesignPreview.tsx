import { useMemo, useState, type PointerEvent } from "react";
import { STRAT_MEET_MAPS } from "../data/stratMeetMaps";
import "./strat-meet-design-preview.css";

type Tool = "select" | "pen" | "route" | "zone" | "marker";
const tools: Array<{ id: Tool; label: string; glyph: string }> = [
  { id: "select", label: "Select", glyph: "↖" }, { id: "pen", label: "Pen", glyph: "✎" },
  { id: "route", label: "Route", glyph: "⌁" }, { id: "zone", label: "Zone", glyph: "◉" },
  { id: "marker", label: "Marker", glyph: "⌖" },
];

export default function StratMeetDesignPreview() {
  const [mapId, setMapId] = useState(STRAT_MEET_MAPS[0].id);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#70d8ed");
  const [meeting, setMeeting] = useState(false);
  const [showMaps, setShowMaps] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [marks, setMarks] = useState<Array<{id:number;x:number;y:number;color:string;tool:Tool}>>([
    {id:1,x:31,y:39,color:"#70d8ed",tool:"marker"},{id:2,x:58,y:56,color:"#edc779",tool:"marker"}
  ]);
  const currentMap = useMemo(() => STRAT_MEET_MAPS.find((map) => map.id === mapId) ?? STRAT_MEET_MAPS[0], [mapId]);
  function placeMark(event: PointerEvent<HTMLDivElement>) {
    if (tool === "select") return;
    const rect = event.currentTarget.getBoundingClientRect();
    setMarks(items => [...items,{id:Date.now(),x:Math.max(5,Math.min(95,(event.clientX-rect.left)/rect.width*100)),y:Math.max(5,Math.min(95,(event.clientY-rect.top)/rect.height*100)),color,tool}]);
  }
  return <main className="strat-preview">
    <header className="strat-preview-topbar"><a className="strat-preview-back" href="/" aria-label="Back to Squad OS">←</a><div className="strat-preview-brand"><span className="strat-preview-eyebrow">SQUAD OS / DESIGN LAB</span><strong>Strat Meet</strong></div><span className="strat-preview-build-tag">D1 PREVIEW</span></header>
    <section className="strat-preview-workspace" aria-label="Strat Meet mobile prototype">
      <div className="strat-preview-heading"><div><span className="strat-preview-kicker">TACTICAL ROOM</span><h1>{meeting?"Bermuda briefing":"Plan the drop."}</h1><p>{meeting?"Live room preview · changes are simulated locally":"Choose a map, mark the plan, then bring your squad in."}</p></div>
        <button className="strat-preview-member-button" onClick={()=>setShowMembers(v=>!v)} aria-expanded={showMembers} aria-label="Show squad members"><span>O</span><span>C</span><span>R</span><b>3</b></button></div>
      {showMembers&&<div className="strat-preview-members"><div><i className="is-online"/> Oscar <span>Ready</span></div><div><i className="is-online"/> Chrono <span>Ready</span></div><div><i className="is-idle"/> Rusher <span>Preview</span></div></div>}
      <div className="strat-preview-map-card">
        <div className="strat-preview-map-head"><button className="strat-preview-map-select" onClick={()=>setShowMaps(v=>!v)} aria-expanded={showMaps}><span className="strat-preview-map-thumb">⌖</span><span><small>SELECTED MAP</small><strong>{currentMap.name}</strong></span><b>⌄</b></button><span className={meeting?"strat-preview-live is-live":"strat-preview-live"}><i/> {meeting?"ROOM READY":"PERSONAL PLAN"}</span></div>
        {showMaps&&<div className="strat-preview-map-menu">{STRAT_MEET_MAPS.map(map=><button key={map.id} className={map.id===mapId?"is-selected":""} onClick={()=>{setMapId(map.id);setMarks([]);setShowMaps(false);}}><span>{map.name}</span>{map.id===mapId&&<b>✓</b>}</button>)}</div>}
        <div className="strat-preview-map-stage" onPointerDown={placeMark} role="img" aria-label={currentMap.name+" tactical map. Tap to place the selected tool."}><img src={currentMap.src} alt="" draggable={false}/><div className="strat-preview-map-vignette"/>{marks.map(mark=><span key={mark.id} className={"strat-preview-map-mark mark-"+mark.tool} style={{left:mark.x+"%",top:mark.y+"%",borderColor:mark.color,color:mark.color}} aria-hidden="true">{mark.tool==="route"?"➜":mark.tool==="zone"?"◯":"•"}</span>)}<span className="strat-preview-map-scale">TACTICAL GRID · PREVIEW</span><button className="strat-preview-map-reset" onPointerDown={e=>e.stopPropagation()} onClick={()=>setMarks([])} aria-label="Clear preview marks">↺</button></div>
        <div className="strat-preview-map-foot"><span><i/> Local canvas</span><span>Pinch to zoom · drag to pan <b>·</b> demo</span></div>
      </div>
      <div className="strat-preview-tool-section"><div className="strat-preview-tool-heading"><span>TOOLS</span><small>Tap map to place</small></div><div className="strat-preview-tool-dock" role="toolbar" aria-label="Map tools">
        {tools.map(item=><button key={item.id} className={tool===item.id?"is-active":""} onClick={()=>setTool(item.id)} aria-pressed={tool===item.id}><span className="strat-preview-tool-icon">{item.glyph}</span><small>{item.label}</small></button>)}
        <button className={showPalette?"is-active":""} onClick={()=>setShowPalette(v=>!v)} aria-expanded={showPalette}><span className="strat-preview-tool-icon"><i style={{background:color}}/></span><small>Color</small></button></div>
        {showPalette&&<div className="strat-preview-palette" aria-label="Choose drawing color">{["#70d8ed","#edc779","#79d9b2","#ff8999","#b9aaff","#eef3ff"].map(value=><button key={value} className={color===value?"is-active":""} style={{background:value}} onClick={()=>{setColor(value);setShowPalette(false);}} aria-label={"Choose "+value}/>)}</div>}
      </div>
      <div className="strat-preview-actions"><div className="strat-preview-action-note"><span className="strat-preview-pulse"/><span><strong>{meeting?"Room is ready":"Your plan stays personal"}</strong><small>{meeting?"Prototype only · no network connection":"Nothing is broadcast before you start."}</small></span></div><button className="strat-preview-start" onClick={()=>setMeeting(v=>!v)}>{meeting?"End preview room":"Start Meet"} <span>{meeting?"×":"→"}</span></button></div>
      <p className="strat-preview-disclaimer">Interactive design prototype. Map marks and room state stay on this device; no Supabase or Realtime calls are made.</p>
    </section>
  </main>;
}
