import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, mediaUrl } from "../api";
import ImageViewer from "../components/ImageViewer";
import VoiceOver from "../components/VoiceOver";
import { Body, buildSteps, type LessonData } from "./LessonPage";
import { Logo } from "../components/Layout";

// Teaching mode: the lesson as full-screen slides, with a live phone-sized copy of the app beside it
// that follows the presenter so the class can see exactly what they'll use.

export default function Present() {
  const { lessonId } = useParams();
  const [data, setData] = useState<LessonData | null>(null);
  const [step, setStep] = useState(0);
  const [demo, setDemo] = useState(true);
  const [demoTab, setDemoTab] = useState<"lesson" | "quiz">("lesson");
  const [blank, setBlank] = useState(false);
  const [follow, setFollow] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => { api<LessonData>(`/api/lessons/${lessonId}`).then(setData); }, [lessonId]);
  const steps = useMemo(() => (data ? buildSteps(data.slides) : []), [data]);

  useEffect(() => {
    if (follow && demoTab === "lesson") frame.current?.contentWindow?.postMessage({ type: "rv-step", step }, location.origin);
  }, [step, follow, demoTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); setStep((s) => Math.min(steps.length - 1, s + 1)); }
      if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); setStep((s) => Math.max(0, s - 1)); }
      if (e.key.toLowerCase() === "b") setBlank((v) => !v);
      if (e.key.toLowerCase() === "d") setDemo((v) => !v);
      if (e.key.toLowerCase() === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length]);

  if (!data) return <div className="present loading">Loading…</div>;
  if (!steps.length) return <div className="present loading">This lesson has no slides.</div>;
  const cur = steps[Math.min(step, steps.length - 1)];
  const slide = data.slides[cur.i];
  const revealed = cur.reveal;
  const audioSrc = data.lesson.audio_key ? mediaUrl(data.lesson.audio_key) : null;

  return (
    <div className={`present ${demo ? "with-demo" : ""}`}>
      <div className="present-stage">
        {blank ? (
          <div className="present-blank" onClick={() => setBlank(false)} />
        ) : slide.image_key ? (
          <ImageViewer
            key={slide.id}
            src={mediaUrl(slide.image_key)}
            revealSrc={slide.reveal_image_key ? mediaUrl(slide.reveal_image_key) : undefined}
            showRevealDefault={revealed}
            height="100%"
          />
        ) : (
          <div className={`text-slide big kind-${slide.kind}`}>
            <h2>{slide.title}</h2>
            <Body text={slide.body} />
          </div>
        )}
        {!blank && revealed && slide.reveal_text && (
          <div className="present-caption"><Body text={slide.reveal_text} /></div>
        )}
      </div>

      {demo && (
        <aside className="present-demo">
          <div className="demo-head">
            <span>Live app demo</span>
            <div className="tabs tabs-mini">
              <button className={demoTab === "lesson" ? "on" : ""} onClick={() => setDemoTab("lesson")}>Lesson</button>
              <button className={demoTab === "quiz" ? "on" : ""} onClick={() => setDemoTab("quiz")}>Quiz</button>
            </div>
          </div>
          <div className="phone">
            <div className="phone-notch" />
            <iframe
              ref={frame}
              title="RheuView app"
              src={demoTab === "lesson" ? `/lesson/${data.lesson.id}?embed=1&step=${step}` : `/lesson/${data.lesson.id}/quiz?embed=1`}
              onLoad={() => frame.current?.contentWindow?.postMessage({ type: "rv-step", step }, location.origin)}
            />
          </div>
          <label className="demo-follow">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow my slides
          </label>
        </aside>
      )}

      <div className="present-bar">
        <Link to="/instructor" className="present-logo"><Logo small /></Link>
        <span className="present-title">{data.lesson.title}</span>
        <button className="btn btn-sm" disabled={step === 0} onClick={() => setStep(step - 1)}>←</button>
        <span className="present-count">{step + 1} / {steps.length}{revealed ? " · answer" : ""}</span>
        <button className="btn btn-sm btn-primary" disabled={step >= steps.length - 1} onClick={() => setStep(step + 1)}>
          {slide.kind === "case" && !revealed && steps[step + 1]?.reveal ? "Reveal" : "→"}
        </button>
        <VoiceOver compact src={audioSrc} start={revealed ? slide.reveal_audio_start : slide.audio_start} end={revealed ? slide.reveal_audio_end : slide.audio_end} cueKey={`p${step}`} />
        <span className="spacer" />
        <button className={`btn btn-sm ${demo ? "on" : ""}`} onClick={() => setDemo(!demo)} title="Toggle demo (D)">📱 Demo</button>
        <button className="btn btn-sm" onClick={() => setBlank(!blank)} title="Blank screen (B)">Blank</button>
        <button className="btn btn-sm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} title="Full screen (F)">⛶</button>
      </div>
    </div>
  );
}
