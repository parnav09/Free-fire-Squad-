import { useMemo, useRef, useState, type PointerEvent } from "react";
import { STRAT_MEET_MAPS } from "../data/stratMeetMaps";
import "./strat-meet-design-preview.css";

type Screen = "gallery" | "lobby" | "room" | "tools" | "people" | "spectator" | "feedback" | "network" | "meeting";
type Tool = "select" | "pen" | "line" | "arrow" | "route" | "zone" | "marker" | "text" | "eraser";
type RoomFeedback = "loading" | "hydrating" | "reconnecting";
type NetworkState = "online" | "offline" | "error";
type MeetingState = "ended" | "kicked" | "empty";
type MarkerKind = "Drop" | "Rally" | "Rotate" | "Rush" | "Hold / Camp" | "Enemy Seen" | "Danger" | "Observation Point" | "Loot" | "Vehicle" | "Heal / Revive" | "Airdrop" | "Watch";
type MapPoint = { x: number; y: number };
type Mark = { id: number; x: number; y: number; tool: Tool; color: string; label?: string; size?: number; rotation?: number; style?: string; points?: MapPoint[] };

const toolList: { id: Tool; label: string; icon: string }[] = [
  { id: "select", label: "Select / move", icon: "↖" }, { id: "pen", label: "Pen", icon: "✎" },
  { id: "line", label: "Line", icon: "／" }, { id: "arrow", label: "Arrow", icon: "➜" },
  { id: "route", label: "Route", icon: "⌁" }, { id: "zone", label: "Zone circle", icon: "◯" },
  { id: "marker", label: "Marker", icon: "⌖" }, { id: "text", label: "Text", icon: "T" },
  { id: "eraser", label: "Eraser", icon: "⌫" },
];
const markerKinds: MarkerKind[] = ["Drop", "Rally", "Rotate", "Rush", "Hold / Camp", "Enemy Seen", "Danger", "Observation Point", "Loot", "Vehicle", "Heal / Revive", "Airdrop", "Watch"];
const screenList: { id: Screen; label: string }[] = [
  { id: "gallery", label: "01 · Map gallery" }, { id: "lobby", label: "02 · Start / join" },
  { id: "room", label: "03 · Tactical room" }, { id: "tools", label: "04 · Tool options" },
  { id: "people", label: "05 · Participants + Follow" }, { id: "spectator", label: "06 · Spectator" },
  { id: "feedback", label: "07 · Room feedback" }, { id: "network", label: "08 · Network" },
  { id: "meeting", label: "09 · Meeting states" },
];

export default function StratMeetDesignPreview() {
  const [screen, setScreen] = useState<Screen>("gallery");
  const [mapId, setMapId] = useState(STRAT_MEET_MAPS[0].id);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState("#70d8ed");
  const [thickness, setThickness] = useState(3);
  const [fill, setFill] = useState(24);
  const [showStates, setShowStates] = useState(false);
  const [following, setFollowing] = useState(false);
  const [roomFeedback, setRoomFeedback] = useState<RoomFeedback>("hydrating");
  const [networkState, setNetworkState] = useState<NetworkState>("online");
  const [meetingState, setMeetingState] = useState<MeetingState>("ended");
  const [marks, setMarks] = useState<Mark[]>([]);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const cameraRef = useRef(camera);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const draftLineRef = useRef<SVGPolylineElement | null>(null);
  const paintFrameRef = useRef<number | null>(null);
  const gesture = useRef<any>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [history, setHistory] = useState<Mark[][]>([]);
  const [notice, setNotice] = useState("");
  const [textLabel, setTextLabel] = useState("DROP");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [markerKind, setMarkerKind] = useState<MarkerKind>("Drop");
  const [markerSize, setMarkerSize] = useState(30);
  const [textSize, setTextSize] = useState(14);
  const [lineStyle, setLineStyle] = useState("Solid");
  const [arrowHead, setArrowHead] = useState("Filled");
  const [routePattern, setRoutePattern] = useState("Straight");
  const [eraserMode, setEraserMode] = useState("Object");
  const [selectionMode, setSelectionMode] = useState("Single");
  const currentMap = useMemo(() => STRAT_MEET_MAPS.find(m => m.id === mapId) ?? STRAT_MEET_MAPS[0], [mapId]);

  function mapPoint(clientX: number, clientY: number): MapPoint {
    const rect = stageRef.current?.getBoundingClientRect();
    const view = cameraRef.current;
    if (!rect) return { x: 50, y: 50 };
    return { x: Math.max(0, Math.min(100, ((clientX - rect.left - view.x) / view.zoom) / rect.width * 100)), y: Math.max(0, Math.min(100, ((clientY - rect.top - view.y) / view.zoom) / rect.height * 100)) };
  }
  function addMark(event: PointerEvent<HTMLDivElement>) {
    if (screen !== "room" && screen !== "spectator") return;
    if (screen === "spectator" || following) return;
    const { x, y } = mapPoint(event.clientX, event.clientY);
    if (tool === "select") {
      if (selectedId !== null) { setHistory(h => [...h, marks]); setMarks(items => items.map(item => item.id === selectedId ? { ...item, x, y } : item)); setNotice("Selected mark moved to the new map position"); return; }
      const nearest = marks.map(item => ({ item, distance: Math.hypot(item.x - x, item.y - y) })).sort((a, b) => a.distance - b.distance)[0];
      if (nearest && nearest.distance < 16) { setSelectedId(nearest.item.id); setNotice("Mark selected · tap a new map position to move it"); }
      else setNotice("Tap close to a mark to select it, then tap the destination to move it");
      return;
    }
    if (tool === "eraser") {
      const candidates = marks.map(item => ({ item, distance: Math.hypot(item.x - x, item.y - y) }))
        .filter(entry => eraserMode === "Object" || entry.item.tool === "pen")
        .sort((a, b) => a.distance - b.distance);
      const target = candidates[0]?.item;
      if (!target || candidates[0].distance > 18) { setNotice("Tap close to a mark to erase it"); return; }
      setHistory(h => [...h, marks]);
      setMarks(items => items.filter(item => item.id !== target.id));
      setSelectedId(null);
      return;
    }
    setHistory(h => [...h, marks]);
    setSelectedId(null);
    setMarks(m => [...m, {
      id: Date.now(), x, y, tool, color,
      label: tool === "text" ? textLabel : tool === "marker" ? markerKind : undefined,
      size: tool === "text" ? textSize : tool === "marker" ? markerSize : undefined,
      style: tool === "line" ? lineStyle : tool === "arrow" ? arrowHead : tool === "route" ? routePattern : undefined,
    }]);
  }
  function undo() { if (!history.length) return; setMarks(history[history.length - 1]); setHistory(h => h.slice(0, -1)); setSelectedId(null); }
  function updateSelected(transform: (item: Mark) => Mark) {
    if (selectedId === null) return;
    setHistory(h => [...h, marks]);
    setMarks(items => items.map(item => item.id === selectedId ? transform(item) : item));
  }
  function duplicateSelected() {
    if (selectedId === null) return;
    const selected = marks.find(item => item.id === selectedId);
    if (!selected) return;
    const copy = { ...selected, id: Date.now(), x: Math.min(96, selected.x + 5), y: Math.min(96, selected.y + 5) };
    setHistory(h => [...h, marks]); setMarks(items => [...items, copy]); setSelectedId(copy.id);
  }
  function deleteSelected() {
    if (selectedId === null) return;
    setHistory(h => [...h, marks]); setMarks(items => items.filter(item => item.id !== selectedId)); setSelectedId(null);
  }
  function setStateFromSwitcher(value: string) {
    const [kind, state] = value.split(":");
    if (kind === "screen") setScreen(state as Screen);
    if (kind === "feedback") { setScreen("feedback"); setRoomFeedback(state as RoomFeedback); }
    if (kind === "network") { setScreen("network"); setNetworkState(state as NetworkState); }
    if (kind === "meeting") { setScreen("meeting"); setMeetingState(state as MeetingState); }
  }
  function schedulePaint() {
    if (paintFrameRef.current !== null) return;
    paintFrameRef.current = requestAnimationFrame(() => {
      paintFrameRef.current = null;
      const view = cameraRef.current;
      if (worldRef.current) worldRef.current.style.transform = "translate(" + view.x + "px," + view.y + "px) scale(" + view.zoom + ")";
      const active = gesture.current;
      if (draftLineRef.current) {
        const points = active?.kind === "draw" ? active.points : [];
        draftLineRef.current.setAttribute("points", points.map((p: MapPoint) => p.x + "," + p.y).join(" "));
        draftLineRef.current.style.display = points.length > 1 ? "block" : "none";
      }
    });
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (screen !== "room" || following) return;
    event.currentTarget.setPointerCapture(event.pointerId); pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) { const p=[...pointers.current.values()].slice(0,2), r=event.currentTarget.getBoundingClientRect(), dx=p[1].x-p[0].x, dy=p[1].y-p[0].y; gesture.current={kind:"camera",distance:Math.max(1,Math.hypot(dx,dy)),cx:(p[0].x+p[1].x)/2-r.left,cy:(p[0].y+p[1].y)/2-r.top,...cameraRef.current}; schedulePaint(); return; }
    const point=mapPoint(event.clientX,event.clientY);
    if (["pen","route","line","arrow"].includes(tool)) { gesture.current={kind:"draw",id:event.pointerId,points:[point]}; schedulePaint(); } else gesture.current={kind:"tap",id:event.pointerId};
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if(!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const g=gesture.current;
    if(g?.kind==="camera" && pointers.current.size>=2) {
      const p=[...pointers.current.values()].slice(0,2),r=event.currentTarget.getBoundingClientRect(),dx=p[1].x-p[0].x,dy=p[1].y-p[0].y,cx=(p[0].x+p[1].x)/2-r.left,cy=(p[0].y+p[1].y)/2-r.top,z=Math.max(1,Math.min(4,g.zoom*Math.hypot(dx,dy)/g.distance)),wx=(g.cx-g.x)/g.zoom,wy=(g.cy-g.y)/g.zoom;
      cameraRef.current={zoom:z,x:cx-wx*z,y:cy-wy*z};
    } else if(g?.kind==="draw" && pointers.current.size===1 && g.id===event.pointerId) {
      gesture.current={...g,points:[...g.points,mapPoint(event.clientX,event.clientY)]};
    }
    schedulePaint();
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) { const g=gesture.current; pointers.current.delete(event.pointerId);
    if(g?.kind==="draw" && g.id===event.pointerId && pointers.current.size===0) { if(g.points.length>1) { setHistory(h=>[...h,marks]); setMarks(items=>[...items,{id:Date.now(),x:g.points[0].x,y:g.points[0].y,tool,color,points:g.points}]); } else addMark(event); gesture.current=null; schedulePaint(); }
    else if(g?.kind==="tap" && g.id===event.pointerId && pointers.current.size===0) { addMark(event); gesture.current=null; }
    else if(g?.kind==="camera" && pointers.current.size<2) { gesture.current=null; schedulePaint(); }
  }
  function zoomBy(factor:number){setCamera(c=>{const next={...c,zoom:Math.max(1,Math.min(4,c.zoom*factor))};cameraRef.current=next;return next;});}
  function resetCamera(){const next={x:0,y:0,zoom:1};cameraRef.current=next;setCamera(next);}
  const mapStage=(interactive:boolean)=><div ref={stageRef} className={"sm-map-stage"+(following||screen==="spectator"?" is-readonly":"")} onPointerDown={interactive?pointerDown:undefined} onPointerMove={interactive?pointerMove:undefined} onPointerUp={interactive?pointerUp:undefined} onPointerCancel={interactive?pointerUp:undefined} role={interactive?"application":"img"} aria-label={currentMap.name+" tactical map"}>
    <div ref={worldRef} className="sm-map-world" style={{transform:"translate("+camera.x+"px,"+camera.y+"px) scale("+camera.zoom+")"}}><img src={currentMap.src} alt="" draggable={false}/><div className="sm-map-shade"/>
      <svg className="sm-route-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{marks.filter(m=>m.points?.length).map(m=><polyline key={m.id} points={m.points!.map(p=>p.x+","+p.y).join(" ")} stroke={m.color}/>)}<polyline ref={draftLineRef} points="" stroke={color} style={{display:"none"}}/></svg>
      {marks.filter(m=>!m.points?.length).map(m=><span key={m.id} className={"sm-mark sm-mark-"+m.tool+(selectedId===m.id?" is-selected":"")} style={{left:m.x+"%",top:m.y+"%",color:m.color,borderColor:m.color,borderWidth:thickness,background:m.tool==="zone"?m.color+Math.round(fill/100*255).toString(16).padStart(2,"0"):"rgba(5,6,11,.84)",width:m.tool==="zone"?62:m.tool==="text"?undefined:m.size,height:m.tool==="zone"?62:m.tool==="text"?undefined:m.size,fontSize:m.size&&m.tool==="text"?m.size:undefined,transform:"translate(-50%,-50%) rotate("+(m.rotation??0)+"deg)"}}>{m.tool==="text"?m.label:m.tool==="zone"?"":m.tool==="marker"?(m.label?.slice(0,1).toUpperCase()??"⌖"):"•"}</span>)}
    </div><span className="sm-map-label">TACTICAL GRID · LOCAL PREVIEW</span>
    <div className="sm-map-zoom"><button type="button" onPointerDown={e=>e.stopPropagation()} onClick={()=>zoomBy(1.25)} aria-label="Zoom in">+</button><button type="button" onPointerDown={e=>e.stopPropagation()} onClick={()=>zoomBy(.8)} aria-label="Zoom out">−</button><button type="button" onPointerDown={e=>e.stopPropagation()} onClick={resetCamera}>Reset</button></div>
  </div>;

  return <main className="strat-preview">
    <header className="sm-topbar"><a href="/" className="sm-back" aria-label="Back to Squad OS">←</a><div><small>SQUAD OS / DESIGN LAB</small><strong>Strat Meet</strong></div><span className="sm-build-tag">PHASE D1</span></header>
    <section className="sm-shell">
      <div className="sm-title-row"><div><span className="sm-eyebrow">MOBILE INTERACTION PROTOTYPE</span><h1>{screen === "gallery" ? "Choose your map" : screen === "lobby" ? "Bring the squad in." : screen === "spectator" ? "Watching Oscar" : "Strat Meet"}</h1><p>Local-only prototype · no server or cross-device sync</p></div><button className="sm-state-toggle" onClick={() => setShowStates(v => !v)} aria-expanded={showStates}>⋯</button></div>
      {showStates && <div className="sm-state-panel"><div className="sm-panel-head"><strong>Prototype states</strong><small>Hidden QA switcher</small></div><div className="sm-state-grid">{screenList.map(s => <button key={s.id} onClick={() => setScreen(s.id)} className={screen === s.id ? "active" : ""}>{s.label}</button>)}</div><div className="sm-state-subgrid"><button onClick={() => setStateFromSwitcher("feedback:loading")}>Loading</button><button onClick={() => setStateFromSwitcher("feedback:hydrating")}>Hydrating</button><button onClick={() => setStateFromSwitcher("feedback:reconnecting")}>Reconnecting</button><button onClick={() => setStateFromSwitcher("network:offline")}>Offline</button><button onClick={() => setStateFromSwitcher("network:error")}>Network error</button><button onClick={() => setStateFromSwitcher("network:online")}>Latency pill</button><button onClick={() => setStateFromSwitcher("meeting:ended")}>Ended</button><button onClick={() => setStateFromSwitcher("meeting:kicked")}>Kicked</button><button onClick={() => setStateFromSwitcher("meeting:empty")}>Empty room</button></div></div>}

      {screen === "gallery" && <section className="sm-card"><div className="sm-section-head"><div><span className="sm-eyebrow">FULL MAP / DRONE VIEW</span><h2>Pick a battleground</h2></div><span className="sm-count">07 MAPS</span></div><div className="sm-map-grid">{STRAT_MEET_MAPS.map(m => <button key={m.id} onClick={() => { setMapId(m.id); setScreen("lobby"); }} className={"sm-map-choice" + (mapId === m.id ? " chosen" : "")}><img src={m.src} alt=""/><span><strong>{m.name}</strong><small>{m.width} × {m.height}</small></span><b>→</b></button>)}</div></section>}

      {screen === "lobby" && <><section className="sm-card"><div className="sm-section-head"><div><span className="sm-eyebrow">SELECTED MAP</span><h2>{currentMap.name}</h2></div><button className="sm-link" onClick={() => setScreen("gallery")}>Change map</button></div><div className="sm-lobby-map"><img src={currentMap.src} alt={currentMap.name}/></div><div className="sm-action-stack"><button className="sm-primary" onClick={() => { setScreen("room"); setNotice("Room ready · preview only"); }}>Start Meet <b>→</b></button><button className="sm-secondary" onClick={() => { setScreen("room"); setNotice("Joined preview room"); }}>Join active meeting <b>→</b></button></div></section><p className="sm-footnote">Anyone in the squad can start or join. All members share the same editing permissions in the intended product.</p></>}

      {screen === "room" && <><div className="sm-room-bar"><span className="sm-live-dot"/> ROOM READY <span className="sm-latency">● 42 ms</span><button onClick={() => setScreen("people")}>3 members　›</button></div><div className="sm-map-card">{mapStage(true)}</div><p className="sm-gesture-hint">1 finger: draw · 2 fingers: pan + pinch zoom · 2-finger gestures never draw</p><div className="sm-watch-row"><span>Shared board preview</span><button onClick={() => setScreen("people")}>Participants + Follow</button></div><div className="sm-toolbar">{toolList.map(t => <button key={t.id} className={tool === t.id ? "active" : ""} onClick={() => { setTool(t.id); }} aria-pressed={tool === t.id}><b>{t.icon}</b><small>{t.label.split(" ")[0]}</small></button>)}</div><div className="sm-room-controls"><button onClick={undo} disabled={!history.length}>↶ Undo</button><button onClick={() => setScreen("tools")}>Tool options</button><button onClick={() => setScreen("people")}>People</button><button onClick={() => setScreen("meeting")}>End / leave</button></div>{notice && <p className="sm-notice" role="status">{notice}</p>}</>}

      {screen === "tools" && <section className="sm-card"><div className="sm-section-head"><div><span className="sm-eyebrow">CANVAS CONTROLS</span><h2>Tool options</h2></div><button className="sm-link" onClick={() => setScreen("room")}>Done</button></div><div className="sm-tool-list">{toolList.map(t => <button key={t.id} onClick={() => setTool(t.id)} className={tool === t.id ? "active" : ""}><b>{t.icon}</b><span>{t.label}</span><i>{tool === t.id ? "Selected" : "Choose"}</i></button>)}</div><div className="sm-options">
          {tool === "select" && <><label>Selection mode</label><select value={selectionMode} onChange={e => setSelectionMode(e.target.value)}><option>Single</option><option>Multi-select</option></select><p className="sm-option-help">Tap near an object to select it, then tap a destination to move it.</p><div className="sm-selected-actions"><button disabled={selectedId === null} onClick={() => updateSelected(item => ({ ...item, size: Math.max(18, (item.size ?? 30) + 6) }))}>Resize +</button><button disabled={selectedId === null} onClick={() => updateSelected(item => ({ ...item, rotation: (item.rotation ?? 0) + 15 }))}>Rotate +15°</button><button disabled={selectedId === null} onClick={duplicateSelected}>Duplicate</button><button disabled={selectedId === null} onClick={deleteSelected}>Delete</button></div></>}
          {tool === "marker" && <><label>Marker type</label><div className="sm-marker-grid">{markerKinds.map(kind => <button key={kind} className={markerKind === kind ? "active" : ""} onClick={() => setMarkerKind(kind)}>{kind}</button>)}</div><label>Marker size <strong>{markerSize}px</strong></label><input type="range" min="22" max="48" value={markerSize} onChange={e => setMarkerSize(Number(e.target.value))}/></>}
          {tool === "pen" && <><label>Pen width <strong>{thickness}px</strong></label><input type="range" min="1" max="10" value={thickness} onChange={e => setThickness(Number(e.target.value))}/><p className="sm-option-help">Freehand mark preview · tap the map to place a sample point.</p></>}
          {tool === "line" && <><label>Line style</label><select value={lineStyle} onChange={e => setLineStyle(e.target.value)}><option>Solid</option><option>Dashed</option><option>Dotted</option><option>Dash-dot</option></select></>}
          {tool === "arrow" && <><label>Arrow head</label><select value={arrowHead} onChange={e => setArrowHead(e.target.value)}><option>Filled</option><option>Open</option><option>Double</option></select></>}
          {tool === "route" && <><label>Route pattern</label><select value={routePattern} onChange={e => setRoutePattern(e.target.value)}><option>Straight</option><option>Curved</option><option>Right-angle</option><option>Branching</option><option>Return / retreat</option></select><p className="sm-option-help">Tap multiple map points to sketch a route preview.</p></>}
          {tool === "zone" && <><label>Fill opacity <strong>{fill}%</strong></label><input type="range" min="0" max="70" step="5" value={fill} onChange={e => setFill(Number(e.target.value))}/><label>Outline thickness <strong>{thickness}px</strong></label><input type="range" min="1" max="8" value={thickness} onChange={e => setThickness(Number(e.target.value))}/></>}
          {tool === "text" && <><label>Text label</label><input value={textLabel} onChange={e => setTextLabel(e.target.value)} maxLength={18}/><label>Text size <strong>{textSize}px</strong></label><input type="range" min="10" max="22" value={textSize} onChange={e => setTextSize(Number(e.target.value))}/></>}
          {tool === "eraser" && <><label>Eraser mode</label><select value={eraserMode} onChange={e => setEraserMode(e.target.value)}><option>Object</option><option>Stroke</option></select><p className="sm-option-help">Object removes the nearest object. Stroke targets pen marks.</p></>}
          <label>Stroke color</label><div className="sm-colors">{["#70d8ed","#edc779","#79d9b2","#ff8999","#9b86f4","#eef3ff"].map(c => <button key={c} style={{ background: c }} className={color === c ? "selected" : ""} onClick={() => setColor(c)} aria-label={"Color " + c}/>)}</div>
          {tool !== "zone" && tool !== "pen" && tool !== "text" && tool !== "marker" && <><label>Outline thickness <strong>{thickness}px</strong></label><input type="range" min="1" max="8" value={thickness} onChange={e => setThickness(Number(e.target.value))}/></>}
        </div></section>}

      {screen === "people" && <section className="sm-card"><div className="sm-section-head"><div><span className="sm-eyebrow">IN THIS ROOM</span><h2>Participants</h2></div><span className="sm-count">3 ONLINE</span></div><div className="sm-people-list">{[{name:"Oscar",role:"Squad member",color:"#70d8ed"},{name:"Chrono",role:"Squad member",color:"#edc779"},{name:"Rusher",role:"Squad member",color:"#9b86f4"}].map(p => <div className="sm-person" key={p.name}><span style={{background:p.color}}>{p.name[0]}</span><div><strong>{p.name}</strong><small>{p.role}</small></div><button onClick={() => { setFollowing(true); setScreen("spectator"); }}>Follow</button></div>)}</div><p className="sm-footnote">Follow is manual. Spectators mirror the selected player's viewport and cannot edit until they stop watching.</p><button className="sm-secondary full" onClick={() => setScreen("room")}>Back to room</button></section>}

      {screen === "spectator" && <><div className="sm-watching"><span className="sm-eye">◉</span><div><strong>Watching Oscar</strong><small>Mirroring viewport · read-only</small></div><button onClick={() => { setFollowing(false); setScreen("room"); }}>Stop</button></div><div className="sm-room-bar"><span className="sm-live-dot"/> SPECTATOR MODE <span className="sm-latency">● 48 ms</span></div><div className="sm-map-card">{mapStage(false)}</div><div className="sm-readonly-note">You're watching Oscar's map. Stop watching to edit your own view.</div></>}

      {screen === "feedback" && <section className="sm-card sm-state-card"><span className="sm-eyebrow">ROOM CONNECTION</span><h2>{roomFeedback === "loading" ? "Joining room" : roomFeedback === "hydrating" ? "Preparing shared board" : "Reconnecting"}</h2><p>{roomFeedback === "loading" ? "Subscribing to the room…" : roomFeedback === "hydrating" ? "Loading saved objects and syncing recent edits…" : "Connection interrupted. Restoring your room state…"}</p><div className="sm-progress"><i style={{ width: roomFeedback === "loading" ? "28%" : roomFeedback === "hydrating" ? "68%" : "42%" }}/></div><div className="sm-steps"><span className="done">● Subscribing</span><span className={roomFeedback !== "loading" ? "done" : ""}>● Hydrating</span><span>● Ready</span></div><button className="sm-secondary full" onClick={() => setScreen("room")}>Preview ready state</button></section>}

      {screen === "network" && <section className="sm-card"><div className="sm-section-head"><div><span className="sm-eyebrow">CONNECTION QUALITY</span><h2>Network status</h2></div><span className={"sm-network-pill " + networkState}>{networkState === "online" ? "● 42 ms" : networkState === "offline" ? "● Offline" : "● Connection error"}</span></div><div className={"sm-network-hero " + networkState}><strong>{networkState === "online" ? "Connected" : networkState === "offline" ? "You're offline" : "Connection interrupted"}</strong><p>{networkState === "online" ? "Latency is within the preview target." : networkState === "offline" ? "Your local board remains available. Changes are not broadcast." : "The room connection could not be confirmed. Editing is paused."}</p></div><div className="sm-state-subgrid"><button onClick={() => setNetworkState("online")}>Online / latency</button><button onClick={() => setNetworkState("offline")}>Simulate offline</button><button onClick={() => setNetworkState("error")}>Simulate error</button></div></section>}

      {screen === "meeting" && <section className="sm-card sm-state-card"><span className="sm-eyebrow">MEETING STATUS</span><h2>{meetingState === "ended" ? "Meeting ended" : meetingState === "kicked" ? "You left this meeting" : "No active meeting"}</h2><p>{meetingState === "ended" ? "The room has closed. Your personal map is still available." : meetingState === "kicked" ? "Your access to this room has ended. You can return to the map." : "There isn't a meeting running for this squad right now."}</p><div className="sm-state-subgrid"><button onClick={() => setMeetingState("ended")}>Ended</button><button onClick={() => setMeetingState("kicked")}>Kicked</button><button onClick={() => setMeetingState("empty")}>Empty</button></div><button className="sm-primary full" onClick={() => setScreen("gallery")}>Back to maps <b>→</b></button></section>}

      <div className="sm-bottom-nav"><button onClick={() => setScreen("gallery")}>Maps</button><button onClick={() => setScreen("lobby")}>Start / Join</button><button onClick={() => setScreen("room")}>Room</button><button onClick={() => setScreen("people")}>People</button></div>
      <p className="sm-disclaimer">Design prototype only. Every screen and state is simulated locally. No Supabase, Realtime, persistence, authentication, or cross-device collaboration is connected.</p>
    </section>
  </main>;
}
