import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, mediaUrl, parseTime } from "../../api";
import { useEditBase } from "./base";
import ImageViewer from "../../components/ImageViewer";
import AnimLayer, { ANIM_HEX } from "../../components/AnimLayer";
import {
  ANIM_COLORS, ANIM_KINDS, newStep, sortSteps, stateAt, stepsForPhase, tapGroups, tapTime,
  type AnimKind, type AnimPhase, type AnimStep,
} from "../../../shared/animations";

// Instructors and admins place timed animation steps (fade-in, arrow, zoom, pulse) on each slide image
// and line them up with the voice-over: drag on the image to position, drag on the timeline to retime,
// and preview exactly what learners will see.

type Seg = {
  slideId: string;
  phase: AnimPhase;
  label: string;
  image: string;
  start: number | null;
  end: number | null;
};

const KIND_ICON: Record<AnimKind, string> = { fade: "▢", arrow: "➚", zoom: "⌕", pulse: "◎" };
const kindLabel = (k: AnimKind) => ANIM_KINDS.find((x) => x.kind === k)!.label;
const r1 = (n: number) => Math.round(n * 10) / 10;
export const fmtT = (s: number | null | undefined) => {
  if (s == null || !Number.isFinite(s)) return "--:--";
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

export default function AnimationEditor() {
  const { id } = useParams();
  const base = useEditBase();
  const [lesson, setLesson] = useState<any>(null);
  const [segs, setSegs] = useState<Seg[]>([]);
  const [anims, setAnims] = useState<Record<string, AnimStep[]>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [segIdx, setSegIdx] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [tapMode, setTapMode] = useState(false);
  const [taps, setTaps] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    api(`/api/admin/lessons/${id}`).then((r) => {
      setLesson(r.lesson);
      const list: Seg[] = [];
      const a: Record<string, AnimStep[]> = {};
      r.slides.forEach((s: any, i: number) => {
        a[s.id] = s.animations ?? [];
        const name = `${i + 1}. ${s.title || s.kind}`;
        if (s.image_key) list.push({ slideId: s.id, phase: "main", label: name, image: s.image_key, start: s.audio_start, end: s.audio_end });
        if (s.kind === "case" && (s.reveal_image_key || s.image_key))
          list.push({ slideId: s.id, phase: "reveal", label: `${name} · answer`, image: s.reveal_image_key || s.image_key, start: s.reveal_audio_start, end: s.reveal_audio_end });
      });
      setSegs(list);
      setAnims(a);
    });
  }, [id]);

  // Warn before leaving with unsaved steps.
  useEffect(() => {
    if (!dirty.size) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty.size]);

  // Follow the audio clock smoothly while it plays.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const a = audio.current;
      if (a) setT(a.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  useEffect(() => {
    if (stopAt != null && t >= stopAt) { audio.current?.pause(); setStopAt(null); }
  }, [t, stopAt]);

  const seg = segs[segIdx];
  const all = seg ? anims[seg.slideId] ?? [] : [];
  const steps = useMemo(() => (seg ? stepsForPhase(all, seg.phase) : []), [all, seg]);
  const selected = steps.find((s) => s.id === sel) ?? null;
  const hasAudio = !!lesson?.audio_key;

  // Timeline range: the slide's narration segment, or a scale that fits the steps when there is none.
  const lastAt = steps.length ? Math.max(...steps.map((s) => s.at + (s.dur ?? 0))) : 0;
  const t0 = seg?.start ?? (steps.length ? Math.max(0, Math.min(...steps.map((s) => s.at)) - 2) : 0);
  const t1 = Math.max(seg?.end ?? t0 + 30, seg?.end == null ? lastAt + 5 : 0, t0 + 5);

  const selectSeg = (i: number) => {
    setSegIdx(i);
    setSel(null);
    setTaps(0);
    const s = segs[i];
    if (audio.current && s?.start != null) { audio.current.pause(); audio.current.currentTime = s.start; setT(s.start); }
  };

  const setSteps = (fn: (list: AnimStep[]) => AnimStep[]) => {
    if (!seg) return;
    setAnims((m) => {
      const mine = stepsForPhase(m[seg.slideId], seg.phase);
      const others = (m[seg.slideId] ?? []).filter((s) => s.phase !== seg.phase);
      return { ...m, [seg.slideId]: sortSteps([...others, ...fn(mine)]) };
    });
    setDirty((d) => new Set(d).add(seg.slideId));
  };
  const patch = (sid: string, p: Partial<AnimStep>) => setSteps((list) => list.map((s) => (s.id === sid ? { ...s, ...p } : s)));

  const playhead = () => {
    // New steps go at the playhead when it's inside this slide, otherwise just after the last step.
    if (seg?.start != null && t >= seg.start && (seg.end == null || t <= seg.end)) return t;
    return steps.length ? steps[steps.length - 1].at + 1 : seg?.start ?? 0;
  };
  const add = (kind: AnimKind) => {
    const s = newStep(kind, seg!.phase, playhead());
    setSteps((list) => [...list, s]);
    setSel(s.id);
    setMode("edit");
  };
  const remove = (sid: string) => { setSteps((list) => list.filter((s) => s.id !== sid)); setSel(null); };

  const playFrom = (from: number, to: number | null) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.max(0, from);
    setT(a.currentTime);
    setStopAt(to);
    a.play();
  };
  const seek = (time: number) => {
    const a = audio.current;
    if (a) a.currentTime = Math.max(0, time);
    setT(Math.max(0, time));
  };

  const save = async () => {
    setError("");
    try {
      await Promise.all([...dirty].map((sid) => api(`/api/admin/slides/${sid}`, { method: "PUT", body: { animations: anims[sid] ?? [] } })));
      setDirty(new Set());
      setMsg("Saved");
      setTimeout(() => setMsg(""), 2000);
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (!lesson) return <div className="loading">Loading…</div>;
  if (!segs.length) return <div className="page"><div className="card empty">This lesson has no slide images to animate yet.</div></div>;

  const previewT = tapMode || !hasAudio ? tapTime(steps, taps) : t;
  const pv = stateAt(steps, previewT);
  const groups = tapGroups(steps).length;
  const outside = (s: AnimStep) => seg.start != null && (s.at < seg.start - 0.05 || (seg.end != null && s.at > seg.end + 0.05));

  return (
    <div className="page anim-editor">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            <Link to={base === "/admin" ? "/admin" : "/instructor"}>{base === "/admin" ? "Content" : "Instructor"}</Link> ›{" "}
            <Link to={`${base}/lessons/${id}`}>{lesson.title}</Link> › Animations
          </p>
          <h1>Slide animations</h1>
        </div>
        <div className="row gap">
          {msg && <span className="saved">✓ {msg}</span>}
          {hasAudio && <Link className="btn" to={`${base}/lessons/${id}/voice`}>Voice-over sync</Link>}
          <button className="btn btn-primary" disabled={!dirty.size} onClick={save}>Save animations</button>
        </div>
      </div>
      {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}
      {!hasAudio && (
        <div className="notice" style={{ marginBottom: 12 }}>
          This lesson has no voice-over yet. Steps still work: learners bring them in one at a time with Next, in the order of their start times.
        </div>
      )}

      <div className="ae-layout">
        <nav className="ae-slides card">
          {segs.map((s, i) => {
            const n = stepsForPhase(anims[s.slideId], s.phase).length;
            return (
              <button key={s.slideId + s.phase} className={`ae-seg ${i === segIdx ? "on" : ""}`} onClick={() => selectSeg(i)}>
                <img src={mediaUrl(s.image)} alt="" loading="lazy" />
                <span>{s.label}</span>
                {n > 0 && <em>{n}</em>}
                {dirty.has(s.slideId) && <i title="Unsaved changes">•</i>}
              </button>
            );
          })}
        </nav>

        <div className="ae-main">
          <div className="card ae-stage-card">
            <div className="ae-toolbar">
              <div className="tabs tabs-line ae-mode">
                <button className={mode === "edit" ? "on" : ""} onClick={() => setMode("edit")}>Edit</button>
                <button className={mode === "preview" ? "on" : ""} onClick={() => { setMode("preview"); setTaps(0); }}>Preview</button>
              </div>
              <span className="spacer" />
              <span className="muted small">Add at {fmtT(playhead())}:</span>
              {ANIM_KINDS.map((k) => (
                <button key={k.kind} className="btn btn-sm" title={k.hint} onClick={() => add(k.kind)}>
                  {KIND_ICON[k.kind]} {k.label}
                </button>
              ))}
            </div>

            {mode === "edit" ? (
              <EditCanvas
                key={seg.image}
                src={mediaUrl(seg.image)}
                steps={steps}
                t={t}
                timed={hasAudio && seg.start != null}
                selected={sel}
                onSelect={setSel}
                onChange={patch}
              />
            ) : (
              <div className="ae-preview">
                <ImageViewer
                  key={seg.image}
                  src={mediaUrl(seg.image)}
                  maxHeight="62vh"
                  focus={pv.zoom ? { x: pv.zoom.x, y: pv.zoom.y, w: pv.zoom.w ?? 0.5, h: pv.zoom.h ?? 0.5 } : null}
                  overlay={(d) => <AnimLayer steps={pv.visible} {...d} paused={!tapMode && hasAudio && !playing} />}
                />
                <div className="row gap ae-preview-bar">
                  {hasAudio && (
                    <label className="small"><input type="checkbox" checked={tapMode} onChange={(e) => { setTapMode(e.target.checked); setTaps(0); }} /> Voice-over off (tap through)</label>
                  )}
                  {(tapMode || !hasAudio) ? (
                    <>
                      <button className="btn btn-sm" disabled={taps === 0} onClick={() => setTaps(taps - 1)}>← Back</button>
                      <span className="small">Tap {Math.min(taps, groups)} of {groups}</span>
                      <button className="btn btn-sm btn-primary" disabled={taps >= groups} onClick={() => setTaps(taps + 1)}>Next ▸</button>
                    </>
                  ) : (
                    <button className="btn btn-sm btn-primary" disabled={seg.start == null} onClick={() => playFrom(seg.start!, seg.end)}>▶ Play this slide with voice-over</button>
                  )}
                </div>
              </div>
            )}

            {hasAudio && (
              <div className="ae-transport">
                <audio
                  ref={audio}
                  src={mediaUrl(lesson.audio_key)}
                  preload="metadata"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onTimeUpdate={(e) => !playing && setT(e.currentTarget.currentTime)}
                />
                <button className="btn btn-sm btn-primary ae-play" onClick={() => (playing ? audio.current?.pause() : audio.current?.play())}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
                <button className="btn btn-sm" disabled={seg.start == null} onClick={() => playFrom(seg.start!, seg.end)} title="Play this slide's narration">↤ From slide start</button>
                <button className="btn btn-sm" onClick={() => seek(t - 2)}>−2s</button>
                <button className="btn btn-sm" onClick={() => seek(t + 2)}>+2s</button>
                <span className="ae-now">{fmtT(t)}</span>
                {seg.start != null ? <span className="muted small">Slide narration {fmtT(seg.start)} – {fmtT(seg.end)}</span> : <span className="muted small">This slide has no voice-over timing yet</span>}
              </div>
            )}

            <Timeline
              steps={steps}
              t0={t0}
              t1={t1}
              t={hasAudio ? t : null}
              selected={sel}
              onSelect={setSel}
              onSeek={hasAudio ? seek : undefined}
              onChange={patch}
            />
          </div>

          <div className="ae-bottom">
            <div className="card ae-inspector">
              {selected ? (
                <Inspector
                  key={selected.id}
                  step={selected}
                  t={hasAudio ? t : null}
                  warn={outside(selected) ? "This step starts outside the slide's narration, so with the voice-over on it won't appear. Move it inside the range on the timeline." : ""}
                  onChange={(p) => patch(selected.id, p)}
                  onDelete={() => remove(selected.id)}
                  onPreview={hasAudio ? () => { setMode("preview"); setTapMode(false); playFrom(Math.max(seg.start ?? 0, selected.at - 1.5), seg.end); } : undefined}
                />
              ) : (
                <div className="muted small">
                  <p><b>Select a step</b> on the image or the timeline to edit it, or add one with the buttons above.</p>
                  <p>On the image, drag a step to move it and drag its round handles to resize or re-aim. On the timeline, drag a bar to change when it starts, or its right edge to change how long it stays.</p>
                  <p>With the voice-over on, steps play at their start times and follow pause, seek and skip. With it off, each Next brings in the next group of steps that share a start time.</p>
                </div>
              )}
            </div>
            <div className="card ae-list">
              <h3>Steps on this slide ({steps.length})</h3>
              {steps.length ? (
                <table className="table">
                  <thead><tr><th>Start</th><th>Type</th><th>Stays</th><th>Caption</th></tr></thead>
                  <tbody>
                    {steps.map((s) => (
                      <tr key={s.id} className={s.id === sel ? "active" : ""} onClick={() => setSel(s.id)}>
                        <td className="nowrap">{fmtT(s.at)}{outside(s) && <span title="Outside the slide's narration"> ⚠</span>}</td>
                        <td className="nowrap"><span className="ae-chip" style={{ background: ANIM_HEX[s.color ?? "yellow"] }} /> {kindLabel(s.kind)}</td>
                        <td>{s.dur == null ? "to end" : `${s.dur}s`}</td>
                        <td>{s.label || <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="muted small">No steps yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- image canvas with drag handles

type DragState = { id: string; part: "body" | "corner" | "radius" | "tip" | "tail"; start: { x: number; y: number }; orig: AnimStep };

function EditCanvas({ src, steps, t, timed, selected, onSelect, onChange }: {
  src: string; steps: AnimStep[]; t: number; timed: boolean; selected: string | null;
  onSelect: (id: string | null) => void; onChange: (id: string, p: Partial<AnimStep>) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [aspect, setAspect] = useState(0.75);
  const [w, setW] = useState(800);
  const drag = useRef<DragState | null>(null);
  const vbW = 1000, vbH = 1000 * aspect;
  const upp = vbW / (w || 1);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const norm = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const start = (e: React.PointerEvent, s: AnimStep, part: DragState["part"]) => {
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    onSelect(s.id);
    drag.current = { id: s.id, part, start: norm(e), orig: s };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = norm(e);
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    const o = d.orig;
    const c = (n: number) => Math.min(1, Math.max(0, n));
    if (d.part === "body") {
      if (o.kind === "arrow") onChange(d.id, { x: c(o.x + dx), y: c(o.y + dy), x2: c((o.x2 ?? 0) + dx), y2: c((o.y2 ?? 0) + dy) });
      else if (o.kind === "pulse") onChange(d.id, { x: c(o.x + dx), y: c(o.y + dy) });
      else onChange(d.id, { x: Math.min(1 - (o.w ?? 0), c(o.x + dx)), y: Math.min(1 - (o.h ?? 0), c(o.y + dy)) });
    } else if (d.part === "corner") {
      onChange(d.id, { w: Math.max(0.02, Math.min(1 - o.x, p.x - o.x)), h: Math.max(0.02, Math.min(1 - o.y, p.y - o.y)) });
    } else if (d.part === "radius") {
      onChange(d.id, { r: Math.max(0.006, Math.min(0.5, Math.hypot(p.x - o.x, (p.y - o.y) * aspect))) });
    } else if (d.part === "tip") onChange(d.id, { x: c(p.x), y: c(p.y) });
    else if (d.part === "tail") onChange(d.id, { x2: c(p.x), y2: c(p.y) });
  };
  const end = () => { drag.current = null; };

  const hr = 7 * upp;
  const handle = (s: AnimStep, part: DragState["part"], cx: number, cy: number) => (
    <circle cx={cx} cy={cy} r={hr} className="ae-handle" onPointerDown={(e) => start(e, s, part)} />
  );
  // Steps not yet started at the playhead (or already finished) are drawn faint.
  const live = (s: AnimStep) => !timed || (s.at <= t + 0.001 && (s.dur == null || t < s.at + s.dur));

  return (
    <div className="ae-canvas">
      <div className="ae-canvas-inner">
      <img src={src} alt="" draggable={false} onLoad={(e) => e.currentTarget.naturalWidth && setAspect(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} />
      <svg ref={svg} viewBox={`0 0 ${vbW} ${vbH}`} onPointerDown={() => onSelect(null)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        {steps.map((s) => {
          const sel = s.id === selected;
          const col = ANIM_HEX[s.color ?? "yellow"];
          return (
            <g key={s.id} className={`ae-step ${live(s) ? "" : "ae-faint"} ${sel ? "ae-sel" : ""}`}>
              {s.kind === "zoom" ? (
                <g>
                  <rect x={s.x * vbW} y={s.y * vbH} width={(s.w ?? 0) * vbW} height={(s.h ?? 0) * vbH} fill="rgba(63,213,255,.08)" stroke={col} strokeWidth={(sel ? 3 : 2) * upp} strokeDasharray={`${8 * upp} ${6 * upp}`} />
                  <text x={s.x * vbW + 6 * upp} y={s.y * vbH + 18 * upp} fontSize={14 * upp} fill={col} className="anim-caption" strokeWidth={4 * upp}>⌕ Zoom</text>
                </g>
              ) : (
                <AnimLayer steps={[s.dim && !sel ? { ...s, dim: false } : s]} vbW={vbW} vbH={vbH} upp={upp} still selected={selected} />
              )}
              {/* hit areas */}
              {(s.kind === "fade" || s.kind === "zoom") && (
                <rect x={s.x * vbW} y={s.y * vbH} width={(s.w ?? 0) * vbW} height={(s.h ?? 0) * vbH} className="ae-hit" onPointerDown={(e) => start(e, s, "body")} />
              )}
              {s.kind === "pulse" && <circle cx={s.x * vbW} cy={s.y * vbH} r={(s.r ?? 0) * vbW} className="ae-hit" onPointerDown={(e) => start(e, s, "body")} />}
              {s.kind === "arrow" && (
                <line x1={(s.x2 ?? 0) * vbW} y1={(s.y2 ?? 0) * vbH} x2={s.x * vbW} y2={s.y * vbH} className="ae-hit ae-hit-line" strokeWidth={18 * upp} onPointerDown={(e) => start(e, s, "body")} />
              )}
              {sel && (s.kind === "fade" || s.kind === "zoom") && handle(s, "corner", (s.x + (s.w ?? 0)) * vbW, (s.y + (s.h ?? 0)) * vbH)}
              {sel && s.kind === "pulse" && handle(s, "radius", (s.x + (s.r ?? 0)) * vbW, s.y * vbH)}
              {sel && s.kind === "arrow" && handle(s, "tip", s.x * vbW, s.y * vbH)}
              {sel && s.kind === "arrow" && handle(s, "tail", (s.x2 ?? 0) * vbW, (s.y2 ?? 0) * vbH)}
            </g>
          );
        })}
      </svg>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- timeline

function Timeline({ steps, t0, t1, t, selected, onSelect, onSeek, onChange }: {
  steps: AnimStep[]; t0: number; t1: number; t: number | null; selected: string | null;
  onSelect: (id: string) => void; onSeek?: (t: number) => void; onChange: (id: string, p: Partial<AnimStep>) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; part: "move" | "end"; x0: number; orig: AnimStep } | null>(null);
  const span = t1 - t0 || 1;
  const pct = (time: number) => `${((time - t0) / span) * 100}%`;
  const secPerPx = () => span / (track.current?.clientWidth || 1);

  const ticks: number[] = [];
  const stepT = span > 120 ? 30 : span > 50 ? 10 : 5;
  for (let x = Math.ceil(t0 / stepT) * stepT; x <= t1; x += stepT) ticks.push(x);

  const down = (e: React.PointerEvent, s: AnimStep, part: "move" | "end") => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelect(s.id);
    drag.current = { id: s.id, part, x0: e.clientX, orig: s };
  };
  const moveTo = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (e.clientX - d.x0) * secPerPx();
    if (d.part === "move") onChange(d.id, { at: Math.max(0, r1(d.orig.at + dt)) });
    else onChange(d.id, { dur: Math.max(0.5, r1((d.orig.dur ?? t1 - d.orig.at) + dt)) });
  };
  const up = () => { drag.current = null; };

  const seekAt = (e: React.PointerEvent) => {
    if (!onSeek || !track.current) return;
    const r = track.current.getBoundingClientRect();
    onSeek(t0 + ((e.clientX - r.left) / r.width) * span);
  };

  return (
    <div className="ae-timeline">
      <div className="ae-ruler" ref={track} onPointerDown={seekAt} title={onSeek ? "Click to move the playhead" : undefined}>
        {ticks.map((x) => <span key={x} style={{ left: pct(x) }}>{fmtT(x).replace(/\.0$/, "")}</span>)}
      </div>
      <div className="ae-lanes">
        {steps.map((s) => {
          const endT = s.dur == null ? t1 : Math.min(t1, s.at + s.dur);
          return (
            <div key={s.id} className="ae-lane">
              <div
                className={`ae-bar ae-bar-${s.kind} ${s.id === selected ? "on" : ""} ${s.dur == null ? "open" : ""}`}
                style={{ left: pct(Math.max(t0, s.at)), width: `calc(${pct(endT)} - ${pct(Math.max(t0, s.at))})`, borderColor: ANIM_HEX[s.color ?? "yellow"] }}
                onPointerDown={(e) => down(e, s, "move")}
                onPointerMove={moveTo}
                onPointerUp={up}
                title={`${kindLabel(s.kind)} at ${fmtT(s.at)}`}
              >
                <span>{KIND_ICON[s.kind]} {s.label || kindLabel(s.kind)}</span>
                <i className="ae-bar-end" onPointerDown={(e) => down(e, s, "end")} onPointerMove={moveTo} onPointerUp={up} title="Drag to change how long it stays" />
              </div>
            </div>
          );
        })}
        {!steps.length && <div className="ae-lane ae-empty muted small">Steps you add appear here on the voice-over timeline.</div>}
        {t != null && t >= t0 && t <= t1 && <div className="ae-playhead" style={{ left: pct(t) }} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- step inspector

function Inspector({ step, t, warn, onChange, onDelete, onPreview }: {
  step: AnimStep; t: number | null; warn: string;
  onChange: (p: Partial<AnimStep>) => void; onDelete: () => void; onPreview?: () => void;
}) {
  const [at, setAt] = useState(fmtT(step.at));
  const [dur, setDur] = useState(step.dur == null ? "" : String(step.dur));
  useEffect(() => setAt(fmtT(step.at)), [step.at]);
  useEffect(() => setDur(step.dur == null ? "" : String(step.dur)), [step.dur]);
  return (
    <div className="form ae-inspect">
      <div className="section-row">
        <h3>{KIND_ICON[step.kind]} {kindLabel(step.kind)}</h3>
        <div className="row gap">
          {onPreview && <button className="btn btn-sm" onClick={onPreview}>▶ Preview from here</button>}
          <button className="btn btn-sm btn-danger" onClick={onDelete}>Delete step</button>
        </div>
      </div>
      <div className="grid2">
        <label>Starts at (m:ss.s)
          <div className="row gap">
            <input className="time-input" value={at} onChange={(e) => setAt(e.target.value)} onBlur={() => { const v = parseTime(at); v != null && v >= 0 ? onChange({ at: r1(v) }) : setAt(fmtT(step.at)); }} />
            {t != null && <button type="button" className="btn btn-sm" onClick={() => onChange({ at: r1(t) })}>Set to playhead ({fmtT(t)})</button>}
          </div>
        </label>
        <label>Stays for (seconds; empty = until the slide ends)
          <input value={dur} placeholder="until slide ends" onChange={(e) => setDur(e.target.value)} onBlur={() => { const v = dur.trim() === "" ? null : Number(dur); v == null || (Number.isFinite(v) && v > 0) ? onChange({ dur: v == null ? null : r1(v) }) : setDur(step.dur == null ? "" : String(step.dur)); }} />
        </label>
      </div>
      {step.kind !== "zoom" && (
        <div className="grid2">
          <label>Caption (optional)
            <input value={step.label ?? ""} maxLength={120} onChange={(e) => onChange({ label: e.target.value })} placeholder="e.g. Marginal erosion" />
          </label>
          <label>Colour
            <div className="row gap ae-colors">
              {ANIM_COLORS.map((c) => (
                <button type="button" key={c} title={c} className={(step.color ?? "yellow") === c ? "on" : ""} style={{ background: ANIM_HEX[c] }} onClick={() => onChange({ color: c })} />
              ))}
            </div>
          </label>
        </div>
      )}
      {step.kind === "fade" && (
        <label className="check"><input type="checkbox" checked={!!step.dim} onChange={(e) => onChange({ dim: e.target.checked })} /> Darken the rest of the image (spotlight)</label>
      )}
      {step.kind === "zoom" && <p className="small muted">The image glides in to fit this box, and back out when the step ends.</p>}
      {warn && <div className="error small">{warn}</div>}
    </div>
  );
}
