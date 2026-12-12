# RheuView

Rheumatology radiology teaching platform for medical students: semester-based case lessons with interactive
radiographs, instructor voice-over, quizzes (multiple choice, 1–10 scale, click-on-lesion) and semester exams.
One codebase serves rheuview.com (web), and will be wrapped for iOS and Android.

## Stack

- **Frontend:** React + Vite single-page app (`src/`)
- **API:** Cloudflare Worker with Hono (`worker/`), D1 (SQLite) database, R2 for images and audio
- **Shared:** grading logic used by both sides (`shared/grading.ts`, tested in `shared/grading.test.ts`)
- **Domains:** the Worker 301-redirects `rheuview.ca`, `rheuview.app` and `www.*` to `rheuview.com` (`REDIRECT_HOSTS` in `wrangler.jsonc`)

## Roles

| Role | Signs in at | Can |
|---|---|---|
| Learner | rheuview.com (self sign-up) | Take lessons, quizzes and exams; see own scores |
| Instructor | rheuview.com (account made by admin) | Everything a learner can, plus class progress, present mode, edit quiz questions and lesion circles, upload and sync voice-over |
| Admin | rheuview.com/admin only | Master control: add, edit and delete semesters, lessons, slides, questions, users and media |

Admin accounts are refused on the main sign-in, and non-admins are refused at /admin.

## Develop locally

```sh
npm install
npm run db:migrate                     # create the local D1 database
npm run seed -- --audio "/path/to/Radiology Upper Extremity Audio.mp3"   # sample lesson
npm run user -- --email you@example.com --name "Your Name" --role admin --password "choose-one"
npm run build                          # build the app into dist/
npm run dev:api                        # API + built app on http://127.0.0.1:8787
npm run dev                            # optional: hot-reloading UI on :5173, proxied to the API
npm test                               # grading unit tests
```

## Deploy to Cloudflare

1. `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN`).
2. `npx wrangler d1 create rheuview` and paste the returned `database_id` into `wrangler.jsonc`.
3. `npx wrangler r2 bucket create rheuview-media`
4. `npm run db:migrate:remote`
5. `npm run seed -- --remote --audio "/path/to/audio.mp3"`
6. `npm run user -- --remote --email you@example.com --name "Your Name" --role admin`
7. `npm run deploy`
8. The six custom domains (`rheuview.com`, `rheuview.ca`, `rheuview.app` and their `www.`) are in `routes` in
   `wrangler.jsonc`, so `wrangler deploy` attaches them and creates the DNS records. The Worker handles the
   redirects to rheuview.com.

**Production (live since 2026-12-12):** D1 `rheuview` (`674d99ac-…`), R2 `rheuview-media`, Worker `rheuview`.

**Deploying from a Claude cloud session:** the session's proxy injects the Cloudflare token, which breaks Workers
static-asset uploads (they authenticate with their own upload token). Use `npm run deploy:embedded` there instead:
it bundles `dist/` into the Worker script (`worker/embedded.ts`, `wrangler.embedded.jsonc`). Run it with
`CLOUDFLARE_API_TOKEN=dummy CLOUDFLARE_ACCOUNT_ID=c66e6dc8effe210fbe58b2ac8e0bee8c WRANGLER_SEND_METRICS=false`.
Either deploy method works; the last one run is what's live.

## Content model

- **Semester** → lessons (with region and disease/topic) → slides and quiz questions; each semester has an exam
  that draws `exam_question_count` random questions from every exam-eligible question in its lessons.
- **Slides** are `title`, `section`, `content` or `case`. A case shows the question image first and reveals an
  annotated image and answer text.
- **Voice-over:** one recording per lesson; each slide (and each case's reveal) has start/end times, set with the
  sync tool (Instructor → Lessons → Edit quiz & voice-over → Sync).
- **Click-on-lesion questions** store circles in image-relative coordinates (`x`, `y` as fractions of width and
  height, `r` as a fraction of width). A click counts if it falls inside a circle; each circle can be found once;
  `required` sets how many must be found and `maxClicks` how many markers a learner may place.

The sample lesson's voice-over timings were estimated from pauses in the recording and should be checked with the
sync tool. Hotspot circles for the sample cases were placed from the arrows on the deck's answer slides; review them
in the circle editor.
