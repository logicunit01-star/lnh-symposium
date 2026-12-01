-- 2 Dec 2026: the optional short flyer fields of 0036 are withdrawn (decision: the flyer prints the required flyer summary,
-- not the educational objectives). They held no production data.
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "flyer_highlights";--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "flyer_audience";
