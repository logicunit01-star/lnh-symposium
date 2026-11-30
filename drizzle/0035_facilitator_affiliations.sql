-- 30 Nov 2026 (LNH): each facilitator on Form A gets an optional affiliation (at most 70 words), shown under the name on the
-- workshop e-flyer. Same order as facilitator_names; up to 8 facilitators.
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "facilitator_affiliations" jsonb DEFAULT '[]'::jsonb NOT NULL;
