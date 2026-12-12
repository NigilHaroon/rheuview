import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, fmtTime, mediaUrl, parseTime } from "../../api";
import { useEditBase } from "./base";

// Match each slide (and each case's reveal step) to a stretch of the lesson's single narration file.
type Seg = { slideId: string; field: "audio" | "reveal_audio"; label: string; start: number | null; end: number | null; thumb: string | null };

export default function VoiceSync() {
  const { id } = useParams();
  const base = useEditBase();
  const [lesson, setLesson] = useState<any>(null);
  const [segs, setSegs] = useState<Seg[]>([]);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    api(`/api/admin/lessons/${id}`).then((r) => {
      setLesson(r.lesson);
      const list: Seg[] = [];
      r.slides.forEach((s: any, i: number) => {
        list.push({ slideId: s.id, field: "audio", label: `${i + 1}. ${s.title || s.kind}`, start: s.audio_start, end: s.audio_end, thumb: s.image_key });
        if (s.kind === "case") list.push({ slideId: s.id, field: "reveal_audio", label: `${i + 1}. ${s.title || "Case"} · answer`, start: s.reveal_audio_start, end: s.reveal_audio_end, thumb: s.reveal_image_key || s.image_key });
      });
      setSegs(list);
    });
  }, [id]);

  useEffect(() => {
    if (stopAt != null && t >= stopAt) { audio.current?.pause(); setStopAt(null); }
  }, [t, stopAt]);

  const upd = (i: number, patch: Partial<Seg>) => { setSegs((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };

  const markStart = (i: number) => {
    // Setting a start also closes the previous segment, so you can tap through the talk in one pass.
    setSegs((s) => s.map((x, j) => (j === i ? { ...x, start: round(t) } : j === i - 1 && (x.end == null || x.end > t || x.end < (x.start ?? 0)) ? { ...x, end: round(t) } : x)));
    setDirty(true);
  };

  const preview = (sg: Seg) => {
    if (!audio.current || sg.start == null) return;
    audio.current.currentTime = sg.start;
    setStopAt(sg.end);
    audio.current.play();
  };

  const save = async () => {
    const bySlide = new Map<string, any>();
    for (const sg of segs) {
      const b = bySlide.get(sg.slideId) ?? {};
      b[`${sg.field}_start`] = sg.start;
      b[`${sg.field}_end`] = sg.end;
      bySlide.set(sg.slideId, b);
    }
    await Promise.all([...bySlide].map(([sid, body]) => api(`/api/admin/slides/${sid}`, { method: "PUT", body })));
    setDirty(false);
    setMsg("Saved");
    setTimeout(() => setMsg(""), 2000);
  };

  if (!lesson) return <div className="loading">Loading…</div>;
  if (!lesson.audio_key)
    return <div className="page"><div className="card empty">Upload a voice-over recording on the <Link to={`${base}/lessons/${id}`}>lesson page</Link> first.</div></div>;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link to={base === "/admin" ? "/admin" : "/instructor"}>{base === "/admin" ? "Content" : "Instructor"}</Link> › <Link to={`${base}/lessons/${id}`}>{lesson.title}</Link> › Voice-over</p>
          <h1>Sync voice-over to slides</h1>
        </div>
        <div className="row gap">{msg && <span className="saved">✓ {msg}</span>}<button className="btn btn-primary" disabled={!dirty} onClick={save}>Save timings</button></div>
      </div>
      <div className="card sync-player">
        <audio ref={audio} src={mediaUrl(lesson.audio_key)} controls preload="metadata" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} />
        <div className="sync-now">Now at <b>{fmtTime(t)}</b> of {fmtTime(dur)}</div>
        <div className="row gap">
          <button className="btn btn-sm" onClick={() => audio.current && (audio.current.currentTime -= 5)}>−5s</button>
          <button className="btn btn-sm" onClick={() => audio.current && (audio.current.currentTime += 5)}>+5s</button>
          <button className="btn btn-sm" onClick={() => audio.current && (audio.current.currentTime += 30)}>+30s</button>
        </div>
        <p className="small muted">Play the recording and press <b>Start here</b> as the speaker moves to each slide. That also ends the previous slide. Fine-tune by typing times as m:ss.</p>
      </div>
      <div className="card">
        <table className="table sync-table">
          <thead><tr><th /><th>Slide</th><th>Start</th><th>End</th><th /></tr></thead>
          <tbody>
            {segs.map((sg, i) => {
              const active = sg.start != null && t >= sg.start && (sg.end == null || t < sg.end);
              return (
                <tr key={sg.slideId + sg.field} className={active ? "active" : ""}>
                  <td>{sg.thumb && <img src={mediaUrl(sg.thumb)} alt="" className="sync-thumb" loading="lazy" />}</td>
                  <td>{sg.label}</td>
                  <td><TimeInput value={sg.start} onChange={(v) => upd(i, { start: v })} /></td>
                  <td><TimeInput value={sg.end} onChange={(v) => upd(i, { end: v })} /></td>
                  <td className="nowrap">
                    <button className="btn btn-sm btn-primary" onClick={() => markStart(i)}>Start here</button>
                    <button className="btn btn-sm" onClick={() => upd(i, { end: round(t) })}>End here</button>
                    <button className="btn btn-sm btn-ghost" disabled={sg.start == null} onClick={() => preview(sg)}>▶</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => upd(i, { start: null, end: null })}>Clear</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;

function TimeInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value == null ? "" : fmtTime(value));
  useEffect(() => setText(value == null ? "" : fmtTime(value)), [value]);
  return (
    <input className="time-input" value={text} placeholder="m:ss" onChange={(e) => setText(e.target.value)} onBlur={() => onChange(parseTime(text))} />
  );
}
