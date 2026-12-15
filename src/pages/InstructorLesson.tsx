import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api";
import MediaField from "./admin/MediaField";

// Instructor tools for one lesson: quiz questions (including lesion circles) and the voice-over.
export default function InstructorLesson() {
  const { id } = useParams();
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const load = () => api(`/api/admin/lessons/${id}`).then(setD);
  useEffect(() => { load(); }, [id]);
  if (!d) return <div className="loading">Loading…</div>;
  const synced = d.slides.filter((s: any) => s.audio_start != null).length;
  const animated = d.slides.filter((s: any) => s.animations?.length).length;
  const animSteps = d.slides.reduce((n: number, s: any) => n + (s.animations?.length ?? 0), 0);

  const setAudio = async (key: string | null) => {
    await api(`/api/admin/lessons/${id}`, { method: "PUT", body: { audio_key: key } });
    setMsg("Voice-over saved");
    setTimeout(() => setMsg(""), 2000);
    load();
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link to="/instructor">Instructor</Link> › Edit lesson</p>
          <h1>{d.lesson.title}</h1>
        </div>
        <div className="row gap">
          <Link className="btn" to={`/lesson/${id}`}>Preview</Link>
          <Link className="btn btn-primary" to={`/present/${id}`}>Present</Link>
        </div>
      </div>

      <section className="card form">
        <h3>Voice-over</h3>
        <div className="grid2">
          <MediaField label="Recording for the whole lesson" accept="audio/*" value={d.lesson.audio_key} onChange={setAudio} />
          <div className="voice-help">
            <p className="small muted">{synced} of {d.slides.length} slides are matched to the recording.</p>
            <Link className={`btn btn-sm ${d.lesson.audio_key ? "" : "disabled"}`} to={`/instructor/edit/lessons/${id}/voice`}>Sync voice-over to slides</Link>
            {msg && <span className="saved">✓ {msg}</span>}
          </div>
        </div>
      </section>

      <section className="card form" style={{ marginTop: 18 }}>
        <div className="section-row">
          <h3>Slide animations</h3>
          <Link className="btn btn-sm btn-primary" to={`/instructor/edit/lessons/${id}/animations`}>Edit animations</Link>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Fade-ins, arrows, zooms and pulsing rings that play on the slide images in time with the voice-over.{" "}
          {animSteps ? `${animSteps} step${animSteps === 1 ? "" : "s"} on ${animated} slide${animated === 1 ? "" : "s"}.` : "None yet."}
        </p>
      </section>

      <section className="card" style={{ marginTop: 18 }}>
        <div className="section-row">
          <h3>Quiz questions ({d.questions.length})</h3>
          <Link className="btn btn-sm btn-primary" to={`/instructor/edit/questions/new?lesson=${id}&position=${d.questions.length}`}>+ Add question</Link>
        </div>
        <table className="table">
          <thead><tr><th>#</th><th>Question</th><th>Type</th><th>In exam</th><th /></tr></thead>
          <tbody>
            {d.questions.map((q: any, i: number) => (
              <tr key={q.id}>
                <td>{i + 1}</td>
                <td>{q.prompt}</td>
                <td>{q.type === "mcq" ? "Multiple choice" : q.type === "scale" ? "Scale" : `Click lesion (${q.data.targets?.length ?? 0} circles)`}</td>
                <td>{q.exam_eligible ? "Yes" : "No"}</td>
                <td><Link className="btn btn-sm" to={`/instructor/edit/questions/${q.id}`}>{q.type === "hotspot" ? "Edit circles" : "Edit"}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Removing questions, slides or lessons is done by the course administrator.</p>
      </section>
    </div>
  );
}
