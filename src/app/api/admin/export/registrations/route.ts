import { asc, eq } from "drizzle-orm";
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
  const regs = await db.query.registrations.findMany({ orderBy: asc(s.registrations.createdAt), with: { category: true, items: { with: { session: true } } } });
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
  // ?format=xlsx: the same columns as an Excel workbook (LNH, 29 Nov 2026)
  if (wantsXlsx(req)) return xlsxResponse(`${name}.xlsx`, [recordsSheet(sessionId ? "Participants" : "Registrations", rows)]);
  return csvResponse(`${name}.csv`, toCsv(rows));
}
