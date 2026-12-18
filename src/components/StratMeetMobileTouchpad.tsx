import { useEffect, useRef, useState } from "react";
import "./StratMeetMobileTouchpad.css";

type Props = {
  open: boolean;
  onMove: (point: { x: number; y: number }) => void;
  onPlace: () => void;
  onClose: () => void;
  cursorColor: string;
};

export default function StratMeetMobileTouchpad({ open, onMove, onPlace, onClose, cursorColor }: Props) {
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [pressed, setPressed] = useState(false);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    if (open) {
      setMounted(true);
      frame = window.requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
      timer = window.setTimeout(() => setMounted(false), 210);
      pointer.current = null;
      setPressed(false);
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (timer) window.clearTimeout(timer);
    };
  }, [open]);

  if (!mounted) return null;

  return <div className={"strat-touchpad-shell" + (visible ? " is-open" : " is-closing")} aria-label="Map cursor controller" aria-hidden={!visible}>
    <div className="strat-touchpad-topline"><span><i/> MAP CURSOR</span><button type="button" onClick={onClose} aria-label="Hide touchpad">Hide</button></div>
    <div className="strat-touchpad-body">
      <div className="strat-touchpad-surface" role="application" aria-label="Touchpad: drag to move map cursor" onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        setPressed(true);
      }} onPointerMove={event => {
        const start = pointer.current;
        if (!start || start.id !== event.pointerId) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const dx = (event.clientX - start.x) / Math.max(1, bounds.width);
        const dy = (event.clientY - start.y) / Math.max(1, bounds.height);
        start.x = event.clientX; start.y = event.clientY;
        onMove({ x: dx * 0.52, y: dy * 0.52 });
      }} onPointerUp={event => {
        if (pointer.current?.id !== event.pointerId) return;
        pointer.current = null; setPressed(false);
      }} onPointerCancel={() => { pointer.current = null; setPressed(false); }}>
        <span className="strat-touchpad-grid" aria-hidden="true"/>
        <span className={"strat-touchpad-cursor" + (pressed ? " is-moving" : "")} style={{"--touchpad-cursor-color":cursorColor} as import("react").CSSProperties} aria-hidden="true"/>
        <small>DRAG TO MOVE</small>
      </div>
      <button type="button" className="strat-touchpad-place" onClick={onPlace}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg><span>Place / Select</span></button>
    </div>
    <div className="strat-touchpad-hint">Move the cursor, then tap Place / Select.</div>
  </div>;
}
