import { desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { apiUser, staffScope } from "@/lib/auth";
import { getEvent } from "@/lib/event";
import { WP_STATUSES, wpWorkshops } from "@/lib/wp";
import { workshopDetailPdf, workshopsListPdf } from "@/lib/pdf-workshops";
import { appUrl, fmtDate, ymdPk } from "@/lib/utils";
import { xlsxResponse } from "@/lib/xlsx";
import { workshopDetailSheets, workshopsListSheets } from "@/lib/xlsx-reports";

export const dynamic = "force-dynamic";

/**
 * Workshop details as PDF (LNH, 23 Nov 2026: for the Workshop Programme Chair).
 * ?id=<workshop> → that workshop's full details; otherwise every workshop in the console filter (status, week, dept, day).
 * ?format=xlsx → the same report as an Excel workbook (LNH, 29 Nov 2026).
 * Same visibility as the Workshop Programme console: committee roles see all departments, department staff their own.
 */
export async function GET(req: Request) {
  const u = await apiUser("workshops");
  if (!u) return new Response("Forbidden", { status: 403 });
  const sc = await staffScope(u);
  const q = new URL(req.url).searchParams;
  const ev = await getEvent();
  const all = await wpWorkshops(sc);
  const stamp = new Date().toISOString().slice(0, 10);
  const pdf = (bytes: Uint8Array, name: string) => new Response(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });

  const excel = q.get("format") === "xlsx";
  const id = q.get("id");
  if (id) {
    const r = all.find((x) => x.w.id === id);
    if (!r) return new Response("Not found", { status: 404 });
    const depts = (await db.select({ d: s.sessionDepartments.department }).from(s.sessionDepartments).where(eq(s.sessionDepartments.sessionId, r.w.id))).map((x) => x.d);
    const slug = r.w.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50) || "workshop";
    const weekLabel = r.w.themeWeek ? ev.themeWeeks[r.w.themeWeek - 1]?.label : null;
    if (excel) {
      const history = await db.select().from(s.sessionReviews).where(eq(s.sessionReviews.sessionId, r.w.id)).orderBy(desc(s.sessionReviews.createdAt));
      return xlsxResponse(`workshop-${slug}-${stamp}.xlsx`, workshopDetailSheets(r, { eventName: ev.name, departments: depts, weekLabel, history }));
    }
    return pdf(await workshopDetailPdf(r, { eventName: ev.name, departments: depts, weekLabel }), `workshop-${slug}-${stamp}.pdf`);
  }
  const status = WP_STATUSES.includes(q.get("status") as any) ? q.get("status")! : undefined;
  const week = Number(q.get("week")) || undefined;
  const dept = sc.all ? q.get("dept") || undefined : undefined;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get("day") ?? "") ? q.get("day")! : undefined;
  const rows = all.filter((r) => (!status || r.w.status === status) && (!week || r.w.themeWeek === week) && (!dept || r.w.department === dept) && (!day || ymdPk(r.w.startsAt) === day));
  const filter = [status && `Status: ${status.replace("_", " ").toLowerCase()}`, week && `Week ${week}`, dept && `Department: ${dept}`, day && `Date: ${fmtDate(new Date(`${day}T12:00:00+05:00`), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}`,
    !sc.all && `Department view: ${sc.departments.join(", ")}`].filter(Boolean).join(" · ");
  if (excel) {
    // 1 Dec 2026: every Form A field, plus the contributing departments and who submitted it
    const ids = rows.map((r) => r.w.id), users = rows.map((r) => r.w.proposedById).filter(Boolean) as string[];
    const departments = new Map<string, string[]>();
    if (ids.length) for (const x of await db.select().from(s.sessionDepartments).where(inArray(s.sessionDepartments.sessionId, ids))) departments.set(x.sessionId, [...(departments.get(x.sessionId) ?? []), x.department]);
    const names = new Map(users.length ? (await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, users))).map((x) => [x.id, x.name]) : []);
    const submittedBy = new Map(rows.filter((r) => r.w.proposedById && names.has(r.w.proposedById)).map((r) => [r.w.id, names.get(r.w.proposedById!)!]));
    return xlsxResponse(`workshops-${stamp}.xlsx`, workshopsListSheets(rows, { eventName: ev.name, filter: filter || "All workshops", departments, submittedBy, site: appUrl() }));
  }
  return pdf(await workshopsListPdf(rows, { eventName: ev.name, filter: filter || "All workshops" }), `workshops-${stamp}.pdf`);
}
