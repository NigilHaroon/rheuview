-- RheuView schema

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'instructor', 'learner')),
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE semesters (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  exam_question_count INTEGER NOT NULL DEFAULT 20,
  exam_pass_percent INTEGER NOT NULL DEFAULT 70,
  exam_time_limit_min INTEGER
);

CREATE TABLE lessons (
  id TEXT PRIMARY KEY,
  semester_id TEXT NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  pass_percent INTEGER NOT NULL DEFAULT 70,
  audio_key TEXT
);
CREATE INDEX idx_lessons_semester ON lessons(semester_id, position);

-- kind: 'title' | 'section' | 'content' | 'case'
-- A 'case' slide shows the question image first; the learner can reveal the annotated answer.
CREATE TABLE slides (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'content',
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  image_key TEXT,
  reveal_image_key TEXT,
  reveal_text TEXT NOT NULL DEFAULT '',
  audio_start REAL,
  audio_end REAL,
  reveal_audio_start REAL,
  reveal_audio_end REAL,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_slides_lesson ON slides(lesson_id, position);

-- type: 'mcq' | 'scale' | 'hotspot'; data holds options and the answer key (JSON)
CREATE TABLE questions (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL CHECK (type IN ('mcq', 'scale', 'hotspot')),
  prompt TEXT NOT NULL,
  image_key TEXT,
  reveal_image_key TEXT,
  data TEXT NOT NULL DEFAULT '{}',
  explanation TEXT NOT NULL DEFAULT '',
  exam_eligible INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_questions_lesson ON questions(lesson_id, position);

CREATE TABLE exam_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  semester_id TEXT NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  question_ids TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  submitted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('quiz', 'exam')),
  lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  semester_id TEXT REFERENCES semesters(id) ON DELETE SET NULL,
  score INTEGER NOT NULL,
  max_score INTEGER NOT NULL,
  percent INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  detail TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_attempts_user ON attempts(user_id, created_at);
CREATE INDEX idx_attempts_semester ON attempts(semester_id, created_at);

CREATE TABLE media (
  key TEXT PRIMARY KEY,
  filename TEXT NOT NULL DEFAULT '',
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  uploaded_at INTEGER NOT NULL
);
