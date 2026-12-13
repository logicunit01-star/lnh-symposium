import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "./db";

/** Public programme: only committee-approved items unless includeAll is set. */
export async function getProgramme(filter?: { types?: string[]; registrable?: boolean; includeAll?: boolean }) {
  const conds = [];
  if (!filter?.includeAll) {
    conds.push(eq(s.sessions.status, "APPROVED"));
    // Department proposals appear publicly only after the Scientific Committee releases the programme
    conds.push(sql`(not ${s.sessions.proposal} or exists (select 1 from event e where e.programme_released_at is not null))`);
    // a workshop cancelled by the Co-Chairs leaves the public site (audit 16 Nov 2026)
    conds.push(sql`${s.sessions.coChairDecision} is distinct from 'CANCEL'`);
  }
  if (filter?.types) conds.push(inArray(s.sessions.type, filter.types as any));
  if (filter?.registrable != null) conds.push(eq(s.sessions.registrable, filter.registrable));
  return db.query.sessions.findMany({
    where: conds.length ? and(...conds) : undefined,
    orderBy: [asc(s.sessions.day), asc(s.sessions.startsAt), asc(s.sessions.title)],
    with: { speakers: { with: { speaker: true } }, venue: true },
  });
}
export type ProgrammeSession = Awaited<ReturnType<typeof getProgramme>>[number];

/** One public programme item by slug (detail pages, release 3). */
export async function getProgrammeItem(slug: string) {
  return (await getProgramme()).find((p) => p.slug === slug) ?? null;
}

/** Seats taken per session (pending + paid + waived). */
export async function seatsTaken(): Promise<Record<string, number>> {
  const rows = await db.select({ id: s.registrationItems.sessionId, n: sql<number>`count(*)::int` })
    .from(s.registrationItems)
    .innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
    .where(inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"]))
    .groupBy(s.registrationItems.sessionId);
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}

export async function getSpeakers(featuredOnly = false) {
  const [rows, pub] = await Promise.all([
    db.query.speakers.findMany({
      where: featuredOnly ? eq(s.speakers.featured, true) : undefined,
      orderBy: [asc(s.speakers.order), asc(s.speakers.name)],
      with: { sessions: { with: { session: true } } },
    }),
    // 14 Dec 2026: a speaker card lists only sessions / workshops that are public (same rules as the agenda)
    db.select({ id: s.sessions.id }).from(s.sessions).where(and(eq(s.sessions.status, "APPROVED"),
      sql`(not ${s.sessions.proposal} or exists (select 1 from event e where e.programme_released_at is not null))`,
      sql`${s.sessions.coChairDecision} is distinct from 'CANCEL'`)),
  ]);
  const ok = new Set(pub.map((x) => x.id));
  return rows.map((r) => ({ ...r, sessions: r.sessions.filter((x) => ok.has(x.session.id)).sort((a, b) => +a.session.startsAt - +b.session.startsAt) }));
}
export type PublicSpeaker = Awaited<ReturnType<typeof getSpeakers>>[number];
export async function getCommittee() {
  return db.select().from(s.committee).orderBy(asc(s.committee.order));
}
