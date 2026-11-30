import "server-only";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { appUrl, fmtDate, fmtTime24 } from "./utils";

/**
 * Pre-symposium workshop e-flyer on LNH's design of 27 Nov 2026 ("E Flyer-Workshop-Edited-27-11-2026"), confirmed by Hamza on 30 Nov 2026:
 * - every approved workshop gets this flyer, generated from its Form A record (1080 x 1350 pt, DM Sans, fonts embedded in full = editable text)
 * - Workshop Highlights = educational objectives (one bullet per line); Who Should Attend = target audience (comma-separated, one bullet each)
 * - Workshop Director with degrees; up to 8 facilitators, each with an optional affiliation (at most 70 words)
 * - no theme week, category or seats left; the theme tagline and the footer (email, phone, website) stay
 * - multi-day dates read "14th - 15th Jan, 2027"; the venue prints the room once ("Pathology Tutorial Room, Medical College")
 * - only the organizing department (bottom right)
 * Long content shrinks step by step to fit; if 8 long affiliations still do not fit, their last lines are shortened with "...".
 */
export type WorkshopFlyer = {
  slug: string; title: string; department: string | null; format: string | null; mode?: string | null; organiser?: string | null;
  startsAt: Date; endsAt: Date; days?: number; venueName: string | null; building: string | null;
  capacity: number | null; fee: number; leadFaculty: string | null; facultyDegrees: string | null;
  objectives?: string | null; targetAudience?: string | null; facilitators: { name: string; affiliation?: string | null }[];
};
type Ev = { name: string; mainTheme: string; contactEmail: string; contactPhone: string };

const DIR = path.join(process.cwd(), "assets", "flyer");
const FILES = ["DMSans_400Regular.ttf", "DMSans_500Medium.ttf", "DMSans_700Bold.ttf", "DMSans_900Black.ttf", "DMSans_300Light.ttf",
  "lnh-logo-stacked.png", "symposium-title-dates.pdf", "campus-scene.png", "icon-date.png", "icon-time.png", "icon-highlights.png", "icon-attend.png", "icon-experts.png"] as const;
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
/** Educational objectives → bullets (one per line; leading bullets, dashes or numbers dropped) */
export const highlightItems = (t?: string | null) => (t ?? "").split(/\r?\n/).map((x) => clean(x.replace(/^\s*(?:[-*•·▪◦●]|\d+[.)])\s*/, ""))).filter(Boolean);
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

export async function workshopFlyerPdf(w: WorkshopFlyer, ev: Ev) {
  const A = await load();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${clean(w.title)} - flyer`); doc.setAuthor("Liaquat National Hospital"); doc.setSubject(ev.name); doc.setCreator("9th LNH Symposium portal");
  const W = 1080, H = 1350;
  const page = doc.addPage([W, H]);
  const [reg, med, bold, black, light] = await Promise.all(["DMSans_400Regular.ttf", "DMSans_500Medium.ttf", "DMSans_700Bold.ttf", "DMSans_900Black.ttf", "DMSans_300Light.ttf"]
    .map((f) => doc.embedFont(A[f], { subset: false })));
  const INK = hex("#111111"), NAVY = hex("#232667"), CYAN = hex("#00B3D4"), BLUE = hex("#0079B8"), DIR_BLUE = hex("#007CBA"), WHITE = rgb(1, 1, 1);
  const Y = (top: number) => H - top; // design coordinates are measured from the top
  const text = (t: string, x: number, baseline: number, size: number, font: PDFFont, color: RGB = INK) => page.drawText(t, { x, y: Y(baseline), size, font, color });
  const centre = (t: string, cx: number, baseline: number, size: number, font: PDFFont, color: RGB = INK) => text(t, cx - font.widthOfTextAtSize(t, size) / 2, baseline, size, font, color);
  const fitSize = (t: string, font: PDFFont, size: number, min: number, max: number) => { let z = size; while (z > min && font.widthOfTextAtSize(t, z) > max) z -= 0.5; return z; };
  const rrect = (x: number, top: number, wd: number, ht: number, r: [number, number, number, number], o: { color?: RGB; borderColor?: RGB; borderWidth?: number; opacity?: number }) => {
    const [tl, tr, br, bl] = r; // corner radii
    page.drawSvgPath(`M ${tl} 0 H ${wd - tr} Q ${wd} 0 ${wd} ${tr} V ${ht - br} Q ${wd} ${ht} ${wd - br} ${ht} H ${bl} Q 0 ${ht} 0 ${ht - bl} V ${tl} Q 0 0 ${tl} 0 Z`, { x, y: Y(top), ...o });
  };
  const img = async (name: string) => doc.embedPng(A[name]);

  // ---------- background: white to sky blue, as on the PSD ----------
  const stops: [number, number[]][] = [[0, [251, 253, 252]], [0.45, [248, 250, 251]], [0.62, [240, 244, 248]], [0.8, [190, 216, 232]], [1, [151, 193, 218]]];
  const colAt = (t: number) => { let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [t0, c0] = stops[i], [t1, c1] = stops[i + 1]; const k = (t - t0) / (t1 - t0); return rgb(...(c0.map((c, j) => (c + (c1[j] - c) * k) / 255) as [number, number, number])); };
  for (let i = 0; i < 170; i++) page.drawRectangle({ x: 0, y: H - (i + 1) * (H / 170), width: W, height: H / 170 + 0.8, color: colAt(i / 169) });

  // ---------- header: LNH logo (left), 9th LNH Symposium with dates (right), theme tagline ----------
  const logo = await img("lnh-logo-stacked.png");
  page.drawImage(logo, { x: 38, y: Y(54 + 111), width: 143, height: 111 });
  const [titleArt] = await doc.embedPdf(A["symposium-title-dates.pdf"]);
  const taW = 398, taH = taW * titleArt.height / titleArt.width;
  page.drawPage(titleArt, { x: 644, y: Y(66 + taH), width: taW, height: taH });
  // tagline kept (LNH 30 Nov 2026): right-aligned under the dates
  const [themeA, themeB] = ev.mainTheme.includes(":") ? ev.mainTheme.split(/:\s*/) : [ev.mainTheme, ""];
  const conv = (themeB ?? "").match(/^(Convergence of)\s+(.*)$/i);
  const tag1 = clean(conv ? `${themeA}: ${conv[1]}` : `${themeA}${themeB ? ":" : ""}`), tag2 = clean(conv ? conv[2] : themeB).toUpperCase();
  const right = 1042;
  const t1s = fitSize(tag1, light, 15, 11, 520);
  text(tag1, right - light.widthOfTextAtSize(tag1, t1s), 66 + taH + 24, t1s, light, NAVY);
  if (tag2) {
    const tr = 1.6, t2s = fitSize(tag2, med, 15, 11, 480), w2 = [...tag2].reduce((a, c) => a + med.widthOfTextAtSize(c, t2s) + tr, -tr);
    let x = right - w2;
    for (const c of tag2) { text(c, x, 66 + taH + 44, t2s, med, NAVY); x += med.widthOfTextAtSize(c, t2s) + tr; }
  }

  // ---------- "Pre-Symposium Workshop" ----------
  let top = 66 + taH + 58; // ≈ 207
  centre("Pre-Symposium Workshop", W / 2, top + 40, 46, reg);
  top += 60; // ≈ 267

  // ---------- title in the cyan-to-blue box ----------
  const boxX = 150, boxW = 780;
  // like the design: a break after a colon when both parts fit, otherwise lines of even length
  const balanced = (t: string, z: number, max: number) => {
    const c = clean(t), colon = c.indexOf(": ");
    if (colon > 0) { const a = c.slice(0, colon + 1), b = c.slice(colon + 2); if (med.widthOfTextAtSize(a, z) <= max && med.widthOfTextAtSize(b, z) <= max) return [a, b]; }
    const greedy = wrapLines(c, med, z, max);
    if (greedy.length < 2) return greedy;
    let lo = max * 0.5, hi = max; // narrowest width that keeps the same number of lines
    for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (wrapLines(c, med, z, mid).length > greedy.length) lo = mid; else hi = mid; }
    return wrapLines(c, med, z, hi);
  };
  let ts = 30, tl = balanced(w.title, ts, boxW - 60);
  while (tl.length > 2 && ts > 24) { ts -= 1; tl = balanced(w.title, ts, boxW - 60); }
  if (tl.length > 3) tl = [...tl.slice(0, 2), ellipsize(tl.slice(2).join(" "), med, ts, boxW - 60)];
  const lh = ts * 1.12, boxH = Math.max(81, Math.round(tl.length * lh + 22));
  // vertical gradient #01B4D4 → #0081BB: rounded caps in the end colours, flat bands between them
  const g0 = [1, 180, 212], g1 = [0, 129, 187], rad = 12, bands = 30;
  const mix = (k: number) => rgb(...(g0.map((v, j) => (v + (g1[j] - v) * k) / 255) as [number, number, number]));
  rrect(boxX, top, boxW, rad * 2, [rad, rad, 0, 0], { color: mix(0) });
  rrect(boxX, top + boxH - rad * 2, boxW, rad * 2, [0, 0, rad, rad], { color: mix(1) });
  for (let i = 0; i < bands; i++) {
    const y0 = rad + ((boxH - 2 * rad) / bands) * i;
    page.drawRectangle({ x: boxX, y: Y(top + y0 + (boxH - 2 * rad) / bands + 0.6), width: boxW, height: (boxH - 2 * rad) / bands + 0.6, color: mix((y0 - rad) / (boxH - 2 * rad)) });
  }
  tl.forEach((l, i) => centre(l, W / 2, top + (boxH - tl.length * lh) / 2 + lh * (i + 0.78), ts, med, WHITE));
  top += boxH + 20;

  // ---------- date and time with icons ----------
  const dIcon = await img("icon-date.png"), tIcon = await img("icon-time.png");
  const runs = flyerDate(w.startsAt, w.endsAt, w.days ?? 1);
  let ds = 30; const runW = (z: number) => runs.reduce((a, [t, sup]) => a + med.widthOfTextAtSize(t, sup ? z * 0.55 : z), 0);
  while (ds > 22 && runW(ds) > 400) ds -= 1;
  const timeTxt = `${fmtTime24(w.startsAt)} - ${fmtTime24(w.endsAt)}${(w.days ?? 1) > 1 ? " daily" : ""}`;
  const dGroup = 38 + runW(ds), tGroup = 42 + med.widthOfTextAtSize(timeTxt, ds);
  const dX = 370 - dGroup / 2, tX = 715 - tGroup / 2, base = top + 30;
  page.drawImage(dIcon, { x: dX, y: Y(base + 2), width: 30, height: 30 });
  let x = dX + 38;
  for (const [t, sup] of runs) { const z = sup ? ds * 0.55 : ds; text(t, x, sup ? base - ds * 0.38 : base, z, med); x += med.widthOfTextAtSize(t, z); }
  page.drawImage(tIcon, { x: tX, y: Y(base + 3), width: 33, height: 33 });
  text(timeTxt, tX + 42, base, ds, med);
  top = base + 24;

  // ---------- registration fee | venue ----------
  const barX = 166, barW = 749, half = 374, barH = 58;
  page.drawRectangle({ x: barX, y: Y(top + barH), width: half + 2, height: barH, color: CYAN });
  page.drawRectangle({ x: barX + half, y: Y(top + barH), width: barW - half, height: barH, color: BLUE });
  const feeTxt = w.fee > 0 ? `Registration Fee: Rs. ${w.fee.toLocaleString("en-US")}` : "Registration: Free";
  const fz = fitSize(feeTxt, black, 16.5, 12, half - 30);
  centre(feeTxt, barX + half / 2, top + barH / 2 + fz * 0.35, fz, black, WHITE);
  const venue = w.mode === "ONLINE" ? "Online" : `${flyerVenue(w.venueName, w.building) || "To be announced"}${w.mode === "HYBRID" ? " (also online)" : ""}`;
  const vMax = barW - half - 24;
  let vz = 16.5, vl = wrapLines(`Venue: ${venue}`, black, vz, vMax);
  while (vl.length > 2 && vz > 12) { vz -= 0.5; vl = wrapLines(`Venue: ${venue}`, black, vz, vMax); }
  if (vl.length > 2) vl = [vl[0], ellipsize(vl.slice(1).join(" "), black, vz, vMax)];
  vl.forEach((l, i) => text(l, barX + half + 12, top + barH / 2 + vz * 0.35 + (i - (vl.length - 1) / 2) * vz * 1.25, vz, black, WHITE));
  top += barH;

  // ---------- mode · format · organising person · seat cap ----------
  const cols: [string, string, number][] = [
    ["MODE", { ONSITE: "On-site", ONLINE: "Online", HYBRID: "Hybrid" }[w.mode ?? "ONSITE"] ?? "On-site", 306],
    ["FORMAT", clean(w.format) || "-", 418],
    ["ORGANISING PERSON", clean(w.organiser) || "-", 588],
    ["SEAT CAP", w.capacity != null ? String(w.capacity) : "-", 763],
  ];
  cols.forEach(([l, v, cx]) => {
    centre(l, cx, top + 34, 18, bold);
    const vw = l === "ORGANISING PERSON" ? 230 : 120, z = fitSize(v, med, 18, 12, vw);
    centre(z <= 12 && med.widthOfTextAtSize(v, z) > vw ? ellipsize(v, med, z, vw) : v, cx, top + 66, z, med);
  });
  top += 98;

  // ---------- Workshop Highlights | Who Should Attend? ----------
  const hiItems = highlightItems(w.objectives), whoItems = audienceItems(w.targetAudience);
  const boxTop = top, bw = 441, gapX = 603;
  const bulletLines = (items: string[], z: number) => items.map((it) => wrapLines(it, reg, z, bw - 36));
  // the boxes take what their bullets need (at least 150, at most 237 as on the design); long lists step the size down
  let bz = 19, hiL = bulletLines(hiItems, bz), whoL = bulletLines(whoItems, bz);
  const need = (z: number, ls: string[][]) => 62 + ls.reduce((a, l) => a + l.length, 0) * z * 1.28 + 16;
  while (bz > 14 && Math.max(need(bz, hiL), need(bz, whoL)) > 237) { bz -= 0.5; hiL = bulletLines(hiItems, bz); whoL = bulletLines(whoItems, bz); }
  const boxH2 = Math.round(Math.min(237, Math.max(150, need(bz, hiL), need(bz, whoL))));
  const panel = async (x: number, title: string, icon: string, lines: string[][]) => {
    rrect(x, boxTop, bw, boxH2, [0, 0, 0, 0], { borderColor: hex("#0A9CCB"), borderWidth: 1.4 });
    const tw = black.widthOfTextAtSize(title, 19.5) + 64;
    page.drawRectangle({ x: x + 1, y: Y(boxTop + 43), width: tw, height: 42, color: BLUE });
    page.drawImage(await img(icon), { x: x + 13, y: Y(boxTop + 37), width: 31, height: 31 });
    text(title, x + 51, boxTop + 29, 19.5, black, WHITE);
    let ly = boxTop + 70; const maxY = boxTop + boxH2 - 12;
    for (const item of lines) {
      for (let i = 0; i < item.length; i++) {
        if (ly > maxY) return;
        const lastRoom = ly + bz * 1.28 > maxY && (i < item.length - 1);
        const ln = lastRoom ? ellipsize(item[i], reg, bz, bw - 36) : item[i];
        if (i === 0) text("•", x + 14, ly, bz, reg);
        text(ln, x + 26, ly, bz, reg);
        ly += bz * 1.28;
        if (lastRoom) return;
      }
    }
  };
  await panel(37, "Workshop Highlights", "icon-highlights.png", hiL);
  await panel(gapX, "Who Should Attend?", "icon-attend.png", whoL);
  top = boxTop + boxH2 + 19;

  // ---------- people: Workshop Director, then up to 8 facilitators ----------
  // Layout "one column" is the design: names on the left, the campus scene bottom right. When 8 long affiliations do not fit,
  // the facilitators flow into two columns and the campus scene is left out, so the affiliations stay readable.
  const footH = 44, footTop = H - footH;
  const exTop = top, leftX = 56, bottom = footTop - 10, peopleTop = exTop + 47 + 22;
  const fac = w.facilitators.filter((f) => clean(f.name)).slice(0, 8);
  type Plan = { cols: 1 | 2; s: number; aff: string[][]; colOf: number[]; height: number };
  // column 2 stops left of the organizing department text (x 738)
  const colWidth = (cols: 1 | 2, c: number) => (cols === 1 || c === 0 ? 392 : 258);
  const itemH = (s: number, lines: number) => 19.5 * s * 1.15 + lines * 12 * s * 1.3 + 7 * s;
  const affLines = (f: { affiliation?: string | null }, s: number, width: number, affMax: number) => {
    if (!f.affiliation) return [];
    const az = 12 * s, l = wrapLines(f.affiliation, med, az, width - 12);
    return l.length > affMax ? (affMax > 0 ? [...l.slice(0, affMax - 1), ellipsize(l.slice(affMax - 1).join(" "), med, az, width - 12)] : []) : l;
  };
  const plan = (cols: 1 | 2, s: number, affMax: number): Plan => {
    const head = 18 * s + 30 * s + (w.facultyDegrees ? 16 * s : 0) + (fac.length ? 34 * s + 7 * s : 0);
    if (cols === 1 || fac.length < 2) {
      const aff = fac.map((f) => affLines(f, s, colWidth(1, 0), affMax));
      return { cols: 1, s, aff, colOf: fac.map(() => 0), height: head + aff.reduce((a, l) => a + itemH(s, l.length), 0) };
    }
    let best: Plan | null = null;
    for (let k = 1; k < fac.length; k++) { // the first k in column 1, the rest in column 2 (in order)
      const aff = fac.map((f, i) => affLines(f, s, colWidth(2, i < k ? 0 : 1), affMax));
      const h1 = aff.slice(0, k).reduce((a, l) => a + itemH(s, l.length), 0), h2 = aff.slice(k).reduce((a, l) => a + itemH(s, l.length), 0);
      const h = head + Math.max(h1, h2 + 64); // column 2 also keeps clear of the organizing department lines at the bottom
      if (!best || h < best.height) best = { cols: 2, s, aff, colOf: fac.map((_, i) => (i < k ? 0 : 1)), height: h };
    }
    return best!;
  };
  const avail = bottom - peopleTop;
  let P: Plan | null = null;
  for (const sc of [1, 0.95, 0.9, 0.85]) { const t = plan(1, sc, 99); if (t.height <= avail) { P = t; break; } }
  if (!P) for (const sc of [1, 0.95, 0.9, 0.85, 0.8, 0.75]) { const t = plan(2, sc, 99); if (t.height <= avail) { P = t; break; } }
  if (!P) for (const m of [6, 5, 4, 3, 2, 1, 0]) { const t = plan(2, 0.75, m); P = t; if (t.height <= avail) break; }
  const sc = P!.s;

  // campus scene (one-column layout only), bottom right above the organizing department
  if (P!.cols === 1) {
    const scene = await img("campus-scene.png");
    const sw = 560, sh = sw * scene.height / scene.width;
    page.drawImage(scene, { x: 1031 - sw, y: footH + 58, width: sw, height: sh });
  }
  // footer bar (kept, LNH 30 Nov 2026): email, phone, website
  page.drawRectangle({ x: 0, y: 0, width: W, height: footH, color: NAVY });
  const foot = clean(`${ev.contactEmail}   |   ${ev.contactPhone}   |   ${appUrl().replace(/^https?:\/\//, "")}/workshops`);
  centre(foot, W / 2, H - footH / 2 + 5.5, fitSize(foot, med, 16, 11, W - 60), med, WHITE);

  // organizing department only (LNH 30 Nov 2026): white, bottom right
  const dept = clean(w.department);
  if (dept) {
    const dz = fitSize(dept, black, 25, 18, 300);
    const dl = black.widthOfTextAtSize(dept, dz) > 300 ? wrapLines(dept, black, 20, 300).slice(0, 2) : [dept];
    const lines = ["Organizing Department:", ...dl];
    lines.forEach((l, i) => text(l, 738, footTop - 14 - (lines.length - 1 - i) * 29, i === 0 ? 25 : (dl.length > 1 ? 20 : dz), black, WHITE));
  }

  // QR card (right)
  const qrTop = top + 17;
  rrect(859, qrTop, 181, 184, [14, 14, 14, 14], { color: hex("#EDF4FA"), borderColor: hex("#D6E6F2"), borderWidth: 1 });
  centre("SCAN TO REGISTER", 950, qrTop + 22, 11.6, black);
  centre("Limited Seats", 950, qrTop + 36, 11.6, black);
  const qr = await doc.embedPng(await QRCode.toBuffer(`${appUrl()}/workshops/${w.slug}`, { margin: 1, width: 400, color: { dark: "#000000", light: "#FFFFFF" } }));
  page.drawImage(qr, { x: 884, y: Y(qrTop + 41 + 131), width: 131, height: 131 });

  // Learn From the Experts
  rrect(37, exTop, 304, 47, [0, 18, 18, 0], { color: BLUE });
  page.drawImage(await img("icon-experts.png"), { x: 57, y: Y(exTop + 41), width: 35, height: 35 });
  text("Learn From the Experts", 98, exTop + 31, 19.5, black, WHITE);

  let py = peopleTop + 18 * sc;
  text("WORKSHOP DIRECTOR", leftX, py, 18 * sc, black, DIR_BLUE);
  py += 30 * sc;
  const dName = clean(w.leadFaculty) || "To be announced";
  text("•", leftX, py, 19.5 * sc, reg);
  text(dName, leftX + 12 * sc, py, fitSize(dName, reg, 19.5 * sc, 13, 380), reg);
  if (w.facultyDegrees) { py += 16 * sc; text(clean(w.facultyDegrees), leftX, py, 12.5 * sc, med); }
  if (fac.length) {
    py += 34 * sc;
    text(fac.length > 1 ? "FACILITATORS:" : "FACILITATOR:", leftX, py, 18 * sc, bold);
    py += 7 * sc;
    const colX = [leftX, 466], colY = [py, py];
    fac.forEach((f, i) => {
      const c = P!.colOf[i], x0 = colX[c], cw = colWidth(P!.cols, c);
      colY[c] += 19.5 * sc * 1.15;
      const nm = clean(f.name);
      text("•", x0, colY[c], 19.5 * sc, reg);
      text(nm, x0 + 12 * sc, colY[c], fitSize(nm, reg, 19.5 * sc, 12, cw - 12), reg);
      for (const l of P!.aff[i]) { colY[c] += 12 * sc * 1.3; text(l, x0, colY[c], 12 * sc, med); }
      colY[c] += 7 * sc;
    });
  }
  return doc.save();
}
