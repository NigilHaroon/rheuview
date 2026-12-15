import type { AnimColor, AnimStep } from "../../shared/animations";

// Draws animation steps (fade-in box, arrow, pulse) as SVG in an image's 1000-wide viewBox.
// Each step animates in when it mounts, so seeking or tapping to a step replays its entrance.

export const ANIM_HEX: Record<AnimColor, string> = {
  yellow: "#ffd23f",
  red: "#ff5a5a",
  cyan: "#3fd5ff",
  green: "#4dff88",
  white: "#ffffff",
};

type Props = {
  steps: AnimStep[];
  vbW: number;
  vbH: number;
  /** viewBox units per screen pixel, so strokes and captions keep a readable size at any zoom. */
  upp: number;
  paused?: boolean;
  /** Editor: draw without entrance animations and highlight one step. */
  still?: boolean;
  selected?: string | null;
};

export default function AnimLayer({ steps, vbW, vbH, upp, paused, still, selected }: Props) {
  const fs = 15 * upp;
  return (
    <g className={`anim-layer ${paused ? "anim-paused" : ""} ${still ? "anim-still" : ""}`}>
      {steps.map((s) => {
        const col = ANIM_HEX[s.color ?? "yellow"];
        const sel = selected === s.id;
        const sw = (sel ? 4 : 3) * upp;
        if (s.kind === "fade") {
          const x = s.x * vbW, y = s.y * vbH, w = (s.w ?? 0.2) * vbW, h = (s.h ?? 0.2) * vbH;
          return (
            <g key={s.id} className="anim-fade">
              {s.dim && (
                <path
                  d={`M0 0H${vbW}V${vbH}H0Z M${x} ${y}V${y + h}H${x + w}V${y}Z`}
                  fillRule="evenodd"
                  className="anim-dim"
                />
              )}
              <rect x={x} y={y} width={w} height={h} rx={6 * upp} fill="none" stroke={col} strokeWidth={sw} />
              {s.label && <Caption x={x + w / 2} y={y - 8 * upp} fs={fs} col={col} anchor="middle" text={s.label} />}
            </g>
          );
        }
        if (s.kind === "pulse") {
          const cx = s.x * vbW, cy = s.y * vbH, r = (s.r ?? 0.04) * vbW;
          return (
            <g key={s.id} className="anim-pulse">
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={col} strokeWidth={sw} className="anim-pulse-core" />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={col} strokeWidth={sw} className="anim-pulse-ring" />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={col} strokeWidth={sw} className="anim-pulse-ring anim-pulse-ring2" />
              {s.label && <Caption x={cx} y={cy + r + 20 * upp} fs={fs} col={col} anchor="middle" text={s.label} />}
            </g>
          );
        }
        if (s.kind === "arrow") {
          const tx = s.x * vbW, ty = s.y * vbH, fx = (s.x2 ?? s.x) * vbW, fy = (s.y2 ?? s.y) * vbH;
          const ang = Math.atan2(ty - fy, tx - fx);
          const head = 16 * upp;
          // Stop the shaft at the base of the head so the line doesn't poke through the point.
          const bx = tx - Math.cos(ang) * head * 0.8, by = ty - Math.sin(ang) * head * 0.8;
          const p1 = `${tx - Math.cos(ang - 0.45) * head},${ty - Math.sin(ang - 0.45) * head}`;
          const p2 = `${tx - Math.cos(ang + 0.45) * head},${ty - Math.sin(ang + 0.45) * head}`;
          const labelRight = fx >= tx;
          return (
            <g key={s.id} className="anim-arrow">
              <line x1={fx} y1={fy} x2={bx} y2={by} stroke="rgba(0,0,0,.55)" strokeWidth={sw + 3 * upp} strokeLinecap="round" pathLength={1} className="anim-arrow-shaft" />
              <line x1={fx} y1={fy} x2={bx} y2={by} stroke={col} strokeWidth={sw} strokeLinecap="round" pathLength={1} className="anim-arrow-shaft" />
              <polygon points={`${tx},${ty} ${p1} ${p2}`} fill={col} stroke="rgba(0,0,0,.55)" strokeWidth={1.5 * upp} className="anim-arrow-head" />
              {s.label && (
                <Caption x={fx + (labelRight ? 8 : -8) * upp} y={fy + (fy < ty ? -8 : 20) * upp} fs={fs} col={col} anchor={labelRight ? "start" : "end"} text={s.label} />
              )}
            </g>
          );
        }
        return null;
      })}
    </g>
  );
}

function Caption({ x, y, fs, col, anchor, text }: { x: number; y: number; fs: number; col: string; anchor: "start" | "middle" | "end"; text: string }) {
  return (
    <text x={x} y={y} fontSize={fs} textAnchor={anchor} fill={col} className="anim-caption" strokeWidth={fs * 0.28}>
      {text}
    </text>
  );
}
