import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { WpRow } from "./wp";
import { CATEGORY_LABEL, DECISION_LABEL } from "./wp";
import { fmtDate, fmtDateTime, pkr } from "./utils";

/**
 * Workshop details as PDF for the Workshop Programme Chair (LNH, 23 Nov 2026):
 * - workshopsListPdf: every workshop in the console's current filter, one row each (A4 landscape)
 * - workshopDetailPdf: one workshop's full request (A4 portrait)
 */
const NAVY = rgb(0x23 / 255, 0x26 / 255, 0x67 / 255);
const RED = rgb(0xb7 / 255, 0x20 / 255, 0x25 / 255);
const GREY = rgb(0.36, 0.42, 0.55);
const INK = rgb(0.06, 0.09, 0.2);
const LINE = rgb(0.85, 0.87, 0.92);
const SHADE = rgb(0.95, 0.96, 0.98);

const safe = (s: unknown) => String(s ?? "").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ""); // Helvetica (WinAnsi) covers Latin-1
function wrap(text: string, font: PDFFont, size: number, max: number) {
  const out: string[] = [];
  for (const para of safe(text).split("\n")) {
    let cur = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) > max && cur) { out.push(cur); cur = w; } else cur = t;
      while (font.widthOfTextAtSize(cur, size) > max && cur.length > 1) { // a very long word
        let k = cur.length; while (k > 1 && font.widthOfTextAtSize(cur.slice(0, k), size) > max) k--;
        out.push(cur.slice(0, k)); cur = cur.slice(k);
      }
    }
    out.push(cur);
  }
  return out;
}
const dateText = (r: WpRow) => r.w.days > 1
  ? `${fmtDate(r.w.startsAt, { weekday: "short", day: "numeric", month: "short" })} - ${fmtDate(r.w.endsAt, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}`
  : fmtDate(r.w.startsAt, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const venueText = (r: WpRow) => r.w.mode === "ONLINE" ? "Online" : r.venue ? `${r.venue.name}, ${r.venue.building}` : r.w.hall ?? "";
const statusText = (r: WpRow) => `${r.w.status.replace("_", " ")}${r.w.coChairDecision ? ` (${DECISION_LABEL[r.w.coChairDecision]})` : ""}`;

type Ctx = { doc: PDFDocument; reg: PDFFont; bold: PDFFont; W: number; H: number; M: number; page: PDFPage; y: number; title: string; sub: string };
function header(c: Ctx) {
  const { page, W, H, M } = c;
  page.drawRectangle({ x: 0, y: H - 54, width: W, height: 54, color: NAVY });
  page.drawRectangle({ x: 0, y: H - 57, width: W, height: 3, color: RED });
  page.drawText(safe(c.title), { x: M, y: H - 30, size: 15, font: c.bold, color: rgb(1, 1, 1) });
  page.drawText(safe(c.sub), { x: M, y: H - 45, size: 8.5, font: c.reg, color: rgb(0.8, 0.85, 0.95) });
  c.y = H - 78;
}
function newPage(c: Ctx) { c.page = c.doc.addPage([c.W, c.H]); header(c); }
function footers(c: Ctx) {
  const pages = c.doc.getPages();
  pages.forEach((p, i) => p.drawText(safe(`Generated ${fmtDateTime(new Date())} · Page ${i + 1} of ${pages.length}`), { x: c.M, y: 18, size: 7.5, font: c.reg, color: GREY }));
}
async function start(size: [number, number], title: string, sub: string): Promise<Ctx> {
  const doc = await PDFDocument.create();
  doc.setTitle(title); doc.setProducer("9th LNH Symposium portal"); doc.setCreator("9th LNH Symposium portal");
  const c: Ctx = { doc, reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), W: size[0], H: size[1], M: 32, page: null as unknown as PDFPage, y: 0, title, sub };
  newPage(c);
  return c;
}

/** All workshops in the current filter: one table row each. */
export async function workshopsListPdf(rows: WpRow[], o: { eventName: string; filter: string }) {
  const c = await start([842, 595], `${o.eventName}: pre-symposium workshops`, o.filter || "All workshops");
  const { M, W } = c;
  // totals
  const booked = rows.reduce((a, r) => a + r.booked, 0), paid = rows.reduce((a, r) => a + r.confirmed, 0), cap = rows.reduce((a, r) => a + (r.w.capacity ?? 0), 0), income = rows.reduce((a, r) => a + r.income, 0);
  const kpi: [string, string][] = [["Workshops", String(rows.length)], ["Approved", String(rows.filter((r) => r.w.status === "APPROVED").length)], ["Registered", `${booked} / ${cap}`], ["Paid", String(paid)], ["Income", pkr(income)]];
  const kw = (W - 2 * M) / kpi.length;
  kpi.forEach(([l, v], i) => {
    const x = M + i * kw;
    c.page.drawRectangle({ x, y: c.y - 34, width: kw - 8, height: 38, color: SHADE });
    c.page.drawText(safe(l.toUpperCase()), { x: x + 8, y: c.y - 9, size: 7, font: c.bold, color: GREY });
    c.page.drawText(safe(v), { x: x + 8, y: c.y - 26, size: 12, font: c.bold, color: INK });
  });
  c.y -= 52;
  const cols: { h: string; w: number; get: (r: WpRow, i: number) => string; bold?: boolean }[] = [
    { h: "ID", w: 40, get: (r) => r.w.workshopNo ?? "" },
    { h: "Workshop / department", w: 190, get: (r) => `${r.w.title}\n${r.w.department ?? ""}${r.w.category ? ` · ${CATEGORY_LABEL[r.w.category]}` : ""}`, bold: true },
    { h: "Date", w: 92, get: dateText },
    { h: "Time (24h)", w: 58, get: (r) => r.time.replace("–", "-") },
    { h: "Venue", w: 100, get: venueText },
    { h: "Workshop Director", w: 98, get: (r) => r.w.leadFaculty ?? "" },
    { h: "Reg / cap", w: 48, get: (r) => `${r.booked} / ${r.w.capacity ?? "-"}` },
    { h: "Paid", w: 30, get: (r) => String(r.confirmed) },
    { h: "Fee", w: 52, get: (r) => pkr(r.w.fee) },
    { h: "Status", w: 90, get: (r) => `${statusText(r)}${r.w.status === "REJECTED" ? `\nReason: ${r.w.reviewNote || "not recorded"}` : ""}` },
  ];
  const scale = (W - 2 * M) / cols.reduce((a, x) => a + x.w, 0);
  cols.forEach((x) => (x.w *= scale));
  const head = () => {
    c.page.drawRectangle({ x: M, y: c.y - 16, width: W - 2 * M, height: 18, color: NAVY });
    let x = M; for (const col of cols) { c.page.drawText(col.h, { x: x + 4, y: c.y - 11, size: 7.5, font: c.bold, color: rgb(1, 1, 1) }); x += col.w; }
    c.y -= 20;
  };
  head();
  rows.forEach((r, i) => {
    const cells = cols.map((col, k) => {
      const text = col.get(r, i);
      if (!col.bold) return { lines: wrap(text, c.reg, 7.5, col.w - 8), nb: 0, k };
      const [first, ...rest] = text.split("\n"); // first line (the title) in bold, measured with the bold font
      const b = wrap(first, c.bold, 7.5, col.w - 8);
      return { lines: [...b, ...(rest.length ? wrap(rest.join("\n"), c.reg, 7.5, col.w - 8) : [])], nb: b.length, k };
    });
    const h = Math.max(...cells.map((x) => x.lines.length)) * 9.5 + 8;
    if (c.y - h < 34) { newPage(c); head(); }
    if (i % 2) c.page.drawRectangle({ x: M, y: c.y - h + 2, width: W - 2 * M, height: h, color: SHADE });
    let x = M;
    cells.forEach(({ lines, nb }, k) => {
      lines.forEach((ln, j) => c.page.drawText(ln, { x: x + 4, y: c.y - 9 - j * 9.5, size: 7.5, font: j < nb ? c.bold : c.reg, color: nb && j >= nb ? GREY : INK }));
      x += cols[k].w;
    });
    c.y -= h;
    c.page.drawLine({ start: { x: M, y: c.y + 2 }, end: { x: W - M, y: c.y + 2 }, thickness: 0.4, color: LINE });
  });
  if (!rows.length) c.page.drawText("No workshops match this filter.", { x: M, y: c.y - 14, size: 10, font: c.reg, color: GREY });
  footers(c);
  return c.doc.save();
}

/** One workshop: everything on its details page. */
export async function workshopDetailPdf(r: WpRow, o: { eventName: string; departments: string[]; weekLabel?: string | null }) {
  const { w } = r;
  const c = await start([595, 842], w.title.length > 60 ? `${w.title.slice(0, 58)}...` : w.title, `${o.eventName} · pre-symposium workshop${w.workshopNo ? ` ${w.workshopNo}` : ""} · ${statusText(r)}`);
  const { M, W } = c, width = W - 2 * M;
  const need = (h: number) => { if (c.y - h < 40) newPage(c); };
  const heading = (t: string) => { need(30); c.y -= 8; c.page.drawText(safe(t).toUpperCase(), { x: M, y: c.y - 10, size: 9, font: c.bold, color: RED }); c.y -= 16; c.page.drawLine({ start: { x: M, y: c.y }, end: { x: W - M, y: c.y }, thickness: 0.6, color: LINE }); c.y -= 8; };
  const para = (t: string | null | undefined, size = 9.5) => {
    for (const ln of wrap(t || "-", c.reg, size, width)) { need(size + 4); c.page.drawText(ln, { x: M, y: c.y - size, size, font: c.reg, color: INK }); c.y -= size + 3.5; }
    c.y -= 4;
  };
  const grid = (items: [string, string | number | null | undefined][], cols = 3) => {
    const cw = width / cols;
    for (let i = 0; i < items.length; i += cols) {
      const row = items.slice(i, i + cols).map(([l, v]) => ({ l, lines: wrap(v === null || v === undefined || v === "" ? "-" : String(v), c.reg, 9.5, cw - 10) }));
      const h = 12 + Math.max(...row.map((x) => x.lines.length)) * 12.5 + 6;
      need(h);
      row.forEach(({ l, lines }, k) => {
        const x = M + k * cw;
        c.page.drawText(safe(l).toUpperCase(), { x, y: c.y - 8, size: 7, font: c.bold, color: GREY });
        lines.forEach((ln, j) => c.page.drawText(ln, { x, y: c.y - 21 - j * 12.5, size: 9.5, font: c.reg, color: INK }));
      });
      c.y -= h;
    }
  };
  // full title (may be long)
  for (const ln of wrap(w.title, c.bold, 15, width)) { c.page.drawText(ln, { x: M, y: c.y - 15, size: 15, font: c.bold, color: NAVY }); c.y -= 19; }
  para(`${w.workshopNo ? `${w.workshopNo} · ` : ""}${w.department ?? ""}${w.category ? ` · ${CATEGORY_LABEL[w.category]}` : ""}${w.themeWeek ? ` · Week ${w.themeWeek}${o.weekLabel ? ` (${o.weekLabel})` : ""}` : ""}`, 9.5);

  // 29 Nov 2026 (LNH): the rejection status with its reason
  if (w.status === "REJECTED" || w.reviewNote) {
    heading(w.status === "REJECTED" ? "Rejected by the Workshop Committee" : "Committee note");
    if (w.status === "REJECTED" && w.reviewedAt) para(`Decided ${fmtDateTime(w.reviewedAt)}`, 8.5);
    para(w.status === "REJECTED" ? `Reason: ${w.reviewNote || "not recorded"}` : w.reviewNote);
  }
  heading("Schedule and venue");
  grid([
    [w.days > 1 ? "Dates" : "Date", `${dateText(r)}${w.days > 1 ? ` (${w.days} full days)` : ""}`], ["Time (24h)", r.time.replace("–", "-")], ["Venue", venueText(r)],
    ["Mode", { ONSITE: "Onsite", ONLINE: "Online", HYBRID: "Hybrid" }[w.mode] ?? w.mode], ["Seat cap", w.capacity], ["Fee", pkr(w.fee)],
    ["Format", w.format], ["Target audience", w.targetAudience],
    ["Organizing person", w.organiser], ["Contributing departments", o.departments.join(", ")], ["Submitted", w.submittedAt ? fmtDateTime(w.submittedAt) : null],
    ...(w.onlineLink ? [["Online link", w.onlineLink] as [string, string]] : []),
  ]);
  if (w.description) { heading("Description"); para(w.description); }
  if (w.objectives) { heading("Educational objectives"); para(w.objectives); }
  if (w.flyerSummary) { heading("Flyer summary (printed on the flyer)"); para(w.flyerSummary); }
  if (w.prelimProgramme) { heading("Preliminary programme"); para(w.prelimProgramme, 9); }

  heading("Workshop Director");
  grid([["Name", w.leadFaculty], ["Degrees", w.facultyDegrees], ["Contact", w.facultyContact]]);
  if (w.facultyProfile) para(w.facultyProfile);
  if (w.facilitatorNames.length) { para(`Facilitators: ${w.facilitatorNames.map((n, i) => (w.facilitatorAffiliations?.[i] ? `${n} (${w.facilitatorAffiliations[i]})` : n)).join("; ")}`); }

  heading("People and equipment");
  para(`${w.facilitators} facilitators · ${w.volunteers} volunteers · ${w.technicians} technicians`);
  if (w.equipment.length) grid(w.equipment.flatMap((e) => [["Item", e.item], ["Qty", e.qty], ["Source", e.source]] as [string, string | number][]));

  heading("Registrations");
  grid([["Registered", `${r.booked} / ${w.capacity ?? "-"}`], ["Paid", r.confirmed], ["Checked in", r.attended], ["Waiting list", r.waiting], ["Income", pkr(r.income)], ["Status", statusText(r)]]);
  footers(c);
  return c.doc.save();
}

/** 6 Dec 2026 (LNH): a department's scientific sessions, complete: one block per session with its facts and every person. */
export type SessionReport = {
  title: string; format: string; status: string; when: string; venue: string; expected: number | null; flyer: string; submitted: Date | null; note: string | null;
  people: { role: string; name: string; designation: string; affiliation: string; topic: string; timeSlot: string; phone: string; email: string; ref: string; invite: string }[];
};
export async function sessionsReportPdf(rows: SessionReport[], o: { eventName: string; department: string }) {
  const c = await start([842, 595], `${o.eventName}: scientific sessions`, `${o.department} · ${rows.length} session${rows.length === 1 ? "" : "s"}`);
  const { M, W } = c, width = W - 2 * M;
  const need = (h: number) => { if (c.y - h < 40) newPage(c); };
  const cols: { h: string; w: number; get: (p: SessionReport["people"][number]) => string }[] = [
    { h: "Role", w: 70, get: (p) => p.role }, { h: "Name", w: 120, get: (p) => p.name }, { h: "Designation / affiliation", w: 160, get: (p) => [p.designation, p.affiliation].filter(Boolean).join(", ") },
    { h: "Topic / title", w: 190, get: (p) => [p.ref, p.topic].filter(Boolean).join(" · ") }, { h: "Time", w: 60, get: (p) => p.timeSlot },
    { h: "Contact", w: 130, get: (p) => [p.phone, p.email].filter(Boolean).join("\n") }, { h: "Invitation", w: 48, get: (p) => p.invite },
  ];
  const scale = width / cols.reduce((a, x) => a + x.w, 0); cols.forEach((x) => (x.w *= scale));
  rows.forEach((r, n) => {
    need(90);
    if (n) c.y -= 10;
    for (const ln of wrap(r.title, c.bold, 12, width)) { c.page.drawText(ln, { x: M, y: c.y - 12, size: 12, font: c.bold, color: NAVY }); c.y -= 15; }
    const facts = [`Format: ${r.format}`, `Status: ${r.status}`, `Day / time: ${r.when}`, `Venue: ${r.venue}`, `Expected participants: ${r.expected ?? "-"}`, `Flyer: ${r.flyer}`, r.submitted ? `Submitted: ${fmtDateTime(r.submitted)}` : ""].filter(Boolean).join("   ·   ");
    for (const ln of wrap(facts, c.reg, 8.5, width)) { need(12); c.page.drawText(ln, { x: M, y: c.y - 9, size: 8.5, font: c.reg, color: GREY }); c.y -= 11.5; }
    if (r.note) for (const ln of wrap(`Committee note: ${r.note}`, c.reg, 8.5, width)) { need(12); c.page.drawText(ln, { x: M, y: c.y - 9, size: 8.5, font: c.reg, color: RED }); c.y -= 11.5; }
    c.y -= 4;
    const head = () => {
      c.page.drawRectangle({ x: M, y: c.y - 15, width, height: 16, color: NAVY });
      let x = M; for (const col of cols) { c.page.drawText(col.h, { x: x + 4, y: c.y - 10.5, size: 7.5, font: c.bold, color: rgb(1, 1, 1) }); x += col.w; }
      c.y -= 18;
    };
    need(40); head();
    if (!r.people.length) { c.page.drawText("No people entered yet.", { x: M + 4, y: c.y - 9, size: 8, font: c.reg, color: GREY }); c.y -= 14; }
    r.people.forEach((p, i) => {
      const cells = cols.map((col) => wrap(col.get(p) || "-", col === cols[1] ? c.bold : c.reg, 7.5, col.w - 8));
      const h = Math.max(...cells.map((x) => x.length)) * 9.5 + 6;
      if (c.y - h < 34) { newPage(c); head(); }
      if (i % 2) c.page.drawRectangle({ x: M, y: c.y - h + 2, width, height: h, color: SHADE });
      let x = M;
      cells.forEach((lines, k) => { lines.forEach((ln, j) => c.page.drawText(ln, { x: x + 4, y: c.y - 8.5 - j * 9.5, size: 7.5, font: k === 1 ? c.bold : c.reg, color: INK })); x += cols[k].w; });
      c.y -= h;
    });
    c.page.drawLine({ start: { x: M, y: c.y + 1 }, end: { x: W - M, y: c.y + 1 }, thickness: 0.6, color: LINE });
  });
  if (!rows.length) c.page.drawText("No scientific sessions for this department yet.", { x: M, y: c.y - 14, size: 10, font: c.reg, color: GREY });
  footers(c);
  return c.doc.save();
}

/**
 * 16 Dec 2026: a plain table as an A4-landscape PDF (registrations and workshop participants exports).
 * Columns get widths in proportion to w; text wraps inside the cell; the header row repeats on every page.
 */
export async function tablePdf(o: { title: string; sub: string; kpis?: [string, string][]; cols: { h: string; w: number }[]; rows: string[][] }) {
  const c = await start([842, 595], o.title, o.sub);
  const { M, W } = c;
  if (o.kpis?.length) {
    const kw = (W - 2 * M) / o.kpis.length;
    o.kpis.forEach(([l, v], i) => {
      const x = M + i * kw;
      c.page.drawRectangle({ x, y: c.y - 34, width: kw - 8, height: 38, color: SHADE });
      c.page.drawText(safe(l.toUpperCase()), { x: x + 8, y: c.y - 9, size: 7, font: c.bold, color: GREY });
      c.page.drawText(safe(v), { x: x + 8, y: c.y - 26, size: 12, font: c.bold, color: INK });
    });
    c.y -= 52;
  }
  const scale = (W - 2 * M) / o.cols.reduce((a, x) => a + x.w, 0);
  const widths = o.cols.map((x) => x.w * scale);
  const head = () => {
    c.page.drawRectangle({ x: M, y: c.y - 16, width: W - 2 * M, height: 18, color: NAVY });
    let x = M; o.cols.forEach((col, k) => { c.page.drawText(safe(col.h), { x: x + 4, y: c.y - 11, size: 7.5, font: c.bold, color: rgb(1, 1, 1) }); x += widths[k]; });
    c.y -= 20;
  };
  head();
  o.rows.forEach((row, i) => {
    const cells = row.map((t, k) => wrap(t ?? "", k === 0 ? c.bold : c.reg, 7.5, widths[k] - 8).slice(0, 6));
    const h = Math.max(1, ...cells.map((x) => x.length)) * 9.5 + 8;
    if (c.y - h < 34) { newPage(c); head(); }
    if (i % 2) c.page.drawRectangle({ x: M, y: c.y - h + 2, width: W - 2 * M, height: h, color: SHADE });
    let x = M;
    cells.forEach((lines, k) => { lines.forEach((ln, j) => c.page.drawText(ln, { x: x + 4, y: c.y - 9 - j * 9.5, size: 7.5, font: k === 0 ? c.bold : c.reg, color: INK })); x += widths[k]; });
    c.y -= h;
    c.page.drawLine({ start: { x: M, y: c.y + 2 }, end: { x: W - M, y: c.y + 2 }, thickness: 0.4, color: LINE });
  });
  if (!o.rows.length) c.page.drawText("Nothing matches this filter.", { x: M, y: c.y - 14, size: 10, font: c.reg, color: GREY });
  footers(c);
  return c.doc.save();
}
