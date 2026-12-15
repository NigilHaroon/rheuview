// Timed animation steps that play on a slide's image in sync with the lesson's voice-over.
// Shared by the API (validation) and the app (editor and playback).
//
// Geometry is normalised to the image like lesion circles: x = px / width, y = px / height,
// a circle radius r is a fraction of image width. `at` is a time in seconds on the lesson's
// single narration track (the same timeline the voice-over sync tool uses). When the voice-over
// is off, or a slide has no narration, steps play in `at` order, one group per tap.

export type AnimKind = "fade" | "arrow" | "zoom" | "pulse";
/** Which part of a slide the step belongs to: the slide itself, or a case's revealed answer. */
export type AnimPhase = "main" | "reveal";
export type AnimColor = "yellow" | "red" | "cyan" | "green" | "white";

export type AnimStep = {
  id: string;
  kind: AnimKind;
  phase: AnimPhase;
  /** Start time on the narration timeline, in seconds. */
  at: number;
  /** How long it stays, in seconds. null keeps it until the slide changes. */
  dur: number | null;
  /** fade/zoom: top-left corner of the region. pulse: centre. arrow: the point the arrow touches. */
  x: number;
  y: number;
  /** fade/zoom: region size. */
  w?: number;
  h?: number;
  /** pulse: radius as a fraction of image width. */
  r?: number;
  /** arrow: where the arrow's tail starts. */
  x2?: number;
  y2?: number;
  label?: string;
  color?: AnimColor;
  /** fade: darken the rest of the image while the region is shown. */
  dim?: boolean;
};

export type Region = { x: number; y: number; w: number; h: number };

export const ANIM_KINDS: { kind: AnimKind; label: string; hint: string }[] = [
  { kind: "fade", label: "Fade in", hint: "Fade in a box and caption over a region" },
  { kind: "arrow", label: "Arrow", hint: "Draw an arrow pointing at a finding" },
  { kind: "zoom", label: "Zoom", hint: "Zoom the image to a region" },
  { kind: "pulse", label: "Pulse", hint: "Pulsing ring on a lesion" },
];

export const ANIM_COLORS: AnimColor[] = ["yellow", "red", "cyan", "green", "white"];
export const MAX_STEPS_PER_SLIDE = 40;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** A new step with sensible default geometry, centred on the image. */
export function newStep(kind: AnimKind, phase: AnimPhase, at: number, id = Math.random().toString(36).slice(2, 9)): AnimStep {
  const base = { id, kind, phase, at: Math.max(0, Math.round(at * 10) / 10), dur: null as number | null, color: "yellow" as AnimColor };
  switch (kind) {
    case "fade":
      return { ...base, x: 0.35, y: 0.35, w: 0.3, h: 0.3, label: "", dim: true };
    case "zoom":
      return { ...base, x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    case "pulse":
      return { ...base, x: 0.5, y: 0.5, r: 0.05, label: "" };
    case "arrow":
      return { ...base, x: 0.5, y: 0.5, x2: 0.7, y2: 0.3, label: "" };
  }
}

/** Validates and normalises a slide's steps. Returns an error message, or the cleaned list. */
export function validateAnimations(input: unknown): { error: string } | { steps: AnimStep[] } {
  if (input == null) return { steps: [] };
  if (!Array.isArray(input)) return { error: "Animations must be a list" };
  if (input.length > MAX_STEPS_PER_SLIDE) return { error: `A slide can have at most ${MAX_STEPS_PER_SLIDE} animation steps` };
  const out: AnimStep[] = [];
  const ids = new Set<string>();
  for (const raw of input) {
    const s = raw as Partial<AnimStep>;
    if (!s || typeof s !== "object") return { error: "Bad animation step" };
    if (!ANIM_KINDS.some((k) => k.kind === s.kind)) return { error: `Unknown animation type "${String(s.kind)}"` };
    if (typeof s.id !== "string" || !s.id || s.id.length > 40 || ids.has(s.id)) return { error: "Each animation step needs a unique id" };
    ids.add(s.id);
    if (!isNum(s.at) || s.at < 0) return { error: "Each animation step needs a start time" };
    if (s.dur != null && (!isNum(s.dur) || s.dur <= 0)) return { error: "Duration must be a positive number of seconds, or empty" };
    if (!isNum(s.x) || !isNum(s.y)) return { error: "Animation step is missing its position" };
    const step: AnimStep = {
      id: s.id,
      kind: s.kind!,
      phase: s.phase === "reveal" ? "reveal" : "main",
      at: Math.round(s.at * 100) / 100,
      dur: s.dur == null ? null : Math.round(s.dur * 100) / 100,
      x: clamp01(s.x),
      y: clamp01(s.y),
    };
    if (s.kind === "fade" || s.kind === "zoom") {
      if (!isNum(s.w) || !isNum(s.h) || s.w <= 0 || s.h <= 0) return { error: "Fade and zoom steps need a region" };
      step.w = Math.min(1 - step.x, Math.max(0.01, s.w));
      step.h = Math.min(1 - step.y, Math.max(0.01, s.h));
    }
    if (s.kind === "pulse") {
      if (!isNum(s.r) || s.r <= 0) return { error: "Pulse steps need a radius" };
      step.r = Math.min(0.5, Math.max(0.005, s.r));
    }
    if (s.kind === "arrow") {
      if (!isNum(s.x2) || !isNum(s.y2)) return { error: "Arrow steps need a start point" };
      step.x2 = clamp01(s.x2);
      step.y2 = clamp01(s.y2);
    }
    if (s.kind !== "zoom") {
      if (s.label != null && typeof s.label !== "string") return { error: "Caption must be text" };
      if (s.label) step.label = s.label.slice(0, 120);
    }
    if (s.color && ANIM_COLORS.includes(s.color)) step.color = s.color;
    if (s.kind === "fade" && s.dim) step.dim = true;
    out.push(step);
  }
  return { steps: sortSteps(out) };
}

export const sortSteps = (steps: AnimStep[]) => [...steps].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

export const stepsForPhase = (steps: AnimStep[] | undefined | null, phase: AnimPhase) =>
  sortSteps((steps ?? []).filter((s) => s.phase === phase));

/** Distinct start times, in order. Each is one tap when the voice-over is off. */
export function tapGroups(steps: AnimStep[]): number[] {
  const times: number[] = [];
  for (const s of sortSteps(steps)) if (!times.length || s.at - times[times.length - 1] > 0.001) times.push(s.at);
  return times;
}

/** The timeline position that "tap n" stands for: after 0 taps nothing has started. */
export const tapTime = (steps: AnimStep[], taps: number) => {
  const g = tapGroups(steps);
  return taps <= 0 || !g.length ? -Infinity : g[Math.min(taps, g.length) - 1];
};

export const isActive = (s: AnimStep, t: number) => s.at <= t + 0.001 && (s.dur == null || t < s.at + s.dur - 0.001);

/** What should be on screen at time t: the visible overlays and the region the view is zoomed to. */
export function stateAt(steps: AnimStep[], t: number): { visible: AnimStep[]; zoom: AnimStep | null } {
  const active = sortSteps(steps).filter((s) => isActive(s, t));
  const zooms = active.filter((s) => s.kind === "zoom");
  return { visible: active.filter((s) => s.kind !== "zoom"), zoom: zooms.length ? zooms[zooms.length - 1] : null };
}

/** Parses the slides.animations column (JSON text) without throwing. */
export function parseAnimations(text: unknown): AnimStep[] {
  if (Array.isArray(text)) return text as AnimStep[];
  if (typeof text !== "string" || !text) return [];
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
