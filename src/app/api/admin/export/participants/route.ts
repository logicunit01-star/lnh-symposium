import { apiUser } from "@/lib/auth";
import { participants, partFilterFrom, payLabel, ATT_OPTS, PAY_OPTS } from "@/lib/participants";
import { toCsv, csvResponse } from "@/lib/csv";
import { recordsSheet, xlsxResponse } from "@/lib/xlsx";
import { tablePdf } from "@/lib/pdf-workshops";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
/** 16 Dec 2026: Workshop participants export (the page's filters): ?format=csv (default) | xlsx | pdf */
export async function GET(req: Request) {
  if (!(await apiUser("participants"))) return new Response("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f = partFilterFrom(sp);
  const list = await participants(f);
  const name = `workshop-participants-${new Date().toISOString().slice(0, 10)}`;
  const fmt = sp.get("format");
  if (fmt === "pdf") {
    const ws = f.ws ? list[0]?.w : null;
    const sub = [ws ? `${ws.no ?? ""} ${ws.title}`.trim() : f.ws ? "One workshop" : "", f.dept, PAY_OPTS.find(([v]) => v === (f.pay ?? ""))?.[1], ATT_OPTS.find(([v]) => v === (f.att ?? ""))?.[1], f.q ? `"${f.q}"` : "", f.dup ? "Possible duplicates" : ""]
      .filter((x) => x && !x.startsWith("Any")).join(" · ");
    const pdf = await tablePdf({
      title: "9th LNH Symposium: workshop participants", sub: sub || "All workshops",
      kpis: [["Tickets", String(list.length)], ["Paid / waived", String(list.filter((x) => x.r.paymentStatus === "PAID" || x.r.paymentStatus === "WAIVED").length)], ["At the door", String(list.filter((x) => x.i.attendedAt).length)], ["Confirmed", String(list.filter((x) => x.i.verifiedAt).length)], ["Certificates", String(list.filter((x) => x.i.certNo).length)]],
      cols: [{ h: "Ticket", w: 80 }, { h: "Participant", w: 110 }, { h: "Contact", w: 120 }, { h: "Institution / designation", w: 110 }, { h: "Workshop", w: 170 }, { h: "Payment", w: 50 }, { h: "Door", w: 50 }, { h: "Confirmed", w: 55 }],
      rows: list.map(({ i, r, w }) => [i.ticketNo ?? r.regNo, `${r.title} ${r.firstName} ${r.lastName}`, `${r.email}\n${r.phone}`, `${r.institution ?? ""}\n${r.designation ?? ""}`,
        `${w.no ? `${w.no} ` : ""}${w.title}\n${w.department ?? ""} · ${fmtDate(w.startsAt, { day: "numeric", month: "short" })} ${fmtTime(w.startsAt)}`,
        payLabel(r.paymentStatus), i.attendedAt ? fmtDate(i.attendedAt, { day: "numeric", month: "short" }) : "", i.verifiedAt ? fmtDate(i.verifiedAt, { day: "numeric", month: "short" }) : ""]),
    });
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"` } });
  }
  const rows = list.map(({ i, r, w }) => ({
    Ticket: i.ticketNo ?? "", RegNo: r.regNo, Title: r.title, FirstName: r.firstName, LastName: r.lastName, Email: r.email, Phone: r.phone, WhatsApp: r.whatsapp ?? "",
    Designation: r.designation ?? "", Institution: r.institution ?? "", City: r.city ?? "",
    WorkshopID: w.no ?? "", Workshop: w.title, Department: w.department ?? "", WorkshopDate: fmtDateTime(w.startsAt), Venue: w.hall ?? "",
    Payment: payLabel(r.paymentStatus), Fee: i.fee, SymposiumRegistration: r.hasPass ? "Yes" : "No",
    AdmittedAtDoor: i.attendedAt ? fmtDateTime(i.attendedAt) : "", AttendanceConfirmed: i.verifiedAt ? fmtDateTime(i.verifiedAt) : "", ConfirmedBy: i.verifiedBy ?? "", Certificate: i.certNo ?? "",
    Registered: fmtDateTime(r.createdAt),
  }));
  if (fmt === "xlsx") return xlsxResponse(`${name}.xlsx`, [recordsSheet("Participants", rows)]);
  return csvResponse(`${name}.csv`, toCsv(rows.length ? rows : [{ Ticket: "" }]));
}
