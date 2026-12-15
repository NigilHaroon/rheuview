import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { HotspotTarget } from "../../shared/grading";
import type { Region } from "../../shared/animations";

// Interactive radiograph viewer: zoom (wheel, pinch, buttons), pan (drag), brightness/contrast/invert,
// "show findings" swap to the annotated image, and three click modes:
//   answer  – learner taps to place lesion markers
//   review  – shows the correct circles and the learner's clicks
//   edit    – admin draws, moves and resizes answer circles

export type Point = { x: number; y: number };
type Mode = "view" | "answer" | "review" | "edit" | "test";

type Props = {
  src: string;
  revealSrc?: string;
  alt?: string;
  mode?: Mode;
  clicks?: Point[];
  clickHits?: (string | null)[];
  maxClicks?: number;
  onClicksChange?: (c: Point[]) => void;
  targets?: HotspotTarget[];
  hitTargets?: string[];
  onTargetsChange?: (t: HotspotTarget[]) => void;
  selectedTarget?: string | null;
  onSelectTarget?: (id: string | null) => void;
  onAspect?: (aspect: number) => void;
  /** Fixed height in CSS units; otherwise the viewer follows the image shape (capped by maxHeight). */
  height?: string;
  maxHeight?: string;
  compact?: boolean;
  showRevealDefault?: boolean;
  extraTools?: ReactNode;
  /** Region (image-relative) to zoom to with an animated move; null returns to the full image. */
  focus?: Region | null;
  /** Extra SVG drawn over the image in its 1000-wide viewBox; upp = viewBox units per screen pixel. */
  overlay?: (d: { vbW: number; vbH: number; upp: number }) => ReactNode;
};

type View = { s: number; tx: number; ty: number };
type Drag =
  | { kind: "pan"; startX: number; startY: number; view: View; moved: boolean }
  | { kind: "move"; id: string; start: Point; orig: HotspotTarget; moved: boolean }
  | { kind: "resize"; id: string; orig: HotspotTarget; moved: boolean }
  | { kind: "pinch"; dist: number; mid: Point; view: View };

const MIN_S = 1;
const MAX_S = 10;

export default function ImageViewer(props: Props) {
  const {
    src, revealSrc, alt = "", mode = "view", clicks = [], clickHits, maxClicks = 1, onClicksChange,
    targets = [], hitTargets, onTargetsChange, selectedTarget, onSelectTarget, onAspect,
    height, maxHeight = "72vh", compact, showRevealDefault = false, extraTools, focus, overlay,
  } = props;

  const boxRef = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(0.75);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ s: 1, tx: 0, ty: 0 });
  const [bright, setBright] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [invert, setInvert] = useState(false);
  const [showAdjust, setShowAdjust] = useState(false);
  const [reveal, setReveal] = useState(showRevealDefault);
  const [full, setFull] = useState(false);
  const [gliding, setGliding] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);

  useEffect(() => setReveal(showRevealDefault), [src, showRevealDefault]);

  // Fit ("contain") the image in the box.
  const base = (() => {
    if (!box.w || !box.h) return { w: 0, h: 0 };
    const w = Math.min(box.w, box.h / aspect);
    return { w, h: w * aspect };
  })();

  const reset = useCallback(() => {
    setView({ s: 1, tx: (box.w - base.w) / 2, ty: (box.h - base.h) / 2 });
  }, [box.w, box.h, base.w, base.h]);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [full]);

  // Fit the image, or zoom to the animation's focus region. A change of focus glides; a resize snaps.
  const focusKey = focus ? `${focus.x},${focus.y},${focus.w},${focus.h}` : "";
  const lastFocus = useRef<string | null>(null);
  const lastSrc = useRef(src);
  useEffect(() => {
    if (!base.w) return;
    const changed = lastFocus.current !== null && lastFocus.current !== focusKey && lastSrc.current === src;
    lastFocus.current = focusKey;
    lastSrc.current = src;
    if (changed) {
      setGliding(true);
      const t = setTimeout(() => setGliding(false), 750);
      applyFocus();
      return () => clearTimeout(t);
    }
    applyFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset, src, focusKey]);

  function applyFocus() {
    if (!focus) return reset();
    const pad = 1.08;
    const s = Math.min(MAX_S, Math.max(MIN_S, Math.min(box.w / (focus.w * base.w * pad), box.h / (focus.h * base.h * pad))));
    const cx = (focus.x + focus.w / 2) * base.w * s;
    const cy = (focus.y + focus.h / 2) * base.h * s;
    setView(clampView({ s, tx: box.w / 2 - cx, ty: box.h / 2 - cy }));
  }

  const clampView = useCallback(
    (v: View): View => {
      const s = Math.min(MAX_S, Math.max(MIN_S, v.s));
      const w = base.w * s;
      const h = base.h * s;
      const clampAxis = (t: number, size: number, boxSize: number) =>
        size <= boxSize ? (boxSize - size) / 2 : Math.min(0, Math.max(boxSize - size, t));
      return { s, tx: clampAxis(v.tx, w, box.w), ty: clampAxis(v.ty, h, box.h) };
    },
    [base.w, base.h, box.w, box.h],
  );

  const zoomAt = useCallback(
    (factor: number, px: number, py: number, from?: View) => {
      setView((cur) => {
        const v = from ?? cur;
        const s = Math.min(MAX_S, Math.max(MIN_S, v.s * factor));
        const k = s / v.s;
        return clampView({ s, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k });
      });
    },
    [clampView],
  );

  // Wheel zoom needs a non-passive listener.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toNorm = (p: Point): Point => ({ x: (p.x - view.tx) / (base.w * view.s), y: (p.y - view.ty) / (base.h * view.s) });

  const findTarget = (n: Point): { id: string; edge: boolean } | null => {
    // Hit-test circles in normalised space (y scaled by aspect so circles are round).
    let found: { id: string; edge: boolean; d: number } | null = null;
    for (const t of targets) {
      const d = Math.hypot(n.x - t.x, (n.y - t.y) * aspect);
      const edgeTol = 10 / (base.w * view.s);
      if (Math.abs(d - t.r) < edgeTol && (!found || d < found.d)) found = { id: t.id, edge: true, d };
      else if (d < t.r && (!found || d < found.d)) found = { id: t.id, edge: false, d };
    }
    return found;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".iv-tools")) return;
    boxRef.current?.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view };
      return;
    }
    if (mode === "edit") {
      const hit = findTarget(toNorm(p));
      if (hit) {
        const t = targets.find((x) => x.id === hit.id)!;
        onSelectTarget?.(hit.id);
        drag.current = hit.edge
          ? { kind: "resize", id: hit.id, orig: t, moved: false }
          : { kind: "move", id: hit.id, start: toNorm(p), orig: t, moved: false };
        return;
      }
    }
    drag.current = { kind: "pan", startX: p.x, startY: p.y, view, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.min(MAX_S, Math.max(MIN_S, d.view.s * (dist / d.dist)));
      const k = s / d.view.s;
      setView(clampView({ s, tx: mid.x - (d.mid.x - d.view.tx) * k, ty: mid.y - (d.mid.y - d.view.ty) * k }));
      return;
    }
    if (d.kind === "pan") {
      const dx = p.x - d.startX;
      const dy = p.y - d.startY;
      if (!d.moved && Math.hypot(dx, dy) < 5) return;
      d.moved = true;
      setView(clampView({ s: d.view.s, tx: d.view.tx + dx, ty: d.view.ty + dy }));
      return;
    }
    if (d.kind === "move" || d.kind === "resize") {
      d.moved = true;
      const n = toNorm(p);
      const next = targets.map((t) => {
        if (t.id !== d.id) return t;
        if (d.kind === "move") {
          return { ...t, x: clamp01(d.orig.x + n.x - d.start.x), y: clamp01(d.orig.y + n.y - d.start.y) };
        }
        const r = Math.hypot(n.x - t.x, (n.y - t.y) * aspect);
        return { ...t, r: Math.max(0.005, Math.min(0.5, r)) };
      });
      onTargetsChange?.(next);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const p = local(e);
    const d = drag.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) {
      // Finished a pinch: continue panning with the remaining finger.
      const [rest] = [...pointers.current.values()];
      drag.current = { kind: "pan", startX: rest.x, startY: rest.y, view, moved: true };
      return;
    }
    drag.current = null;
    if (!d || d.kind === "pinch" || ("moved" in d && d.moved)) return;
    const n = toNorm(p);
    if (n.x < 0 || n.x > 1 || n.y < 0 || n.y > 1) return;
    if (mode === "answer" || mode === "test") handleAnswerTap(n);
    if (mode === "edit" && d.kind === "pan") {
      const id = Math.random().toString(36).slice(2, 8);
      onTargetsChange?.([...targets, { id, x: n.x, y: n.y, r: 0.04, label: "" }]);
      onSelectTarget?.(id);
    }
  };

  const handleAnswerTap = (n: Point) => {
    // Tapping an existing marker removes it; otherwise add one (oldest dropped when at the limit).
    const tol = 18 / (base.w * view.s);
    const idx = clicks.findIndex((c) => Math.hypot(c.x - n.x, (c.y - n.y) * aspect) < tol);
    if (idx >= 0) return onClicksChange?.(clicks.filter((_, i) => i !== idx));
    const next = [...clicks, n];
    onClicksChange?.(next.length > maxClicks ? next.slice(next.length - maxClicks) : next);
  };

  const onImgLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth) {
      const a = img.naturalHeight / img.naturalWidth;
      setAspect(a);
      onAspect?.(a);
    }
  };

  const shownSrc = reveal && revealSrc ? revealSrc : src;
  const vbW = 1000;
  const vbH = 1000 * aspect;
  const markerR = 11 / (base.w * view.s || 1) * vbW;
  const boxStyle: React.CSSProperties = full
    ? {}
    : height
      ? { height }
      : { aspectRatio: `${1 / aspect}`, maxHeight };

  const zoomBtn = (f: number) => zoomAt(f, box.w / 2, box.h / 2);

  return (
    <div className={`iv ${full ? "iv-full" : ""} ${compact ? "iv-compact" : ""}`}>
      <div
        ref={boxRef}
        className={`iv-box iv-mode-${mode}`}
        style={boxStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          if (mode !== "view") return;
          const p = local(e);
          view.s > 1.01 ? reset() : zoomAt(2.5, p.x, p.y);
        }}
      >
        <div
          className={`iv-stage ${gliding ? "iv-glide" : ""}`}
          style={{ width: base.w, height: base.h, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})` }}
        >
          <img
            src={shownSrc}
            alt={alt}
            draggable={false}
            onLoad={onImgLoad}
            style={{ filter: `brightness(${bright}%) contrast(${contrast}%) ${invert ? "invert(1)" : ""}` }}
          />
          <svg className="iv-overlay" viewBox={`0 0 ${vbW} ${vbH}`} preserveAspectRatio="none">
            {(mode === "review" || mode === "edit" || mode === "test") &&
              targets.map((t, i) => {
                const hit = hitTargets?.includes(t.id);
                const sel = selectedTarget === t.id;
                return (
                  <g key={t.id}>
                    <circle
                      cx={t.x * vbW}
                      cy={t.y * vbH}
                      r={t.r * vbW}
                      className={`iv-target ${mode === "review" || mode === "test" ? (hit ? "is-hit" : "is-missed") : ""} ${sel ? "is-selected" : ""}`}
                      vectorEffect="non-scaling-stroke"
                    />
                    {mode === "edit" && (
                      <>
                        <text x={t.x * vbW} y={t.y * vbH} className="iv-target-label" fontSize={markerR * 1.6}>
                          {i + 1}
                        </text>
                        {sel && <circle cx={t.x * vbW + t.r * vbW} cy={t.y * vbH} r={markerR * 0.7} className="iv-handle" />}
                      </>
                    )}
                  </g>
                );
              })}
            {(mode === "answer" || mode === "review" || mode === "test") &&
              clicks.map((c, i) => {
                const status = mode === "review" || mode === "test" ? (clickHits?.[i] ? "ok" : "bad") : "pending";
                return (
                  <g key={i} className={`iv-click iv-click-${status}`} transform={`translate(${c.x * vbW} ${c.y * vbH})`}>
                    <circle r={markerR} vectorEffect="non-scaling-stroke" />
                    {status === "bad" ? (
                      <path d={`M${-markerR / 2} ${-markerR / 2}L${markerR / 2} ${markerR / 2}M${markerR / 2} ${-markerR / 2}L${-markerR / 2} ${markerR / 2}`} vectorEffect="non-scaling-stroke" />
                    ) : (
                      <text fontSize={markerR * 1.2} dy={markerR * 0.42}>{status === "ok" ? "✓" : i + 1}</text>
                    )}
                  </g>
                );
              })}
            {overlay?.({ vbW, vbH, upp: vbW / (base.w * view.s || 1) })}
          </svg>
        </div>

        <div className="iv-tools" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" title="Zoom in" onClick={() => zoomBtn(1.4)}>＋</button>
          <button type="button" title="Zoom out" onClick={() => zoomBtn(1 / 1.4)}>－</button>
          <button type="button" title="Reset view" onClick={reset}>⟲</button>
          <button type="button" title="Brightness and contrast" className={showAdjust ? "on" : ""} onClick={() => setShowAdjust((v) => !v)}>◐</button>
          <button type="button" title="Invert" className={invert ? "on" : ""} onClick={() => setInvert((v) => !v)}>⊘</button>
          <button type="button" title={full ? "Exit full screen" : "Full screen"} onClick={() => setFull((v) => !v)}>{full ? "✕" : "⛶"}</button>
          {extraTools}
        </div>
        {revealSrc && (
          <button
            type="button"
            className={`iv-reveal ${reveal ? "on" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setReveal((v) => !v)}
          >
            {reveal ? "Hide findings" : "Show findings"}
          </button>
        )}
        {view.s > 1.01 && <div className="iv-zoom-badge">{Math.round(view.s * 100)}%</div>}
        {showAdjust && (
          <div className="iv-adjust" onPointerDown={(e) => e.stopPropagation()}>
            <label>
              Brightness <input type="range" min={40} max={200} value={bright} onChange={(e) => setBright(+e.target.value)} />
            </label>
            <label>
              Contrast <input type="range" min={40} max={250} value={contrast} onChange={(e) => setContrast(+e.target.value)} />
            </label>
            <button type="button" className="link" onClick={() => { setBright(100); setContrast(100); setInvert(false); }}>
              Reset
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
