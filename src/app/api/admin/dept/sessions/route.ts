import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { slotOf } from "@/lib/programme";
import { PEOPLE_ROLES, SESSION_FORMATS, slotLabel } from "@/lib/scientific";
import { sessionsReportPdf, type SessionReport } from "@/lib/pdf-workshops";
import { xlsxResponse } from "@/lib/xlsx";
import { fmtDate, fmtTime24 } from "@/lib/utils";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { DRAFT: "Draft (to be completed)", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected" };
const FLYER: Record<string, string> = { APPROVED: "Approved by HOD", CHANGES: "HOD asked for changes", PENDING: "Waiting for HOD approval" };

/**
 * 6 Dec 2026 (LNH): a department's scientific sessions, complete, as PDF (default) or Excel (?format=xlsx).
 * ?dept=<name>: department staff with the session agenda permission for that department; the Scientific Committee (programme) any department.
 */
export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams, dept = q.get("dept") ?? "";
  if (!dept || !(can(u, "programme") || deptsWith(u.depts, "dept.sessions").includes(dept))) return new Response("Forbidden", { status: 403 });
  const ev = await getEvent();
  const list = await db.query.sessions.findMany({ where: and(eq(s.sessions.department, dept), eq(s.sessions.proposal, true)), orderBy: asc(s.sessions.createdAt), with: { people: true, venue: true, abstracts: true } });
  const rows: SessionReport[] = list.map((x) => {
    const sl = slotOf(ev.sessionSlots, x.slotKey);
    const live = x.people.filter((p) => p.inviteStatus !== "WITHDRAWN").sort((a, b) => a.order - b.order);
    return {
      title: x.title, format: x.sessionFormat === "OTHER" ? x.formatOther || "Other" : SESSION_FORMATS[x.sessionFormat ?? ""] ?? x.sessionFormat ?? "-",
      status: STATUS[x.status] ?? x.status,
      when: sl ? slotLabel(sl) : x.slotKey ? `${fmtDate(x.startsAt, { weekday: "short", day: "numeric", month: "short" })} ${fmtTime24(x.startsAt)}-${fmtTime24(x.endsAt)}` : "Not allotted yet",
      venue: x.venue ? `${x.venue.name}${x.venue.building ? `, ${x.venue.building}` : ""}` : x.hall ?? "Not allotted yet",
      expected: x.expectedAudience, flyer: FLYER[x.flyerStatus ?? ""] ?? "Not started", submitted: x.submittedAt, note: x.reviewNote,
      people: live.map((p) => ({
        role: PEOPLE_ROLES[p.role] ?? p.role, name: p.name, designation: p.designation ?? "", affiliation: p.affiliation ?? "", topic: p.topic ?? "", timeSlot: p.timeSlot ?? "",
        phone: p.phone ?? "", email: p.email ?? "", ref: x.abstracts.find((a) => a.id === p.abstractId)?.refNo ?? "", invite: (p.inviteStatus ?? "").replace(/_/g, " ").toLowerCase().replace(/^./, (ch) => ch.toUpperCase()),
      })),
    };
  });
  const base = `scientific-sessions-${dept.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${new Date().toISOString().slice(0, 10)}`;
  if (q.get("format") === "xlsx") {
    return xlsxResponse(`${base}.xlsx`, [
      { name: "Sessions", title: `${ev.name}: scientific sessions`, subtitle: `${dept} · ${rows.length} session${rows.length === 1 ? "" : "s"}`,
        columns: [{ h: "Session", w: 44 }, { h: "Format", w: 22 }, { h: "Status", w: 16 }, { h: "Day / time", w: 26 }, { h: "Venue", w: 30 }, { h: "Expected participants", w: 12 },
          { h: "Chairperson", w: 26 }, { h: "Co-Chairperson", w: 26 }, { h: "Moderator", w: 26 }, { h: "Speakers / panelists", w: 12 }, { h: "Presenters", w: 10 }, { h: "Flyer", w: 20 }, { h: "Submitted", w: 18 }, { h: "Committee note", w: 40 }],
        rows: rows.map((r) => {
          const one = (role: string) => r.people.filter((p) => p.role === role).map((p) => [p.name, p.designation].filter(Boolean).join(", ")).join("; ");
          return [r.title, r.format, r.status, r.when, r.venue, r.expected, one(PEOPLE_ROLES.CHAIR), one(PEOPLE_ROLES.CO_CHAIR), one(PEOPLE_ROLES.MODERATOR),
            r.people.filter((p) => ["SPEAKER", "KEYNOTE", "PANELIST"].some((k) => PEOPLE_ROLES[k] === p.role)).length, r.people.filter((p) => p.role === PEOPLE_ROLES.PRESENTER).length, r.flyer, r.submitted, r.note];
        }) },
      { name: "People", title: `${ev.name}: session chairs, speakers and presenters`, subtitle: dept,
        columns: [{ h: "Session", w: 40 }, { h: "Role", w: 18 }, { h: "Name", w: 28 }, { h: "Designation", w: 26 }, { h: "Affiliation", w: 30 }, { h: "Topic / title", w: 44 }, { h: "Abstract ID", w: 14 }, { h: "Time slot", w: 14 }, { h: "Contact", w: 16 }, { h: "Email", w: 28 }, { h: "Invitation", w: 12 }],
        rows: rows.flatMap((r) => r.people.map((p) => [r.title, p.role, p.name, p.designation, p.affiliation, p.topic, p.ref, p.timeSlot, p.phone, p.email, p.invite])) },
    ]);
  }
  const pdf = await sessionsReportPdf(rows, { eventName: ev.name, department: dept });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${base}.pdf"`, "cache-control": "no-store" } });
}
