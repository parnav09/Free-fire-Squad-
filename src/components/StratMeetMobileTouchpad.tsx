import { useEffect, useRef, useState } from "react";
import "./StratMeetMobileTouchpad.css";

type Point = { x: number; y: number };
type Props = {
  open: boolean;
  onMove: (delta: Point) => Point;
  onPenActivate: () => void;
  onDrawStart: (point: Point) => void;
  onDrawMove: (point: Point) => void;
  onDrawEnd: (point: Point) => void;
  penActive: boolean;
  allowPen: boolean;
  cursorColor: string;
};

const PEN_HOLD_MS = 4000;
const MOVEMENT_CANCEL_PX = 7;

export default function StratMeetMobileTouchpad({
  open, onMove, onPenActivate, onDrawStart, onDrawMove, onDrawEnd,
  penActive, allowPen, cursorColor,
}: Props) {
  const pointer = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const penArmed = useRef(false);
  const drawing = useRef(false);
  const lastPoint = useRef<Point | null>(null);
  const [pressed, setPressed] = useState(false);
  const [holdProgress, setHoldProgress] = useState(false);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  const finishStroke = () => {
    if (drawing.current && lastPoint.current) onDrawEnd(lastPoint.current);
    drawing.current = false;
    lastPoint.current = null;
  };
  const clearHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHoldProgress(false);
  };

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    if (open) {
      setMounted(true);
      frame = window.requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
      timer = window.setTimeout(() => setMounted(false), 210);
      clearHold();
      finishStroke();
      pointer.current = null;
      setPressed(false);
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (timer) window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (penActive && pointer.current) penArmed.current = true;
  }, [penActive]);

  if (!mounted) return null;

  return <div className={"strat-touchpad-shell" + (visible ? " is-open" : " is-closing")} aria-label="Map cursor controller" aria-hidden={!visible}>
    <div className="strat-touchpad-topline"><span><i/> MAP CURSOR</span><button type="button" onClick={() => { clearHold(); finishStroke(); onDrawEnd(lastPoint.current ?? {x:0.5,y:0.5}); onCloseFallback(); }} aria-label="Hide touchpad">Hide</button></div>
    <div className="strat-touchpad-body">
      <div className="strat-touchpad-surface" role="application" aria-label="Drag to move the shared map cursor. Hold for four seconds to activate Pen, then drag to draw."
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
          penArmed.current = penActive && allowPen;
          lastPoint.current = null;
          setPressed(true);
          if (allowPen && !penArmed.current) {
            setHoldProgress(true);
            holdTimer.current = window.setTimeout(() => {
              if (!pointer.current || !allowPen) return;
              penArmed.current = true;
              holdTimer.current = null;
              setHoldProgress(false);
              onPenActivate();
            }, PEN_HOLD_MS);
          }
        }}
        onPointerMove={event => {
          const start = pointer.current;
          if (!start || start.id !== event.pointerId) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const movedX = event.clientX - start.startX;
          const movedY = event.clientY - start.startY;
          if (!penArmed.current && Math.hypot(movedX, movedY) > MOVEMENT_CANCEL_PX) clearHold();
          const dx = (event.clientX - start.x) / Math.max(1, bounds.width);
          const dy = (event.clientY - start.y) / Math.max(1, bounds.height);
          start.x = event.clientX;
          start.y = event.clientY;
          const next = onMove({ x: dx * 0.52, y: dy * 0.52 });
          if (penArmed.current && allowPen) {
            if (!drawing.current) {
              drawing.current = true;
              onDrawStart(next);
            } else onDrawMove(next);
            lastPoint.current = next;
          }
        }}
        onPointerUp={event => {
          if (pointer.current?.id !== event.pointerId) return;
          clearHold();
          finishStroke();
          pointer.current = null;
          penArmed.current = false;
          setPressed(false);
        }}
        onPointerCancel={() => {
          clearHold();
          finishStroke();
          pointer.current = null;
          penArmed.current = false;
          setPressed(false);
        }}>
        <span className="strat-touchpad-grid" aria-hidden="true"/>
        <span className={"strat-touchpad-cursor" + (pressed ? " is-moving" : "")} style={{"--touchpad-cursor-color":cursorColor} as import("react").CSSProperties} aria-hidden="true"/>
        <small>{holdProgress ? "HOLD TO ACTIVATE PEN · 4S" : penActive || penArmed.current ? "PEN READY · HOLD + DRAG TO DRAW" : "DRAG TO MOVE CURSOR"}</small>
      </div>
    </div>
    <div className="strat-touchpad-hint">{penActive ? "Pen selected · press and drag to draw. Release to finish." : allowPen ? "Cursor only · hold still for 4 seconds to activate Pen, then drag while holding." : "Cursor only · movement is shared live with the meeting."}</div>
  </div>;

  function onCloseFallback() {
    pointer.current = null;
    setPressed(false);
  }
}
