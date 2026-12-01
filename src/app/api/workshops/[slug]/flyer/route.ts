import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { getEvent } from "@/lib/event";
import { flyerInput, workshopFlyerPdf } from "@/lib/flyer-workshop";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** Workshop flyer, generated from its record (final template of 30 Nov 2026, A4 from 1 Dec 2026). Public once the workshop and its
 *  flyer are approved. Before that, staff of the workshop's department, the Workshop Committee and Marketing can preview it: from
 *  2 Dec 2026 also while the request is submitted / under review, so the HOD can check it and edit Form A before the decision. */
export async function GET(_: Request, { params }: { params: { slug: string } }) {
  const [row] = await db.select({ w: s.sessions, v: s.venues }).from(s.sessions).leftJoin(s.venues, eq(s.venues.id, s.sessions.venueId))
    .where(and(eq(s.sessions.slug, params.slug), eq(s.sessions.type, "WORKSHOP")));
  if (!row) return new Response("Not found", { status: 404 });
  const approved = row.w.status === "APPROVED";
  if (!approved || row.w.flyerStatus !== "APPROVED") {
    const u = await currentUser();
    // audit 16 Nov 2026: department staff preview only their own departments' flyers
    const ok = !!u && (can(u, "flyers") || can(u, "workshops.all") || deptsWith(u.depts, "workshops").includes(row.w.department ?? ""));
    if (!ok) return new Response(approved ? "This flyer is awaiting review by the Marketing department." : "Not found", { status: 404 });
  }
  const ev = await getEvent();
  const { w, v } = row;
  const notice = !approved ? `Preview · ${w.status === "REJECTED" ? "request rejected" : "not yet approved by the Workshop Committee"} · not for sharing` : undefined;
  const pdf = await workshopFlyerPdf(flyerInput(w, v), ev, { notice });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${params.slug}-flyer.pdf"`, "cache-control": "no-store", ...(!approved || w.flyerStatus !== "APPROVED" ? { "x-robots-tag": "noindex" } : {}) } });
}
