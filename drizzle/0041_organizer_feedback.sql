-- 18 Dec 2026 (LNH, Organizer_feedback_form.docx): Departmental Workshop Feedback Form, filled in by the organizing department
-- (Head or Coordinator) after its workshop ends; one per workshop; shown to the committee on Admin -> Live feedback.
CREATE TABLE IF NOT EXISTS "organizer_feedback" (
  "id" text PRIMARY KEY NOT NULL,
  "session_id" text NOT NULL UNIQUE REFERENCES "sessions"("id") ON DELETE CASCADE,
  "format" text,
  "submitted_by_name" text NOT NULL,
  "submitted_by_role" text NOT NULL,
  "answers" jsonb NOT NULL,
  "overall" integer NOT NULL,
  "future" text NOT NULL,
  "comments" text,
  "user_id" text,
  "user_name" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
