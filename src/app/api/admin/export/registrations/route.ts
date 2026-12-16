import { and, asc, eq } from "drizzle-orm";
import { REG_TYPES, regConds, regFilterFrom } from "@/lib/reg-filters";
import { tablePdf } from "@/lib/pdf-workshops";
import { fmtDate, pkr } from "@/lib/utils";
import { db, schema as s } from "@/lib/db";
import { apiUser, staffScope } from "@/lib/auth";
import { wpWorkshops } from "@/lib/wp";
import { toCsv, csvResponse } from "@/lib/csv";
import { recordsSheet, wantsXlsx, xlsxResponse } from "@/lib/xlsx";

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session");
  // 6 Dec 2026 (LNH): department staff (HOD) may download the participants of their own department's workshops
  let deptOnly = false;
  if (!(await apiUser("registrations.export"))) {
    const u = await apiUser("workshops");
    if (!u || !sessionId) return new Response("Forbidden", { status: 403 });
    const visible = await wpWorkshops(await staffScope(u));
    if (!visible.some((r) => r.w.id === sessionId)) return new Response("Forbidden", { status: 403 });
    deptOnly = true;
  }
  // 16 Dec 2026: the Registrations page filters (type, workshop, status, category, search) apply to the full export
  const conds = deptOnly ? [] : regConds(regFilterFrom(new URL(req.url).searchParams));
  const regs = await db.query.registrations.findMany({ where: conds.length ? and(...conds) : undefined, orderBy: asc(s.registrations.createdAt), with: { category: true, items: { with: { session: true } } } });
  const all = regs.filter((r) => !sessionId || r.items.some((i) => i.sessionId === sessionId)).map((r) => ({
    RegNo: r.regNo, Title: r.title, FirstName: r.firstName, LastName: r.lastName, Gender: r.gender, Email: r.email, Phone: r.phone,
    Type: r.regType, Approval: r.approvalStatus ?? "", GuestRole: r.guestRole ?? "", GuestSession: r.guestSession ?? "", Department: r.department ?? r.volunteerDepartment ?? "", AcademicYear: r.academicYear ?? "",
    WhatsApp: r.whatsapp ?? "", CNIC: r.cnic ?? "", Qualification: r.qualification ?? "", Province: r.province ?? "", Country: r.country ?? "", EmployeeNo: r.employeeId ?? "", SymposiumPass: r.hasPass ? "Yes" : "No", BanquetIncluded: r.hasPass && r.regType === "PARTICIPANT" ? 1 : 0, ExtraBanquetPasses: r.banquetQty, BanquetFee: r.banquetFee,
    PMDC: r.pmdcNo, Specialty: r.specialty, Designation: r.designation, Institution: r.institution, City: r.city, Address: r.address,
    Category: r.category.label, ConferenceFee: r.conferenceFee, TotalFee: r.totalFee, EarlyBird: r.earlyBird ? "Yes" : "No",
    PaymentStatus: r.paymentStatus, PaymentMethod: r.paymentMethod, PaidAt: r.paidAt, CheckedIn: r.checkedInAt, Certificate: r.certificateNo,
    Sessions: r.items.map((i) => i.session.title).join(" | "), WorkshopIDs: r.items.map((i) => i.session.workshopNo).filter(Boolean).join(" | "), RegisteredAt: r.createdAt,
    ...(sessionId ? { AttendedSession: r.items.find((i) => i.sessionId === sessionId)?.attendedAt ?? "" } : {}),
  }));
  // department staff: the participant's details, contact, payment and attendance; no CNIC, address or other registrations
  const rows = deptOnly ? all.map((r) => ({ RegNo: r.RegNo, Title: r.Title, FirstName: r.FirstName, LastName: r.LastName, Gender: r.Gender, Email: r.Email, Phone: r.Phone, WhatsApp: r.WhatsApp,
    Designation: r.Designation, Specialty: r.Specialty, Qualification: r.Qualification, PMDC: r.PMDC, Institution: r.Institution, City: r.City, Country: r.Country, Category: r.Category, EmployeeNo: r.EmployeeNo,
    PaymentStatus: r.PaymentStatus, PaidAt: r.PaidAt, RegisteredAt: r.RegisteredAt, CheckedIn: r.CheckedIn, AttendedSession: (r as { AttendedSession?: unknown }).AttendedSession ?? "" })) : all;
  const name = `registrations${sessionId ? "-session" : ""}-${new Date().toISOString().slice(0, 10)}`;
  // ?format=pdf (16 Dec 2026): a readable list, A4 landscape (the full details stay in CSV / Excel)
  if (new URL(req.url).searchParams.get("format") === "pdf") {
    const list = regs.filter((r) => !sessionId || r.items.some((i) => i.sessionId === sessionId));
    const f = regFilterFrom(new URL(req.url).searchParams);
    const label = [REG_TYPES.find(([v]) => v === (f.type ?? ""))?.[1], f.status, f.q ? `"${f.q}"` : "", f.ws ? list[0]?.items.find((i) => i.sessionId === f.ws)?.session.title ?? "one workshop" : "", sessionId ? "one workshop" : ""].filter(Boolean).join(" · ");
    const paid = list.filter((r) => r.paymentStatus === "PAID" || r.paymentStatus === "WAIVED").length;
    const pdf = await tablePdf({
      title: "9th LNH Symposium: registrations", sub: label || "All registrations",
      kpis: [["Registrations", String(list.length)], ["Confirmed", String(paid)], ["Symposium", String(list.filter((r) => r.hasPass).length)], ["Workshop only", String(list.filter((r) => !r.hasPass).length)], ["Checked in", String(list.filter((r) => r.checkedInAt).length)]],
      cols: [{ h: "Reg no.", w: 70 }, { h: "Name", w: 110 }, { h: "Contact", w: 120 }, { h: "Institution / designation", w: 120 }, { h: "Registration", w: 150 }, { h: "Fee", w: 50 }, { h: "Payment", w: 55 }, { h: "Checked in", w: 55 }, { h: "Registered", w: 60 }],
      rows: list.map((r) => [r.regNo, `${r.title} ${r.firstName} ${r.lastName}`, `${r.email}\n${r.phone}`, `${r.institution ?? ""}\n${r.designation ?? ""}`,
        `${r.hasPass ? "Symposium" : "Workshop only"}${r.items.length ? `\n${r.items.map((i) => i.session.workshopNo ?? i.session.title).join(", ")}` : ""}`,
        pkr(r.totalFee), r.paymentStatus, r.checkedInAt ? fmtDate(r.checkedInAt, { day: "numeric", month: "short" }) : "", fmtDate(r.createdAt, { day: "numeric", month: "short", year: "numeric" })]),
    });
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"` } });
  }
  // ?format=xlsx: the same columns as an Excel workbook (LNH, 29 Nov 2026)
  if (wantsXlsx(req)) return xlsxResponse(`${name}.xlsx`, [recordsSheet(sessionId ? "Participants" : "Registrations", rows)]);
  return csvResponse(`${name}.csv`, toCsv(rows));
}
