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
};

export default function VoiceOver({ src, start, end, cueKey, compact, demo }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [enabled, setEnabled] = useState(() => (demo ? false : voicePref()));
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const has = !!src && start != null;

  useEffect(() => {
    if (!src) return;
    const a = new Audio(src);
    a.preload = "metadata";
    audio.current = a;
    const onTime = () => setPos(a.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    return () => {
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
          {dur != null && (
            <div className="vo-bar">
              <div style={{ width: `${Math.min(100, (elapsed / dur) * 100)}%` }} />
            </div>
          )}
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
