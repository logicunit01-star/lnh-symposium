-- 2 Dec 2026: optional short versions for the e-flyer. When filled, the flyer prints these instead of the full educational
-- objectives (Workshop Highlights) and target audience (Who Should Attend); the full fields stay on Form A and in the reports.
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "flyer_highlights" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "flyer_audience" text;
