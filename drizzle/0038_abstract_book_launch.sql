-- 4 Dec 2026 (LNH): the e-abstract book has its own launch date and Publish button, separate from the programme release.
-- A book already visible because the programme was released stays published.
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "abstract_book_launch_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "abstract_book_released_at" timestamp with time zone;--> statement-breakpoint
UPDATE "event" SET "abstract_book_released_at" = "programme_released_at" WHERE "abstract_book_released_at" IS NULL AND "programme_released_at" IS NOT NULL;
