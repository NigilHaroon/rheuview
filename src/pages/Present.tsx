import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, mediaUrl } from "../api";
import ImageViewer from "../components/ImageViewer";
import VoiceOver, { voicePref, type VoiceState } from "../components/VoiceOver";
import { slidePlayback, tapCount } from "../components/slideAnims";
import { Body, buildSteps, type LessonData } from "./LessonPage";
import { Logo } from "../components/Layout";

// Teaching mode: the lesson as full-screen slides, with a live phone-sized copy of the app beside it
// that follows the presenter so the class can see exactly what they'll use.

export default function Present() {
  const { lessonId } = useParams();
  const [data, setData] = useState<LessonData | null>(null);
  const [step, setStepRaw] = useState(0);
  const [taps, setTaps] = useState(0);
  const [voice, setVoice] = useState<VoiceState>(() => ({ enabled: voicePref(), playing: false, pos: 0, has: false }));
  const [demo, setDemo] = useState(true);
  const [demoTab, setDemoTab] = useState<"lesson" | "quiz">("lesson");
  const [blank, setBlank] = useState(false);
  const [follow, setFollow] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => { api<LessonData>(`/api/lessons/${lessonId}`).then(setData); }, [lessonId]);
  const steps = useMemo(() => (data ? buildSteps(data.slides) : []), [data]);
  const cur = steps.length ? steps[Math.min(step, steps.length - 1)] : null;
  const audioSrc = data?.lesson.audio_key ? mediaUrl(data.lesson.audio_key) : null;
  const anim = cur && data ? slidePlayback(data.slides[cur.i], cur.reveal, voice, audioSrc, taps) : null;
  // The phone demo mirrors the slide and its animations; send the timeline position in 0.1 s steps.
  const animT = anim ? (Number.isFinite(anim.t) ? Math.round(anim.t * 10) / 10 : anim.t) : undefined;

  const goTo = (n: number, at: "start" | "end" = "start") => {
    const st = steps[n];
    if (!st || !data) return;
    setStepRaw(n);
    setTaps(at === "end" ? tapCount(data.slides[st.i], st.reveal) : 0);
  };
  const next = () => {
    if (anim && anim.pendingTaps > 0) setTaps(taps + 1);
    else if (step < steps.length - 1) goTo(step + 1);
  };
  const back = () => {
    if (anim && !anim.timed && taps > 0) setTaps(taps - 1);
    else if (step > 0) goTo(step - 1, "end");
  };
  const keys = useRef({ next, back });
  keys.current = { next, back };

  const sendStep = () => frame.current?.contentWindow?.postMessage({ type: "rv-step", step, animT }, location.origin);
  useEffect(() => {
    if (follow && demoTab === "lesson") sendStep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, follow, demoTab, animT]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); keys.current.next(); }
      if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); keys.current.back(); }
      if (e.key.toLowerCase() === "b") setBlank((v) => !v);
      if (e.key.toLowerCase() === "d") setDemo((v) => !v);
      if (e.key.toLowerCase() === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!data) return <div className="present loading">Loading…</div>;
  if (!cur || !anim) return <div className="present loading">This lesson has no slides.</div>;
  const slide = data.slides[cur.i];
  const revealed = cur.reveal;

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
            focus={anim.zoom}
            overlay={anim.overlay}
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
              onLoad={() => follow && sendStep()}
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
        <button className="btn btn-sm" disabled={step === 0 && taps === 0} onClick={back}>←</button>
        <span className="present-count">
          {step + 1} / {steps.length}{revealed ? " · answer" : ""}
          {anim.pendingTaps > 0 || (!anim.timed && anim.groups > 0) ? ` · ✦ ${taps}/${anim.groups}` : ""}
        </span>
        <button className="btn btn-sm btn-primary" disabled={step >= steps.length - 1 && anim.pendingTaps === 0} onClick={next}>
          {anim.pendingTaps > 0 ? "✦" : slide.kind === "case" && !revealed && steps[step + 1]?.reveal ? "Reveal" : "→"}
        </button>
        <VoiceOver compact src={audioSrc} start={revealed ? slide.reveal_audio_start : slide.audio_start} end={revealed ? slide.reveal_audio_end : slide.audio_end} cueKey={`p${step}`} onState={setVoice} />
        <span className="spacer" />
        <button className={`btn btn-sm ${demo ? "on" : ""}`} onClick={() => setDemo(!demo)} title="Toggle demo (D)">📱 Demo</button>
        <button className="btn btn-sm" onClick={() => setBlank(!blank)} title="Blank screen (B)">Blank</button>
        <button className="btn btn-sm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} title="Full screen (F)">⛶</button>
      </div>
    </div>
  );
}
