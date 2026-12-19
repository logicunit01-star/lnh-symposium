-- 19 Dec 2026 (LNH): the "Lecturer" title is removed from the registration forms; every earlier record with it becomes "Dr.".
UPDATE "registrations" SET "title" = 'Dr.' WHERE lower(trim("title")) = 'lecturer';
--> statement-breakpoint
UPDATE "accounts" SET "title" = 'Dr.' WHERE lower(trim("title")) = 'lecturer';
