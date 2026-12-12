import { Hono, type Context, type Next } from "hono";
import {
  createSession,
  deleteSession,
  hashPassword,
  randomId,
  userFromToken,
  verifyPassword,
  type Role,
  type SessionUser,
} from "./auth";
import { grade, publicData, validateQuestionData, type QuestionType } from "../shared/grading";

type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  PRIMARY_HOST: string;
  REDIRECT_HOSTS: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
};

type Vars = { user: SessionUser; token: string };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

const now = () => Date.now();
const bad = (c: C, msg: string, status: 400 | 401 | 403 | 404 | 409 = 400) => c.json({ error: msg }, status);
const parseJson = <T>(s: string | null | undefined, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};
const pid = (c: C) => c.req.param("id") as string;
const isStaff = (u: SessionUser) => u.role === "admin" || u.role === "instructor";

// ---------------------------------------------------------------- auth middleware

function bearer(c: C): string | undefined {
  const h = c.req.header("Authorization");
  return h?.startsWith("Bearer ") ? h.slice(7) : undefined;
}

const requireUser = (...roles: Role[]) =>
  async (c: C, next: Next) => {
    const token = bearer(c);
    const user = await userFromToken(c.env.DB, token);
    if (!user || !token) return bad(c, "Please sign in", 401);
    if (roles.length && !roles.includes(user.role)) return bad(c, "You don't have access to this", 403);
    c.set("user", user);
    c.set("token", token);
    await next();
  };

// ---------------------------------------------------------------- captcha (Cloudflare Turnstile)

// Captcha is enforced only when both keys are configured (TURNSTILE_SITE_KEY var + TURNSTILE_SECRET secret).
const captchaOn = (env: Env) => !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET);

async function captchaOk(c: C, token: unknown): Promise<boolean> {
  if (!captchaOn(c.env)) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new FormData();
  form.append("secret", c.env.TURNSTILE_SECRET!);
  form.append("response", token);
  const ip = c.req.header("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const out = await res.json<{ success: boolean }>();
    return out.success === true;
  } catch {
    return false;
  }
}

app.get("/api/config", (c) => c.json({ turnstileSiteKey: captchaOn(c.env) ? c.env.TURNSTILE_SITE_KEY : null }));

// ---------------------------------------------------------------- auth routes

app.post("/api/auth/login", async (c) => {
  const { email, password, portal, captcha } = await c.req.json<{ email: string; password: string; portal?: string; captcha?: string }>();
  if (!email || !password) return bad(c, "Enter your email and password");
  if (!(await captchaOk(c, captcha))) return bad(c, "Captcha check failed. Please try again.", 403);
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE email = ? AND active = 1")
    .bind(email.trim())
    .first<{ id: string; email: string; name: string; role: Role; password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) return bad(c, "Email or password is incorrect", 401);
  // Admin accounts sign in only through /admin; learners and instructors only through the main site.
  if (portal === "admin" && row.role !== "admin") return bad(c, "This sign-in is for administrators only", 403);
  if (portal !== "admin" && row.role === "admin") return bad(c, "Administrators sign in at rheuview.com/admin", 403);
  const token = await createSession(c.env.DB, row.id);
  return c.json({ token, user: { id: row.id, email: row.email, name: row.name, role: row.role } });
});

app.post("/api/auth/signup", async (c) => {
  const { name, email, password, captcha } = await c.req.json<{ name: string; email: string; password: string; captcha?: string }>();
  if (!name?.trim() || !email?.includes("@")) return bad(c, "Enter your name and a valid email");
  if (!(await captchaOk(c, captcha))) return bad(c, "Captcha check failed. Please try again.", 403);
  if (!password || password.length < 8) return bad(c, "Password must be at least 8 characters");
  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email.trim()).first();
  if (exists) return bad(c, "An account with this email already exists", 409);
  const id = randomId();
  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, 'learner', ?, ?)",
  )
    .bind(id, email.trim(), name.trim(), await hashPassword(password), now())
    .run();
  const token = await createSession(c.env.DB, id);
  return c.json({ token, user: { id, email: email.trim(), name: name.trim(), role: "learner" } });
});

app.post("/api/auth/logout", requireUser(), async (c) => {
  await deleteSession(c.env.DB, c.get("token"));
  return c.json({ ok: true });
});

app.get("/api/auth/me", requireUser(), (c) => c.json({ user: c.get("user") }));

app.post("/api/auth/password", requireUser(), async (c) => {
  const { current, next } = await c.req.json<{ current: string; next: string }>();
  if (!next || next.length < 8) return bad(c, "New password must be at least 8 characters");
  const u = c.get("user");
  const row = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(u.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(current, row.password_hash))) return bad(c, "Current password is incorrect", 401);
  await c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(next), u.id).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- learning content

type LessonRow = {
  id: string;
  semester_id: string;
  title: string;
  region: string;
  topic: string;
  summary: string;
  author: string;
  position: number;
  published: number;
  pass_percent: number;
  audio_key: string | null;
};

app.get("/api/semesters", requireUser(), async (c) => {
  const u = c.get("user");
  const staff = isStaff(u);
  const pub = staff ? "" : "WHERE published = 1";
  const semesters = (await c.env.DB.prepare(`SELECT * FROM semesters ${pub} ORDER BY position, title`).all()).results;
  const lessons = (
    await c.env.DB.prepare(
      `SELECT l.id, l.semester_id, l.title, l.region, l.topic, l.summary, l.position, l.published,
        (SELECT COUNT(*) FROM slides s WHERE s.lesson_id = l.id) AS slide_count,
        (SELECT COUNT(*) FROM questions q WHERE q.lesson_id = l.id) AS question_count
       FROM lessons l ${staff ? "" : "WHERE l.published = 1"} ORDER BY l.position, l.title`,
    ).all()
  ).results;
  const best = (
    await c.env.DB.prepare(
      `SELECT kind, lesson_id, semester_id, MAX(percent) AS best, MAX(passed) AS passed, COUNT(*) AS attempts
       FROM attempts WHERE user_id = ? GROUP BY kind, lesson_id, semester_id`,
    )
      .bind(u.id)
      .all<{ kind: string; lesson_id: string | null; semester_id: string | null; best: number; passed: number; attempts: number }>()
  ).results;
  return c.json({
    semesters: semesters.map((s: any) => ({
      ...s,
      exam: best.find((b) => b.kind === "exam" && b.semester_id === s.id) ?? null,
      lessons: lessons
        .filter((l: any) => l.semester_id === s.id)
        .map((l: any) => ({ ...l, quiz: best.find((b) => b.kind === "quiz" && b.lesson_id === l.id) ?? null })),
    })),
  });
});

async function loadLesson(c: C, id: string): Promise<LessonRow | null> {
  const u = c.get("user");
  const lesson = await c.env.DB.prepare(
    `SELECT l.* FROM lessons l JOIN semesters s ON s.id = l.semester_id WHERE l.id = ?
     ${isStaff(u) ? "" : "AND l.published = 1 AND s.published = 1"}`,
  )
    .bind(id)
    .first<LessonRow>();
  return lesson ?? null;
}

app.get("/api/lessons/:id", requireUser(), async (c) => {
  const lesson = await loadLesson(c, pid(c));
  if (!lesson) return bad(c, "Lesson not found", 404);
  const semester = await c.env.DB.prepare("SELECT id, title FROM semesters WHERE id = ?").bind(lesson.semester_id).first();
  const slides = (
    await c.env.DB.prepare(
      `SELECT id, position, kind, title, body, image_key, reveal_image_key, reveal_text,
        audio_start, audio_end, reveal_audio_start, reveal_audio_end
       FROM slides WHERE lesson_id = ? ORDER BY position`,
    )
      .bind(lesson.id)
      .all()
  ).results;
  const qc = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM questions WHERE lesson_id = ?").bind(lesson.id).first<{ n: number }>();
  return c.json({ lesson, semester, slides, questionCount: qc?.n ?? 0 });
});

type QuestionRow = {
  id: string;
  lesson_id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  image_key: string | null;
  reveal_image_key: string | null;
  data: string;
  explanation: string;
  exam_eligible: number;
};

const toPublicQuestion = (q: QuestionRow) => ({
  id: q.id,
  type: q.type,
  prompt: q.prompt,
  image_key: q.image_key,
  data: publicData(q.type, parseJson(q.data, {} as any)),
});

app.get("/api/lessons/:id/quiz", requireUser(), async (c) => {
  const lesson = await loadLesson(c, pid(c));
  if (!lesson) return bad(c, "Lesson not found", 404);
  const qs = (
    await c.env.DB.prepare("SELECT * FROM questions WHERE lesson_id = ? ORDER BY position").bind(lesson.id).all<QuestionRow>()
  ).results;
  return c.json({ lesson: { id: lesson.id, title: lesson.title, pass_percent: lesson.pass_percent }, questions: qs.map(toPublicQuestion) });
});

function gradeAll(questions: QuestionRow[], answers: Record<string, unknown>) {
  const detail = questions.map((q) => {
    const data = parseJson(q.data, {} as any);
    const answer = answers?.[q.id] ?? null;
    const r = grade(q.type, data, answer);
    return {
      questionId: q.id,
      type: q.type,
      prompt: q.prompt,
      image_key: q.image_key,
      reveal_image_key: q.reveal_image_key,
      explanation: q.explanation,
      key: data,
      answer,
      ...r,
    };
  });
  const score = detail.filter((d) => d.correct).length;
  return { detail, score, max: questions.length };
}

async function saveAttempt(
  c: C,
  a: { kind: "quiz" | "exam"; lessonId: string | null; semesterId: string; score: number; max: number; passPercent: number; detail: unknown },
) {
  const percent = a.max ? Math.round((a.score / a.max) * 100) : 0;
  const passed = percent >= a.passPercent ? 1 : 0;
  const id = randomId();
  await c.env.DB.prepare(
    `INSERT INTO attempts (id, user_id, kind, lesson_id, semester_id, score, max_score, percent, passed, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, c.get("user").id, a.kind, a.lessonId, a.semesterId, a.score, a.max, percent, passed, JSON.stringify(a.detail), now())
    .run();
  return { id, percent, passed: !!passed };
}

app.post("/api/lessons/:id/quiz", requireUser(), async (c) => {
  const lesson = await loadLesson(c, pid(c));
  if (!lesson) return bad(c, "Lesson not found", 404);
  const { answers } = await c.req.json<{ answers: Record<string, unknown> }>();
  const qs = (
    await c.env.DB.prepare("SELECT * FROM questions WHERE lesson_id = ? ORDER BY position").bind(lesson.id).all<QuestionRow>()
  ).results;
  if (!qs.length) return bad(c, "This lesson has no quiz yet");
  const g = gradeAll(qs, answers);
  const saved = await saveAttempt(c, {
    kind: "quiz",
    lessonId: lesson.id,
    semesterId: lesson.semester_id,
    score: g.score,
    max: g.max,
    passPercent: lesson.pass_percent,
    detail: g.detail,
  });
  return c.json({ attemptId: saved.id, score: g.score, max: g.max, percent: saved.percent, passed: saved.passed, passPercent: lesson.pass_percent, detail: g.detail });
});

// ---------------------------------------------------------------- semester exam

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

app.post("/api/semesters/:id/exam", requireUser(), async (c) => {
  const u = c.get("user");
  const sem = await c.env.DB.prepare(`SELECT * FROM semesters WHERE id = ? ${isStaff(u) ? "" : "AND published = 1"}`)
    .bind(pid(c))
    .first<{ id: string; title: string; exam_question_count: number; exam_pass_percent: number; exam_time_limit_min: number | null }>();
  if (!sem) return bad(c, "Semester not found", 404);
  const pool = (
    await c.env.DB.prepare(
      `SELECT q.* FROM questions q JOIN lessons l ON l.id = q.lesson_id
       WHERE l.semester_id = ? AND q.exam_eligible = 1 ${isStaff(u) ? "" : "AND l.published = 1"}`,
    )
      .bind(sem.id)
      .all<QuestionRow>()
  ).results;
  if (!pool.length) return bad(c, "No exam questions are available for this semester yet");
  const picked = shuffle(pool).slice(0, Math.max(1, sem.exam_question_count));
  const id = randomId();
  const expires = sem.exam_time_limit_min ? now() + sem.exam_time_limit_min * 60_000 : null;
  await c.env.DB.prepare(
    "INSERT INTO exam_sessions (id, user_id, semester_id, question_ids, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(id, u.id, sem.id, JSON.stringify(picked.map((q) => q.id)), now(), expires)
    .run();
  return c.json({
    examId: id,
    semester: { id: sem.id, title: sem.title, pass_percent: sem.exam_pass_percent },
    expiresAt: expires,
    poolSize: pool.length,
    questions: picked.map(toPublicQuestion),
  });
});

app.post("/api/exams/:id/submit", requireUser(), async (c) => {
  const u = c.get("user");
  const ex = await c.env.DB.prepare("SELECT * FROM exam_sessions WHERE id = ? AND user_id = ?")
    .bind(pid(c), u.id)
    .first<{ id: string; semester_id: string; question_ids: string; submitted: number; expires_at: number | null }>();
  if (!ex) return bad(c, "Exam not found", 404);
  if (ex.submitted) return bad(c, "This exam was already submitted", 409);
  const { answers } = await c.req.json<{ answers: Record<string, unknown> }>();
  const ids = parseJson<string[]>(ex.question_ids, []);
  const rows = ids.length
    ? (await c.env.DB.prepare(`SELECT * FROM questions WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<QuestionRow>()).results
    : [];
  const ordered = ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as QuestionRow[];
  const sem = await c.env.DB.prepare("SELECT exam_pass_percent FROM semesters WHERE id = ?").bind(ex.semester_id).first<{ exam_pass_percent: number }>();
  const g = gradeAll(ordered, answers);
  await c.env.DB.prepare("UPDATE exam_sessions SET submitted = 1 WHERE id = ?").bind(ex.id).run();
  const passPercent = sem?.exam_pass_percent ?? 70;
  const saved = await saveAttempt(c, { kind: "exam", lessonId: null, semesterId: ex.semester_id, score: g.score, max: g.max, passPercent, detail: g.detail });
  const late = ex.expires_at ? now() > ex.expires_at + 60_000 : false;
  return c.json({ attemptId: saved.id, score: g.score, max: g.max, percent: saved.percent, passed: saved.passed, passPercent, late, detail: g.detail });
});

// ---------------------------------------------------------------- scores

app.get("/api/me/attempts", requireUser(), async (c) => {
  const rows = (
    await c.env.DB.prepare(
      `SELECT a.id, a.kind, a.score, a.max_score, a.percent, a.passed, a.created_at,
        l.title AS lesson_title, s.title AS semester_title
       FROM attempts a LEFT JOIN lessons l ON l.id = a.lesson_id LEFT JOIN semesters s ON s.id = a.semester_id
       WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 200`,
    )
      .bind(c.get("user").id)
      .all()
  ).results;
  return c.json({ attempts: rows });
});

app.get("/api/attempts/:id", requireUser(), async (c) => {
  const u = c.get("user");
  const a = await c.env.DB.prepare(
    `SELECT a.*, l.title AS lesson_title, s.title AS semester_title, us.name AS user_name
     FROM attempts a LEFT JOIN lessons l ON l.id = a.lesson_id LEFT JOIN semesters s ON s.id = a.semester_id
     JOIN users us ON us.id = a.user_id WHERE a.id = ?`,
  )
    .bind(pid(c))
    .first<any>();
  if (!a || (a.user_id !== u.id && !isStaff(u))) return bad(c, "Not found", 404);
  return c.json({ attempt: { ...a, detail: parseJson(a.detail, []) } });
});

// ---------------------------------------------------------------- instructor

app.get("/api/instructor/overview", requireUser("instructor", "admin"), async (c) => {
  const learners = (
    await c.env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.created_at,
        (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id) AS attempts,
        (SELECT ROUND(AVG(percent)) FROM attempts a WHERE a.user_id = u.id AND a.kind = 'quiz') AS avg_quiz,
        (SELECT MAX(percent) FROM attempts a WHERE a.user_id = u.id AND a.kind = 'exam') AS best_exam,
        (SELECT MAX(created_at) FROM attempts a WHERE a.user_id = u.id) AS last_activity
       FROM users u WHERE u.role = 'learner' AND u.active = 1 ORDER BY u.name`,
    ).all()
  ).results;
  const recent = (
    await c.env.DB.prepare(
      `SELECT a.id, a.kind, a.percent, a.passed, a.score, a.max_score, a.created_at, u.name AS user_name,
        l.title AS lesson_title, s.title AS semester_title
       FROM attempts a JOIN users u ON u.id = a.user_id LEFT JOIN lessons l ON l.id = a.lesson_id
       LEFT JOIN semesters s ON s.id = a.semester_id WHERE u.role = 'learner' ORDER BY a.created_at DESC LIMIT 100`,
    ).all()
  ).results;
  const byLesson = (
    await c.env.DB.prepare(
      `SELECT l.id, l.title, COUNT(a.id) AS attempts, ROUND(AVG(a.percent)) AS avg_percent,
        SUM(a.passed) AS passes FROM lessons l LEFT JOIN attempts a ON a.lesson_id = l.id AND a.kind = 'quiz'
          AND a.user_id IN (SELECT id FROM users WHERE role = 'learner')
       GROUP BY l.id ORDER BY l.position`,
    ).all()
  ).results;
  return c.json({ learners, recent, byLesson });
});

// ---------------------------------------------------------------- admin

const admin = requireUser("admin");

const FIELDS: Record<string, string[]> = {
  semesters: ["title", "description", "position", "published", "exam_question_count", "exam_pass_percent", "exam_time_limit_min"],
  lessons: ["semester_id", "title", "region", "topic", "summary", "author", "position", "published", "pass_percent", "audio_key"],
  slides: [
    "lesson_id", "position", "kind", "title", "body", "image_key", "reveal_image_key", "reveal_text",
    "audio_start", "audio_end", "reveal_audio_start", "reveal_audio_end", "notes",
  ],
  questions: ["lesson_id", "position", "type", "prompt", "image_key", "reveal_image_key", "data", "explanation", "exam_eligible"],
};

function pick(table: string, body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS[table]) {
    if (f in body) {
      let v = body[f];
      if (f === "data" && typeof v !== "string") v = JSON.stringify(v ?? {});
      if (typeof v === "boolean") v = v ? 1 : 0;
      out[f] = v === undefined ? null : v;
    }
  }
  return out;
}

function checkQuestion(body: Record<string, unknown>, existing?: QuestionRow): string | null {
  const type = (body.type ?? existing?.type) as QuestionType;
  if (!("data" in body) && !("type" in body)) return null;
  const data = typeof body.data === "string" ? parseJson(body.data, null) : body.data ?? parseJson(existing?.data, null);
  return validateQuestionData(type, data);
}

async function insert(c: C, table: string, body: Record<string, unknown>) {
  const vals = pick(table, body);
  const id = randomId();
  const cols = ["id", ...Object.keys(vals)];
  await c.env.DB.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .bind(id, ...Object.values(vals))
    .run();
  return c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
}

async function update(c: C, table: string, id: string, body: Record<string, unknown>) {
  const vals = pick(table, body);
  const keys = Object.keys(vals);
  if (keys.length) {
    await c.env.DB.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
      .bind(...Object.values(vals), id)
      .run();
  }
  return c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
}

const staffEdit = requireUser("admin", "instructor");
// Instructors may write quiz questions (including lesion circles) and voice-over timings; everything else is admin-only.
const INSTRUCTOR_FIELDS: Record<string, string[] | "all"> = {
  questions: "all",
  slides: ["audio_start", "audio_end", "reveal_audio_start", "reveal_audio_end"],
  lessons: ["audio_key"],
};

function allowedBody(c: C, table: string, body: Record<string, unknown>): Record<string, unknown> | null {
  if (c.get("user").role === "admin") return body;
  const allowed = INSTRUCTOR_FIELDS[table];
  if (!allowed) return null;
  if (allowed === "all") return body;
  return Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
}

for (const table of ["semesters", "lessons", "slides", "questions"]) {
  app.post(`/api/admin/${table}`, table === "questions" ? staffEdit : admin, async (c) => {
    const body = await c.req.json<Record<string, unknown>>();
    if (table === "questions") {
      const err = checkQuestion(body);
      if (err) return bad(c, err);
      if (!body.lesson_id) return bad(c, "Missing lesson");
    }
    if ((table === "semesters" || table === "lessons") && !String(body.title ?? "").trim()) return bad(c, "Title is required");
    return c.json({ item: await insert(c, table, body) });
  });
  app.put(`/api/admin/${table}/:id`, table === "semesters" ? admin : staffEdit, async (c) => {
    const id = pid(c);
    const existing = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<any>();
    if (!existing) return bad(c, "Not found", 404);
    const body = allowedBody(c, table, await c.req.json<Record<string, unknown>>());
    if (!body) return bad(c, "You don't have access to this", 403);
    if (table === "questions") {
      const err = checkQuestion(body, existing);
      if (err) return bad(c, err);
    }
    return c.json({ item: await update(c, table, id, body) });
  });
  app.delete(`/api/admin/${table}/:id`, admin, async (c) => {
    await c.env.DB.prepare("PRAGMA foreign_keys = ON").run();
    await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(pid(c)).run();
    return c.json({ ok: true });
  });
}

app.get("/api/admin/lessons/:id", staffEdit, async (c) => {
  const id = pid(c);
  const lesson = await c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first();
  if (!lesson) return bad(c, "Not found", 404);
  const slides = (await c.env.DB.prepare("SELECT * FROM slides WHERE lesson_id = ? ORDER BY position").bind(id).all()).results;
  const questions = (await c.env.DB.prepare("SELECT * FROM questions WHERE lesson_id = ? ORDER BY position").bind(id).all<QuestionRow>()).results;
  return c.json({ lesson, slides, questions: questions.map((q) => ({ ...q, data: parseJson(q.data, {}) })) });
});

app.get("/api/admin/questions/:id", staffEdit, async (c) => {
  const q = await c.env.DB.prepare("SELECT * FROM questions WHERE id = ?").bind(pid(c)).first<QuestionRow>();
  if (!q) return bad(c, "Not found", 404);
  return c.json({ question: { ...q, data: parseJson(q.data, {}) } });
});

app.post("/api/admin/reorder", admin, async (c) => {
  const { table, ids } = await c.req.json<{ table: string; ids: string[] }>();
  if (!["semesters", "lessons", "slides", "questions"].includes(table)) return bad(c, "Bad table");
  await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(i, id)));
  return c.json({ ok: true });
});

app.get("/api/admin/users", admin, async (c) => {
  const users = (
    await c.env.DB.prepare("SELECT id, email, name, role, active, created_at FROM users ORDER BY role, name").all()
  ).results;
  return c.json({ users });
});

app.post("/api/admin/users", admin, async (c) => {
  const { name, email, role, password } = await c.req.json<{ name: string; email: string; role: Role; password: string }>();
  if (!name?.trim() || !email?.includes("@")) return bad(c, "Name and a valid email are required");
  if (!["admin", "instructor", "learner"].includes(role)) return bad(c, "Choose a role");
  if (!password || password.length < 8) return bad(c, "Password must be at least 8 characters");
  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email.trim()).first();
  if (exists) return bad(c, "That email is already registered", 409);
  const id = randomId();
  await c.env.DB.prepare("INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, email.trim(), name.trim(), role, await hashPassword(password), now())
    .run();
  return c.json({ ok: true, id });
});

app.put("/api/admin/users/:id", admin, async (c) => {
  const id = pid(c);
  const body = await c.req.json<{ name?: string; role?: Role; active?: boolean; password?: string }>();
  const me = c.get("user");
  if (id === me.id && (body.role && body.role !== "admin" || body.active === false)) return bad(c, "You can't demote or deactivate yourself");
  if (body.name) await c.env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(body.name.trim(), id).run();
  if (body.role) await c.env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(body.role, id).run();
  if (typeof body.active === "boolean") {
    await c.env.DB.prepare("UPDATE users SET active = ? WHERE id = ?").bind(body.active ? 1 : 0, id).run();
    if (!body.active) await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  }
  if (body.password) {
    if (body.password.length < 8) return bad(c, "Password must be at least 8 characters");
    await c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(body.password), id).run();
  }
  return c.json({ ok: true });
});

app.delete("/api/admin/users/:id", admin, async (c) => {
  const id = pid(c);
  if (id === c.get("user").id) return bad(c, "You can't delete your own account");
  await c.env.DB.prepare("PRAGMA foreign_keys = ON").run();
  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

const ALLOWED_MEDIA = /^(image\/(png|jpeg|gif|webp|svg\+xml)|audio\/(mpeg|mp4|aac|wav|x-wav|ogg|webm|x-m4a))$/;

app.post("/api/admin/media", staffEdit, async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") return bad(c, "No file uploaded");
  const f = file as unknown as File;
  if (!ALLOWED_MEDIA.test(f.type)) return bad(c, "Upload an image (PNG, JPEG, GIF, WebP) or audio (MP3, M4A, WAV)");
  if (f.size > 100 * 1024 * 1024) return bad(c, "File is larger than 100 MB");
  const ext = (f.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const key = `uploads/${randomId(10)}.${ext}`;
  await c.env.MEDIA.put(key, f.stream(), { httpMetadata: { contentType: f.type } });
  await c.env.DB.prepare("INSERT INTO media (key, filename, content_type, size, uploaded_at) VALUES (?, ?, ?, ?, ?)")
    .bind(key, f.name, f.type, f.size, now())
    .run();
  return c.json({ key });
});

app.get("/api/admin/media", staffEdit, async (c) => {
  const rows = (await c.env.DB.prepare("SELECT * FROM media ORDER BY uploaded_at DESC LIMIT 500").all()).results;
  return c.json({ media: rows });
});

app.all("/api/*", (c) => bad(c, "Not found", 404));

// ---------------------------------------------------------------- media (R2) with range support

app.get("/media/*", async (c) => {
  const key = decodeURIComponent(new URL(c.req.url).pathname.slice("/media/".length));
  if (!key || key.includes("..")) return c.notFound();
  const range = c.req.header("Range");
  let obj: R2ObjectBody | R2Object | null;
  let status = 200;
  const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable" });
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const head = await c.env.MEDIA.head(key);
    if (!head) return c.notFound();
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, head.size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), head.size - 1) : head.size - 1;
      obj = await c.env.MEDIA.get(key, { range: { offset: start, length: end - start + 1 } });
      headers.set("Content-Range", `bytes ${start}-${end}/${head.size}`);
      headers.set("Content-Length", String(end - start + 1));
      status = 206;
    } else {
      obj = await c.env.MEDIA.get(key);
    }
  } else {
    obj = await c.env.MEDIA.get(key);
  }
  if (!obj || !("body" in obj)) return c.notFound();
  obj.writeHttpMetadata(headers);
  if (status === 200) headers.set("Content-Length", String(obj.size));
  return new Response(obj.body, { status, headers });
});

// ---------------------------------------------------------------- domains + static app

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    const redirectHosts = (env.REDIRECT_HOSTS || "").split(",").map((h) => h.trim()).filter(Boolean);
    if (redirectHosts.includes(url.hostname)) {
      url.hostname = env.PRIMARY_HOST;
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/media/")) {
      return app.fetch(req, env, ctx);
    }
    return env.ASSETS.fetch(req);
  },
};
