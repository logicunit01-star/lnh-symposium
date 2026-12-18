import { and, asc, inArray } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { apiUser, staffScope } from "@/lib/auth";
import { getEvent } from "@/lib/event";
import { WP_STATUSES, wpWorkshops } from "@/lib/wp";
import { fmtDate, fmtDateTime, fmtTime24, ymdPk } from "@/lib/utils";
import { recordsSheet, xlsxResponse } from "@/lib/xlsx";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * 17 Dec 2026 (Workshop Chair): workshop participants report as Excel.
 * Sheet "Participants": one row per participant (workshop no., date, max capacity, total registered, total empty, reg no., name,
 * institution, phone, email, payment status, attendance marked, certificate issued — 18 Dec 2026); a workshop without registrations gets one row.
 * Sheet "Summary": one row per workshop. Same visibility and filters (status, week, department, day) as the Workshop Programme
 * console; without a status filter, rejected workshops are left out. Registered = paid, waived or payment pending (seats held).
 */
export async function GET(req: Request) {
  const u = await apiUser("workshops");
  if (!u) return new Response("Forbidden", { status: 403 });
  const sc = await staffScope(u);
  const q = new URL(req.url).searchParams;
  const status = WP_STATUSES.includes(q.get("status") as any) ? q.get("status")! : undefined;
  const week = Number(q.get("week")) || undefined;
  const dept = sc.all ? q.get("dept") || undefined : undefined;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get("day") ?? "") ? q.get("day")! : undefined;
  const ws = (await wpWorkshops(sc)).filter((r) => (status ? r.w.status === status : r.w.status !== "REJECTED") && (!week || r.w.themeWeek === week) && (!dept || r.w.department === dept) && (!day || ymdPk(r.w.startsAt) === day))
    .sort((a, b) => +a.w.startsAt - +b.w.startsAt || (a.w.workshopNo ?? "").localeCompare(b.w.workshopNo ?? ""));
  const ids = ws.map((r) => r.w.id);
  const tickets = ids.length ? await db.select({ i: s.registrationItems, r: s.registrations }).from(s.registrationItems)
    .innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
    .where(and(inArray(s.registrationItems.sessionId, ids), inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])))
    .orderBy(asc(s.registrations.lastName), asc(s.registrations.firstName)) : [];
  // 18 Dec 2026 (LNH): certificate issued or not; when not, the step still missing (payment, attendance confirmation, feedback)
  const fbKeys = tickets.length ? new Set((await db.select({ sid: s.feedback.sessionId, rid: s.feedback.registrationId }).from(s.feedback)
    .where(inArray(s.feedback.sessionId, ids))).map((x) => `${x.sid}|${x.rid}`)) : new Set<string>();
  const cert = (i: (typeof tickets)[number]["i"], p: (typeof tickets)[number]["r"]) => {
    if (i.certNo) return `Yes (${i.certNo}${i.certAt ? `, ${fmtDate(i.certAt, { day: "numeric", month: "short" })}` : ""})`;
    const miss = [p.paymentStatus === "PENDING" && "payment pending", !i.verifiedAt && "attendance not confirmed by the department", !fbKeys.has(`${i.sessionId}|${p.id}`) && "feedback not submitted"].filter(Boolean);
    return `No${miss.length ? ` (${miss.join("; ")})` : ""}`;
  };
  const pay = (st: string) => (st === "PAID" ? "Paid" : st === "WAIVED" ? "Waived" : "Pending");
  const att = (i: (typeof tickets)[number]["i"]) => (i.verifiedAt ? `Yes (confirmed ${fmtDate(i.verifiedAt, { day: "numeric", month: "short" })})` : i.attendedAt ? `Yes (at the door ${fmtDate(i.attendedAt, { day: "numeric", month: "short" })})` : "No");
  const dateOf = (w: (typeof ws)[number]["w"]) => `${fmtDate(w.startsAt, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}${w.days > 1 ? ` (${w.days} days)` : ""}, ${fmtTime24(w.startsAt)}-${fmtTime24(w.endsAt)}`;
  const rows: Record<string, unknown>[] = [];
  for (const r of ws) {
    const head = {
      "Workshop no.": r.w.workshopNo ?? "", Workshop: r.w.title, Department: r.w.department ?? "", "Date of workshop": dateOf(r.w),
      "Max capacity": r.w.capacity ?? "", "Total registered": r.booked, "Total empty": r.w.capacity != null ? Math.max(0, r.w.capacity - r.booked) : "",
    };
    const mine = tickets.filter((t) => t.i.sessionId === r.w.id);
    if (!mine.length) rows.push({ ...head, "Participant reg no.": "", "Participant name": "(no registrations yet)", Institution: "", "Contact phone": "", "Contact email": "", "Payment status": "", "Attendance marked": "", "Certificate issued": "" });
    for (const { i, r: p } of mine) rows.push({
      ...head, "Participant reg no.": p.regNo, "Participant name": `${p.title} ${p.firstName} ${p.lastName}`.trim(), Institution: p.institution ?? "",
      "Contact phone": p.phone, "Contact email": p.email, "Payment status": pay(p.paymentStatus), "Attendance marked": att(i), "Certificate issued": cert(i, p),
    });
  }
  const summary = ws.map((r) => {
    const mine = tickets.filter((t) => t.i.sessionId === r.w.id);
    return {
      "Workshop no.": r.w.workshopNo ?? "", Workshop: r.w.title, Department: r.w.department ?? "", "Date of workshop": dateOf(r.w),
      "Max capacity": r.w.capacity ?? "", "Total registered": r.booked, "Total empty": r.w.capacity != null ? Math.max(0, r.w.capacity - r.booked) : "",
      Paid: mine.filter((t) => t.r.paymentStatus === "PAID" || t.r.paymentStatus === "WAIVED").length, "Payment pending": mine.filter((t) => t.r.paymentStatus === "PENDING").length,
      "Attendance marked": mine.filter((t) => t.i.verifiedAt || t.i.attendedAt).length, "Certificates issued": mine.filter((t) => t.i.certNo).length, Status: r.w.status.replace("_", " "),
    };
  });
  const ev = await getEvent();
  const filter = [status && `Status: ${status.replace("_", " ").toLowerCase()}`, week && `Week ${week}`, dept && `Department: ${dept}`, day && `Date: ${day}`, !sc.all && `Department view: ${sc.departments.join(", ")}`].filter(Boolean).join(" · ");
  const sub = `${filter || "All workshops (rejected left out)"} · generated ${fmtDateTime(new Date())}`;
  return xlsxResponse(`workshop-participants-report-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    recordsSheet("Participants", rows.length ? rows : [{ Note: "No workshops match this filter." }], { title: `${ev.name}: workshop participants`, subtitle: sub }),
    recordsSheet("Summary", summary.length ? summary : [{ Note: "No workshops match this filter." }], { title: `${ev.name}: workshops summary`, subtitle: sub }),
  ]);
}
