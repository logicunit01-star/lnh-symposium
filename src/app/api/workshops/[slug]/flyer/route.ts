import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { getEvent } from "@/lib/event";
import { workshopFlyerPdf } from "@/lib/flyer-workshop";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** Flyer for an approved workshop, generated from its record (final template of 30 Nov 2026). Public once Marketing approves it; staff can preview before. */
export async function GET(_: Request, { params }: { params: { slug: string } }) {
  const [row] = await db.select({ w: s.sessions, v: s.venues }).from(s.sessions).leftJoin(s.venues, eq(s.venues.id, s.sessions.venueId))
    .where(and(eq(s.sessions.slug, params.slug), eq(s.sessions.type, "WORKSHOP"), eq(s.sessions.status, "APPROVED")));
  if (!row) return new Response("Not found", { status: 404 });
  if (row.w.flyerStatus !== "APPROVED") {
    const u = await currentUser();
    // audit 16 Nov 2026: department staff preview only their own departments' flyers
    const ok = !!u && (can(u, "flyers") || can(u, "workshops.all") || deptsWith(u.depts, "workshops").includes(row.w.department ?? ""));
    if (!ok) return new Response("This flyer is awaiting review by the Marketing department.", { status: 404 });
  }
  const ev = await getEvent();
  const { w, v } = row;
  const pdf = await workshopFlyerPdf({
    slug: w.slug, title: w.title, department: w.department, format: w.format, mode: w.mode, organiser: w.organiser,
    startsAt: w.startsAt, endsAt: w.endsAt, days: w.days, venueName: v?.name ?? w.hall, building: v?.building ?? null, workshopNo: w.workshopNo,
    capacity: w.capacity, fee: w.fee, leadFaculty: w.leadFaculty, facultyDegrees: w.facultyDegrees,
    objectives: w.objectives, targetAudience: w.targetAudience,
    facilitators: (w.facilitatorNames ?? []).map((name, i) => ({ name, affiliation: w.facilitatorAffiliations?.[i] ?? null })),
  }, ev);
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${params.slug}-flyer.pdf"`, "cache-control": "no-store", ...(w.flyerStatus !== "APPROVED" ? { "x-robots-tag": "noindex" } : {}) } });
}
