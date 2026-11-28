import "server-only";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { getEvent } from "@/lib/event";
import { seatsTaken } from "@/lib/queries";
import type { Catering } from "@/lib/xlsx-reports";

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(d); // YYYY-MM-DD

/** Catering headcounts (Food department): shared by the page and its Excel export (29 Nov 2026). */
export async function cateringData() {
  const ev = await getEvent();
  const [regs, workshops, taken, sessions, people, listed] = await Promise.all([
    db.select({
      status: s.registrations.paymentStatus, source: s.registrations.source, banquet: s.registrations.banquetQty, type: s.registrations.regType, approval: s.registrations.approvalStatus,
      pass: s.registrations.hasPass,
    }).from(s.registrations).where(inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])),
    db.select({ w: s.sessions, v: s.venues }).from(s.sessions).leftJoin(s.venues, eq(s.venues.id, s.sessions.venueId))
      .where(and(eq(s.sessions.type, "WORKSHOP"), eq(s.sessions.status, "APPROVED"))).orderBy(asc(s.sessions.startsAt)),
    seatsTaken(),
    db.select().from(s.sessions).where(and(ne(s.sessions.type, "WORKSHOP"), ne(s.sessions.type, "BREAK"), inArray(s.sessions.status, ["APPROVED"]))),
    db.select({ sessionId: s.sessionPeople.sessionId, name: s.sessionPeople.name, email: s.sessionPeople.email, status: s.sessionPeople.inviteStatus }).from(s.sessionPeople),
    db.select({ sessionId: s.sessionSpeakers.sessionId, speakerId: s.sessionSpeakers.speakerId }).from(s.sessionSpeakers),
  ]);

  const live = regs.filter((r) => r.type === "PARTICIPANT" || r.approval === "APPROVED");
  // One banquet pass is included with every purchased Symposium Pass, plus the paid extras (D3)
  const seats = (r: (typeof live)[number]) => (r.type === "PARTICIPANT" && r.pass ? 1 : 0) + (r.banquet ?? 0);
  const banquetConfirmed = live.filter((r) => r.status !== "PENDING").reduce((a, r) => a + seats(r), 0);
  const banquetPending = live.filter((r) => r.status === "PENDING").reduce((a, r) => a + seats(r), 0);
  const guests = live.filter((r) => r.type === "GUEST").length, volunteers = live.filter((r) => r.type === "VOLUNTEER").length;
  const passConfirmed = regs.filter((r) => r.pass && r.status !== "PENDING" && (r.type === "PARTICIPANT" || r.approval === "APPROVED")).length;
  const passPending = regs.filter((r) => r.pass && r.status === "PENDING").length;
  const onsite = regs.filter((r) => r.pass && r.source === "ONSITE").length;

  // Symposium days: delegates hold a pass for all days; faculty = distinct people on that day's sessions
  const days = ev.eventDays.map((d) => {
    const ses = sessions.filter((x) => dayKey(x.startsAt) === d);
    const ids = new Set(ses.map((x) => x.id));
    const faculty = new Set([
      ...people.filter((p) => ids.has(p.sessionId) && !["DECLINED", "WITHDRAWN"].includes(p.status)).map((p) => (p.email || p.name).toLowerCase()),
      ...listed.filter((x) => ids.has(x.sessionId)).map((x) => `speaker:${x.speakerId}`),
    ]);
    const audience = ses.reduce((a, x) => a + (x.expectedAudience ?? 0), 0);
    return { d, sessions: ses.length, faculty: faculty.size, audience, delegates: passConfirmed + passPending };
  });

  // Workshops: participants + workshop team (lead faculty, facilitators, volunteers, technicians)
  const ws = workshops.map(({ w, v }) => {
    const booked = taken[w.id] ?? 0;
    const team = 1 + (w.facilitators ?? 0) + (w.volunteers ?? 0) + (w.technicians ?? 0);
    return { w, v, booked, team, total: booked + team };
  });
  const byDate = new Map<string, typeof ws>();
  ws.forEach((x) => { const k = dayKey(x.w.startsAt); byDate.set(k, [...(byDate.get(k) ?? []), x]); });

  return { passConfirmed, passPending, onsite, banquetConfirmed, banquetPending, guests, volunteers, days, ws, byDate };
}

export function cateringExport(c: Awaited<ReturnType<typeof cateringData>>): Catering {
  return {
    refreshed: new Date(),
    summary: [
      ["Symposium delegates (confirmed)", c.passConfirmed, "Paid or fee waived"],
      ["Awaiting payment", c.passPending, "May still attend; plan a margin"],
      ["Registered at the onsite desk", c.onsite, "Included in the totals"],
      ["Banquet passes (1 per pass + extras), paid", c.banquetConfirmed, `${c.banquetPending} more awaiting payment`],
      ["Approved guests and volunteers", c.guests + c.volunteers, `${c.guests} guests · ${c.volunteers} volunteers`],
    ],
    days: c.days,
    workshops: c.ws.map((x) => ({ date: new Date(`${dayKey(x.w.startsAt)}T00:00:00+05:00`), start: x.w.startsAt, end: x.w.endsAt, id: x.w.workshopNo, title: x.w.title,
      venue: `${x.w.hall ?? x.v?.name ?? ""}${x.v?.building ? `, ${x.v.building}` : ""}`, booked: x.booked, capacity: x.w.capacity, team: x.team, total: x.total })),
  };
}
