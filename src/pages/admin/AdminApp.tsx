import { useState } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router";
import { useAuth } from "../../auth";
import { Logo } from "../../components/Layout";
import Content from "./Content";
import LessonEditor from "./LessonEditor";
import QuestionEditor from "./QuestionEditor";
import Users from "./Users";
import VoiceSync from "./VoiceSync";
import AnimationEditor from "./AnimationEditor";

function AdminLogin() {
  const { login, logout, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="admin-login">
      <form
        className="card form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            if (user) await logout();
            await login(email, password, "admin");
          } catch (err: any) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Logo />
        <h1>Administrator sign-in</h1>
        {user && <p className="muted small">You're signed in as {user.name} ({user.role}). Sign in with an administrator account to continue.</p>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}

export default function AdminApp() {
  const { user, ready, logout } = useAuth();
  const nav = useNavigate();
  if (!ready) return <div className="loading">Loading…</div>;
  if (!user || user.role !== "admin") return <AdminLogin />;
  return (
    <div className="admin">
      <aside className="admin-side">
        <Logo />
        <div className="admin-tag">Master control</div>
        <nav>
          <NavLink to="/admin" end>Content</NavLink>
          <NavLink to="/admin/users">Users</NavLink>
          <a href="/learn">View site ↗</a>
        </nav>
        <div className="admin-user">
          {user.name}
          <button className="btn btn-ghost btn-sm" onClick={async () => { await logout(); nav("/admin"); }}>Sign out</button>
        </div>
      </aside>
      <main className="admin-main">
        <Routes>
          <Route index element={<Content />} />
          <Route path="lessons/:id" element={<LessonEditor />} />
          <Route path="lessons/:id/voice" element={<VoiceSync />} />
          <Route path="lessons/:id/animations" element={<AnimationEditor />} />
          <Route path="questions/new" element={<QuestionEditor />} />
          <Route path="questions/:id" element={<QuestionEditor />} />
          <Route path="users" element={<Users />} />
        </Routes>
      </main>
    </div>
  );
}
