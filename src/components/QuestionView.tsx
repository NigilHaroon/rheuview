import { mediaUrl } from "../api";
import ImageViewer, { type Point } from "./ImageViewer";
import type { HotspotData, McqData, ScaleData } from "../../shared/grading";

export type PublicQuestion = {
  id: string;
  type: "mcq" | "scale" | "hotspot";
  prompt: string;
  image_key: string | null;
  data: any;
};

export type ReviewItem = {
  questionId: string;
  type: "mcq" | "scale" | "hotspot";
  prompt: string;
  image_key: string | null;
  reveal_image_key: string | null;
  explanation: string;
  key: any;
  answer: any;
  correct: boolean;
  hitTargets?: string[];
  clickHits?: (string | null)[];
};

export function isAnswered(q: PublicQuestion, a: any): boolean {
  if (!a) return false;
  if (q.type === "mcq") return (a.selected?.length ?? 0) > 0;
  if (q.type === "scale") return typeof a.value === "number";
  return (a.clicks?.length ?? 0) > 0;
}

export function AnswerQuestion({ q, answer, onChange }: { q: PublicQuestion; answer: any; onChange: (a: any) => void }) {
  return (
    <div className="question">
      <p className="q-prompt">{q.prompt}</p>
      {q.type === "hotspot" && q.image_key && (
        <>
          <p className="q-hint">
            {q.data.required > 1
              ? `Click on ${q.data.required} lesions${q.data.maxClicks > q.data.required ? ` (up to ${q.data.maxClicks} markers)` : ""}.`
              : q.data.maxClicks > 1
                ? `Click on the lesion (up to ${q.data.maxClicks} markers).`
                : "Click on the lesion."}{" "}
            Tap a marker to remove it. Zoom and pan to look closely.
          </p>
          <ImageViewer
            src={mediaUrl(q.image_key)}
            mode="answer"
            maxHeight="64vh"
            clicks={answer?.clicks ?? []}
            maxClicks={q.data.maxClicks}
            onClicksChange={(clicks: Point[]) => onChange({ clicks })}
          />
          <div className="q-count">
            {(answer?.clicks?.length ?? 0)} of {q.data.maxClicks} marker{q.data.maxClicks > 1 ? "s" : ""} placed
            {(answer?.clicks?.length ?? 0) > 0 && (
              <button type="button" className="link" onClick={() => onChange({ clicks: [] })}>Clear</button>
            )}
          </div>
        </>
      )}
      {q.type !== "hotspot" && q.image_key && <ImageViewer src={mediaUrl(q.image_key)} maxHeight="55vh" />}
      {q.type === "mcq" && (
        <div className="mcq">
          {q.data.multiple && <p className="q-hint">Select all that apply.</p>}
          {q.data.options.map((o: { id: string; text: string }, i: number) => {
            const sel: string[] = answer?.selected ?? [];
            const on = sel.includes(o.id);
            return (
              <button
                type="button"
                key={o.id}
                className={`mcq-opt ${on ? "on" : ""}`}
                onClick={() =>
                  onChange({ selected: q.data.multiple ? (on ? sel.filter((s) => s !== o.id) : [...sel, o.id]) : [o.id] })
                }
              >
                <span className="mcq-letter">{String.fromCharCode(65 + i)}</span>
                <span>{o.text}</span>
              </button>
            );
          })}
        </div>
      )}
      {q.type === "scale" && <ScaleInput data={q.data} value={answer?.value} onChange={(value) => onChange({ value })} />}
    </div>
  );
}

function ScaleInput({ data, value, onChange, correct, tolerance }: {
  data: { min: number; max: number; minLabel?: string; maxLabel?: string };
  value?: number;
  onChange?: (v: number) => void;
  correct?: number;
  tolerance?: number;
}) {
  const nums: number[] = [];
  for (let i = data.min; i <= data.max; i++) nums.push(i);
  return (
    <div className="scale">
      <div className="scale-row">
        {nums.map((n) => {
          const isCorrect = correct != null && Math.abs(n - correct) <= (tolerance ?? 0);
          return (
            <button
              type="button"
              key={n}
              disabled={!onChange}
              className={`scale-n ${value === n ? "on" : ""} ${isCorrect ? "correct" : ""} ${correct != null && value === n && !isCorrect ? "wrong" : ""}`}
              onClick={() => onChange?.(n)}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="scale-labels">
        <span>{data.minLabel}</span>
        <span>{data.maxLabel}</span>
      </div>
    </div>
  );
}

export function ReviewQuestion({ item, index }: { item: ReviewItem; index: number }) {
  const key = item.key;
  return (
    <div className={`review ${item.correct ? "ok" : "bad"}`}>
      <div className="review-head">
        <span className="review-num">Q{index + 1}</span>
        <span className={`pill ${item.correct ? "pill-ok" : "pill-bad"}`}>{item.correct ? "Correct" : "Incorrect"}</span>
      </div>
      <p className="q-prompt">{item.prompt}</p>
      {item.type === "hotspot" && item.image_key && (
        <>
          <ImageViewer
            src={mediaUrl(item.image_key)}
            revealSrc={item.reveal_image_key ? mediaUrl(item.reveal_image_key) : undefined}
            mode="review"
            clicks={item.answer?.clicks ?? []}
            clickHits={item.clickHits}
            targets={(key as HotspotData).targets}
            hitTargets={item.hitTargets}
            maxHeight="60vh"
          />
          <p className="q-hint">
            You found {item.hitTargets?.length ?? 0} of {(key as HotspotData).targets.length} lesion
            {(key as HotspotData).targets.length > 1 ? "s" : ""}
            {(key as HotspotData).required && (key as HotspotData).required! < (key as HotspotData).targets.length
              ? ` (${(key as HotspotData).required} needed)`
              : ""}
            . Green circles mark the correct areas.
          </p>
        </>
      )}
      {item.type !== "hotspot" && item.image_key && (
        <ImageViewer
          src={mediaUrl(item.image_key)}
          revealSrc={item.reveal_image_key ? mediaUrl(item.reveal_image_key) : undefined}
          maxHeight="45vh"
          compact
        />
      )}
      {item.type === "mcq" && (
        <div className="mcq">
          {(key as McqData).options.map((o, i) => {
            const chosen = (item.answer?.selected ?? []).includes(o.id);
            const right = (key as McqData).correct.includes(o.id);
            return (
              <div key={o.id} className={`mcq-opt static ${right ? "correct" : ""} ${chosen && !right ? "wrong" : ""} ${chosen ? "on" : ""}`}>
                <span className="mcq-letter">{String.fromCharCode(65 + i)}</span>
                <span>{o.text}</span>
                {chosen && <span className="mcq-tag">Your answer</span>}
              </div>
            );
          })}
        </div>
      )}
      {item.type === "scale" && (
        <>
          <ScaleInput data={key as ScaleData} value={item.answer?.value} correct={(key as ScaleData).correct} tolerance={(key as ScaleData).tolerance} />
          <p className="q-hint">
            Correct answer: {(key as ScaleData).correct}
            {(key as ScaleData).tolerance ? ` (±${(key as ScaleData).tolerance} accepted)` : ""}. Your answer: {item.answer?.value ?? "none"}.
          </p>
        </>
      )}
      {item.explanation && (
        <div className="explain">
          <strong>Teaching point</strong>
          <p>{item.explanation}</p>
        </div>
      )}
    </div>
  );
}
