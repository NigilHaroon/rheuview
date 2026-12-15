#!/usr/bin/env node
// Loads the Upper Extremity sample lesson: uploads slide images (and optional narration) to R2,
// then writes the semester, lesson, slides and quiz questions to D1. Safe to re-run: it replaces
// the sample lesson's slides and questions.
// Usage: node scripts/seed-sample.mjs [--remote] [--audio "/path/to/narration.mp3"] [--skip-images]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const audioIdx = args.indexOf("--audio");
const audioPath = audioIdx >= 0 ? args[audioIdx + 1] : null;
const where = remote ? "--remote" : "--local";
const root = new URL("..", import.meta.url).pathname;
const dir = join(root, "content/upper-extremity");
const L = JSON.parse(readFileSync(join(dir, "lesson.json"), "utf8"));
const wrangler = (a) => execFileSync("npx", ["wrangler", ...a], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });

const AUDIO_KEY = "sample/upper-extremity/narration.mp3";
const files = readdirSync(join(dir, "slides")).filter((f) => f.endsWith(".jpg"));
if (!args.includes("--skip-images")) {
  console.log(`Uploading ${files.length} slide images (${where})…`);
  for (const f of files) {
    wrangler(["r2", "object", "put", `rheuview-media/sample/upper-extremity/${f}`, "--file", join(dir, "slides", f), "--content-type", "image/jpeg", where]);
  }
}
if (audioPath) {
  console.log("Uploading narration…");
  wrangler(["r2", "object", "put", `rheuview-media/${AUDIO_KEY}`, "--file", audioPath, "--content-type", "audio/mpeg", where]);
}

const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const SEM = "sem-foundations";
const LES = "les-upper-extremity";
const now = Date.now();
const sql = [
  `DELETE FROM questions WHERE lesson_id = '${LES}';`,
  `DELETE FROM slides WHERE lesson_id = '${LES}';`,
  `INSERT OR REPLACE INTO semesters (id, title, description, position, published, exam_question_count, exam_pass_percent)
   VALUES (${q(SEM)}, ${q(L.semester.title)}, ${q(L.semester.description)}, 0, 1, ${L.semester.exam_question_count}, ${L.semester.exam_pass_percent});`,
  `INSERT OR REPLACE INTO lessons (id, semester_id, title, region, topic, summary, author, position, published, pass_percent, audio_key)
   VALUES (${q(LES)}, ${q(SEM)}, ${q(L.lesson.title)}, ${q(L.lesson.region)}, ${q(L.lesson.topic)}, ${q(L.lesson.summary)}, ${q(L.lesson.author)}, 0, 1, 70, ${audioPath ? q(AUDIO_KEY) : "NULL"});`,
];
L.slides.forEach((s, i) => {
  sql.push(`INSERT INTO slides (id, lesson_id, position, kind, title, body, image_key, reveal_image_key, reveal_text, audio_start, audio_end, reveal_audio_start, reveal_audio_end, notes, animations)
   VALUES (${q(`${LES}-s${i + 1}`)}, ${q(LES)}, ${i}, ${q(s.kind)}, ${q(s.title)}, ${q(s.body)}, ${q(s.image_key)}, ${q(s.reveal_image_key)}, ${q(s.reveal_text)},
   ${q(s.audio_start)}, ${q(s.audio_end)}, ${q(s.reveal_audio_start)}, ${q(s.reveal_audio_end)}, ${q(s.notes || "")}, ${q(JSON.stringify(s.animations ?? []))});`);
});
L.questions.forEach((x, i) => {
  sql.push(`INSERT INTO questions (id, lesson_id, position, type, prompt, image_key, reveal_image_key, data, explanation, exam_eligible)
   VALUES (${q(`${LES}-q${i + 1}`)}, ${q(LES)}, ${i}, ${q(x.type)}, ${q(x.prompt)}, ${q(x.image_key)}, ${q(x.reveal_image_key)}, ${q(JSON.stringify(x.data))}, ${q(x.explanation)}, 1);`);
});
for (const f of files) {
  const size = statSync(join(dir, "slides", f)).size;
  sql.push(`INSERT OR REPLACE INTO media (key, filename, content_type, size, uploaded_at) VALUES (${q(`sample/upper-extremity/${f}`)}, ${q(`Upper extremity slide ${f}`)}, 'image/jpeg', ${size}, ${now});`);
}
if (audioPath) {
  sql.push(`INSERT OR REPLACE INTO media (key, filename, content_type, size, uploaded_at) VALUES (${q(AUDIO_KEY)}, 'Upper extremity narration.mp3', 'audio/mpeg', ${statSync(audioPath).size}, ${now});`);
}
const tmp = join(mkdtempSync(join(tmpdir(), "rv-")), "seed.sql");
writeFileSync(tmp, sql.join("\n"));
console.log("Writing lesson to the database…");
wrangler(["d1", "execute", "rheuview", where, "--file", tmp, "--yes"]);
console.log(`Done: ${L.slides.length} slides, ${L.questions.length} questions.`);
