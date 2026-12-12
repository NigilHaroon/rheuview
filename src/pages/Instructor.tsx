import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, fmtDate } from "../api";

export default function Instructor() {
  const [d, setD] = useState<any>(null);
  const [tab, setTab] = useState<"learners" | "lessons" | "recent" | "present">("learners");
  const [sems, setSems] = useState<any[]>([]);
  useEffect(() => {
    api("/api/instructor/overview").then(setD);
    api("/api/semesters").then((r) => setSems(r.semesters));
  }, []);
  if (!d) return <div className="loading">Loading…</div>;
  return (
    <div className="page">
      <div className="page-head">
        <div><p className="eyebrow">Instructor</p><h1>Class progress</h1></div>
      </div>
      <div className="tabs tabs-line">
        <button className={tab === "learners" ? "on" : ""} onClick={() => setTab("learners")}>Learners ({d.learners.length})</button>
        <button className={tab === "lessons" ? "on" : ""} onClick={() => setTab("lessons")}>By lesson</button>
        <button className={tab === "recent" ? "on" : ""} onClick={() => setTab("recent")}>Recent attempts</button>
        <button className={tab === "present" ? "on" : ""} onClick={() => setTab("present")}>Lessons: present, quiz and voice-over</button>
      </div>
      <div className="card table-wrap">
        {tab === "learners" && (
          <table className="table">
            <thead><tr><th>Learner</th><th>Email</th><th>Attempts</th><th>Avg quiz</th><th>Best exam</th><th>Last active</th></tr></thead>
            <tbody>
              {d.learners.map((l: any) => (
                <tr key={l.id}>
                  <td>{l.name}</td><td>{l.email}</td><td>{l.attempts}</td>
                  <td>{l.avg_quiz != null ? `${l.avg_quiz}%` : "–"}</td>
                  <td>{l.best_exam != null ? `${l.best_exam}%` : "–"}</td>
                  <td>{l.last_activity ? fmtDate(l.last_activity) : "–"}</td>
                </tr>
              ))}
              {!d.learners.length && <tr><td colSpan={6} className="muted">No learners yet.</td></tr>}
            </tbody>
          </table>
        )}
        {tab === "lessons" && (
          <table className="table">
            <thead><tr><th>Lesson</th><th>Quiz attempts</th><th>Average</th><th>Passes</th></tr></thead>
            <tbody>
              {d.byLesson.map((l: any) => (
                <tr key={l.id}><td>{l.title}</td><td>{l.attempts}</td><td>{l.avg_percent != null ? `${l.avg_percent}%` : "–"}</td><td>{l.passes ?? 0}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "recent" && (
          <table className="table">
            <thead><tr><th>Date</th><th>Learner</th><th>Type</th><th>Lesson or semester</th><th>Score</th><th /></tr></thead>
            <tbody>
              {d.recent.map((r: any) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.created_at)}</td><td>{r.user_name}</td><td>{r.kind === "exam" ? "Exam" : "Quiz"}</td>
                  <td>{r.kind === "exam" ? r.semester_title : r.lesson_title}</td>
                  <td><span className={`pill ${r.passed ? "pill-ok" : "pill-bad"}`}>{r.percent}%</span></td>
                  <td><Link to={`/attempt/${r.id}`}>Review</Link></td>
                </tr>
              ))}
              {!d.recent.length && <tr><td colSpan={6} className="muted">No attempts yet.</td></tr>}
            </tbody>
          </table>
        )}
        {tab === "present" && (
          <table className="table">
            <thead><tr><th>Semester</th><th>Lesson</th><th /></tr></thead>
            <tbody>
              {sems.flatMap((s) => s.lessons.map((l: any) => (
                <tr key={l.id}><td>{s.title}</td><td>{l.title}</td><td className="nowrap"><Link className="btn btn-sm btn-primary" to={`/present/${l.id}`}>Present</Link> <Link className="btn btn-sm" to={`/instructor/edit/lessons/${l.id}`}>Edit quiz &amp; voice-over</Link></td></tr>
              )))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
