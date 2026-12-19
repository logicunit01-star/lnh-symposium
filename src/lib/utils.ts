/** Issues sheet 16 Nov 2026: a tab click brings the list back to its top (the marker sits just above the sticky tab bar). */
export function scrollToMarker(el: HTMLElement | null, offset = 84) {
  if (!el || typeof window === "undefined") return;
  const y = el.getBoundingClientRect().top + window.scrollY - offset;
  if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
}
export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export const TZ = "Asia/Karachi";
export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).format(new Date(d));
export const fmtTime = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(d)).toUpperCase();
export const fmtDateTime = (d: Date | string) => `${fmtDate(d, { day: "2-digit", month: "short", year: "numeric" })}, ${fmtTime(d)}`;
export const pkr = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
export const initials = (name: string) =>
  // all leading titles ("Prof. Dr.", "Brig.(R) Dr."), and qualifiers in brackets ("(Endo)"), are skipped
  name.replace(/^(?:(?:Prof|Dr|Mr|Mrs|Ms|Assoc|Asst|Brig|Maj|Col|Engr)\.?(?:\s*\(R\))?\s+)+/i, "").split(/\s+/).filter((p) => p && !p.startsWith("(")).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
export const wordCount = (s: string) => (s.trim().match(/\S+/g) || []).length;
export const appUrl = () =>
  (process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000").replace(/\/$/, "");
export const randomToken = (bytes = 24) => {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Buffer.from(a).toString("base64url");
};
export const SESSION_TYPE_LABEL: Record<string, string> = {
  KEYNOTE: "Keynote", PLENARY: "Plenary Session", SCIENTIFIC: "Scientific", PANEL: "Panel", WORKSHOP: "Workshop", CEREMONY: "Ceremony", BREAK: "Break", DEBATE: "Debate",
};
/** 14 Dec 2026 (LNH Marketing): debates are panel-type sessions with the DEBATE format; the agenda shows them as their own kind. */
export const sessionKind = (p: { type: string; sessionFormat?: string | null }) => (p.sessionFormat === "DEBATE" ? "DEBATE" : p.type);
// 19 Dec 2026 (LNH): "Lecturer" removed; earlier records moved to "Dr." (migration 0042)
export const TITLES = ["Prof.", "Assoc. Prof.", "Asst. Prof.", "Dr.", "Mr.", "Ms.", "Mrs."];

/** Each word starts with a capital, the other letters small ("muhammad ALI-khan" -> "Muhammad Ali-Khan"). */
export const properCase = (v: string) =>
  v.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s\-'’.(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Academic titles are always printed on certificates, written out in full (LNH, 19 Dec 2026). */
export const ACADEMIC_TITLE_FULL: Record<string, string> = { "Prof.": "Professor", "Assoc. Prof.": "Associate Professor", "Asst. Prof.": "Assistant Professor" };

/** 19 Dec 2026 (LNH): the name printed on certificates; every word is capitalised.
 *  - Prof. / Assoc. Prof. / Asst. Prof. always stay, written in full: "Professor Dr. Ahmed Raza", "Assistant Professor Sana Malik".
 *  - Dr. / Mr. / Ms. / Mrs.: a first name that already starts with Dr / Dr. / DR / dr keeps that "Dr." and the chosen title is
 *    left out (no "Dr. Dr. Ali"). */
export function certificateName(r: { title?: string | null; firstName: string; lastName?: string | null }) {
  const first = (r.firstName ?? "").trim();
  const m = first.match(/^dr(?:\.\s*|\s+|$)/i);
  // words without any letter (a lone "." or "-" typed to fill the last name) are left out
  const rest = properCase(`${m ? first.slice(m[0].length) : first} ${r.lastName ?? ""}`.split(/\s+/).filter((w) => /\p{L}/u.test(w)).join(" "));
  const name = m ? (rest ? `Dr. ${rest}` : "Dr.") : rest;
  const title = (r.title ?? "").trim();
  const academic = ACADEMIC_TITLE_FULL[title];
  if (academic) return `${academic} ${name}`;
  if (m || !title) return name;
  return `${title} ${name}`;
}
export const SPECIALTIES = [
  "Anaesthesiology", "Cardiology", "Community Medicine / Public Health", "Dentistry", "Dermatology", "Emergency Medicine", "Endocrinology",
  "ENT", "Family Medicine", "Gastroenterology", "General Surgery", "Gynaecology & Obstetrics", "Haematology", "Health Management / Administration",
  "Health Economics", "Health Informatics / IT", "Internal Medicine", "Medical Education", "Nephrology", "Neurology", "Neurosurgery", "Nursing",
  "Oncology", "Ophthalmology", "Orthopaedics", "Paediatrics", "Pathology", "Pharmacy", "Physiotherapy / Allied Health", "Psychiatry",
  "Pulmonology", "Radiology", "Urology", "Other",
];
export const COUNTRIES = [
  "Pakistan", "Afghanistan", "Bahrain", "Bangladesh", "Canada", "China", "Egypt", "Germany", "India", "Indonesia", "Iran", "Iraq", "Jordan",
  "Kuwait", "Malaysia", "Nepal", "Oman", "Qatar", "Saudi Arabia", "Sri Lanka", "Turkey", "United Arab Emirates", "United Kingdom",
  "United States", "Other",
];

/** Processing fee in PKR for a subtotal (percentage set in Event Settings; 0 by default). */
export const processingFee = (subtotal: number, pct: number) => Math.round((subtotal * (pct || 0)) / 100);
export const SESSION_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected",
};
export const fmtTime24 = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
/** yyyy-mm-dd in Pakistan time */
export const ymdPk = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));

/** Search match (Dashboard Findings, 9 Nov): every word must appear; short words (AI, ENT, ICU) match whole words only, so "AI" does not match "training". */
export const matchesAll = (hay: string, words: string[]) => words.every((w) => {
  if (w.length > 3) return hay.includes(w);
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`).test(hay);
});
