import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { getEvent } from "@/lib/event";
import { workshopFlyerPdf } from "@/lib/flyer-workshop";
import { sessionFlyerInput } from "@/lib/flyer-session";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** Scientific session flyer (same design as the workshop flyer, LNH 4 Dec 2026). Public only after the committee's approval, the HOD's
 *  flyer approval and the programme release; before that the committee and the session's department see it marked as a preview. */
export async function GET(_: Request, { params }: { params: { slug: string } }) {
  const ses = await db.query.sessions.findFirst({ where: and(eq(s.sessions.slug, params.slug), eq(s.sessions.proposal, true)), with: { people: true, venue: true } });
  if (!ses || ses.status === "REJECTED") return new Response("Not found", { status: 404 });
  const ev = await getEvent();
  const published = ses.status === "APPROVED" && ses.flyerStatus === "APPROVED" && !!ev.programmeReleasedAt;
  if (!published) {
    const u = await currentUser();
    let ok = !!u && can(u, "programme");
    if (u && !ok) ok = !!ses.department && deptsWith(u.depts, "dept.flyers").includes(ses.department);
    if (!ok) return new Response("This flyer is not published yet.", { status: 404 });
  }
  const notice = ses.status !== "APPROVED" ? "Preview · session not yet approved by the Scientific Committee · not for sharing"
    : ses.flyerStatus !== "APPROVED" ? "Preview · awaiting the HOD's flyer approval · not for sharing" : undefined;
  const pdf = await workshopFlyerPdf(sessionFlyerInput(ses, ses.people, ses.venue), ev, { notice });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${params.slug}-flyer.pdf"`, "cache-control": "no-store" } });
}
