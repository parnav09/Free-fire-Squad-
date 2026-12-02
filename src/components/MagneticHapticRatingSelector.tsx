import { useCallback, useEffect, useRef, useState } from "react";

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

function playTick(enabled: boolean, locked = false) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioContextConstructor = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    const context = new AudioContextConstructor();
    if (context.state === "suspended") void context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(locked ? 660 : 520, now);
    oscillator.frequency.exponentialRampToValueAtTime(locked ? 880 : 620, now + 0.035);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(locked ? 0.035 : 0.018, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (locked ? 0.095 : 0.055));
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + (locked ? 0.1 : 0.06));
    window.setTimeout(() => void context.close(), 180);
  } catch {
    // Audio is an enhancement only; selection must never depend on it.
  }
}

function vibrate(enabled: boolean, locked = false) {
  if (!enabled || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(locked ? [10, 24, 14] : 7);
  } catch {
    // Haptics are not available in every browser or installed PWA.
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
  const scrollTimerRef = useRef<number | null>(null);
  const lastFeedbackIndexRef = useRef<number | null>(null);
  const [preview, setPreview] = useState<number | null>(value === "" ? null : Number(value));
  const selected = value === "" ? null : Number(value);
  const shown = preview ?? selected;

  const indexFromCenter = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return null;
    const center = rail.getBoundingClientRect().left + rail.clientWidth / 2;
    const cells = [...rail.querySelectorAll<HTMLElement>("[data-rating-index]")];
    if (!cells.length) return null;
    let nearest = 0;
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
    rail.scrollTo({
      left: cell.offsetLeft + cell.offsetWidth / 2 - rail.clientWidth / 2,
      behavior,
    });
  }, []);

  const feedbackFor = useCallback((index: number, locked = false) => {
    if (lastFeedbackIndexRef.current === index && !locked) return;
    lastFeedbackIndexRef.current = index;
    vibrate(hapticsEnabled, locked);
    playTick(soundEnabled, locked);
  }, [hapticsEnabled, soundEnabled]);

  const commit = useCallback(() => {
    if (disabled) return;
    const nearest = indexFromCenter();
    if (nearest === null) return;
    const safeValue = Math.min(MAX, Math.max(MIN, nearest));
    setPreview(safeValue);
    if (String(safeValue) !== value) onChange(String(safeValue));
    feedbackFor(safeValue, true);
  }, [disabled, feedbackFor, indexFromCenter, onChange, value]);

  const choose = useCallback((index: number) => {
    if (disabled) return;
    const safeValue = Math.min(MAX, Math.max(MIN, index));
    setPreview(safeValue);
    centerIndex(safeValue);
    if (String(safeValue) !== value) onChange(String(safeValue));
    feedbackFor(safeValue, true);
  }, [centerIndex, disabled, feedbackFor, onChange, value]);

  useEffect(() => {
    if (selected === null) {
      setPreview(null);
      return;
    }
    setPreview(selected);
    centerIndex(selected, "auto");
  }, [centerIndex, selected]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const handleScrollEnd = () => commit();
    rail.addEventListener("scrollend", handleScrollEnd);
    return () => {
      rail.removeEventListener("scrollend", handleScrollEnd);
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, [commit]);

  const handleScroll = () => {
    const nearest = indexFromCenter();
    if (nearest === null) return;
    setPreview(nearest);
    if (lastFeedbackIndexRef.current !== nearest) feedbackFor(nearest);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(commit, 130);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let next = selected ?? 5;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next -= 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") next += 1;
    else if (event.key === "Home") next = MIN;
    else if (event.key === "End") next = MAX;
    else return;
    event.preventDefault();
    choose(Math.min(MAX, Math.max(MIN, next)));
  };

  return (
    <div className={`mhre-selector ${disabled ? "is-disabled" : ""}`}>
      <div className="mhre-value-readout" aria-hidden="true">
        <strong>{shown === null ? "—" : String(shown).padStart(2, "0")}</strong>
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
        aria-valuenow={selected ?? undefined}
        aria-valuetext={selected === null ? "Not rated" : `${selected} out of 10`}
        aria-disabled={disabled}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          const target = (event.target as HTMLElement).closest<HTMLElement>("[data-rating-index]");
          if (target) choose(Number(target.dataset.ratingIndex));
        }}
      >
        <div className="mhre-rail-track" aria-hidden="true">
          <span className="mhre-rail-progress" style={{ width: `${(shown ?? 0) / MAX * 100}%` }} />
        </div>
        <div className="mhre-rail-items">
          {Array.from({ length: MAX - MIN + 1 }, (_, offset) => {
            const index = MIN + offset;
            const distance = shown === null ? 99 : Math.abs(index - shown);
            return (
              <span
                className={`mhre-number ${selected === index ? "is-selected" : ""} ${preview === index ? "is-preview" : ""}`}
                data-rating-index={index}
                key={index}
                aria-hidden="true"
                style={{ "--mhre-distance": Math.min(distance, 4) } as React.CSSProperties}
              >
                {index}
              </span>
            );
          })}
        </div>
      </div>
      <div className="mhre-scale-labels" aria-hidden="true">
        <span>MINIMUM · 0</span>
        <span>MAXIMUM · 10</span>
      </div>
      <span className="mhre-sr-only" aria-live="polite">
        {selected === null ? `${label}: not rated` : `${label}: ${selected} out of 10`}
      </span>
    </div>
  );
}
