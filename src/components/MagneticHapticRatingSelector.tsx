import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import "./MagneticHapticRatingSelector.css";

type Props = {
  value: string;
  label: string;
  disabled?: boolean;
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  onChange: (value: string) => void;
};

const MIN = 0;
const MAX = 10;
let sharedAudioContext: AudioContext | null = null;

function vibrate(enabled: boolean, locked = false) {
  if (!enabled || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    // Short, low-intensity pulses avoid the sharp, repetitive feel of the previous pattern.
    navigator.vibrate(locked ? 5 : 2);
  } catch {
    // Haptics are an enhancement; selection remains fully functional without them.
  }
}

function playTick(context: AudioContext | null, enabled: boolean, locked = false) {
  if (!enabled || !context || context.state !== "running") return;
  try {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(locked ? 650 : 500, now);
    oscillator.frequency.exponentialRampToValueAtTime(locked ? 820 : 590, now + 0.03);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(locked ? 0.028 : 0.014, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (locked ? 0.085 : 0.05));
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + (locked ? 0.09 : 0.055));
  } catch {
    // Browser audio restrictions must never block rating selection.
  }
}

export default function MagneticHapticRatingSelector({
  value,
  label,
  disabled = false,
  hapticsEnabled,
  soundEnabled,
  onChange,
}: Props) {
  const railRef = useRef<HTMLDivElement>(null);
  const mouseDragRef = useRef<{ pointerId: number; startX: number; startScrollLeft: number; moved: boolean; captured: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);
  const suppressTimerRef = useRef<number | null>(null);
  const suppressScrollRef = useRef(false);
  const lastTickIndexRef = useRef<number | null>(null);
  const lastLockIndexRef = useRef<number | null>(null);
  const lastCommittedIndexRef = useRef<number | null>(value === "" ? null : Number(value));
  const selected = value === "" ? null : Number(value);
  const [preview, setPreview] = useState<number | null>(selected ?? 5);
  const shown = preview ?? selected;

  const unlockAudio = useCallback(() => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioContextConstructor = window.AudioContext
        ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextConstructor) return;
      if (!sharedAudioContext || sharedAudioContext.state === "closed") {
        sharedAudioContext = new AudioContextConstructor();
      }
      if (sharedAudioContext.state === "suspended") void sharedAudioContext.resume();
    } catch {
      // Sound is optional and may be blocked by the browser.
    }
  }, [soundEnabled]);

  const indexFromCenter = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return null;
    const center = rail.getBoundingClientRect().left + rail.clientWidth / 2;
    const cells = [...rail.querySelectorAll<HTMLElement>("[data-rating-index]")];
    let nearest: number | null = null;
    let distance = Number.POSITIVE_INFINITY;
    cells.forEach((cell) => {
      const index = Number(cell.dataset.ratingIndex);
      const rect = cell.getBoundingClientRect();
      const nextDistance = Math.abs(rect.left + rect.width / 2 - center);
      if (nextDistance < distance) {
        distance = nextDistance;
        nearest = index;
      }
    });
    return nearest;
  }, []);

  const centerIndex = useCallback((index: number, behavior: ScrollBehavior = "smooth") => {
    const rail = railRef.current;
    const cell = rail?.querySelector<HTMLElement>(`[data-rating-index="${index}"]`);
    if (!rail || !cell) return;
    suppressScrollRef.current = true;
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => { suppressScrollRef.current = false; }, behavior === "smooth" ? 420 : 60);
    const targetLeft = cell.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft + cell.offsetWidth / 2 - rail.clientWidth / 2;
    const maxLeft = Math.max(0, rail.scrollWidth - rail.clientWidth);
    rail.scrollTo({ left: Math.min(maxLeft, Math.max(0, targetLeft)), behavior });
  }, []);

  const tick = useCallback((index: number) => {
    if (lastTickIndexRef.current === index) return;
    lastTickIndexRef.current = index;
    vibrate(hapticsEnabled);
    playTick(sharedAudioContext, soundEnabled);
  }, [hapticsEnabled, soundEnabled]);

  const lock = useCallback((index: number) => {
    if (lastLockIndexRef.current === index) return;
    lastLockIndexRef.current = index;
    vibrate(hapticsEnabled, true);
    playTick(sharedAudioContext, soundEnabled, true);
  }, [hapticsEnabled, soundEnabled]);

  const commit = useCallback(() => {
    if (disabled || suppressScrollRef.current) return;
    const nearest = indexFromCenter();
    if (nearest === null) return;
    const safeValue = Math.min(MAX, Math.max(MIN, nearest));
    setPreview(safeValue);
    // Re-center after momentum settles so 0 and 10 remain firm magnetic stops.
    centerIndex(safeValue);
    if (lastCommittedIndexRef.current === safeValue) return;
    lastCommittedIndexRef.current = safeValue;
    onChange(String(safeValue));
    lock(safeValue);
  }, [centerIndex, disabled, indexFromCenter, lock, onChange]);

  const choose = useCallback((index: number) => {
    if (disabled) return;
    const safeValue = Math.min(MAX, Math.max(MIN, index));
    setPreview(safeValue);
    centerIndex(safeValue);
    if (lastCommittedIndexRef.current !== safeValue) {
      lastCommittedIndexRef.current = safeValue;
      onChange(String(safeValue));
      lock(safeValue);
    }
  }, [centerIndex, disabled, lock, onChange]);

  useEffect(() => {
    lastCommittedIndexRef.current = selected;
    lastTickIndexRef.current = selected;
    lastLockIndexRef.current = selected;
    setPreview(selected ?? 5);
    if (selected === null) {
      lastTickIndexRef.current = 5;
      lastLockIndexRef.current = 5;
    }
    centerIndex(selected ?? 5, "auto");
  }, [centerIndex, selected]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const updateEdgeSpace = () => {
      // Real scrollable end-cap space lets both edge values reach the exact center.
      const cellWidth = rail.querySelector<HTMLElement>("[data-rating-index]")?.getBoundingClientRect().width ?? 48;
      rail.style.setProperty("--mhre-edge-space", `${Math.max(0, (rail.clientWidth - cellWidth) / 2)}px`);
    };
    updateEdgeSpace();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateEdgeSpace) : null;
    observer?.observe(rail);
    window.addEventListener("resize", updateEdgeSpace);
    return () => { observer?.disconnect(); window.removeEventListener("resize", updateEdgeSpace); };
  }, []);

  useEffect(() => () => {
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    suppressScrollRef.current = false;
    unlockAudio();
    // Keep native touch scrolling intact; custom pointer dragging is mouse-only.
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const rail = railRef.current;
    if (!rail) return;
    mouseDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: rail.scrollLeft,
      moved: false,
      captured: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = mouseDragRef.current;
    const rail = railRef.current;
    if (!drag || !rail || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 3) {
      drag.moved = true;
      suppressClickRef.current = true;
      rail.classList.add("is-mouse-dragging");
      if (!drag.captured) {
        try { rail.setPointerCapture(event.pointerId); drag.captured = true; } catch { /* Pointer capture is progressive enhancement. */ }
      }
      event.preventDefault();
    }
    if (drag.moved) rail.scrollLeft = drag.startScrollLeft - delta;
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = mouseDragRef.current;
    const rail = railRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    mouseDragRef.current = null;
    rail?.classList.remove("is-mouse-dragging");
    try {
      if (drag.captured && rail?.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    } catch { /* Pointer capture may already have been released by the browser. */ }
    if (drag.moved) {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(commit, 180);
      // A click generated immediately after pointerup is swallowed; reset if no click follows.
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = mouseDragRef.current;
    const rail = railRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    mouseDragRef.current = null;
    rail?.classList.remove("is-mouse-dragging");
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    const restore = selected ?? 5;
    setPreview(restore);
    centerIndex(restore);
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (disabled) return;
    const rail = railRef.current;
    if (!rail) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rail.clientWidth : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (!delta) return;
    // Convert a standard vertical mouse wheel into horizontal rating-rail movement;
    // preserve native horizontal trackpad gestures when they provide the larger delta.
    event.preventDefault();
    unlockAudio();
    rail.scrollLeft += delta;
  };

  const handleScroll = () => {
    if (suppressScrollRef.current) return;
    const nearest = indexFromCenter();
    if (nearest === null) return;
    setPreview(nearest);
    tick(nearest);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(commit, 140);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let next = selected ?? 5;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next -= 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") next += 1;
    else if (event.key === "Home") next = MIN;
    else if (event.key === "End") next = MAX;
    else return;
    event.preventDefault();
    unlockAudio();
    choose(Math.min(MAX, Math.max(MIN, next)));
  };

  return (
    <div className={`mhre-selector ${disabled ? "is-disabled" : ""}`}>
      <div className="mhre-value-readout" aria-hidden="true">
        <strong>{selected === null ? "—" : String(selected).padStart(2, "0")}</strong>
        <span>/ 10</span>
      </div>
      <div
        ref={railRef}
        className="mhre-rail"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} rating`}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-orientation="horizontal"
        aria-valuenow={selected ?? undefined}
        aria-valuetext={selected === null ? "Not rated" : `${selected} out of 10`}
        aria-disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onWheel={handleWheel}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          if (suppressClickRef.current) { suppressClickRef.current = false; return; }
          const target = (event.target as HTMLElement).closest<HTMLElement>("[data-rating-index]");
          if (target) choose(Number(target.dataset.ratingIndex));
        }}
      >
        <div className="mhre-rail-items" aria-hidden="true">
          <span className="mhre-edge-spacer" />
          {Array.from({ length: MAX - MIN + 1 }, (_, index) => {
            const distance = shown === null ? 4 : Math.abs(index - shown);
            return (
              <span
                className={`mhre-number ${preview === index ? "is-preview" : ""}`}
                data-rating-index={index}
                key={index}
                style={{ "--mhre-distance": Math.min(distance, 4), "--mhre-opacity": Math.max(0.36, 1 - distance * 0.14), "--mhre-scale": 1 } as CSSProperties}
              >
                {index}
              </span>
            );
          })}
          <span className="mhre-edge-spacer" />
        </div>
      </div>
      <div className="mhre-scale-labels" aria-hidden="true">
        <span>0 · MIN</span>
        <span>10 · MAX</span>
      </div>
      <span className="mhre-sr-only" aria-live="polite">
        {selected === null ? `${label}: not rated` : `${label}: ${selected} out of 10`}
      </span>
    </div>
  );
}
