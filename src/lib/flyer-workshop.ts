import "server-only";
import { PDFDocument, TextRenderingMode, beginText, endText, popGraphicsState, pushGraphicsState, rgb, setFontAndSize, setTextMatrix, setTextRenderingMode, showText, type PDFFont, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { appUrl, fmtTime24 } from "./utils";

/**
 * Pre-symposium workshop e-flyer, final template (approved 30 Nov 2026): the light "E" design (header with logo, 9th LNH Symposium,
 * dates and theme; white card with pills, title, facts with icons, QR card with the workshop ID; Workshop Highlights; Who Should Attend;
 * organizing person and organizing department; faculty cards; campus scene; contact footer), generated from the Form A record.
 * Content rules from LNH (Hamza, 30 Nov 2026), unchanged:
 * - 2 Dec 2026 (decision): the flyer summary (required, max 140 characters) is printed under the title; the educational objectives
 *   are NOT printed (no Workshop Highlights). Who Should Attend = target audience, comma-separated, one bullet each
 * - Workshop Director with degrees; up to 8 facilitators, each with an optional affiliation (at most 70 words)
 * - no theme week, category or seats left; the theme tagline and the footer (email, phone, website) stay
 * - dates "1st Jan, 2027" / "14th - 15th Jan, 2027"; the venue prints the room once ("Hall E, College of Nursing")
 * - only the organizing department
 * 1 Dec 2026: A4 width; the height follows the content, at most A4 (a short flyer is a shorter page, not empty space).
 * Header: LNH logo beside "9th LNH Symposium", with the symposium dates and the theme under it. The campus building is always
 * visible below the card. Nothing is cut or skipped: long content steps down in size, and when it still does
 * not fit above the building the flyer is marked "does not fit" (staff preview only) and Marketing cannot approve it
 * (workshopFlyerCheck) until the department shortens the text.
 * Drawn on a 1280 x 1810 grid and scaled to A4 (595.28 x 841.89 pt; DM Sans and Poppins embedded in full, so the text stays editable).
 */
export type WorkshopFlyer = {
  slug: string; title: string; department: string | null; format: string | null; mode?: string | null; organiser?: string | null;
  startsAt: Date; endsAt: Date; days?: number; venueName: string | null; building: string | null; workshopNo?: string | null;
  capacity: number | null; fee: number; leadFaculty: string | null; facultyDegrees: string | null;
  objectives?: string | null; targetAudience?: string | null;
  flyerSummary?: string | null; // 2 Dec 2026: required on Form A, printed under the title (the educational objectives are no longer printed)
  facilitators: { name: string; affiliation?: string | null }[];
  // 4 Dec 2026: the scientific session flyer uses the same design (LNH answers): "SCIENTIFIC SESSION" + symposium day, facts
  // day / time / venue only, no summary, session leads and speakers with names and designations, QR to the session in the agenda
  session?: { day: string | null; slotted: boolean; leads: { name: string; role: string; detail?: string | null }[]; speakers: { name: string; role: string; detail?: string | null }[]; qrUrl: string };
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
/**
 * 4 Dec 2026: the role printed on a facilitator card comes from what the department typed with the affiliation, and the marker is
 * taken out of the affiliation: "(Lead)" / "Lead Facilitator" → LEAD FACILITATOR, "(Co-Lead)" / "Co lead" → CO-LEAD FACILITATOR,
 * "(Guest Speaker)" → GUEST SPEAKER, "Speaker & Moderator" → SPEAKER & MODERATOR; otherwise FACILITATOR.
 */
export function facultyRole(aff?: string | null): { role: string; detail: string } {
  let a = clean(aff), role = "FACILITATOR";
  const take = (re: RegExp, r: string) => { if (role === "FACILITATOR" && re.test(a)) { role = r; a = a.replace(re, " "); } };
  take(/^\s*co[-\s]?lead\s+facilitator\s*$/i, "CO-LEAD FACILITATOR");
  take(/^\s*lead\s+facilitator\s*$/i, "LEAD FACILITATOR");
  take(/[(\[]\s*co[-\s]?lead(?:\s+facilitator)?\s*[)\]]|[,;-]\s*co[-\s]?lead(?:\s+facilitator)?\s*$/i, "CO-LEAD FACILITATOR");
  take(/[(\[]\s*lead(?:\s+facilitator)?\s*[)\]]|[,;-]\s*lead\s+facilitator\s*$/i, "LEAD FACILITATOR");
  take(/[(\[]\s*guest\s+speaker\s*[)\]]/i, "GUEST SPEAKER");
  take(/\bspeaker\s*(?:&|and)\s*moderator\b/i, "SPEAKER & MODERATOR");
  take(/[(\[]\s*(?:invited\s+)?speaker\s*[)\]]/i, "SPEAKER");
  return { role, detail: clean(a).replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "") };
}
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

export type FlyerFit = { ok: boolean; message: string };
/** The flyer PDF (A4). A flyer that does not fit is still drawn for the staff preview, with a red "does not fit" notice. */
export async function workshopFlyerPdf(w: WorkshopFlyer, ev: Ev, o: { notice?: string } = {}) { return (await buildFlyer(w, ev, o)).pdf; }
/** Does the content fit on the A4 flyer above the campus building, with nothing cut? (checked before Marketing approves) */
export async function workshopFlyerCheck(w: WorkshopFlyer, ev: Ev): Promise<FlyerFit> { return (await buildFlyer(w, ev)).fit; }
/** The flyer input from a workshop record and its venue */
export function flyerInput(w: {
  slug: string; title: string; department: string | null; format: string | null; mode: string | null; organiser: string | null; startsAt: Date; endsAt: Date;
  days: number | null; hall: string | null; workshopNo: string | null; capacity: number | null; fee: number; leadFaculty: string | null; facultyDegrees: string | null;
  objectives: string | null; targetAudience: string | null; flyerSummary?: string | null; facilitatorNames: string[] | null; facilitatorAffiliations?: (string | null)[] | null;
}, v?: { name: string | null; building: string | null } | null): WorkshopFlyer {
  return {
    slug: w.slug, title: w.title, department: w.department, format: w.format, mode: w.mode, organiser: w.organiser,
    startsAt: w.startsAt, endsAt: w.endsAt, days: w.days ?? 1, venueName: v?.name ?? w.hall, building: v?.building ?? null, workshopNo: w.workshopNo,
    capacity: w.capacity, fee: w.fee, leadFaculty: w.leadFaculty, facultyDegrees: w.facultyDegrees,
    objectives: w.objectives, targetAudience: w.targetAudience, flyerSummary: w.flyerSummary ?? null,
    facilitators: (w.facilitatorNames ?? []).map((name, i) => ({ name, affiliation: w.facilitatorAffiliations?.[i] ?? null })),
  };
}

async function buildFlyer(w: WorkshopFlyer, ev: Ev, o: { notice?: string } = {}): Promise<{ pdf: Uint8Array; fit: FlyerFit }> {
  const A = await load();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${clean(w.title)} - flyer`); doc.setAuthor("Liaquat National Hospital"); doc.setSubject(ev.name); doc.setCreator("9th LNH Symposium portal");
  // drawn on a 1280-wide grid; the height follows the content, at most A4 (1 : 1.414), and is scaled to A4 width at the end
  const W = 1280, HMAX = 1810;
  let H = HMAX;
  const page = doc.addPage([W, HMAX]);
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

  /** text filled with the "9th LNH Symposium" gradient (2 Dec 2026): the text is a clipping path, then coloured strips */
  const GRAD: [number, [number, number, number]][] = [[0, [2, 156, 201]], [0.1, [3, 183, 214]], [0.4, [1, 181, 213]], [0.7, [2, 162, 204]], [1, [1, 130, 188]]];
  const gradAt = (t: number) => { let i = 0; while (i < GRAD.length - 2 && t > GRAD[i + 1][0]) i++; const [t0, c0] = GRAD[i], [t1, c1] = GRAD[i + 1]; const k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return rgb(...(c0.map((c, j) => (c + (c1[j] - c) * k) / 255) as [number, number, number])); };
  const gradientText = (lines: string[], x: number, firstBase: number, lead: number, z: number, f: PDFFont) => {
    if (!lines.length) return;
    const key = page.node.newFontDictionary(f.name, f.ref);
    const width = Math.max(...lines.map((l) => f.widthOfTextAtSize(l, z)));
    page.pushOperators(pushGraphicsState(), beginText(), setFontAndSize(key, z), setTextRenderingMode(TextRenderingMode.Clip),
      ...lines.flatMap((l, i) => [setTextMatrix(1, 0, 0, 1, x, Y(firstBase + i * lead)), showText(f.encodeText(l))]), endText());
    const top = firstBase - z, bottom = firstBase + (lines.length - 1) * lead + z * 0.35, n = 160;
    for (let k = 0; k < n; k++) page.drawRectangle({ x: x + (width * k) / n, y: Y(bottom), width: width / n + 0.6, height: bottom - top, color: gradAt(k / (n - 1)) });
    page.pushOperators(popGraphicsState());
  };

  // ---------- sizes of the campus scene and the header (drawn once the page height is known) ----------
  const scene = await doc.embedPng(A["campus-scene.png"]);
  const sw = 720, sh = sw * scene.height / scene.width;
  // header: LNH logo | "9th LNH Symposium" with the dates and the theme under it (1 Dec 2026)
  const logo = await doc.embedPng(A["lnh-logo.png"]);
  const [titleArt] = await doc.embedPdf(A["symposium-title.pdf"]);
  // same letter height for "Liaquat National Hospital" and "9th LNH Symposium" (1 Dec 2026): capitals 26/123 of the logo
  // image height and 0.708 of the title artwork height, both 28 units here
  const CAP = 28, lh = CAP * 123 / 26, lw = lh * logo.width / logo.height;
  const taH = CAP / 0.708, taW = taH * titleArt.width / titleArt.height;
  const days = (ev.eventDays?.length ? ev.eventDays : ["2027-01-29", "2027-01-30", "2027-01-31"]).map((d) => pkParts(new Date(`${d}T12:00:00+05:00`)));
  const dRuns: [string, boolean][] = [];
  days.forEach((d, i) => dRuns.push([String(d.day), false], [ord(d.day), true], [i === days.length - 1 ? ", " : i === days.length - 2 ? " & " : ", ", false]));
  const lastDay = days[days.length - 1];
  dRuns.push([`${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][lastDay.m - 1]} ${lastDay.y}`, false]);
  const [themeA, themeB] = ev.mainTheme.includes(":") ? ev.mainTheme.split(/:\s*/) : [ev.mainTheme, ""];
  const conv = (themeB ?? "").match(/^(Convergence of)\s+(.*)$/i);
  const theme1 = clean(conv ? `${themeA}: ${conv[1]}` : `${themeA}${themeB ? ":" : ""}`), caps = clean(conv ? conv[2] : themeB).toUpperCase();
  const gap = 26, hTop = 30, colW = Math.max(taW, 440), hx = (W - (lw + gap + colW)) / 2, colC = hx + lw + gap + colW / 2;
  const dBase = hTop + taH + 28, t1Base = dBase + (theme1 ? 27 : 0), capsBase = t1Base + (caps ? 24 : 0);
  const hH = capsBase + 8 - hTop;

  // ---------- card content is laid out first (heights), then drawn ----------
  const cardX = 70, cardW = 1140, cardTop = hTop + hH + 26, inL = cardX + 39, inR = cardX + cardW - 39; // 109 .. 1171
  const leftW = 800, qrX = inR - 236;

  // pills: PRE-SYMPOSIUM WORKSHOP + format · mode
  const modeLabel = { ONSITE: "On-site", ONLINE: "Online", HYBRID: "Hybrid" }[w.mode ?? "ONSITE"] ?? "On-site";
  const S = w.session;
  const pills: [string, "red" | "out"][] = S ? [["SCIENTIFIC SESSION", "red"], [clean(S.day).toUpperCase(), "out"]]
    : [["PRE-SYMPOSIUM WORKSHOP", "red"], [[clean(w.format), modeLabel].filter(Boolean).join(" · ").toUpperCase(), "out"]];

  // title: Poppins Bold 33, up to 3 lines (steps down to 26)
  let ts = 33, tl = wrapLines(w.title, pop, ts, leftW - 10);
  while (tl.length > 2 && ts > 26) { ts -= 1; tl = wrapLines(w.title, pop, ts, leftW - 10); }
  const titleTop = cardTop + 30 + 38 + 18; // below the pills
  const titleBottom = titleTop + tl.length * ts * 1.12;
  // flyer summary under the title (2 Dec 2026: required on Form A; replaces the Workshop Highlights), its own line breaks kept
  // one typography for the card (2 Dec 2026): every label DM Sans Medium 17 blue, every value (facts, audience, organiser,
  // department and the summary) DM Sans Bold 22 navy on a 25.5 line
  const LZ = 17, LT = 2, VZ = 22, VL = 25.5;
  const SZ = VZ, summary = (S ? "" : w.flyerSummary ?? "").split(/\r?\n/).map(clean).filter(Boolean).flatMap((t) => wrapLines(t, bold, SZ, leftW - 10));
  const summaryBottom = summary.length ? titleBottom + 16 + summary.length * VL : titleBottom;
  const factsTop = summaryBottom + 18 + 1.5 + 18;

  // facts: 3 columns x 2 rows
  const multi = (w.days ?? 1) > 1;
  const venue = w.mode === "ONLINE" ? "Online" : `${flyerVenue(w.venueName, w.building) || "To be announced"}`;
  type Fact = { icon: string; label: string; value: string | [string, boolean][]; sub?: string };
  const tba = !!S && !S.slotted;
  const facts: Fact[] = S ? [
    { icon: "date", label: "DAY", value: tba ? "To be announced" : flyerDate(w.startsAt, w.endsAt, 1), sub: tba ? undefined : [clean(S.day), WEEKDAY(w.startsAt)].filter(Boolean).join(" · ") },
    { icon: "time", label: "TIME", value: tba ? "To be announced" : `${fmtTime24(w.startsAt)} - ${fmtTime24(w.endsAt)}`, sub: tba ? undefined : "Pakistan time" },
    { icon: "venue", label: "VENUE", value: flyerVenue(w.venueName, w.building) || "To be announced" },
  ] : [
    { icon: "date", label: "DATE", value: flyerDate(w.startsAt, w.endsAt, w.days ?? 1), sub: multi ? `${w.days} full days` : WEEKDAY(w.startsAt) },
    { icon: "time", label: "TIME", value: `${fmtTime24(w.startsAt)} - ${fmtTime24(w.endsAt)}`, sub: multi ? "Each day, Pakistan time" : "Pakistan time" },
    { icon: "venue", label: "VENUE", value: venue, sub: w.mode === "HYBRID" ? "Also online" : w.mode === "ONLINE" ? "Link sent to participants" : undefined },
    { icon: "fee", label: "REGISTRATION FEE", value: w.fee > 0 ? `Rs. ${w.fee.toLocaleString("en-US")}` : "Free" },
    { icon: "format", label: "FORMAT · MODE", value: clean(w.format) || "-", sub: modeLabel },
    { icon: "seats", label: "SEAT CAP", value: w.capacity != null ? String(w.capacity) : "-" },
  ];
  const colX = [inL, inL + 269, inL + 539], valW = 212;
  const factLines = facts.map((f) => (typeof f.value === "string" ? wrapLines(f.value, bold, 22, valW) : null));
  const factH = (i: number) => 22 + (factLines[i]?.length ?? 1) * VL + (facts[i].sub ? 21 : 0);
  const row1 = Math.max(factH(0), factH(1), factH(2)), row2 = facts.length > 3 ? Math.max(factH(3), factH(4), factH(5)) : -22;
  const factsBottom = factsTop + row1 + 22 + row2;
  const qrTop = cardTop + 30 + 38 + 16, qrH = 284;
  const rule2 = Math.max(factsBottom, qrTop + qrH + 17) + 20;

  // who should attend | organizing person / organizing department (2 Dec 2026: the educational objectives are not printed)
  const whoItems = S ? [] : audienceItems(w.targetAudience);
  const hlX = inL, hlW = 607, rX = inL + 643, rW = inR - (inL + 643);
  const secTop = rule2 + 16;

  // faculty: director + up to 8 facilitators as cards, 3 per row (2 per row when the affiliations are long)
  const fac = w.facilitators.filter((f) => clean(f.name)).slice(0, 8);
  type Person = { name: string; role: string; detail: string };
  const P1 = (x: { name: string; role: string; detail?: string | null }): Person => ({ name: clean(x.name), role: x.role.toUpperCase(), detail: clean(x.detail) });
  // the faculty block(s): workshops one FACULTY block; sessions SESSION LEADS + SPEAKERS
  const groups: { label: string; count?: string; people: Person[] }[] = S
    ? [{ label: "SESSION LEADS", people: S.leads.filter((x) => clean(x.name)).map(P1) }, { label: "SPEAKERS", people: S.speakers.filter((x) => clean(x.name)).map(P1) }].filter((g) => g.people.length)
    : [{ label: "FACULTY", people: [
        ...(w.leadFaculty ? [{ name: clean(w.leadFaculty), role: "WORKSHOP DIRECTOR", detail: clean(w.facultyDegrees) }] : []),
        ...fac.map((f) => splitPerson(f.name, f.affiliation)).filter((f) => f.name).map((f) => ({ name: f.name, ...facultyRole(f.affiliation) })),
      ] }].map((g) => ({ ...g, count: `${g.people.length} TRAINER${g.people.length === 1 ? "" : "S"}` }));
  const people = groups.flatMap((g) => g.people);
  const initials = (n: string) => { const p = n.replace(/^(?:(?:prof|dr|mr|ms|mrs|miss|assoc|asst|engr)(?:\.\s*|\s+))+/i, "").replace(/[^A-Za-z\s-]/g, " ").split(/\s+/).filter(Boolean); return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "•"; };

  // the layout at a given size step; everything is shown in full, and the card must end above the campus building
  const GAP = 12, maxBottom = HMAX - 80 - sh - GAP; // the whole building stays visible below the card (2 Dec 2026)
  const orgLines = (z: number) => [clean(w.organiser), clean(w.department)].filter(Boolean).map((v) => wrapLines(v, bold, z, rW));
  type Plan = { hz: number; wz: number; dz: number; hi: string[][]; who: string[][]; org: string[][]; cols: number; detail: string[][]; names: string[][]; rows: number[]; facTop: number; bottom: number; blocks: { top: number; rows: number[]; from: number }[]; compact: boolean };
  // compact cards (sessions with many speakers): no initials circle, smaller names
  const plan = (hz: number, dz: number, wz: number, cols = 3, compact = false): Plan => {
    const hi: string[][] = [];
    const who = whoItems.map((t) => wrapLines(t, bold, VZ, hlW - 18)), org = orgLines(VZ);
    const leftH = who.length ? 30 + who.reduce((a, l) => a + l.length * VL, 0) : 0;
    const rightH = S ? 0 : org.reduce((a, l) => a + 22 + 42 + (l.length - 1) * VL + 16, 0) - 22;
    const facTop = S ? rule2 + 18 : secTop + Math.max(leftH, rightH) + 14 + 1.5 + 16;
    const cw = (inR - inL - (cols - 1) * 14) / cols, textW = cw - 32 - (compact ? 0 : 46 + 14), NZ = compact ? 17 : 19, NL = compact ? 20 : 23;
    const detail = people.map((p) => (p.detail ? wrapLines(p.detail, reg, dz, textW) : []));
    const names = people.map((p) => wrapLines(p.name, bold, NZ, textW));
    const rowH = (i: number, n: number) => Math.max(compact ? 70 : 96, ...Array.from({ length: Math.min(cols, n - (i - 0)) }, (_, k) => (compact ? 28 : 32) + names[i + k].length * NL + 20 + detail[i + k].length * dz * 1.35));
    // each block: heading row (26 + 14), its card rows; blocks separated by a rule
    const blocks: { top: number; rows: number[]; from: number }[] = [];
    let top = facTop, from = 0;
    for (const g of groups) {
      const rows: number[] = [];
      for (let i = 0; i < g.people.length; i += cols) rows.push(rowH(from + i, from + g.people.length));
      blocks.push({ top, rows, from });
      top += 26 + 14 + rows.reduce((a, h) => a + h + 14, 0) - 14 + 18 + 1.5 + 16;
      from += g.people.length;
    }
    const bottom = top - (18 + 1.5 + 16) + 26;
    return { hz, wz, dz, hi, who, org, cols, detail, names, rows: blocks.flatMap((b) => b.rows), facTop, bottom: people.length ? bottom : facTop, blocks, compact };
  };
  // step down the text size until it fits; nothing is cut
  const tries: [number, number, number][] = [[15, 15, 18.5], [15, 14.5, 18], [15, 14, 17.5], [15, 13.5, 17], [15, 13, 16.5], [15, 12.5, 16], [15, 12, 15.5], [15, 11.5, 15]];
  let P = plan(...tries[0]);
  for (const t of tries) { P = plan(...t); if (P.bottom <= maxBottom) break; }
  // sessions with many speakers: 4 cards per row (4 Dec 2026)
  if (S && P.bottom > maxBottom) for (const c of [3, 4]) { for (const t of tries) { P = plan(...t, c, true); if (P.bottom <= maxBottom) break; } if (P.bottom <= maxBottom) break; }
  const fitOk = P.bottom <= maxBottom, hasSummary = !!S || summary.length > 0;
  const fitRes: FlyerFit = { ok: fitOk && hasSummary, message: hasSummary ? "" : "The flyer summary is missing. It is required for the flyer: add it on Form A." };
  if (!fitOk) {
    const words = (t?: string | null) => clean(t).split(" ").filter(Boolean).length;
    const lines = Math.ceil((P.bottom - maxBottom) / 20);
    const parts: [string, number][] = [["flyer summary", words(w.flyerSummary)], ["target audience", words(w.targetAudience)],
      ["facilitator affiliations", people.slice(w.leadFaculty ? 1 : 0).reduce((a, p) => a + words(p.detail), 0)], ["Workshop Director degrees", words(w.facultyDegrees)], ["title", words(w.title)]];
    const big = parts.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k}: ${n} words`).join("; ");
    fitRes.message = S ? `The text is too long for the A4 flyer by about ${lines} line${lines === 1 ? "" : "s"}. Shorten the designations of the session leads and speakers, or the title.`
      : (hasSummary ? "" : "The flyer summary is missing (required). ") + `The text is too long for the A4 flyer by about ${lines} line${lines === 1 ? "" : "s"}. Ask the department to shorten it on Form A; the longest parts are ${big}.`;
  }
  const cardBottom = P.bottom;

  // ---------- page height: as the content needs, at most A4 (1 Dec 2026); then the background, building and header ----------
  H = fitOk ? Math.min(HMAX, Math.ceil(cardBottom + GAP + sh + 80)) : HMAX;
  page.setSize(W, H);
  const stops: [number, number[]][] = [[0, [248, 251, 253]], [0.4, [244, 248, 251]], [0.62, [233, 242, 248]], [0.82, [188, 215, 233]], [1, [165, 201, 223]]];
  const colAt = (t: number) => { let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [t0, c0] = stops[i], [t1, c1] = stops[i + 1]; const k = (t - t0) / (t1 - t0); return rgb(...(c0.map((c, j) => (c + (c1[j] - c) * k) / 255) as [number, number, number])); };
  for (let i = 0; i < 200; i++) page.drawRectangle({ x: 0, y: H - (i + 1) * (H / 200), width: W, height: H / 200 + 0.8, color: colAt(i / 199) });
  page.drawImage(scene, { x: (W - sw) / 2, y: 80, width: sw, height: sh });
  page.drawImage(logo, { x: hx, y: Y(hTop + (hH + lh) / 2), width: lw, height: lh });
  page.drawPage(titleArt, { x: colC - taW / 2, y: Y(hTop + taH), width: taW, height: taH });
  drawRuns(dRuns, colC - runsW(dRuns, reg, 22.5) / 2, dBase, 22.5, reg);
  if (theme1) centre(theme1, colC, t1Base, fit(theme1, light, 17.5, 12, colW + 60), light);
  if (caps) centre(caps, colC, capsBase, fit(caps, med, 18, 12, colW + 60, 2.8), med, NAVY, 2.8);

  // ---------- draw the card ----------
  rr(cardX, cardTop, cardW, cardBottom - cardTop, 30, { color: WHITE, opacity: 0.93, borderColor: hex("#CFE1EF"), borderWidth: 1.5 });
  let px = inL; const pillTop = cardTop + 30;
  for (const [t, kind] of pills) {
    if (!t) continue;
    const pw = tw(t, bold, 15.5, 1.3) + 32;
    if (kind === "red") rr(px, pillTop, pw, 38, 19, { color: RED });
    else rr(px, pillTop, pw, 38, 19, { color: WHITE, borderColor: hex("#C9DCEB"), borderWidth: 1.5 });
    text(t, px + 16, pillTop + 25, 15.5, bold, kind === "red" ? WHITE : BLUE, 1.3);
    px += pw + 12;
  }
  gradientText(tl, inL, titleTop + ts * 0.86, ts * 1.12, ts, pop); // same gradient as "9th LNH Symposium" (2 Dec 2026)
  summary.forEach((l, i) => text(l, inL, titleBottom + 16 + SZ * 0.9 + i * VL, SZ, bold, NAVY));
  page.drawRectangle({ x: inL, y: Y(summaryBottom + 18 + 1.5), width: leftW + 7, height: 1.5, color: LINE });

  facts.forEach((f, i) => {
    const x = colX[i % 3], top = factsTop + (i < 3 ? 0 : row1 + 22);
    icon(f.icon, x, top);
    text(f.label, x + 54, top + 14, LZ, med, BLUE, LT);
    let vy = top + 22 + 20;
    if (typeof f.value === "string") { for (const l of factLines[i]!) { text(l, x + 54, vy, VZ, bold); vy += VL; } }
    else { const z = 22, rz = runsW(f.value, bold, z) > valW ? 19 : z; drawRuns(f.value, x + 54, vy, rz, bold); vy += 25.5; }
    if (f.sub) text(clean(f.sub), x + 54, vy - 2, 15.5, reg, GREY);
  });

  // QR card with the workshop ID
  rr(qrX, qrTop, 236, qrH, 24, { color: hex("#EEF5FB"), borderColor: hex("#CFE1EF"), borderWidth: 1.5 });
  const qr = await doc.embedPng(await QRCode.toBuffer(S ? S.qrUrl : `${appUrl()}/workshops/${w.slug}`, { margin: 0, width: 600, color: { dark: "#232667", light: "#FFFFFF" } }));
  page.drawImage(qr, { x: qrX + 43, y: Y(qrTop + 20 + 150), width: 150, height: 150 });
  centre(S ? "SEE IN THE AGENDA" : "SCAN TO REGISTER", qrX + 118, qrTop + 197, 17.5, bold, NAVY, 0.3);
  centre(S ? "Scan for this session" : "Limited seats", qrX + 118, qrTop + 219, 15, reg, GREY);
  if (!S && w.workshopNo) centre(clean(w.workshopNo), qrX + 118, qrTop + 255, 25, bold, RED, 2.4);
  rr(qrX + 26, qrTop + qrH + 12, 184, 5, 2.5, { color: CYAN });

  page.drawRectangle({ x: inL, y: Y(rule2 + 1.5), width: inR - inL, height: 1.5, color: LINE });
  // Who should attend (left), organizing person and organizing department (right)
  if (!S) text("WHO SHOULD ATTEND", hlX, secTop + 14, LZ, med, BLUE, LT);
  let wy = secTop + 30 + VZ * 0.9;
  P.who.forEach((lines) => {
    page.drawRectangle({ x: hlX, y: Y(wy - 7), width: 8, height: 8, color: CYAN });
    lines.forEach((l, k) => text(l, hlX + 18, wy + k * VL, VZ, bold, NAVY));
    wy += lines.length * VL;
  });
  let ry = secTop - 22;
  const oz = VZ, labels = [clean(w.organiser) && "ORGANIZING PERSON", clean(w.department) && "ORGANIZING DEPARTMENT"].filter(Boolean) as string[];
  if (!S) P.org.forEach((lines, i) => {
    ry += 22; text(labels[i], rX, ry + 14, LZ, med, BLUE, LT);
    lines.forEach((l, k) => text(l, rX, ry + 42 + k * VL, oz, bold, NAVY));
    ry += 42 + (lines.length - 1) * VL + 16;
  });

  // Faculty (workshops) / Session leads + Speakers (sessions): cards, 3 per row
  P.blocks.forEach((blk, gi) => {
    const g = groups[gi], facTop = blk.top;
    if (gi === 0 || true) page.drawRectangle({ x: inL, y: Y(facTop - 16), width: inR - inL, height: 1.5, color: LINE });
    text(g.label, inL, facTop + 20, LZ, med, BLUE, LT);
    if (g.count) {
      const cntW = tw(g.count, bold, 15, 0.6) + 24, cx0 = inL + tw(g.label, med, LZ, LT) + 14;
      rr(cx0, facTop, cntW, 28, 14, { color: hex("#EAF2F9") });
      text(g.count, cx0 + 12, facTop + 19.5, 15, bold, NAVY, 0.6);
    }
    const cw = (inR - inL - (P.cols - 1) * 14) / P.cols, NZ = P.compact ? 17 : 19, NL = P.compact ? 20 : 23;
    let rowTop = facTop + 26 + 14;
    for (let r = 0; r < blk.rows.length; r++) {
      for (let c = 0; c < P.cols; c++) {
        const k = r * P.cols + c; if (k >= g.people.length) break;
        const i = blk.from + k, p = people[i], x = inL + c * (cw + 14);
        rr(x, rowTop, cw, blk.rows[r], 16, { color: hex("#EEF5FB"), borderColor: hex("#D6E6F2"), borderWidth: 1.5 });
        if (!P.compact) {
          page.drawCircle({ x: x + 16 + 23, y: Y(rowTop + 16 + 23), size: 22, color: WHITE, borderColor: CYAN, borderWidth: 2 });
          const ini = initials(p.name); centre(ini, x + 39, rowTop + 16 + 29, 16, bold, NAVY);
        }
        const tx = x + 16 + (P.compact ? 0 : 46 + 14);
        const nl = P.names[i];
        let ty = rowTop + (P.compact ? 28 : 32);
        nl.forEach((l, j) => text(l, tx, ty + j * NL, NZ, bold));
        ty += (nl.length - 1) * NL + 21;
        text(p.role, tx, ty, 13.5, bold, BLUE, 1.6);
        ty += 4;
        P.detail[i].forEach((l) => { ty += P.dz * 1.35; text(l, tx, ty, P.dz, reg, GREY); });
      }
      rowTop += blk.rows[r] + 14;
    }
  });

  // footer (kept, LNH 30 Nov 2026): email | phone | website
  const foot = [clean(ev.contactEmail), clean(ev.contactPhone), `${appUrl().replace(/^https?:\/\//, "")}/${S ? "agenda" : "workshops"}`].filter(Boolean).join("   |   ");
  centre(foot, W / 2, H - 28, fit(foot, med, 22, 13, W - 80), med);

  // a flyer that does not fit: staff preview only (Marketing cannot approve it), with the reason on top
  if (!fitRes.ok) {
    page.drawRectangle({ x: 0, y: H - 30, width: W, height: 30, color: RED });
    centre(S ? "PREVIEW ONLY: DOES NOT FIT ON THE A4 FLYER, SHORTEN THE DESIGNATIONS" : "PREVIEW ONLY: DOES NOT FIT ON THE A4 FLYER, SHORTEN THE TEXT ON FORM A", W / 2, 21, 15, bold, WHITE, 1);
  } else if (o.notice) { // e.g. a preview before the committee approves the workshop (2 Dec 2026)
    page.drawRectangle({ x: 0, y: H - 30, width: W, height: 30, color: NAVY });
    centre(clean(o.notice).toUpperCase(), W / 2, 21, fit(clean(o.notice).toUpperCase(), bold, 15, 10, W - 40, 1), bold, WHITE, 1);
  }

  page.scale(595.28 / W, 595.28 / W); // A4 width; the height is A4 at most (841.89 pt)
  return { pdf: await doc.save(), fit: fitRes };
}
