import { Navigate, Route, Routes, useLocation } from "react-router";
import type { ReactNode } from "react";
import { useAuth, isStaff, type Role } from "./auth";
import Layout from "./components/Layout";
import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import LessonPage from "./pages/LessonPage";
import QuizPage from "./pages/QuizPage";
import Scores from "./pages/Scores";
import AttemptPage from "./pages/AttemptPage";
import Instructor from "./pages/Instructor";
import Present from "./pages/Present";
import AdminApp from "./pages/admin/AdminApp";
import InstructorLesson from "./pages/InstructorLesson";
import QuestionEditor from "./pages/admin/QuestionEditor";
import VoiceSync from "./pages/admin/VoiceSync";
import AnimationEditor from "./pages/admin/AnimationEditor";

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="loading">Loading…</div>;
  if (!user) return <Navigate to={`/?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/learn" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/admin/*" element={<AdminApp />} />
      <Route path="/present/:lessonId" element={<Protected roles={["instructor", "admin"]}><Present /></Protected>} />
      <Route element={<Layout />}>
        <Route path="/" element={user ? <Navigate to="/learn" replace /> : <Landing />} />
        <Route path="/learn" element={<Protected><Dashboard /></Protected>} />
        <Route path="/lesson/:id" element={<Protected><LessonPage /></Protected>} />
        <Route path="/lesson/:id/quiz" element={<Protected><QuizPage mode="quiz" /></Protected>} />
        <Route path="/semester/:id/exam" element={<Protected><QuizPage mode="exam" /></Protected>} />
        <Route path="/scores" element={<Protected><Scores /></Protected>} />
        <Route path="/attempt/:id" element={<Protected><AttemptPage /></Protected>} />
        <Route path="/instructor" element={<Protected roles={["instructor", "admin"]}><Instructor /></Protected>} />
        <Route path="/instructor/edit/lessons/:id" element={<Protected roles={["instructor", "admin"]}><InstructorLesson /></Protected>} />
        <Route path="/instructor/edit/lessons/:id/voice" element={<Protected roles={["instructor", "admin"]}><VoiceSync /></Protected>} />
        <Route path="/instructor/edit/lessons/:id/animations" element={<Protected roles={["instructor", "admin"]}><AnimationEditor /></Protected>} />
        <Route path="/instructor/edit/questions/new" element={<Protected roles={["instructor", "admin"]}><QuestionEditor /></Protected>} />
        <Route path="/instructor/edit/questions/:id" element={<Protected roles={["instructor", "admin"]}><QuestionEditor /></Protected>} />
        <Route path="*" element={<Navigate to={user ? "/learn" : "/"} replace />} />
      </Route>
    </Routes>
  );
}

export { isStaff };
