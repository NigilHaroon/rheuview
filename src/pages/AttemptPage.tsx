import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { api, fmtDate } from "../api";
import { ResultsView } from "./QuizPage";

export default function AttemptPage() {
  const { id } = useParams();
  const [a, setA] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/attempts/${id}`).then((r) => setA(r.attempt)).catch((e) => setError(e.message)); }, [id]);
  if (error) return <div className="error">{error}</div>;
  if (!a) return <div className="loading">Loading…</div>;
  const title = `${a.kind === "exam" ? `${a.semester_title} exam` : a.lesson_title} · ${a.user_name} · ${fmtDate(a.created_at)}`;
  return (
    <div className="page narrow-wide">
      <ResultsView r={{ attemptId: a.id, score: a.score, max: a.max_score, percent: a.percent, passed: !!a.passed, passPercent: 0, detail: a.detail }} title={title} />
    </div>
  );
}
