import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, mediaUrl } from "../api";
import ImageViewer from "../components/ImageViewer";
import VoiceOver, { voicePref, type VoiceState } from "../components/VoiceOver";
import { slidePlayback, tapCount } from "../components/slideAnims";
import type { AnimStep } from "../../shared/animations";

export type Slide = {
  id: string;
  position: number;
  kind: "title" | "section" | "content" | "case";
  title: string;
  body: string;
  image_key: string | null;
  reveal_image_key: string | null;
  reveal_text: string;
  audio_start: number | null;
  audio_end: number | null;
  reveal_audio_start: number | null;
  reveal_audio_end: number | null;
  animations?: AnimStep[];
};

export type LessonData = {
  lesson: { id: string; title: string; region: string; topic: string; summary: string; author: string; audio_key: string | null; semester_id: string };
  semester: { id: string; title: string };
  slides: Slide[];
  questionCount: number;
};

export type Step = { i: number; reveal: boolean };

export function buildSteps(slides: Slide[]): Step[] {
  const steps: Step[] = [];
  slides.forEach((s, i) => {
    steps.push({ i, reveal: false });
    if (s.kind === "case" && (s.reveal_image_key || s.reveal_text)) steps.push({ i, reveal: true });
  });
  return steps;
}

/** Renders slide body text: blank-line paragraphs, "- " bullets, "1. " numbered items. */
export function Body({ text }: { text: string }) {
  if (!text.trim()) return null;
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <div className="body-text">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-•]\s+/.test(l)))
          return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^\s*[-•]\s+/, "")}</li>)}</ul>;
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l)))
          return <ol key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^\s*\d+[.)]\s+/, "")}</li>)}</ol>;
        return <p key={i}>{b}</p>;
      })}
    </div>
  );
}

export default function LessonPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const embed = params.has("embed");
  const [data, setData] = useState<LessonData | null>(null);
  const [error, setError] = useState("");
  const [step, setStepRaw] = useState(() => Number(params.get("step") ?? 0) || 0);
  // Animation taps shown on the current step (used when the voice-over is off).
  const [taps, setTaps] = useState(0);
  // Present mode's position on the animation timeline, when it is driving this embedded copy.
  const [forcedT, setForcedT] = useState<number | undefined>(undefined);
  const [voice, setVoice] = useState<VoiceState>(() => ({ enabled: embed ? false : voicePref(), playing: false, pos: 0, has: false }));

  useEffect(() => {
    api<LessonData>(`/api/lessons/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  const steps = useMemo(() => (data ? buildSteps(data.slides) : []), [data]);

  /** Go to a step, with its animations either not started yet or all shown (when stepping back). */
  const goTo = (n: number, at: "start" | "end" = "start") => {
    const st = steps[n];
    if (!st || !data) return;
    setForcedT(undefined);
    setStepRaw(n);
    setTaps(at === "end" ? tapCount(data.slides[st.i], st.reveal) : 0);
  };

  // Present mode drives the embedded app with postMessage.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      if (e.data?.type === "rv-step" && typeof e.data.step === "number") {
        setStepRaw(e.data.step);
        setForcedT(typeof e.data.animT === "number" ? e.data.animT : undefined);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    if (embed) return;
    const p = new URLSearchParams(params);
    p.set("step", String(step));
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const keys = useRef({ next: () => {}, back: () => {} });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") keys.current.next();
      if (e.key === "ArrowLeft") keys.current.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="loading">Loading lesson…</div>;
  if (!steps.length) return <div className="card empty">This lesson has no slides yet.</div>;

  const cur = steps[Math.min(step, steps.length - 1)];
  const slide = data.slides[cur.i];
  const isCase = slide.kind === "case";
  const revealed = cur.reveal;
  const last = step >= steps.length - 1;
  const audioSrc = data.lesson.audio_key ? mediaUrl(data.lesson.audio_key) : null;
  const caseNumber = data.slides.slice(0, cur.i + 1).filter((s) => s.kind === "case").length;
  const anim = slidePlayback(slide, revealed, voice, audioSrc, taps, forcedT);
  const next = () => {
    if (anim.pendingTaps > 0) setTaps(taps + 1);
    else if (!last) goTo(step + 1);
  };
  const back = () => {
    if (!anim.timed && forcedT === undefined && taps > 0) setTaps(taps - 1);
    else if (step > 0) goTo(step - 1, "end");
  };
  keys.current = { next, back };

  return (
    <div className={`lesson ${embed ? "lesson-embed" : ""}`}>
      {!embed && (
        <div className="lesson-top">
          <div className="crumbs">
            <Link to="/learn">{data.semester.title}</Link> <span>›</span> <span>{data.lesson.title}</span>
          </div>
          <VoiceOver
            src={audioSrc}
            start={revealed ? slide.reveal_audio_start : slide.audio_start}
            end={revealed ? slide.reveal_audio_end : slide.audio_end}
            cueKey={`${step}`}
            onState={setVoice}
          />
        </div>
      )}
      <div className="progress">
        <div style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>
      <div className="lesson-body">
        <div className="lesson-media">
          {slide.image_key ? (
            <ImageViewer
              key={slide.id}
              src={mediaUrl(slide.image_key)}
              revealSrc={slide.reveal_image_key ? mediaUrl(slide.reveal_image_key) : undefined}
              showRevealDefault={revealed}
              alt={slide.title}
              maxHeight={embed ? "48vh" : "70vh"}
              focus={anim.zoom}
              overlay={anim.overlay}
            />
          ) : (
            <div className={`text-slide kind-${slide.kind}`}>
              <h2>{slide.title}</h2>
              <Body text={slide.body} />
            </div>
          )}
        </div>
        <aside className="lesson-side">
          <div className="slide-kicker">
            {isCase ? `Case ${caseNumber}${revealed ? " · Answer" : ""}` : slide.kind === "section" ? "Section" : `Slide ${cur.i + 1} of ${data.slides.length}`}
          </div>
          {slide.image_key && <h2 className="slide-title">{slide.title}</h2>}
          {slide.image_key && <Body text={slide.body} />}
          {isCase && !revealed && (slide.reveal_text || slide.reveal_image_key) && (
            <div className="think">
              <strong>Think it through first.</strong> Zoom in, adjust the contrast, and commit to an answer before you reveal it.
            </div>
          )}
          {isCase && revealed && slide.reveal_text && (
            <div className="answer-box">
              <strong>Answer</strong>
              <Body text={slide.reveal_text} />
            </div>
          )}
          {embed && audioSrc && (
            <VoiceOver
              compact
              demo
              src={audioSrc}
              start={revealed ? slide.reveal_audio_start : slide.audio_start}
              end={revealed ? slide.reveal_audio_end : slide.audio_end}
              cueKey={`${step}`}
              onState={setVoice}
            />
          )}
          {anim.pendingTaps > 0 && (
            <div className="anim-taps" aria-label="Animation steps on this slide">
              {Array.from({ length: anim.groups }, (_, i) => <span key={i} className={i < taps ? "on" : ""} />)}
              <em>Tap Next to step through the highlights</em>
            </div>
          )}
          <div className="lesson-nav">
            <button className="btn" disabled={step === 0 && taps === 0} onClick={back}>← Back</button>
            {(!last || anim.pendingTaps > 0) && (
              <button className="btn btn-primary" onClick={next}>
                {anim.pendingTaps > 0 ? "Next ▸" : isCase && !revealed && steps[step + 1]?.reveal ? "Reveal answer" : "Next →"}
              </button>
            )}
            {last && anim.pendingTaps === 0 && data.questionCount > 0 && !embed && (
              <button className="btn btn-accent" onClick={() => nav(`/lesson/${data.lesson.id}/quiz`)}>Take the quiz →</button>
            )}
            {last && anim.pendingTaps === 0 && !data.questionCount && !embed && <Link className="btn btn-primary" to="/learn">Finish</Link>}
          </div>
          <div className="step-count muted small">Step {step + 1} of {steps.length} · use ← → keys</div>
        </aside>
      </div>
      {!embed && (
        <div className="filmstrip">
          {data.slides.map((s, i) => {
            const firstStep = steps.findIndex((st) => st.i === i);
            return (
              <button key={s.id} className={`thumb ${cur.i === i ? "on" : ""}`} onClick={() => goTo(firstStep)} title={s.title}>
                {s.image_key ? <img src={mediaUrl(s.image_key)} alt="" loading="lazy" /> : <span>{s.title || `Slide ${i + 1}`}</span>}
                {s.kind === "case" && <em>Case</em>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
