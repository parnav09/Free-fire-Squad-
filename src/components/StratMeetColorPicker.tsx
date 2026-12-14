import { useEffect, useRef, useState, type PointerEvent } from "react";

type Props = { label: string; value: string; onChange: (value: string) => void };

function hexToHsv(hex: string) {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "72d8ee";
  const r = parseInt(clean.slice(0,2),16)/255, g = parseInt(clean.slice(2,4),16)/255, b = parseInt(clean.slice(4,6),16)/255;
  const max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min;
  let h=0;
  if(d) h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;
  h=(h*60+360)%360;
  return {h,s:max===0?0:d/max,v:max};
}
function hsvToHex(h:number,s:number,v:number) {
  const c=v*s, x=c*(1-Math.abs((h/60)%2-1)), m=v-c;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return "#"+[r,g,b].map(n=>Math.round((n+m)*255).toString(16).padStart(2,"0")).join("");
}

const PRESET_COLORS=["#ffffff","#d9e2f2","#9aa9bf","#53647d","#111827","#000000","#ff3b30","#ff6b6b","#ff9f0a","#ffd60a","#a8e063","#34c759","#00c7be","#32ade6","#0a84ff","#5e5ce6","#af52de","#ff2d95","#7a3e9d","#b86bff","#8e8e93","#6d4c41","#c68b59","#f2c9a5","#f7b7a3","#f5e6cc","#d0f0c0","#b9e5f5","#c6d5ff","#e5c6ff"];

export default function StratMeetColorPicker({label,value,onChange}:Props) {
  const initial=hexToHsv(value);
  const [open,setOpen]=useState(false);
  const [hue,setHue]=useState(initial.h);
  const [sat,setSat]=useState(initial.s);
  const [brightness,setBrightness]=useState(initial.v);
  const [hex,setHex]=useState(value);
  const [popoverPosition,setPopoverPosition]=useState({top:120,left:16});
  const squareRef=useRef<HTMLDivElement>(null);
  const pickerRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{const next=hexToHsv(value);setHue(next.h);setSat(next.s);setBrightness(next.v);setHex(value);},[value]);
  useEffect(()=>{if(!open)return;const onPointerDown=(event:globalThis.PointerEvent)=>{if(!pickerRef.current?.contains(event.target as Node))setOpen(false);};const onKeyDown=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(false);};document.addEventListener("pointerdown",onPointerDown);document.addEventListener("keydown",onKeyDown);return()=>{document.removeEventListener("pointerdown",onPointerDown);document.removeEventListener("keydown",onKeyDown);};},[open]);
  const apply=(nextSat:number,nextBrightness:number,nextHue=hue)=>{const next=hsvToHex(nextHue,nextSat,nextBrightness);setSat(nextSat);setBrightness(nextBrightness);setHex(next);onChange(next);};
  const move=(event:PointerEvent<HTMLDivElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    apply(Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),1-Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height)));
  };
  const changeHue=(next:number)=>{setHue(next);const color=hsvToHex(next,sat,brightness);setHex(color);onChange(color);};
  return <div className="strat-color-picker" ref={pickerRef}>
    <button type="button" className="strat-color-swatch-button" aria-label={label+" color: "+value} aria-expanded={open} onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();const width=Math.min(260,window.innerWidth-24);const top=rect.bottom+8+270>window.innerHeight?Math.max(12,rect.top-278):rect.bottom+8;setPopoverPosition({top,left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12))});setOpen(current=>!current);}}><span style={{backgroundColor:value}}/></button>
    {open&&<div className="strat-color-popover" role="group" aria-label={label+" color picker"} style={{top:popoverPosition.top,left:popoverPosition.left}}>
      <div ref={squareRef} className="strat-color-saturation" role="slider" aria-label="Color saturation and brightness" aria-valuetext={hex} tabIndex={0}
        style={{background:"linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl("+hue+" 100% 50%))"}}
        onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);move(event);}} onPointerMove={event=>{if(event.buttons===1)move(event);}}
        onKeyDown={event=>{const step=event.shiftKey ? 0.1 : 0.02;if(event.key==="ArrowLeft"){event.preventDefault();apply(Math.max(0,sat-step),brightness);}else if(event.key==="ArrowRight"){event.preventDefault();apply(Math.min(1,sat+step),brightness);}else if(event.key==="ArrowUp"){event.preventDefault();apply(sat,Math.min(1,brightness+step));}else if(event.key==="ArrowDown"){event.preventDefault();apply(sat,Math.max(0,brightness-step));}}}>
        <i style={{left:(sat*100)+"%",top:((1-brightness)*100)+"%",backgroundColor:hex}}/>
      </div>
      <div className="strat-color-palette" role="group" aria-label="Preset colors">{PRESET_COLORS.map(color=><button type="button" key={color} aria-label={"Choose "+color} aria-pressed={hex.toLowerCase()===color} style={{backgroundColor:color}} onClick={()=>{const hsv=hexToHsv(color);setHue(hsv.h);setSat(hsv.s);setBrightness(hsv.v);setHex(color);onChange(color);}}/>)}</div>
      <label className="strat-color-hue-label">Hue <input aria-label="Hue" type="range" min="0" max="359" value={Math.round(hue)} onChange={event=>changeHue(Number(event.target.value))}/></label>
      <div className="strat-color-code-row"><span className="strat-color-preview" style={{backgroundColor:hex}}/><label>HEX <input aria-label={label+" HEX color code"} value={hex.toUpperCase()} maxLength={7} spellCheck={false} onChange={event=>{const next=event.target.value.startsWith("#")?event.target.value:"#"+event.target.value;setHex(next);if(/^#[0-9a-f]{6}$/i.test(next)){const hsv=hexToHsv(next);setHue(hsv.h);setSat(hsv.s);setBrightness(hsv.v);onChange(next);}}}/></label></div>
      <button type="button" className="strat-color-done" onClick={()=>setOpen(false)}>Done</button>
    </div>}
  </div>;
}
