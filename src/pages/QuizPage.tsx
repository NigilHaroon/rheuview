import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api } from "../api";
import { AnswerQuestion, isAnswered, ReviewQuestion, type PublicQuestion, type ReviewItem } from "../components/QuestionView";

type Result = { attemptId: string; score: number; max: number; percent: number; passed: boolean; passPercent: number; late?: boolean; detail: ReviewItem[] };

export function ResultsView({ r, title, retry }: { r: Result; title: string; retry?: () => void }) {
  return (
    <div className="results">
      <div className={`score-card card ${r.passed ? "pass" : "fail"}`}>
        <div className="score-ring" style={{ ["--p" as any]: r.percent }}>
          <span>{r.percent}%</span>
        </div>
        <div>
          <p className="eyebrow">{title}</p>
          <h2>{r.passed ? "Passed" : "Not passed yet"}</h2>
          <p className="muted">
            {r.score} of {r.max} correct · pass mark {r.passPercent}%{r.late ? " · submitted after the time limit" : ""}
          </p>
          <div className="row gap">
            {retry && <button className="btn btn-primary" onClick={retry}>Try again</button>}
            <Link className="btn" to="/learn">Back to semesters</Link>
          </div>
        </div>
      </div>
      <h3 className="section-title">Review your answers</h3>
      {r.detail.map((d, i) => <ReviewQuestion key={d.questionId + i} item={d} index={i} />)}
    </div>
  );
}

export default function QuizPage({ mode }: { mode: "quiz" | "exam" }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const embed = params.has("embed");
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<PublicQuestion[] | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [examInfo, setExamInfo] = useState<{ poolSize: number } | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [idx, setIdx] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(mode === "quiz");
  const [now, setNow] = useState(Date.now());
  const [run, setRun] = useState(0);

  useEffect(() => {
    setResult(null);
    setAnswers({});
    setIdx(0);
    setError("");
    if (mode === "quiz") {
      api<{ lesson: { title: string }; questions: PublicQuestion[] }>(`/api/lessons/${id}/quiz`)
        .then((r) => { setTitle(r.lesson.title); setQuestions(r.questions); })
        .catch((e) => setError(e.message));
    }
  }, [id, mode, run]);

  const startExam = async () => {
    setBusy(true);
    try {
      const r = await api<{ examId: string; semester: { title: string }; expiresAt: number | null; poolSize: number; questions: PublicQuestion[] }>(
        `/api/semesters/${id}/exam`, { method: "POST" },
      );
      setTitle(`${r.semester.title} exam`);
      setQuestions(r.questions);
      setExamId(r.examId);
      setExpiresAt(r.expiresAt);
      setExamInfo({ poolSize: r.poolSize });
      setStarted(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!expiresAt || result) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt, result]);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const r = mode === "quiz"
        ? await api<Result>(`/api/lessons/${id}/quiz`, { body: { answers } })
        : await api<Result>(`/api/exams/${examId}/submit`, { body: { answers } });
      setResult(r);
      window.scrollTo({ top: 0 });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (expiresAt && now > expiresAt && !result && !busy && started) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  if (mode === "exam" && !started) {
    return (
      <div className="page narrow">
        <div className="card exam-intro">
          <p className="eyebrow">Semester exam</p>
          <h1>Ready to start?</h1>
          <p>Questions are drawn at random from every lesson in this semester, so each attempt is different. You'll see your score and the correct answers when you submit.</p>
          {error && <div className="error">{error}</div>}
          <button className="btn btn-accent" onClick={startExam} disabled={busy}>{busy ? "Preparing…" : "Start exam"}</button>
        </div>
      </div>
    );
  }
  if (error && !questions) return <div className="error">{error}</div>;
  if (!questions) return <div className="loading">Loading…</div>;
  if (result) {
    return (
      <div className={`page ${embed ? "" : "narrow-wide"}`}>
        <ResultsView
          r={result}
          title={title}
          retry={() => { if (mode === "quiz") setRun((n) => n + 1); else { setStarted(false); setResult(null); setQuestions(null); setAnswers({}); setIdx(0); } }}
        />
      </div>
    );
  }
  if (!questions.length) return <div className="card empty">No questions yet.</div>;

  const q = questions[idx];
  const answeredCount = questions.filter((qq) => isAnswered(qq, answers[qq.id])).length;
  const remaining = expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : null;

  return (
    <div className={`page quiz ${embed ? "" : "narrow-wide"}`}>
      <div className="quiz-head">
        <div>
          <p className="eyebrow">{mode === "exam" ? `Exam · drawn from ${examInfo?.poolSize ?? "?"} questions` : "Lesson quiz"}</p>
          <h1>{title}</h1>
        </div>
        {remaining != null && (
          <div className={`timer ${remaining < 60 ? "low" : ""}`}>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</div>
        )}
      </div>
      <div className="dots">
        {questions.map((qq, i) => (
          <button
            key={qq.id}
            className={`dot ${i === idx ? "on" : ""} ${isAnswered(qq, answers[qq.id]) ? "done" : ""}`}
            onClick={() => setIdx(i)}
            title={`Question ${i + 1}`}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="card q-card">
        <div className="q-num">
          Question {idx + 1} of {questions.length}
          <span className="pill">{q.type === "mcq" ? "Multiple choice" : q.type === "scale" ? "Scale" : "Click the lesion"}</span>
        </div>
        <AnswerQuestion key={q.id} q={q} answer={answers[q.id]} onChange={(a) => setAnswers((s) => ({ ...s, [q.id]: a }))} />
      </div>
      {error && <div className="error">{error}</div>}
      <div className="quiz-nav">
        <button className="btn" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>← Previous</button>
        <span className="muted small">{answeredCount} of {questions.length} answered</span>
        {idx < questions.length - 1 ? (
          <button className="btn btn-primary" onClick={() => setIdx(idx + 1)}>Next →</button>
        ) : (
          <button
            className="btn btn-accent"
            disabled={busy}
            onClick={() => {
              if (answeredCount < questions.length && !confirmUnanswered(questions.length - answeredCount)) return;
              submit();
            }}
          >
            {busy ? "Submitting…" : "Submit answers"}
          </button>
        )}
      </div>
    </div>
  );
}

function confirmUnanswered(n: number) {
  return window.confirm(`${n} question${n > 1 ? "s are" : " is"} unanswered and will be marked incorrect. Submit anyway?`);
}
