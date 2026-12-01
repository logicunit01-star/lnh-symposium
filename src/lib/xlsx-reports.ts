import "server-only";
import type { Sheet } from "./xlsx";
import { CATEGORY_LABEL, DECISION_LABEL, type WpRow, type dailySheet } from "./wp";
import { fmtDate } from "./utils";

/** Excel versions of the PDF / printable reports (LNH, 29 Nov 2026). Same content as the PDF, one row per record so it can be filtered. */

const MODE: Record<string, string> = { ONSITE: "Onsite", ONLINE: "Online", HYBRID: "Hybrid" };
const status = (r: WpRow) => r.w.status.replace("_", " ");
const venue = (r: WpRow) => (r.w.mode === "ONLINE" ? "Online" : r.venue?.name ?? r.w.hall ?? "");
const pkDay = (d: string) => new Date(`${d}T00:00:00+05:00`);
const generated = () => `Generated ${fmtDate(new Date(), { day: "numeric", month: "short", year: "numeric" })} · 9th LNH Symposium portal`;

const FLYER: Record<string, string> = { PENDING: "Awaiting Marketing review", APPROVED: "Approved", CHANGES: "Changes requested" };
const lines = (t?: string | null) => (t ?? "").replace(/\r\n?/g, "\n").trim();
const facilitatorText = (r: WpRow) => (r.w.facilitatorNames ?? []).map((n, i) => (r.w.facilitatorAffiliations?.[i] ? `${n} (${r.w.facilitatorAffiliations[i]})` : n)).join("\n");
const equipmentText = (r: WpRow) => (r.w.equipment ?? []).map((e) => `${e.item}${e.qty ? ` x ${e.qty}` : ""}${e.source ? ` (${e.source})` : ""}`).join("\n");

/** Workshop Programme: every workshop in the console filter, with ALL its Form A data (1 Dec 2026), one row per workshop,
 *  plus one row per facilitator and per equipment item on their own sheets so they can be filtered. */
export function workshopsListSheets(rows: WpRow[], o: { eventName: string; filter: string; departments?: Map<string, string[]>; submittedBy?: Map<string, string>; site?: string }): Sheet[] {
  type Col = [h: string | { h: string; w?: number }, v: (r: WpRow) => unknown, total?: (rs: WpRow[]) => unknown];
  const sum = (f: (r: WpRow) => number) => (rs: WpRow[]) => rs.reduce((a, r) => a + (f(r) || 0), 0);
  const cols: Col[] = [
    ["Workshop ID", (r) => r.w.workshopNo, () => "Total"],
    [{ h: "Title", w: 46 }, (r) => r.w.title, (rs) => `${rs.length} workshop${rs.length === 1 ? "" : "s"}`],
    [{ h: "Title as first proposed", w: 40 }, (r) => r.w.proposedTitle],
    ["Status", (r) => status(r)], ["Locked", (r) => r.w.locked],
    ["Organizing department", (r) => r.w.department],
    [{ h: "Contributing departments", w: 34 }, (r) => (o.departments?.get(r.w.id) ?? []).join(", ")],
    ["Category", (r) => (r.w.category ? CATEGORY_LABEL[r.w.category] : "")], ["Theme week", (r) => (r.w.themeWeek ? `Week ${r.w.themeWeek}` : "")],
    ["Start", (r) => r.w.startsAt], ["End", (r) => r.w.endsAt], ["Time (24h)", (r) => r.time.replace("–", "-")], ["Days", (r) => r.w.days],
    [{ h: "Venue", w: 30 }, (r) => venue(r)], ["Building", (r) => (r.w.mode === "ONLINE" ? "" : r.venue?.building ?? "")], ["Floor", (r) => (r.w.mode === "ONLINE" ? "" : r.venue?.floor ?? "")],
    ["Mode", (r) => MODE[r.w.mode] ?? r.w.mode], [{ h: "Online link", w: 30 }, (r) => r.w.onlineLink], ["Format", (r) => r.w.format],
    ["Seat cap", (r) => r.w.capacity, sum((r) => r.w.capacity ?? 0)], ["Fee (PKR)", (r) => r.w.fee], ["Early-bird fee (PKR)", (r) => r.w.earlyFee], ["CME hours", (r) => r.w.cmeHours],
    [{ h: "Target audience", w: 40 }, (r) => r.w.targetAudience], [{ h: "Organising person", w: 26 }, (r) => r.w.organiser],
    [{ h: "Description", w: 60 }, (r) => lines(r.w.description)], [{ h: "Educational objectives", w: 70 }, (r) => lines(r.w.objectives)],
    [{ h: "Flyer highlights", w: 50 }, (r) => lines(r.w.flyerHighlights)], [{ h: "Flyer target audience", w: 34 }, (r) => r.w.flyerAudience],
    [{ h: "Preliminary programme", w: 70 }, (r) => lines(r.w.prelimProgramme)],
    [{ h: "Workshop Director", w: 26 }, (r) => r.w.leadFaculty], [{ h: "Director degrees", w: 30 }, (r) => r.w.facultyDegrees], ["Director contact", (r) => r.w.facultyContact],
    [{ h: "Director profile", w: 60 }, (r) => lines(r.w.facultyProfile)],
    [{ h: "Facilitators (name and affiliation)", w: 60 }, facilitatorText], ["Number of facilitators", (r) => r.w.facilitators, sum((r) => r.w.facilitators)],
    ["Volunteers", (r) => r.w.volunteers, sum((r) => r.w.volunteers)], ["Technicians", (r) => r.w.technicians, sum((r) => r.w.technicians)],
    [{ h: "Equipment and consumables", w: 50 }, equipmentText],
    ["Registered", (r) => r.booked, sum((r) => r.booked)], ["Paid", (r) => r.confirmed, sum((r) => r.confirmed)], ["Checked in", (r) => r.attended, sum((r) => r.attended)],
    ["Waiting list", (r) => r.waiting, sum((r) => r.waiting)], ["Fill (%)", (r) => (r.w.capacity ? Math.round(r.fill * 100) : null)], ["Income (PKR)", (r) => r.income, sum((r) => r.income)],
    [{ h: "Submitted by", w: 24 }, (r) => o.submittedBy?.get(r.w.id) ?? ""], ["Submitted on", (r) => r.w.submittedAt], ["Decided on", (r) => r.w.reviewedAt],
    [{ h: "Committee note / reason for rejection", w: 50 }, (r) => r.w.reviewNote], ["Low-fill decision", (r) => (r.w.coChairDecision ? DECISION_LABEL[r.w.coChairDecision] : "")],
    ["Venue clash", (r) => (r.clash ? "Clash" : "")], ["Flyer", (r) => (r.w.status === "APPROVED" ? FLYER[r.w.flyerStatus ?? "PENDING"] ?? r.w.flyerStatus : "")],
    [{ h: "Flyer note", w: 40 }, (r) => r.w.flyerNote], ["Created on", (r) => r.w.createdAt],
    [{ h: "Workshop page", w: 50 }, (r) => (o.site ? `${o.site}/workshops/${r.w.slug}` : r.w.slug)],
  ];
  const sub = `${o.filter || "All workshops"} · ${generated()}`;
  return [
    {
      name: "Workshops", title: `${o.eventName}: pre-symposium workshops`, subtitle: sub,
      columns: cols.map((c) => c[0]), rows: rows.map((r) => cols.map((c) => c[1](r) as never)),
      totals: cols.map((c) => (c[2] ? c[2](rows) : null) as never),
    },
    {
      name: "Facilitators", title: "Facilitators", subtitle: `One row per facilitator · ${sub}`,
      columns: ["Workshop ID", { h: "Workshop", w: 44 }, "Department", "Status", "No.", { h: "Name", w: 32 }, { h: "Affiliation", w: 70 }],
      rows: rows.flatMap((r) => [
        ...(r.w.leadFaculty ? [[r.w.workshopNo, r.w.title, r.w.department, status(r), "Director", r.w.leadFaculty, r.w.facultyDegrees] as never[]] : []),
        ...(r.w.facilitatorNames ?? []).map((n, i) => [r.w.workshopNo, r.w.title, r.w.department, status(r), i + 1, n, r.w.facilitatorAffiliations?.[i] ?? ""] as never[]),
      ]),
    },
    {
      name: "Equipment", title: "Equipment and consumables", subtitle: `One row per item · ${sub}`,
      columns: ["Workshop ID", { h: "Workshop", w: 44 }, "Department", "Status", "Start", { h: "Item", w: 40 }, "Qty", { h: "Source", w: 30 }],
      rows: rows.flatMap((r) => (r.w.equipment ?? []).map((e) => [r.w.workshopNo, r.w.title, r.w.department, status(r), r.w.startsAt, e.item, Number(e.qty) || e.qty, e.source] as never[])),
    },
  ];
}

type Hist = { fromStatus: string | null; toStatus: string; userName: string | null; note: string | null; createdAt: Date };

/** One workshop: the details PDF as a Field / Value sheet, plus equipment and the decision history. */
export function workshopDetailSheets(r: WpRow, o: { eventName: string; departments: string[]; weekLabel?: string | null; history: Hist[] }): Sheet[] {
  const { w } = r;
  const kv: [string, unknown][] = [
    ["Workshop ID", w.workshopNo], ["Title", w.title], ["Department", w.department], ["Category", w.category ? CATEGORY_LABEL[w.category] : ""],
    ["Theme week", w.themeWeek ? `Week ${w.themeWeek}${o.weekLabel ? ` (${o.weekLabel})` : ""}` : ""],
    ["Status", status(r)], ...(w.status === "REJECTED" ? [["Reason for rejection", w.reviewNote], ["Rejected on", w.reviewedAt]] as [string, unknown][] : w.reviewNote ? [["Committee note", w.reviewNote]] as [string, unknown][] : []),
    ["Start", w.startsAt], ["End", w.endsAt], ["Time (24h)", r.time.replace("–", "-")], ["Days", w.days], ["Venue", venue(r)], ["Building", r.venue?.building], ["Mode", MODE[w.mode] ?? w.mode],
    ...(w.onlineLink ? [["Online link", w.onlineLink]] as [string, unknown][] : []),
    ["Seat cap", w.capacity], ["Fee (PKR)", w.fee], ["Format", w.format], ["Target audience", w.targetAudience], ["Organising person", w.organiser],
    ["Contributing departments", o.departments.join(", ")], ["Submitted", w.submittedAt],
    ["Description", w.description], ["Educational objectives", w.objectives], ["Flyer highlights", w.flyerHighlights], ["Flyer target audience", w.flyerAudience], ["Preliminary programme", w.prelimProgramme],
    ["Workshop Director", w.leadFaculty], ["Degrees", w.facultyDegrees], ["Director contact", w.facultyContact], ["Director profile", w.facultyProfile],
    ["Facilitators", w.facilitatorNames.map((n, i) => (w.facilitatorAffiliations?.[i] ? `${n} (${w.facilitatorAffiliations[i]})` : n)).join("\n")], ["Number of facilitators", w.facilitators], ["Volunteers", w.volunteers], ["Technicians", w.technicians],
    ["Registered", r.booked], ["Paid", r.confirmed], ["Checked in", r.attended], ["Waiting list", r.waiting], ["Income (PKR)", r.income],
    ["Low-fill decision", w.coChairDecision ? DECISION_LABEL[w.coChairDecision] : ""],
  ];
  const sub = `${o.eventName} · pre-symposium workshop · ${generated()}`;
  return [
    { name: "Details", title: w.title, subtitle: sub, columns: [{ h: "Field", w: 26 }, { h: "Value", w: 90 }], rows: kv.map(([k, v]) => [k, v as never]) },
    { name: "Equipment", title: w.title, subtitle: "Equipment and consumables", columns: [{ h: "Item", w: 40 }, "Qty", { h: "Source", w: 30 }], rows: (w.equipment ?? []).map((e) => [e.item, Number(e.qty) || e.qty, e.source]) },
    { name: "History", title: w.title, subtitle: "Status changes and committee notes", columns: ["Date", "From", "To", { h: "By", w: 24 }, { h: "Note", w: 70 }],
      rows: o.history.map((h) => [h.createdAt, h.fromStatus?.replace("_", " ") ?? "", h.toStatus.replace("_", " "), h.userName ?? "System", h.note]) },
  ];
}

type Daily = Awaited<ReturnType<typeof dailySheet>>;
/** Daily requirements: summary per day, rooms and timings, consolidated equipment (one row per item and day). */
export function dailySheets(days: [string, Daily][], label: string): Sheet[] {
  const sub = `${label} · ${generated()}`;
  return [
    { name: "Summary", title: "Daily requirements", subtitle: sub, columns: ["Date", "Workshops", "Participants booked", "Facilitators", "Volunteers", "Technicians"],
      rows: days.map(([d, x]) => [pkDay(d), x.rows.length, x.seats, x.staff.fac, x.staff.vol, x.staff.tech]),
      totals: ["Total", days.reduce((a, [, x]) => a + x.rows.length, 0), days.reduce((a, [, x]) => a + x.seats, 0), days.reduce((a, [, x]) => a + x.staff.fac, 0), days.reduce((a, [, x]) => a + x.staff.vol, 0), days.reduce((a, [, x]) => a + x.staff.tech, 0)] },
    { name: "Rooms and timings", title: "Rooms and timings", subtitle: sub,
      columns: ["Date", "Time (24h)", "Workshop ID", { h: "Workshop", w: 44 }, "Department", { h: "Venue", w: 30 }, "Building", "Floor", "Online facility", "Booked", "Seat cap", "Facilitators", "Volunteers", "Technicians", { h: "Workshop Director", w: 26 }, "Director contact"],
      rows: days.flatMap(([d, x]) => x.rows.map((r) => [pkDay(d), r.time.replace("–", "-"), r.w.workshopNo, r.w.title, r.w.department, r.venue?.name ?? r.w.hall, r.venue?.building, r.venue?.floor, r.venue?.onlineFacility,
        r.booked, r.w.capacity, r.w.facilitators, r.w.volunteers, r.w.technicians, r.w.leadFaculty, r.w.facultyContact])) },
    { name: "Equipment", title: "Equipment and consumables (consolidated by source)", subtitle: sub,
      columns: ["Date", { h: "Source", w: 24 }, { h: "Item", w: 36 }, "Qty", { h: "For", w: 60 }, "Checked"],
      rows: days.flatMap(([d, x]) => x.equipment.map((e) => [pkDay(d), e.source, e.item, e.qty, e.for.join("; "), ""])) },
  ];
}

export type Catering = {
  refreshed: Date;
  summary: [string, number, string][];
  days: { d: string; delegates: number; faculty: number; sessions: number; audience: number }[];
  workshops: { date: Date; start: Date; end: Date; id: string | null; title: string; venue: string; booked: number; capacity: number | null; team: number; total: number }[];
};
export function cateringSheets(c: Catering): Sheet[] {
  const sub = `Figures as of ${fmtDate(c.refreshed, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} · ${generated()}`;
  return [
    { name: "Summary", title: "Catering headcounts", subtitle: sub, columns: [{ h: "Figure", w: 40 }, "Count", { h: "Note", w: 50 }], rows: c.summary },
    { name: "Symposium days", title: "Symposium days", subtitle: "Delegates hold a pass for all three days (confirmed plus awaiting payment). Session audiences are department estimates and overlap across parallel halls.",
      columns: ["Day", "Date", "Delegates expected", "Speakers, chairs and panelists", "Approved sessions", "Sum of session audiences"],
      rows: c.days.map((x, i) => [`Day ${i + 1}`, pkDay(x.d), x.delegates, x.faculty, x.sessions, x.audience]) },
    { name: "Workshops", title: "Pre-symposium workshops", subtitle: "Workshop team = lead faculty + facilitators + volunteers + technicians from the approved Form A.",
      columns: ["Date", "Start", "End", "Workshop ID", { h: "Workshop", w: 44 }, { h: "Venue", w: 34 }, "Participants", "Seat cap", "Workshop team", "Total"],
      rows: c.workshops.map((x) => [x.date, x.start, x.end, x.id, x.title, x.venue, x.booked, x.capacity, x.team, x.total]),
      totals: ["Total", null, null, "", "", "", c.workshops.reduce((a, x) => a + x.booked, 0), null, c.workshops.reduce((a, x) => a + x.team, 0), c.workshops.reduce((a, x) => a + x.total, 0)] },
  ];
}
