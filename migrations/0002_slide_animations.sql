-- Timed animation steps (fade-in, arrow, zoom, pulse) on a slide's image, synced to the voice-over.
-- JSON list of steps; see shared/animations.ts.
ALTER TABLE slides ADD COLUMN animations TEXT NOT NULL DEFAULT '[]';
