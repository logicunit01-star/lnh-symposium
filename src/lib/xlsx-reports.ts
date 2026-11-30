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

/** Workshop Programme: every workshop in the console filter. */
export function workshopsListSheets(rows: WpRow[], o: { eventName: string; filter: string }): Sheet[] {
  const booked = rows.reduce((a, r) => a + r.booked, 0), paid = rows.reduce((a, r) => a + r.confirmed, 0), cap = rows.reduce((a, r) => a + (r.w.capacity ?? 0), 0), income = rows.reduce((a, r) => a + r.income, 0);
  return [{
    name: "Workshops",
    title: `${o.eventName}: pre-symposium workshops`,
    subtitle: `${o.filter || "All workshops"} · ${generated()}`,
    columns: ["Workshop ID", { h: "Title", w: 46 }, "Department", "Category", "Theme week", "Start", "End", "Time (24h)", "Days", { h: "Venue", w: 30 }, "Building", "Mode",
      { h: "Workshop Director", w: 26 }, "Director contact", "Seat cap", "Registered", "Paid", "Checked in", "Waiting list", "Fill (%)", "Fee (PKR)", "Income (PKR)",
      "Status", "Locked", { h: "Committee note / reason for rejection", w: 50 }, "Decided on", "Low-fill decision", "Venue clash"],
    rows: rows.map((r) => [
      r.w.workshopNo, r.w.title, r.w.department, r.w.category ? CATEGORY_LABEL[r.w.category] : "", r.w.themeWeek ? `Week ${r.w.themeWeek}` : "",
      r.w.startsAt, r.w.endsAt, r.time.replace("–", "-"), r.w.days, venue(r), r.w.mode === "ONLINE" ? "" : r.venue?.building ?? "", MODE[r.w.mode] ?? r.w.mode,
      r.w.leadFaculty, r.w.facultyContact, r.w.capacity, r.booked, r.confirmed, r.attended, r.waiting, r.w.capacity ? Math.round(r.fill * 100) : null, r.w.fee, r.income,
      status(r), r.w.locked, r.w.reviewNote, r.w.reviewedAt, r.w.coChairDecision ? DECISION_LABEL[r.w.coChairDecision] : "", r.clash ? "Clash" : "",
    ]),
    totals: ["Total", `${rows.length} workshop${rows.length === 1 ? "" : "s"}`, "", "", "", null, null, "", null, "", "", "", "", "", cap, booked, paid, rows.reduce((a, r) => a + r.attended, 0), rows.reduce((a, r) => a + r.waiting, 0), null, null, income, "", "", "", null, "", ""],
  }];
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
    ["Description", w.description], ["Educational objectives", w.objectives], ["Preliminary programme", w.prelimProgramme],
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
