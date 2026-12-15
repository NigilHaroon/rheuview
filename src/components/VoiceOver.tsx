import { useEffect, useRef, useState } from "react";
import { fmtTime } from "../api";

// Plays one segment [start, end) of the lesson's narration track for the current slide.
// The on/off preference is remembered on the device.

const PREF = "rv.voice";
export const voicePref = () => localStorage.getItem(PREF) !== "off";

type Props = {
  src: string | null;
  start: number | null | undefined;
  end: number | null | undefined;
  /** Changes whenever the slide (or reveal step) changes, to restart playback. */
  cueKey: string;
  compact?: boolean;
  /** Start switched off and don't touch the saved preference (used by the embedded demo in present mode). */
  demo?: boolean;
  /** Reports the switch, play state and playback position, so slide animations can follow the audio. */
  onState?: (s: VoiceState) => void;
};

export type VoiceState = { enabled: boolean; playing: boolean; pos: number; has: boolean };

export default function VoiceOver({ src, start, end, cueKey, compact, demo, onState }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [enabled, setEnabled] = useState(() => (demo ? false : voicePref()));
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const has = !!src && start != null;
  const report = useRef(onState);
  report.current = onState;
  useEffect(() => report.current?.({ enabled, playing, pos, has }), [enabled, playing, pos, has]);

  useEffect(() => {
    if (!src) return;
    const a = new Audio(src);
    a.preload = "metadata";
    audio.current = a;
    const onTime = () => setPos(a.currentTime);
    // timeupdate fires only ~4 times a second; follow the clock every frame while playing so animations land on cue.
    let raf = 0;
    const tick = () => { setPos(a.currentTime); raf = requestAnimationFrame(tick); };
    const onPlaying = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
    const onStop = () => cancelAnimationFrame(raf);
    a.addEventListener("playing", onPlaying);
    a.addEventListener("pause", onStop);
    a.addEventListener("ended", onStop);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    return () => {
      cancelAnimationFrame(raf);
      a.removeEventListener("playing", onPlaying);
      a.removeEventListener("pause", onStop);
      a.removeEventListener("ended", onStop);
      a.pause();
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      audio.current = null;
    };
  }, [src]);

  // Stop at the end of the segment.
  useEffect(() => {
    const a = audio.current;
    if (a && end != null && playing && pos >= end) a.pause();
  }, [pos, end, playing]);

  const play = () => {
    const a = audio.current;
    if (!a || start == null) return;
    if (a.currentTime < start || (end != null && a.currentTime >= end - 0.2)) a.currentTime = start;
    a.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  };

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.pause();
    if (start != null) a.currentTime = start;
    setPos(start ?? 0);
    if (enabled && has) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cueKey, has]);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    if (!demo) localStorage.setItem(PREF, next ? "on" : "off");
    if (!next) audio.current?.pause();
    else if (has) play();
  };

  const seekTo = (t: number) => {
    const a = audio.current;
    if (!a || start == null) return;
    const lo = start, hi = end ?? (Number.isFinite(a.duration) ? a.duration : start + 3600);
    a.currentTime = Math.min(hi - 0.05, Math.max(lo, t));
    setPos(a.currentTime);
  };
  const seekBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (start == null || end == null) return;
    const r = e.currentTarget.getBoundingClientRect();
    seekTo(start + ((e.clientX - r.left) / r.width) * (end - start));
  };

  if (!src) return null;
  const dur = start != null && end != null ? end - start : null;
  const elapsed = start != null ? Math.max(0, pos - start) : 0;

  return (
    <div className={`vo ${compact ? "vo-compact" : ""}`}>
      <button type="button" className={`vo-switch ${enabled ? "on" : ""}`} onClick={toggle} aria-pressed={enabled} title="Instructor voice-over">
        <span className="vo-knob" />
        <span className="vo-label">🎙 Voice-over {enabled ? "on" : "off"}</span>
      </button>
      {enabled && has && (
        <div className="vo-player">
          <button type="button" className="vo-play" onClick={() => (playing ? audio.current?.pause() : play())}>
            {playing ? "❚❚" : "▶"}
          </button>
          <button type="button" className="vo-skip" title="Back 5 seconds" onClick={() => seekTo(pos - 5)}>↺5</button>
          {dur != null && (
            <div
              className="vo-bar"
              role="slider"
              aria-label="Seek narration"
              aria-valuemin={0}
              aria-valuemax={Math.round(dur)}
              aria-valuenow={Math.round(elapsed)}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekBar(e); }}
              onPointerMove={(e) => e.buttons && seekBar(e)}
            >
              <div style={{ width: `${Math.min(100, (elapsed / dur) * 100)}%` }} />
            </div>
          )}
          <button type="button" className="vo-skip" title="Forward 5 seconds" onClick={() => seekTo(pos + 5)}>5↻</button>
          <span className="vo-time">
            {fmtTime(elapsed)}
            {dur != null ? ` / ${fmtTime(dur)}` : ""}
          </span>
          {blocked && !playing && <span className="vo-hint">Tap ▶ to start narration</span>}
        </div>
      )}
      {enabled && !has && <span className="vo-hint">No narration for this slide</span>}
    </div>
  );
}
