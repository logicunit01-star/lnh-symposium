-- 8 Dec 2026: default settings are filled once per database. Databases that already exist (an event row is there) get the
-- markers now, so settings the committee emptied on purpose (e.g. theme weeks) are no longer refilled on every deploy.
-- A brand-new database has no event row yet at this point, so the first setup still fills the defaults.
INSERT INTO "counters" ("key", "value") SELECT k, 1 FROM (VALUES ('seeded:workshop-settings'), ('seeded:session-slots'), ('seeded:email-jobs')) AS t(k)
WHERE EXISTS (SELECT 1 FROM "event") ON CONFLICT ("key") DO NOTHING;
