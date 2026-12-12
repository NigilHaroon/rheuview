import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import Captcha, { type CaptchaHandle } from "../components/Captcha";

export default function Landing() {
  const { login, signup } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const captchaRef = useRef<CaptchaHandle>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (captchaRequired && !captcha) return setError("Please complete the captcha.");
    setBusy(true);
    try {
      if (tab === "signin") await login(email, password, "main", captcha);
      else await signup(name, email, password, captcha);
      nav(params.get("next") || "/learn");
    } catch (err: any) {
      setError(err.message);
      captchaRef.current?.reset(); // each captcha token works once
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="landing">
      <section className="hero">
        <p className="eyebrow">Rheumatology radiology, case by case</p>
        <h1>Learn to read musculoskeletal films the way rheumatologists do.</h1>
        <p className="lede">
          Semester-based lessons by anatomic region and disease, real cases with interactive radiographs, instructor
          narration you can switch on or off, and quizzes where you click the lesion yourself.
        </p>
        <ul className="features">
          <li><b>Case-based lessons</b> Zoom, pan, adjust contrast, then reveal the annotated findings.</li>
          <li><b>Three ways to answer</b> Multiple choice, 1 to 10 scales, and click-on-the-lesion questions.</li>
          <li><b>Instant feedback</b> Scores with the correct answer and teaching point for every question.</li>
          <li><b>Semester exams</b> Questions drawn from every lesson in the block.</li>
        </ul>
      </section>
      <section className="auth-card card">
        <div className="tabs">
          <button className={tab === "signin" ? "on" : ""} onClick={() => setTab("signin")}>Sign in</button>
          <button className={tab === "signup" ? "on" : ""} onClick={() => setTab("signup")}>Create learner account</button>
        </div>
        <form onSubmit={submit} className="form">
          {tab === "signup" && (
            <label>
              Full name
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </label>
          )}
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={tab === "signin" ? "current-password" : "new-password"}
              minLength={tab === "signup" ? 8 : undefined}
              required
            />
          </label>
          <Captcha ref={captchaRef} onToken={setCaptcha} onRequired={setCaptchaRequired} action={tab} />
          {error && <div className="error">{error}</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Please wait…" : tab === "signin" ? "Sign in" : "Create account"}
          </button>
          <p className="muted small">
            {tab === "signin"
              ? "Learners and instructors sign in here. Instructor accounts are set up by the course administrator."
              : "Learner accounts give access to all published lessons, quizzes and exams."}
          </p>
        </form>
      </section>
    </div>
  );
}
