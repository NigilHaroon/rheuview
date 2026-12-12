import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../api";

export default function Content() {
  const [sems, setSems] = useState<any[] | null>(null);
  const [editing, setEditing] = useState<any | null>(null);
  const [error, setError] = useState("");
  const nav = useNavigate();
  const load = () => api("/api/semesters").then((r) => setSems(r.semesters));
  useEffect(() => { load(); }, []);

  const save = async (s: any) => {
    setError("");
    try {
      const body = {
        title: s.title, description: s.description, published: !!s.published,
        exam_question_count: Number(s.exam_question_count) || 20, exam_pass_percent: Number(s.exam_pass_percent) || 70,
        exam_time_limit_min: s.exam_time_limit_min ? Number(s.exam_time_limit_min) : null,
        position: s.position ?? (sems?.length ?? 0),
      };
      if (s.id) await api(`/api/admin/semesters/${s.id}`, { method: "PUT", body });
      else await api("/api/admin/semesters", { body });
      setEditing(null);
      load();
    } catch (e: any) { setError(e.message); }
  };

  const del = async (kind: "semesters" | "lessons", id: string, title: string) => {
    const what = kind === "semesters" ? "semester and all its lessons, quizzes and scores" : "lesson, its slides and quiz questions";
    if (!window.confirm(`Delete "${title}"? This removes the ${what}. It can't be undone.`)) return;
    await api(`/api/admin/${kind}/${id}`, { method: "DELETE" });
    load();
  };

  const addLesson = async (semId: string, count: number) => {
    const r = await api("/api/admin/lessons", { body: { semester_id: semId, title: "New lesson", position: count } });
    nav(`/admin/lessons/${r.item.id}`);
  };

  const move = async (list: any[], i: number, dir: -1 | 1, table: string) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const ids = list.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api("/api/admin/reorder", { body: { table, ids } });
    load();
  };

  if (!sems) return <div className="loading">Loading…</div>;
  return (
    <div className="page">
      <div className="page-head">
        <div><p className="eyebrow">Admin</p><h1>Semesters and lessons</h1></div>
        <button className="btn btn-primary" onClick={() => setEditing({ title: "", description: "", published: 0, exam_question_count: 20, exam_pass_percent: 70 })}>+ New semester</button>
      </div>
      {editing && (
        <div className="card form edit-sem">
          <h3>{editing.id ? "Edit semester" : "New semester"}</h3>
          <label>Title<input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
          <label>Description<textarea rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></label>
          <div className="grid3">
            <label>Exam questions<input type="number" min={1} value={editing.exam_question_count} onChange={(e) => setEditing({ ...editing, exam_question_count: e.target.value })} /></label>
            <label>Exam pass mark (%)<input type="number" min={0} max={100} value={editing.exam_pass_percent} onChange={(e) => setEditing({ ...editing, exam_pass_percent: e.target.value })} /></label>
            <label>Time limit (minutes, optional)<input type="number" min={0} value={editing.exam_time_limit_min ?? ""} onChange={(e) => setEditing({ ...editing, exam_time_limit_min: e.target.value })} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={!!editing.published} onChange={(e) => setEditing({ ...editing, published: e.target.checked })} /> Published (visible to learners)</label>
          {error && <div className="error">{error}</div>}
          <div className="row gap"><button className="btn btn-primary" onClick={() => save(editing)}>Save</button><button className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button></div>
        </div>
      )}
      {sems.map((s, si) => (
        <section key={s.id} className="card admin-sem">
          <div className="admin-sem-head">
            <div>
              <h2>{s.title} <span className={`pill ${s.published ? "pill-ok" : "pill-draft"}`}>{s.published ? "Published" : "Draft"}</span></h2>
              <p className="muted small">Exam: {s.exam_question_count} questions, pass {s.exam_pass_percent}%{s.exam_time_limit_min ? `, ${s.exam_time_limit_min} min` : ""}</p>
            </div>
            <div className="row gap">
              <button className="btn btn-sm btn-ghost" onClick={() => move(sems, si, -1, "semesters")}>↑</button>
              <button className="btn btn-sm btn-ghost" onClick={() => move(sems, si, 1, "semesters")}>↓</button>
              <button className="btn btn-sm" onClick={() => setEditing(s)}>Edit</button>
              <button className="btn btn-sm btn-danger" onClick={() => del("semesters", s.id, s.title)}>Delete</button>
            </div>
          </div>
          <table className="table">
            <thead><tr><th>#</th><th>Lesson</th><th>Region</th><th>Topic</th><th>Slides</th><th>Questions</th><th>Status</th><th /></tr></thead>
            <tbody>
              {s.lessons.map((l: any, li: number) => (
                <tr key={l.id}>
                  <td>{li + 1}</td>
                  <td><Link to={`/admin/lessons/${l.id}`}>{l.title}</Link></td>
                  <td>{l.region}</td><td>{l.topic}</td><td>{l.slide_count}</td><td>{l.question_count}</td>
                  <td><span className={`pill ${l.published ? "pill-ok" : "pill-draft"}`}>{l.published ? "Published" : "Draft"}</span></td>
                  <td className="nowrap">
                    <button className="btn btn-sm btn-ghost" onClick={() => move(s.lessons, li, -1, "lessons")}>↑</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => move(s.lessons, li, 1, "lessons")}>↓</button>
                    <Link className="btn btn-sm" to={`/admin/lessons/${l.id}`}>Edit</Link>
                    <button className="btn btn-sm btn-danger" onClick={() => del("lessons", l.id, l.title)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn btn-sm" onClick={() => addLesson(s.id, s.lessons.length)}>+ Add lesson</button>
        </section>
      ))}
    </div>
  );
}
