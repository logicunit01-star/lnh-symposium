import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";
import { toCsv, csvResponse } from "@/lib/csv";
import { recordsSheet, wantsXlsx, xlsxResponse } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/**
 * 6 Dec 2026 (LNH): the abstracts assigned to a department for review (as on Department → Abstract review), as Excel (?format=xlsx)
 * or CSV. ?dept=<name>: department staff with abstract review for that department; the abstracts committee any department.
 * The Scientific Committee's internal notes are not included.
 */
export async function GET(req: Request) {
  const u = await currentUser();
  const dept = new URL(req.url).searchParams.get("dept") ?? "";
  if (!u || !dept || !(can(u, "abstracts") || deptsWith(u.depts, "dept.abstracts").includes(dept))) return new Response("Forbidden", { status: 403 });
  const rows = await db.select().from(s.abstracts).where(eq(s.abstracts.assignedDept, dept)).orderBy(asc(s.abstracts.phase), asc(s.abstracts.refNo));
  const STATUS: Record<string, string> = { SUBMITTED: "Awaiting department review", UNDER_REVIEW: "Under review", ACCEPTED: "Accepted", REJECTED: "Rejected", BACK: "Returned to the Secretariat" };
  const out = rows.map((a) => ({
    ID: a.refNo, Submitted: a.createdAt, Phase: a.phase, Preferred: a.presentationPref ?? a.type, Kind: a.kind, Speciality: a.specialty,
    Title: a.abstractTitle, PresentingAuthor: a.presentingAuthor, Designation: a.designation, Organization: a.organization, Department: a.department, City: a.city, Country: a.country,
    Email: a.email, Contact: a.mobile, CoAuthors: (a.coAuthors ?? []).map((c) => `${c.name} (${c.affiliation})`).join("; "), Keywords: a.keywords, Words: a.wordCount,
    DeptDecision: a.hodDecision, DeptScore: a.hodTotal, DeptNotes: a.hodNotes, Status: STATUS[a.status] ?? a.status, AcceptedAs: a.acceptedAs, Abstract: a.body,
  }));
  const name = `abstracts-${dept.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${new Date().toISOString().slice(0, 10)}`;
  if (wantsXlsx(req)) return xlsxResponse(`${name}.xlsx`, [recordsSheet("Abstracts", out, { title: `Abstracts assigned to ${dept}`, subtitle: `${out.length} abstract${out.length === 1 ? "" : "s"}` })]);
  return csvResponse(`${name}.csv`, toCsv(out));
}
