import "server-only";
import { PDFDocument, rgb, type PDFFont, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { appUrl, fmtTime24 } from "./utils";

/**
 * Pre-symposium workshop e-flyer, final template (approved 30 Nov 2026): the light "E" design (header with logo, 9th LNH Symposium,
 * dates and theme; white card with pills, title, facts with icons, QR card with the workshop ID; Workshop Highlights; Who Should Attend;
 * organising person and organizing department; faculty cards; campus scene; contact footer), generated from the Form A record.
 * Content rules from LNH (Hamza, 30 Nov 2026), unchanged:
 * - Workshop Highlights = educational objectives, one per line; Who Should Attend = target audience, comma-separated, one bullet each
 * - Workshop Director with degrees; up to 8 facilitators, each with an optional affiliation (at most 70 words)
 * - no theme week, category or seats left; the theme tagline and the footer (email, phone, website) stay
 * - dates "1st Jan, 2027" / "14th - 15th Jan, 2027"; the venue prints the room once ("Hall E, College of Nursing")
 * - only the organizing department
 * Drawn on a 1280 x 1600 grid and scaled to 1080 x 1350 pt (DM Sans and Poppins embedded in full, so the text stays editable).
 * Long content steps down in size; when it still does not fit, the last lines are shortened with "...".
 */
export type WorkshopFlyer = {
  slug: string; title: string; department: string | null; format: string | null; mode?: string | null; organiser?: string | null;
  startsAt: Date; endsAt: Date; days?: number; venueName: string | null; building: string | null; workshopNo?: string | null;
  capacity: number | null; fee: number; leadFaculty: string | null; facultyDegrees: string | null;
  objectives?: string | null; targetAudience?: string | null; facilitators: { name: string; affiliation?: string | null }[];
};
type Ev = { name: string; mainTheme: string; contactEmail: string; contactPhone: string; eventDays?: string[] };

const DIR = path.join(process.cwd(), "assets", "flyer");
const FILES = ["DMSans_300Light.ttf", "DMSans_400Regular.ttf", "DMSans_500Medium.ttf", "DMSans_700Bold.ttf", "Poppins-Bold.ttf",
  "lnh-logo.png", "symposium-title.pdf", "campus-scene.png"] as const;
let assets: Promise<Record<string, Buffer>> | null = null;
const load = () => (assets ??= Promise.all(FILES.map((n) => readFile(path.join(DIR, n)))).then((b) => Object.fromEntries(FILES.map((n, i) => [n, b[i]])))
  .catch((e) => { assets = null; throw e; }));
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
/** text the embedded fonts can draw: control characters removed, odd spaces normalised */
const clean = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[  -​ ]/g, " ").replace(/\s+/g, " ").trim();
const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
const pkParts = (d: Date) => { const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(d).split("-").map(Number); return { y, m, day }; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "21st Dec, 2026" · "14th - 15th Jan, 2027" · "31st Dec, 2026 - 1st Jan, 2027", as runs of [text, superscript] */
export function flyerDate(a: Date, b: Date, days = 1): [string, boolean][] {
  const s = pkParts(a), e = pkParts(b);
  if (days <= 1 || (s.y === e.y && s.m === e.m && s.day === e.day)) return [[String(s.day), false], [ord(s.day), true], [` ${MON[s.m - 1]}, ${s.y}`, false]];
  if (s.y === e.y && s.m === e.m) return [[String(s.day), false], [ord(s.day), true], [" - ", false], [String(e.day), false], [ord(e.day), true], [` ${MON[e.m - 1]}, ${e.y}`, false]];
  return [[String(s.day), false], [ord(s.day), true], [` ${MON[s.m - 1]}, ${s.y} - `, false], [String(e.day), false], [ord(e.day), true], [` ${MON[e.m - 1]}, ${e.y}`, false]];
}

/** The room once: "Medical College – Pathology Tutorial Room" in "Medical College" → "Pathology Tutorial Room, Medical College". */
export function flyerVenue(room: string | null, building: string | null) {
  let r = clean(room), b = clean(building);
  if (!r) return b;
  if (!b) return r;
  const esc = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  r = r.replace(new RegExp(`^${esc}\\s*[-–—:,]\\s*`, "i"), "").replace(new RegExp(`\\s*[-–—,]?\\s*\\(?${esc}\\)?$`, "i"), "").trim() || r;
  return r.toLowerCase().includes(b.toLowerCase()) ? r : `${r}, ${b}`;
}
/** Educational objectives → bullets (one per line; leading bullets, dashes or numbers dropped). 1 Dec 2026: quotation marks
 *  around the text and lead-in lines ending in ":" ("By the end of the session participants will be able to:") are not shown. */
const unquote = (x: string) => x.replace(/^["“”'‘’]+\s*/, "").replace(/\s*["“”'‘’]+$/, "").trim();
export const highlightItems = (t?: string | null) => (t ?? "").split(/\r?\n/)
  .map((x) => clean(unquote(clean(unquote(clean(x)).replace(/^\s*(?:[-*•·▪◦●]|\d+[.)])\s*/, "")))))
  .filter((x) => x && !/[:：]$/.test(x));
/** A facilitator box typed as "1. Dr A B : Professor at X", "Dr A B - Senior Lecturer", "A B, Chief Pharmacist, PKLI" or
 *  "Dr A B Assistant Professor (Co-Lead)" (before the separate affiliation box, 1 Dec 2026): bullets, numbering and a
 *  "Facilitators:" / "Speaker" heading are dropped, and the designation goes under the name as the affiliation.
 *  Display only: the saved data is not changed. A line that is only a heading gives an empty name (not shown). */
const DESIG = String.raw`(?:(?:Senior|Sr\.?|Assistant|Associate|Asst\.?|Assoc\.?|Consultant|Chief|Head|Lead|Staff|Clinical)\s+)*(?:Professor|Prof\b|Lecturer|Consultant|Registrar|Resident|Fellow|Physiotherapist|Pharmacist|Nurse|Surgeon|Physician|Director|Head|Manager|Instructor|Trainer|Psychologist|Dietitian|Technologist|Coordinator)\b`;
export function splitPerson(name: string, affiliation?: string | null) {
  let n = clean(name).replace(/^(?:[-*•·▪◦●]\s*)+/, "").replace(/^\(?\d{1,2}\s*[.)\-:]\s*/, "")
    .replace(/^(?:facilitators?|speakers?|trainers?|faculty|resource persons?)(?:\s*[:\-–—]\s*|\s*$)/i, "");
  let a = clean(affiliation), rest = "";
  const words = (x: string) => x.replace(/^(?:(?:prof|dr|mr|ms|mrs|miss|engr)(?:\.\s*|\s+))+/i, "").split(/\s+/).filter(Boolean).length;
  const cut = (re: RegExp, min = 1) => { const m = n.match(re); if (m && words(m[1]) >= min && /[A-Za-z]{2}/.test(m[2])) { n = m[1].trim(); rest = m[2].trim(); return true; } return false; };
  cut(/^(.+?)\s*(?:[:：]|\s[-–—]|[–—])\s*(.+)$/) || cut(/^(.+?)\s*,\s*(.+)$/) || cut(new RegExp(`^(.+?)\\s*-\\s*(${DESIG}.*)$`, "i"))
    || cut(new RegExp(`^(.+?\\S)\\s+(${DESIG}.*)$`, "i"), 2);
  const par = n.match(/^(.+?)\s*\(([^()]+)\)$/);            // "Dr A B (Lead Facilitator)" -> "Lead Facilitator" under the name
  if (par && words(par[1]) >= 2) { n = par[1].trim(); rest = rest ? `${par[2]}, ${rest}` : par[2]; }
  if (rest) a = !a ? rest : a.toLowerCase().includes(rest.toLowerCase()) ? a : `${rest}, ${a}`;
  return { name: n.replace(/[,;:.\-–—]+$/, "").trim(), affiliation: a };
}
/** Target audience → bullets (comma-separated in one line, LNH 30 Nov 2026; new lines and semicolons also split) */
export const audienceItems = (t?: string | null) => (t ?? "").split(/[,;\n]/).map((x) => clean(x.replace(/^\s*(?:[-*•·]|and\s)\s*/i, ""))).filter(Boolean);

function wrapLines(text: string, font: PDFFont, size: number, max: number) {
  const out: string[] = [];
  let cur = "";
  for (const w of clean(text).split(" ").filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) <= max || !cur) cur = t; else { out.push(cur); cur = w; }
    while (font.widthOfTextAtSize(cur, size) > max && cur.length > 1) { // a single word longer than the line
      let k = cur.length; while (k > 1 && font.widthOfTextAtSize(cur.slice(0, k), size) > max) k--;
      out.push(cur.slice(0, k)); cur = cur.slice(k);
    }
  }
  if (cur) out.push(cur);
  return out;
}
const ellipsize = (line: string, font: PDFFont, size: number, max: number) => {
  let s = line.replace(/[\s,;:.-]+$/, "");
  while (s && font.widthOfTextAtSize(`${s}...`, size) > max) s = s.slice(0, -1).trimEnd();
  return `${s}...`;
};


const WEEKDAY = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "long" }).format(d);
// line icons (24 x 24, stroked), as in the template
const ICONS: Record<string, string[]> = {
  date: ["M5 5 H19 Q21 5 21 7 V19 Q21 21 19 21 H5 Q3 21 3 19 V7 Q3 5 5 5 Z", "M3 10 H21", "M8 3 V7", "M16 3 V7"],
  time: ["M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z", "M12 7 V12 L15 14"],
  venue: ["M12 21 C12 21 5 14.8 5 9.5 A7 7 0 0 1 19 9.5 C19 14.8 12 21 12 21 Z", "M14.5 9.5 A2.5 2.5 0 1 1 9.5 9.5 A2.5 2.5 0 1 1 14.5 9.5 Z"],
  fee: ["M4.5 6 H19.5 Q21.5 6 21.5 8 V16 Q21.5 18 19.5 18 H4.5 Q2.5 18 2.5 16 V8 Q2.5 6 4.5 6 Z", "M14.6 12 A2.6 2.6 0 1 1 9.4 12 A2.6 2.6 0 1 1 14.6 12 Z", "M6 9.5 V14.5", "M18 9.5 V14.5"],
  format: ["M14.7 6.3 A4 4 0 0 0 9.3 11.7 L3 18 L6 21 L12.3 14.7 A4 4 0 0 0 17.7 9.3 L15.1 11.9 L12.7 11.3 L12.1 8.9 Z"],
  seats: ["M12.2 8 A3.2 3.2 0 1 1 5.8 8 A3.2 3.2 0 1 1 12.2 8 Z", "M3 20 C3 16.7 5.7 14 9 14 C12.3 14 15 16.7 15 20", "M19.5 9 A2.5 2.5 0 1 1 14.5 9 A2.5 2.5 0 1 1 19.5 9 Z", "M16 14.2 C18.9 14.3 21 16.8 21 20"],
};

export async function workshopFlyerPdf(w: WorkshopFlyer, ev: Ev) {
  const A = await load();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${clean(w.title)} - flyer`); doc.setAuthor("Liaquat National Hospital"); doc.setSubject(ev.name); doc.setCreator("9th LNH Symposium portal");
  const W = 1280, H = 1600; // drawn on the template's grid, scaled to 1080 x 1350 at the end
  const page = doc.addPage([W, H]);
  const [light, reg, med, bold, pop] = await Promise.all(["DMSans_300Light.ttf", "DMSans_400Regular.ttf", "DMSans_500Medium.ttf", "DMSans_700Bold.ttf", "Poppins-Bold.ttf"]
    .map((f) => doc.embedFont(A[f], { subset: false })));
  const NAVY = hex("#232667"), RED = hex("#B72025"), BLUE = hex("#0089BF"), CYAN = hex("#00B8D7"), GREY = hex("#5C6B8C"), BODY = hex("#2A3557"), LINE = hex("#DCE6F0"), WHITE = rgb(1, 1, 1);
  const Y = (top: number) => H - top;
  const tw = (t: string, f: PDFFont, z: number, tr = 0) => f.widthOfTextAtSize(t, z) + Math.max(0, t.length - 1) * tr;
  const text = (t: string, x: number, base: number, z: number, f: PDFFont, color: RGB = NAVY, tr = 0) => {
    if (!tr) { page.drawText(t, { x, y: Y(base), size: z, font: f, color }); return; }
    let cx = x; for (const c of t) { page.drawText(c, { x: cx, y: Y(base), size: z, font: f, color }); cx += f.widthOfTextAtSize(c, z) + tr; }
  };
  const centre = (t: string, cx: number, base: number, z: number, f: PDFFont, color: RGB = NAVY, tr = 0) => text(t, cx - tw(t, f, z, tr) / 2, base, z, f, color, tr);
  const runsW = (runs: [string, boolean][], f: PDFFont, z: number) => runs.reduce((a, [t, sup]) => a + f.widthOfTextAtSize(t, sup ? z * 0.56 : z), 0);
  const drawRuns = (runs: [string, boolean][], x: number, base: number, z: number, f: PDFFont, color: RGB = NAVY) => {
    let cx = x; for (const [t, sup] of runs) { const zz = sup ? z * 0.56 : z; text(t, cx, sup ? base - z * 0.4 : base, zz, f, color); cx += f.widthOfTextAtSize(t, zz); }
  };
  const rr = (x: number, top: number, wd: number, ht: number, r: number, o: { color?: RGB; borderColor?: RGB; borderWidth?: number; opacity?: number }) => {
    r = Math.min(r, ht / 2, wd / 2);
    page.drawSvgPath(`M ${r} 0 H ${wd - r} Q ${wd} 0 ${wd} ${r} V ${ht - r} Q ${wd} ${ht} ${wd - r} ${ht} H ${r} Q 0 ${ht} 0 ${ht - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: Y(top), ...o });
  };
  const fit = (t: string, f: PDFFont, z: number, min: number, max: number, tr = 0) => { let s = z; while (s > min && tw(t, f, s, tr) > max) s -= 0.5; return s; };
  const icon = (name: string, x: number, top: number) => {
    rr(x, top, 40, 40, 11, { color: hex("#EAF4FB") });
    for (const d of ICONS[name]) page.drawSvgPath(d, { x: x + 9.5, y: Y(top + 9.5), scale: 21 / 24, borderColor: BLUE, borderWidth: 1.9 * 24 / 21, borderLineCap: 1 as never });
  };

  // ---------- background (white to sky blue) and the campus scene (behind the card) ----------
  const stops: [number, number[]][] = [[0, [248, 251, 253]], [0.4, [244, 248, 251]], [0.62, [233, 242, 248]], [0.82, [188, 215, 233]], [1, [165, 201, 223]]];
  const colAt = (t: number) => { let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [t0, c0] = stops[i], [t1, c1] = stops[i + 1]; const k = (t - t0) / (t1 - t0); return rgb(...(c0.map((c, j) => (c + (c1[j] - c) * k) / 255) as [number, number, number])); };
  for (let i = 0; i < 200; i++) page.drawRectangle({ x: 0, y: H - (i + 1) * (H / 200), width: W, height: H / 200 + 0.8, color: colAt(i / 199) });
  const scene = await doc.embedPng(A["campus-scene.png"]);
  const sw = 640, sh = sw * scene.height / scene.width;
  page.drawImage(scene, { x: (W - sw) / 2, y: 86, width: sw, height: sh });

  // ---------- header: LNH logo, 9th LNH Symposium, dates, theme tagline ----------
  const logo = await doc.embedPng(A["lnh-logo.png"]);
  const lw = 432, lh = lw * logo.height / logo.width;
  page.drawImage(logo, { x: (W - lw) / 2, y: Y(30 + lh), width: lw, height: lh });
  const [titleArt] = await doc.embedPdf(A["symposium-title.pdf"]);
  const taW = 516, taH = taW * titleArt.height / titleArt.width, taTop = 30 + lh + 12;
  page.drawPage(titleArt, { x: (W - taW) / 2, y: Y(taTop + taH), width: taW, height: taH });
  const days = (ev.eventDays?.length ? ev.eventDays : ["2027-01-29", "2027-01-30", "2027-01-31"]).map((d) => pkParts(new Date(`${d}T12:00:00+05:00`)));
  const dRuns: [string, boolean][] = [];
  days.forEach((d, i) => dRuns.push([String(d.day), false], [ord(d.day), true], [i === days.length - 1 ? ", " : i === days.length - 2 ? " & " : ", ", false]));
  const last = days[days.length - 1];
  dRuns.push([`${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][last.m - 1]} ${last.y}`, false]);
  const dBase = taTop + taH + 30;
  drawRuns(dRuns, (W - runsW(dRuns, reg, 25)) / 2, dBase, 25, reg);
  const [themeA, themeB] = ev.mainTheme.includes(":") ? ev.mainTheme.split(/:\s*/) : [ev.mainTheme, ""];
  const conv = (themeB ?? "").match(/^(Convergence of)\s+(.*)$/i);
  centre(clean(conv ? `${themeA}: ${conv[1]}` : `${themeA}${themeB ? ":" : ""}`), W / 2, dBase + 36, 18, light);
  const caps = clean(conv ? conv[2] : themeB).toUpperCase();
  if (caps) centre(caps, W / 2, dBase + 63, fit(caps, med, 18.5, 13, 900, 3.2), med, NAVY, 3.2);

  // ---------- card content is laid out first (heights), then drawn ----------
  const cardX = 70, cardW = 1140, cardTop = 312, inL = cardX + 39, inR = cardX + cardW - 39; // 109 .. 1171
  const leftW = 800, qrX = inR - 236;

  // pills: PRE-SYMPOSIUM WORKSHOP + format · mode
  const modeLabel = { ONSITE: "On-site", ONLINE: "Online", HYBRID: "Hybrid" }[w.mode ?? "ONSITE"] ?? "On-site";
  const pills: [string, "red" | "out"][] = [["PRE-SYMPOSIUM WORKSHOP", "red"], [[clean(w.format), modeLabel].filter(Boolean).join(" · ").toUpperCase(), "out"]];

  // title: Poppins Bold 33, up to 3 lines (steps down to 26)
  let ts = 33, tl = wrapLines(w.title, pop, ts, leftW - 10);
  while (tl.length > 2 && ts > 26) { ts -= 1; tl = wrapLines(w.title, pop, ts, leftW - 10); }
  if (tl.length > 3) tl = [...tl.slice(0, 2), ellipsize(tl.slice(2).join(" "), pop, ts, leftW - 10)];
  const titleTop = cardTop + 30 + 38 + 22; // below the pills
  const titleBottom = titleTop + tl.length * ts * 1.12;
  const factsTop = titleBottom + 22 + 1.5 + 20;

  // facts: 3 columns x 2 rows
  const multi = (w.days ?? 1) > 1;
  const venue = w.mode === "ONLINE" ? "Online" : `${flyerVenue(w.venueName, w.building) || "To be announced"}`;
  type Fact = { icon: string; label: string; value: string | [string, boolean][]; sub?: string };
  const facts: Fact[] = [
    { icon: "date", label: "DATE", value: flyerDate(w.startsAt, w.endsAt, w.days ?? 1), sub: multi ? `${w.days} full days` : WEEKDAY(w.startsAt) },
    { icon: "time", label: "TIME", value: `${fmtTime24(w.startsAt)} - ${fmtTime24(w.endsAt)}`, sub: multi ? "Each day, Pakistan time" : "Pakistan time" },
    { icon: "venue", label: "VENUE", value: venue, sub: w.mode === "HYBRID" ? "Also online" : w.mode === "ONLINE" ? "Link sent to participants" : undefined },
    { icon: "fee", label: "REGISTRATION FEE", value: w.fee > 0 ? `Rs. ${w.fee.toLocaleString("en-US")}` : "Free" },
    { icon: "format", label: "FORMAT · MODE", value: clean(w.format) || "-", sub: modeLabel },
    { icon: "seats", label: "SEAT CAP", value: w.capacity != null ? String(w.capacity) : "-" },
  ];
  const colX = [inL, inL + 269, inL + 539], valW = 205;
  const factLines = facts.map((f) => (typeof f.value === "string" ? (() => { const l = wrapLines(f.value, bold, 20, valW); return l.length > 3 ? [l[0], l[1], ellipsize(l.slice(2).join(" "), bold, 20, valW)] : l; })() : null));
  const factH = (i: number) => 18 + (factLines[i]?.length ?? 1) * 23 + (facts[i].sub ? 20 : 0);
  const row1 = Math.max(factH(0), factH(1), factH(2)), row2 = Math.max(factH(3), factH(4), factH(5));
  const factsBottom = factsTop + row1 + 26 + row2;
  const qrTop = cardTop + 30 + 38 + 16, qrH = 284;
  const rule2 = Math.max(factsBottom, qrTop + qrH + 17) + 24;

  // highlights | who should attend / organising person / organizing department
  const hiItems = highlightItems(w.objectives), whoItems = audienceItems(w.targetAudience);
  const hlX = inL, hlW = 607, rX = inL + 643, rW = inR - (inL + 643);
  const secTop = rule2 + 18;

  // faculty: director + up to 8 facilitators as cards, 3 per row (2 per row when the affiliations are long)
  const fac = w.facilitators.filter((f) => clean(f.name)).slice(0, 8);
  const people = [
    ...(w.leadFaculty ? [{ name: clean(w.leadFaculty), role: "WORKSHOP DIRECTOR", detail: clean(w.facultyDegrees) }] : []),
    ...fac.map((f) => splitPerson(f.name, f.affiliation)).filter((f) => f.name).map((f) => ({ name: f.name, role: "FACILITATOR", detail: f.affiliation })),
  ];
  const initials = (n: string) => { const p = n.replace(/^(?:(?:prof|dr|mr|ms|mrs|miss|assoc|asst|engr)(?:\.\s*|\s+))+/i, "").replace(/[^A-Za-z\s-]/g, " ").split(/\s+/).filter(Boolean); return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "•"; };

  // the layout at a given size step; the card may grow down over the campus scene, never past the footer
  const maxBottom = H - 70;
  type Plan = { hz: number; hi: string[][]; who: string[][]; cols: number; dz: number; detail: string[][]; rows: number[]; facTop: number; bottom: number };
  const plan = (hz: number, dz: number, cols: number, detailMax: number, hiMax: number): Plan => {
    const numW = 38, hl = hiItems.map((t) => wrapLines(t, reg, hz, hlW - numW));
    const who = whoItems.map((t) => wrapLines(t, reg, 16.5, rW - 16));
    const rightH = 24 + who.reduce((a, l) => a + l.length * 24.75, 0) + (clean(w.organiser) ? 22 + 50 : 0) + (clean(w.department) ? 18 + 50 : 0);
    // cap the highlight lines in total (the last kept item ends with "..."); never below what fits beside the right column anyway
    let budget = Math.max(hiMax, Math.floor((rightH - 24) / (hz * 1.3 + 1.5))), hi: string[][] = [];
    for (const l of hl) { if (budget <= 0) break; if (l.length <= budget) { hi.push(l); budget -= l.length; } else { hi.push([...l.slice(0, budget - 1), ellipsize(l.slice(budget - 1).join(" "), reg, hz, hlW - numW)]); budget = 0; } }
    const hiH = 24 + hi.reduce((a, l) => a + l.length * hz * 1.3 + 3, 0);
    const facTop = secTop + Math.max(hiH, rightH) + 16 + 1.5 + 18;
    const cw = (inR - inL - (cols - 1) * 14) / cols, textW = cw - 32 - 46 - 14;
    const detail = people.map((p, i) => { if (!p.detail) return []; const l = wrapLines(p.detail, reg, dz, textW); const max = i === 0 && w.leadFaculty ? Math.max(2, detailMax) : detailMax; // the director keeps the degrees
      return l.length <= max ? l : max <= 0 ? [] : [...l.slice(0, max - 1), ellipsize(l.slice(max - 1).join(" "), reg, dz, textW)]; });
    const nameLines = people.map((p) => Math.min(2, wrapLines(p.name, bold, 17.5, textW).length));
    const rows: number[] = [];
    for (let i = 0; i < people.length; i += cols) rows.push(Math.max(96, ...people.slice(i, i + cols).map((_, k) => 32 + nameLines[i + k] * 21 + 18 + detail[i + k].length * dz * 1.35)));
    const bottom = facTop + 26 + 14 + rows.reduce((a, h) => a + h + 14, 0) - 14 + 30;
    return { hz, hi, who, cols, dz, detail, rows, facTop, bottom: people.length ? bottom : facTop };
  };
  // step down: smaller text, then fewer lines per affiliation, then fewer highlight lines (the last one kept ends with "...")
  const tries: [number, number, number, number, number][] = [
    [14.5, 13.5, 3, 6, 99], [14.5, 13, 3, 4, 99], [14.5, 12.5, 3, 3, 99], [14, 12.5, 3, 3, 99], [13.5, 12, 3, 3, 99], [13.5, 12, 3, 2, 99],
    [13, 12, 3, 2, 14], [13, 11.5, 3, 2, 12], [12.5, 11.5, 3, 2, 10], [12.5, 11.5, 3, 1, 8], [12, 11, 3, 1, 6], [12, 11, 3, 0, 4],
  ];
  let P = plan(...tries[0]);
  for (const t of tries) { P = plan(...t); if (P.bottom <= maxBottom) break; }
  const cardBottom = P.bottom;

  // ---------- draw the card ----------
  rr(cardX, cardTop, cardW, cardBottom - cardTop, 30, { color: WHITE, opacity: 0.93, borderColor: hex("#CFE1EF"), borderWidth: 1.5 });
  let px = inL; const pillTop = cardTop + 30;
  for (const [t, kind] of pills) {
    if (!t) continue;
    const pw = tw(t, bold, 14.5, 1.3) + 32;
    if (kind === "red") rr(px, pillTop, pw, 38, 19, { color: RED });
    else rr(px, pillTop, pw, 38, 19, { color: WHITE, borderColor: hex("#C9DCEB"), borderWidth: 1.5 });
    text(t, px + 16, pillTop + 24.5, 14.5, bold, kind === "red" ? WHITE : BLUE, 1.3);
    px += pw + 12;
  }
  tl.forEach((l, i) => text(l, inL, titleTop + ts * 0.86 + i * ts * 1.12, ts, pop, NAVY));
  page.drawRectangle({ x: inL, y: Y(titleBottom + 22 + 1.5), width: leftW + 7, height: 1.5, color: LINE });

  facts.forEach((f, i) => {
    const x = colX[i % 3], top = factsTop + (i < 3 ? 0 : row1 + 26);
    icon(f.icon, x, top);
    text(f.label, x + 54, top + 13, 14, med, BLUE, 1.8);
    let vy = top + 18 + 19;
    if (typeof f.value === "string") { for (const l of factLines[i]!) { text(l, x + 54, vy, 20, bold); vy += 23; } }
    else { const z = fit("x", bold, 20, 20, 1); const rz = runsW(f.value, bold, z) > valW ? 17 : z; drawRuns(f.value, x + 54, vy, rz, bold); vy += 23; }
    if (f.sub) text(clean(f.sub), x + 54, vy - 2, 14.5, reg, GREY);
  });

  // QR card with the workshop ID
  rr(qrX, qrTop, 236, qrH, 24, { color: hex("#EEF5FB"), borderColor: hex("#CFE1EF"), borderWidth: 1.5 });
  const qr = await doc.embedPng(await QRCode.toBuffer(`${appUrl()}/workshops/${w.slug}`, { margin: 0, width: 600, color: { dark: "#232667", light: "#FFFFFF" } }));
  page.drawImage(qr, { x: qrX + 43, y: Y(qrTop + 20 + 150), width: 150, height: 150 });
  centre("SCAN TO REGISTER", qrX + 118, qrTop + 196, 16.5, bold, NAVY, 0.3);
  centre("Limited seats", qrX + 118, qrTop + 217, 14, reg, GREY);
  if (w.workshopNo) centre(clean(w.workshopNo), qrX + 118, qrTop + 255, 25, bold, RED, 2.4);
  rr(qrX + 26, qrTop + qrH + 12, 184, 5, 2.5, { color: CYAN });

  page.drawRectangle({ x: inL, y: Y(rule2 + 1.5), width: inR - inL, height: 1.5, color: LINE });
  // Workshop Highlights
  text("WORKSHOP HIGHLIGHTS", hlX, secTop + 11, 14.5, bold, BLUE, 2.2);
  let hy = secTop + 24 + P.hz;
  P.hi.forEach((lines, i) => {
    text(String(i + 1).padStart(2, "0"), hlX, hy + 0.5, P.hz + 1, bold, CYAN);
    lines.forEach((l, k) => text(l, hlX + 38, hy + k * P.hz * 1.3, P.hz, reg, BODY));
    hy += lines.length * P.hz * 1.3 + 3;
  });
  // Who should attend, organising person, organizing department
  text("WHO SHOULD ATTEND", rX, secTop + 11, 14.5, bold, BLUE, 2.2);
  let ry = secTop + 24 + 17;
  P.who.forEach((lines) => {
    page.drawRectangle({ x: rX, y: Y(ry - 5.5), width: 7, height: 7, color: CYAN });
    lines.forEach((l, k) => text(l, rX + 16, ry + k * 24.75, 16.5, reg, BODY));
    ry += lines.length * 24.75;
  });
  const block = (label: string, value: string) => {
    ry += 22; text(label, rX, ry + 10, 13, bold, GREY, 2);
    const v = wrapLines(value, bold, 17.5, rW)[0] ?? ""; text(v, rX, ry + 34, fit(v, bold, 17.5, 13, rW), bold);
    ry += 50;
  };
  if (clean(w.organiser)) block("ORGANISING PERSON", clean(w.organiser));
  if (clean(w.department)) block("ORGANIZING DEPARTMENT", clean(w.department));

  // Faculty
  if (people.length) {
    const facTop = P.facTop;
    page.drawRectangle({ x: inL, y: Y(facTop - 18), width: inR - inL, height: 1.5, color: LINE });
    text("FACULTY", inL, facTop + 17, 14.5, bold, BLUE, 2.2);
    const cnt = `${people.length} TRAINER${people.length === 1 ? "" : "S"}`, cntW = tw(cnt, bold, 14, 0.6) + 24, cx0 = inL + tw("FACULTY", bold, 14.5, 2.2) + 14;
    rr(cx0, facTop, cntW, 28, 14, { color: hex("#EAF2F9") });
    text(cnt, cx0 + 12, facTop + 19, 14, bold, NAVY, 0.6);
    const cw = (inR - inL - (P.cols - 1) * 14) / P.cols, textW = cw - 32 - 46 - 14;
    let rowTop = facTop + 26 + 14;
    for (let r = 0; r < P.rows.length; r++) {
      for (let c = 0; c < P.cols; c++) {
        const i = r * P.cols + c; if (i >= people.length) break;
        const p = people[i], x = inL + c * (cw + 14);
        rr(x, rowTop, cw, P.rows[r], 16, { color: hex("#EEF5FB"), borderColor: hex("#D6E6F2"), borderWidth: 1.5 });
        page.drawCircle({ x: x + 16 + 23, y: Y(rowTop + 16 + 23), size: 22, color: WHITE, borderColor: CYAN, borderWidth: 2 });
        const ini = initials(p.name); centre(ini, x + 39, rowTop + 16 + 29, 16, bold, NAVY);
        const tx = x + 16 + 46 + 14;
        const nl = wrapLines(p.name, bold, 17.5, textW).slice(0, 2);
        let ty = rowTop + 32;
        nl.forEach((l, k) => text(k === 1 && wrapLines(p.name, bold, 17.5, textW).length > 2 ? ellipsize(l, bold, 17.5, textW) : l, tx, ty + k * 21, 17.5, bold));
        ty += (nl.length - 1) * 21 + 20;
        text(p.role, tx, ty, 12.5, bold, BLUE, 1.6);
        ty += 4;
        P.detail[i].forEach((l) => { ty += P.dz * 1.35; text(l, tx, ty, P.dz, reg, GREY); });
      }
      rowTop += P.rows[r] + 14;
    }
  }

  // footer (kept, LNH 30 Nov 2026): email | phone | website
  const foot = [clean(ev.contactEmail), clean(ev.contactPhone), `${appUrl().replace(/^https?:\/\//, "")}/workshops`].filter(Boolean).join("   |   ");
  centre(foot, W / 2, H - 28, fit(foot, med, 21, 13, W - 80), med);

  page.scale(1080 / W, 1350 / H); // 1080 x 1350 pt, the size used for social media and the standee
  return doc.save();
}
