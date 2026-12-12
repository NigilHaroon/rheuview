import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, fmtDate } from "../api";

type Row = { id: string; kind: string; score: number; max_score: number; percent: number; passed: number; created_at: number; lesson_title: string | null; semester_title: string | null };

export default function Scores() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { api<{ attempts: Row[] }>("/api/me/attempts").then((r) => setRows(r.attempts)); }, []);
  if (!rows) return <div className="loading">Loading…</div>;
  return (
    <div className="page">
      <div className="page-head"><h1>My scores</h1></div>
      {rows.length === 0 ? (
        <div className="card empty">You haven't taken a quiz yet. Open a lesson to get started.</div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Lesson or semester</th><th>Score</th><th>Result</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.created_at)}</td>
                  <td>{r.kind === "exam" ? "Semester exam" : "Lesson quiz"}</td>
                  <td>{r.kind === "exam" ? r.semester_title : r.lesson_title}</td>
                  <td>{r.score}/{r.max_score} ({r.percent}%)</td>
                  <td><span className={`pill ${r.passed ? "pill-ok" : "pill-bad"}`}>{r.passed ? "Passed" : "Not passed"}</span></td>
                  <td><Link to={`/attempt/${r.id}`}>Review</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
