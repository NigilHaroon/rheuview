import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api, fmtTime, mediaUrl } from "../../api";
import MediaField from "./MediaField";

const KINDS = [
  ["content", "Teaching slide"],
  ["case", "Case (question + reveal)"],
  ["section", "Section divider"],
  ["title", "Title slide"],
];

function SlideForm({ slide, onSaved, onCancel }: { slide: any; onSaved: () => void; onCancel: () => void }) {
  const [s, setS] = useState(slide);
  const [error, setError] = useState("");
  const set = (k: string, v: any) => setS((x: any) => ({ ...x, [k]: v }));
  const save = async () => {
    setError("");
    try {
      const body = { ...s };
      delete body.id;
      if (slide.id) await api(`/api/admin/slides/${slide.id}`, { method: "PUT", body });
      else await api("/api/admin/slides", { body });
      onSaved();
    } catch (e: any) { setError(e.message); }
  };
  return (
    <div className="slide-form form">
      <div className="grid2">
        <label>Type
          <select value={s.kind} onChange={(e) => set("kind", e.target.value)}>
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Title<input value={s.title} onChange={(e) => set("title", e.target.value)} /></label>
      </div>
      <label>Text <span className="muted small">(blank line = new paragraph, "- " for bullets, "1. " for numbered)</span>
        <textarea rows={4} value={s.body} onChange={(e) => set("body", e.target.value)} />
      </label>
      <div className="grid2">
        <MediaField label="Image" value={s.image_key} onChange={(k) => set("image_key", k)} />
        {s.kind === "case" && <MediaField label="Annotated answer image (revealed)" value={s.reveal_image_key} onChange={(k) => set("reveal_image_key", k)} />}
      </div>
      {s.kind === "case" && (
        <label>Answer text (shown on reveal)<textarea rows={3} value={s.reveal_text} onChange={(e) => set("reveal_text", e.target.value)} /></label>
      )}
      <label>Instructor notes (not shown to learners)<textarea rows={2} value={s.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      {error && <div className="error">{error}</div>}
      <div className="row gap">
        <button className="btn btn-primary" onClick={save}>Save slide</button>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function LessonEditor() {
  const { id } = useParams();
  const [d, setD] = useState<any>(null);
  const [sems, setSems] = useState<any[]>([]);
  const [lesson, setLesson] = useState<any>(null);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    const r = await api(`/api/admin/lessons/${id}`);
    setD(r);
    setLesson(r.lesson);
  };
  useEffect(() => { load(); api("/api/semesters").then((r) => setSems(r.semesters)); }, [id]);

  if (!d || !lesson) return <div className="loading">Loading…</div>;
  const set = (k: string, v: any) => setLesson((x: any) => ({ ...x, [k]: v }));

  const saveLesson = async () => {
    setError("");
    try {
      const { id: _id, ...body } = lesson;
      await api(`/api/admin/lessons/${id}`, { method: "PUT", body });
      setSaved("Saved");
      setTimeout(() => setSaved(""), 2000);
    } catch (e: any) { setError(e.message); }
  };

  const move = async (table: "slides" | "questions", list: any[], i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const ids = list.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api("/api/admin/reorder", { body: { table, ids } });
    load();
  };

  const del = async (table: "slides" | "questions", item: any) => {
    if (!window.confirm(`Delete this ${table === "slides" ? "slide" : "question"}? It can't be undone.`)) return;
    await api(`/api/admin/${table}/${item.id}`, { method: "DELETE" });
    load();
  };

  const newSlide = { lesson_id: id, kind: "content", title: "", body: "", image_key: null, reveal_image_key: null, reveal_text: "", notes: "", position: d.slides.length };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link to="/admin">Content</Link> › Lesson</p>
          <h1>{lesson.title}</h1>
        </div>
        <div className="row gap">
          <a className="btn" href={`/lesson/${id}`} target="_blank" rel="noreferrer">Preview ↗</a>
          <a className="btn" href={`/present/${id}`} target="_blank" rel="noreferrer">Present ↗</a>
        </div>
      </div>

      <section className="card form">
        <h3>Lesson details</h3>
        <div className="grid2">
          <label>Title<input value={lesson.title} onChange={(e) => set("title", e.target.value)} /></label>
          <label>Semester
            <select value={lesson.semester_id} onChange={(e) => set("semester_id", e.target.value)}>
              {sems.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </label>
          <label>Anatomic region<input value={lesson.region} onChange={(e) => set("region", e.target.value)} placeholder="e.g. Hand & wrist" /></label>
          <label>Disease or topic<input value={lesson.topic} onChange={(e) => set("topic", e.target.value)} placeholder="e.g. Inflammatory arthritis" /></label>
          <label>Author<input value={lesson.author} onChange={(e) => set("author", e.target.value)} /></label>
          <label>Quiz pass mark (%)<input type="number" min={0} max={100} value={lesson.pass_percent} onChange={(e) => set("pass_percent", Number(e.target.value))} /></label>
        </div>
        <label>Summary<textarea rows={2} value={lesson.summary} onChange={(e) => set("summary", e.target.value)} /></label>
        <div className="grid2">
          <MediaField label="Voice-over recording (one file for the whole lesson)" accept="audio/*" value={lesson.audio_key} onChange={(k) => set("audio_key", k)} />
          <div className="voice-help">
            <p className="small muted">After uploading, save, then match each slide to its part of the recording.</p>
            <Link className="btn btn-sm" to={`/admin/lessons/${id}/voice`}>Sync voice-over to slides</Link>
            <Link className="btn btn-sm" to={`/admin/lessons/${id}/animations`}>Slide animations</Link>
          </div>
        </div>
        <label className="check"><input type="checkbox" checked={!!lesson.published} onChange={(e) => set("published", e.target.checked ? 1 : 0)} /> Published (visible to learners)</label>
        {error && <div className="error">{error}</div>}
        <div className="row gap"><button className="btn btn-primary" onClick={saveLesson}>Save details</button>{saved && <span className="saved">✓ {saved}</span>}</div>
      </section>

      <section className="card">
        <div className="section-row">
          <h3>Slides ({d.slides.length})</h3>
          <button className="btn btn-sm btn-primary" onClick={() => setOpen("new")}>+ Add slide</button>
        </div>
        {open === "new" && <SlideForm slide={newSlide} onSaved={() => { setOpen(null); load(); }} onCancel={() => setOpen(null)} />}
        <div className="slide-list">
          {d.slides.map((s: any, i: number) => (
            <div key={s.id} className="slide-item">
              <div className="slide-row">
                <span className="slide-idx">{i + 1}</span>
                {s.image_key ? <img src={mediaUrl(s.image_key)} alt="" loading="lazy" /> : <div className="noimg">{s.kind}</div>}
                <div className="slide-info">
                  <strong>{s.title || <em className="muted">Untitled</em>}</strong>
                  <span className="muted small">
                    {KINDS.find((k) => k[0] === s.kind)?.[1]}
                    {s.audio_start != null ? ` · 🎙 ${fmtTime(s.audio_start)}–${fmtTime(s.audio_end)}` : ""}
                    {s.reveal_image_key ? " · has answer image" : ""}
                  </span>
                </div>
                <div className="nowrap">
                  <button className="btn btn-sm btn-ghost" onClick={() => move("slides", d.slides, i, -1)}>↑</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => move("slides", d.slides, i, 1)}>↓</button>
                  <button className="btn btn-sm" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? "Close" : "Edit"}</button>
                  <button className="btn btn-sm btn-danger" onClick={() => del("slides", s)}>Delete</button>
                </div>
              </div>
              {open === s.id && <SlideForm slide={s} onSaved={() => { setOpen(null); load(); }} onCancel={() => setOpen(null)} />}
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="section-row">
          <h3>Quiz questions ({d.questions.length})</h3>
          <Link className="btn btn-sm btn-primary" to={`/admin/questions/new?lesson=${id}&position=${d.questions.length}`}>+ Add question</Link>
        </div>
        <table className="table">
          <thead><tr><th>#</th><th>Question</th><th>Type</th><th>In exam</th><th /></tr></thead>
          <tbody>
            {d.questions.map((q: any, i: number) => (
              <tr key={q.id}>
                <td>{i + 1}</td>
                <td><Link to={`/admin/questions/${q.id}`}>{q.prompt}</Link></td>
                <td>{q.type === "mcq" ? "Multiple choice" : q.type === "scale" ? "Scale" : `Click lesion (${q.data.targets?.length ?? 0})`}</td>
                <td>{q.exam_eligible ? "Yes" : "No"}</td>
                <td className="nowrap">
                  <button className="btn btn-sm btn-ghost" onClick={() => move("questions", d.questions, i, -1)}>↑</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => move("questions", d.questions, i, 1)}>↓</button>
                  <Link className="btn btn-sm" to={`/admin/questions/${q.id}`}>Edit</Link>
                  <button className="btn btn-sm btn-danger" onClick={() => del("questions", q)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
