-- 11 Dec 2026: speaker photographs can be uploaded and kept in the database, so they no longer depend on an outside web address.
-- Kept in their own table so the pages that list speakers do not load the pictures; speakers.photo_url then points to /api/speakers/<id>/photo.
CREATE TABLE IF NOT EXISTS "speaker_photos" (
  "speaker_id" text PRIMARY KEY NOT NULL REFERENCES "speakers"("id") ON DELETE CASCADE,
  "mime" text NOT NULL,
  "data" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
