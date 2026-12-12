import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth, isStaff } from "../auth";

type Best = { best: number; passed: number; attempts: number } | null;
type Lesson = { id: string; title: string; region: string; topic: string; summary: string; published: number; slide_count: number; question_count: number; quiz: Best };
type Semester = { id: string; title: string; description: string; published: number; exam_question_count: number; exam_pass_percent: number; exam_time_limit_min: number | null; exam: Best; lessons: Lesson[] };

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<Semester[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ semesters: Semester[] }>("/api/semesters").then((r) => setData(r.semesters)).catch((e) => setError(e.message));
  }, []);
  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="loading">Loading…</div>;
  const staff = isStaff(user);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Welcome back, {user?.name.split(" ")[0]}</p>
          <h1>Your semesters</h1>
        </div>
      </div>
      {data.length === 0 && <div className="card empty">No semesters are published yet. Check back soon.</div>}
      {data.map((s) => {
        const examQs = s.lessons.reduce((n, l) => n + l.question_count, 0);
        return (
          <section key={s.id} className="semester">
            <div className="semester-head">
              <div>
                <h2>
                  {s.title} {!s.published && <span className="pill pill-draft">Draft</span>}
                </h2>
                {s.description && <p className="muted">{s.description}</p>}
              </div>
            </div>
            <div className="lesson-grid">
              {s.lessons.map((l, i) => (
                <div key={l.id} className="lesson-card card">
                  <div className="lesson-num">Lesson {i + 1}</div>
                  <h3>
                    <Link to={`/lesson/${l.id}`}>{l.title}</Link> {!l.published && <span className="pill pill-draft">Draft</span>}
                  </h3>
                  <div className="chips">
                    {l.region && <span className="chip">{l.region}</span>}
                    {l.topic && <span className="chip chip-alt">{l.topic}</span>}
                  </div>
                  {l.summary && <p className="muted small">{l.summary}</p>}
                  <div className="lesson-meta">
                    <span>{l.slide_count} slides</span>
                    <span>{l.question_count} quiz questions</span>
                    {l.quiz && <span className={`pill ${l.quiz.passed ? "pill-ok" : "pill-warn"}`}>Best {l.quiz.best}%</span>}
                  </div>
                  <div className="row gap">
                    <Link className="btn btn-primary btn-sm" to={`/lesson/${l.id}`}>Open lesson</Link>
                    {l.question_count > 0 && <Link className="btn btn-sm" to={`/lesson/${l.id}/quiz`}>Quiz</Link>}
                    {staff && <Link className="btn btn-ghost btn-sm" to={`/present/${l.id}`}>Present</Link>}
                    {staff && <Link className="btn btn-ghost btn-sm" to={`/instructor/edit/lessons/${l.id}`}>Edit</Link>}
                  </div>
                </div>
              ))}
              <div className="lesson-card card exam-card">
                <div className="lesson-num">Semester exam</div>
                <h3>{s.title} exam</h3>
                <p className="muted small">
                  {Math.min(s.exam_question_count, examQs)} questions drawn at random from {examQs} across all {s.lessons.length} lesson
                  {s.lessons.length === 1 ? "" : "s"}. Pass mark {s.exam_pass_percent}%.
                  {s.exam_time_limit_min ? ` Time limit ${s.exam_time_limit_min} minutes.` : ""}
                </p>
                {s.exam && <span className={`pill ${s.exam.passed ? "pill-ok" : "pill-warn"}`}>Best {s.exam.best}%</span>}
                <div className="row gap">
                  <Link className={`btn btn-accent btn-sm ${examQs ? "" : "disabled"}`} to={examQs ? `/semester/${s.id}/exam` : "#"}>Start exam</Link>
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
