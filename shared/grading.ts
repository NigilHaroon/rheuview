// Question types, answer keys and grading. Shared by the API (authoritative grading)
// and the app (drawing feedback). Coordinates are normalised to the image:
// x = px / width, y = px / height, and a circle radius r is a fraction of image width.

export type McqData = {
  options: { id: string; text: string }[];
  correct: string[];
  multiple?: boolean;
};

export type ScaleData = {
  min: number;
  max: number;
  minLabel?: string;
  maxLabel?: string;
  correct: number;
  tolerance?: number;
};

export type HotspotTarget = { id: string; x: number; y: number; r: number; label?: string };

export type HotspotData = {
  targets: HotspotTarget[];
  /** Image height / width, needed so circles stay round on non-square images. */
  aspect: number;
  /** How many targets must be found. Defaults to all of them. */
  required?: number;
  /** How many clicks the learner may place. Defaults to the number of targets. */
  maxClicks?: number;
};

export type QuestionType = "mcq" | "scale" | "hotspot";
export type QuestionData = McqData | ScaleData | HotspotData;

export type McqAnswer = { selected: string[] };
export type ScaleAnswer = { value: number };
export type HotspotAnswer = { clicks: { x: number; y: number }[] };
export type Answer = McqAnswer | ScaleAnswer | HotspotAnswer;

export type GradeResult = {
  correct: boolean;
  /** Hotspot only: which target ids were hit, and which clicks hit something. */
  hitTargets?: string[];
  clickHits?: (string | null)[];
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function hotspotDistance(
  click: { x: number; y: number },
  target: { x: number; y: number },
  aspect: number,
): number {
  const dx = click.x - target.x;
  const dy = (click.y - target.y) * aspect;
  return Math.sqrt(dx * dx + dy * dy);
}

export function requiredHits(data: HotspotData): number {
  const n = data.targets.length;
  const req = data.required ?? n;
  return Math.max(1, Math.min(n, req));
}

export function maxClicks(data: HotspotData): number {
  return Math.max(requiredHits(data), data.maxClicks ?? data.targets.length);
}

export function gradeHotspot(data: HotspotData, answer: HotspotAnswer | undefined): GradeResult {
  const clicks = (answer?.clicks ?? [])
    .filter((c) => Number.isFinite(c?.x) && Number.isFinite(c?.y))
    .slice(0, maxClicks(data))
    .map((c) => ({ x: clamp01(c.x), y: clamp01(c.y) }));
  const aspect = data.aspect > 0 ? data.aspect : 1;
  const hit = new Set<string>();
  const clickHits: (string | null)[] = clicks.map((c) => {
    // A click counts for the nearest target whose circle contains it and that is not already found.
    let best: HotspotTarget | null = null;
    let bestD = Infinity;
    for (const t of data.targets) {
      const d = hotspotDistance(c, t, aspect);
      if (d <= t.r && !hit.has(t.id) && d < bestD) {
        best = t;
        bestD = d;
      }
    }
    if (best) {
      hit.add(best.id);
      return best.id;
    }
    return null;
  });
  return {
    correct: hit.size >= requiredHits(data),
    hitTargets: [...hit],
    clickHits,
  };
}

export function gradeMcq(data: McqData, answer: McqAnswer | undefined): GradeResult {
  const selected = new Set(answer?.selected ?? []);
  const correct = new Set(data.correct);
  if (selected.size !== correct.size) return { correct: false };
  for (const s of selected) if (!correct.has(s)) return { correct: false };
  return { correct: correct.size > 0 };
}

export function gradeScale(data: ScaleData, answer: ScaleAnswer | undefined): GradeResult {
  const v = answer?.value;
  if (typeof v !== "number" || !Number.isFinite(v)) return { correct: false };
  return { correct: Math.abs(v - data.correct) <= (data.tolerance ?? 0) };
}

export function grade(type: QuestionType, data: QuestionData, answer: unknown): GradeResult {
  switch (type) {
    case "mcq":
      return gradeMcq(data as McqData, answer as McqAnswer);
    case "scale":
      return gradeScale(data as ScaleData, answer as ScaleAnswer);
    case "hotspot":
      return gradeHotspot(data as HotspotData, answer as HotspotAnswer);
  }
}

/** Strip the answer key so a question can be sent to a learner before they answer. */
export function publicData(type: QuestionType, data: QuestionData): Record<string, unknown> {
  switch (type) {
    case "mcq": {
      const d = data as McqData;
      return { options: d.options, multiple: !!d.multiple || d.correct.length > 1 };
    }
    case "scale": {
      const d = data as ScaleData;
      return { min: d.min, max: d.max, minLabel: d.minLabel ?? "", maxLabel: d.maxLabel ?? "" };
    }
    case "hotspot": {
      const d = data as HotspotData;
      return { aspect: d.aspect, required: requiredHits(d), maxClicks: maxClicks(d), targetCount: d.targets.length };
    }
  }
}

/** Basic validation of admin-entered question data. Returns an error message or null. */
export function validateQuestionData(type: QuestionType, data: any): string | null {
  if (!data || typeof data !== "object") return "Missing question data";
  if (type === "mcq") {
    if (!Array.isArray(data.options) || data.options.length < 2) return "Add at least two options";
    const ids = new Set(data.options.map((o: any) => o.id));
    if (!Array.isArray(data.correct) || data.correct.length === 0) return "Mark at least one correct option";
    if (data.correct.some((c: string) => !ids.has(c))) return "A correct answer does not match an option";
    return null;
  }
  if (type === "scale") {
    const { min, max, correct } = data;
    if (![min, max, correct].every((n) => typeof n === "number" && Number.isFinite(n))) return "Scale needs numbers";
    if (min >= max) return "Scale minimum must be below maximum";
    if (correct < min || correct > max) return "Correct value must be within the scale";
    return null;
  }
  if (type === "hotspot") {
    if (!Array.isArray(data.targets) || data.targets.length === 0) return "Draw at least one lesion circle";
    if (!(data.aspect > 0)) return "Image size unknown; reload the image";
    for (const t of data.targets) {
      if (![t.x, t.y, t.r].every((n) => typeof n === "number" && Number.isFinite(n))) return "Bad circle";
      if (t.r <= 0) return "Circle radius must be positive";
    }
    return null;
  }
  return "Unknown question type";
}
