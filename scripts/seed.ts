// Seeds settings, fee categories, the first admin user and DUMMY content (edit everything from /admin).
import bcrypt from "bcryptjs";
import { db, schema as s } from "../src/lib/db";
import { eq, sql } from "drizzle-orm";
import { DEMO_STAFF, EVENT_DEFAULTS, VENUES, seedDemoContent, seedDepartments } from "../src/lib/demo-content";
import { DEFAULT_TIERS } from "../src/lib/reg-fields";
import { seedMailboxes } from "../src/lib/mailbox-seed";


async function main() {
  await db.insert(s.event).values({
    id: 1,
    ...EVENT_DEFAULTS,
    abstractWordLimit: 300,
    videos: [],
  }).onConflictDoNothing();

  // Registration Forms 2027 fee tiers (early bird / regular) — also created by migration 0007 on existing databases
  await db.insert(s.feeCategory).values([
    ...DEFAULT_TIERS.map((t, i) => ({ code: t.code, label: `Tier ${i + 1}: ${t.designations.join(", ")}`, fee: t.regular, earlyFee: t.early, order: i + 1, tier: "GENERAL", designations: t.designations })),
    { code: "GUEST", label: "Guest (invited speaker, chairperson, moderator, panelist)", fee: 0, earlyFee: 0, order: 90, tier: "GENERAL", active: false },
    { code: "VOLUNTEER", label: "Volunteer", fee: 0, earlyFee: 0, order: 91, tier: "GENERAL", active: false },
  ]).onConflictDoNothing();

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const pw = process.env.SEED_ADMIN_PASSWORD;
  if (email && pw) {
    await db.insert(s.users).values({ name: "Super Admin", email, passwordHash: await bcrypt.hash(pw, 10), role: "SUPER_ADMIN" }).onConflictDoNothing();
  } else {
    const [{ users }] = await db.select({ users: sql<number>`count(*)::int` }).from(s.users);
    if (!users) throw new Error("SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required when creating the first staff login.");
    console.log("Admin seed skipped (existing staff logins preserved).");
  }

  // Production (LNH server): SEED_DEMO=0 skips the demo staff logins and the dummy programme content
  const demo = process.env.SEED_DEMO !== "0";
  if (demo) {
    if (!pw) throw new Error("SEED_ADMIN_PASSWORD is required when SEED_DEMO is enabled.");
    await seedDepartments(db); // before the demo staff: their department roles need the department list
    for (const { department, deptRole, ...u } of DEMO_STAFF) {
      await db.insert(s.users).values({ ...u, role: u.role as any, passwordHash: await bcrypt.hash(pw, 10) }).onConflictDoNothing();
      if (department && deptRole) {
        const [row] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, u.email));
        if (row) await db.insert(s.userDepartments).values({ userId: row.id, department, role: deptRole }).onConflictDoNothing();
      }
    }
  }

  // Default settings are filled ONCE per database (8 Dec 2026). Before, an empty setting was refilled on every deploy, so
  // theme weeks the committee had removed came back (with the default workshop window). A marker row in "counters" records
  // that the defaults were applied; migration 0039 sets the markers on databases that already had them.
  const once = async (key: string) => {
    const r = await db.execute<{ key: string }>(sql`insert into counters (key, value) values (${"seeded:" + key}, 1) on conflict (key) do nothing returning key`);
    return ((r as any).rows ?? r).length > 0; // true only the first time
  };
  const [ev] = await db.select().from(s.event).where(eq(s.event.id, 1));
  if (ev && (await once("workshop-settings")) && !ev.themeWeeks?.length) {
    await db.update(s.event).set({ themeWeeks: EVENT_DEFAULTS.themeWeeks, workshopStart: EVENT_DEFAULTS.workshopStart, workshopEnd: EVENT_DEFAULTS.workshopEnd }).where(eq(s.event.id, 1));
  }
  const [{ nv }] = await db.select({ nv: sql<number>`count(*)::int` }).from(s.venues);
  if (!nv) await db.insert(s.venues).values(VENUES.map((v) => ({ ...v, usage: "SCIENTIFIC" }))).onConflictDoNothing(); // D5: the 43 workshop rooms come from migration 0015

  await seedDepartments(db);
  // the five symposium mailboxes, switched off until the Super Admin enters their passwords (Admin -> Email settings)
  const boxes = await seedMailboxes(db);
  if (boxes.length) console.log(`Mailboxes added (enter their passwords in Admin -> Email settings): ${boxes.join(", ")}`);
  // SC feedback: official sender for automated emails, and the default dispatch schedule (31 Dec)
  await db.execute(sql`update event set email_from = 'Scientific Committee, 9th LNH Symposium <' || contact_email || '>' where email_from is null`);
  const [{ nj }] = await db.select({ nj: sql<number>`count(*)::int` }).from(s.emailJobs);
  if (!nj && (await once("email-jobs"))) await db.insert(s.emailJobs).values([
    { kind: "ABSTRACT_DECISIONS", runAt: new Date("2026-12-31T10:00:00+05:00"), createdBy: "Default schedule (SC feedback)", note: "After finalisation of the agenda" },
    { kind: "INVITATIONS", runAt: new Date("2026-12-31T10:30:00+05:00"), createdBy: "Default schedule (SC feedback)", note: "After finalisation of the agenda" },
  ]);
  if (ev && (await once("session-slots")) && !ev.sessionSlots?.length) {
    const { sessionSlots, agendaTemplates, abstractP1Open, abstractP1Close, abstractP2Open, abstractP2Close, sciLockAt } = EVENT_DEFAULTS;
    await db.update(s.event).set({ sessionSlots, agendaTemplates, abstractP1Open, abstractP1Close, abstractP2Open, abstractP2Close, sciLockAt }).where(eq(s.event.id, 1));
  }
  if (!demo) { console.log("Seed complete (no demo content, SEED_DEMO=0)."); return; }
  // 14 Dec 2026: the sample programme is added once per database. Before, it came back whenever the speakers table was empty
  // (e.g. on Vercel after loading production data, which has no speakers), bringing back sample Keynote / Ceremony sessions.
  if (!(await once("demo-content"))) { console.log("Sample content already handled once — skipped."); return; }
  const added = await seedDemoContent(db);
  if (!added) { console.log("Content already present — skipped dummy content."); return; }
  console.log("Seed complete.");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
