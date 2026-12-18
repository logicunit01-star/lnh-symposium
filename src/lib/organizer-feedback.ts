/**
 * 18 Dec 2026 (LNH): "Departmental Workshop Feedback Form (For HODs / Organizing Departments)" — Organizer_feedback_form.docx.
 * Filled in by the organizing department (Head or Coordinator) once its workshop has ended; shown to the committee on Live feedback.
 * Section B scale: 1 = Strongly disagree … 5 = Strongly agree; N/A only on the rows where the form offers it (stored as null).
 */
export type OfItem = { text: string; na?: boolean; negative?: boolean };
export const OF_GROUPS: { title: string; items: OfItem[] }[] = [
  { title: "Pre-workshop planning", items: [
    { text: "Workshop proposal submission was smooth and prompt." },
    { text: "Changes to workshop schedules or requirements were communicated well in advance." },
    { text: "Online portal access and QR-scanning credentials were shared on time." },
    { text: "Online and Onsite participant registrations ran smoothly without delays.", na: true },
  ] },
  { title: "Coordination & allied operations", items: [
    { text: "Venue setup, seating, and environment were ready and satisfactory.", na: true },
    { text: "Cash/Finance had delays reconciling fee payments.", na: true, negative: true },
    { text: "AV, internet connectivity, and online/hybrid links worked reliably.", na: true },
    { text: "QR scanning for attendance and feedback/e-certificates worked smoothly." },
    { text: "IT support was slow to resolve technical issues during the session.", na: true, negative: true },
    { text: "Food and refreshments met quality, quantity, and timing expectations.", na: true },
  ] },
  { title: "Overall departmental expectations", items: [
    { text: "Schedule and operational flow stayed on track throughout the workshop." },
    { text: "Logistical and administrative support let faculty focus on delivery." },
    { text: "Overall, the Workshop Committee and allied departments met expectations." },
  ] },
];
export const OF_ITEMS = OF_GROUPS.flatMap((g) => g.items);
export const OF_SCALE = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
export const OF_OVERALL = ["Poor", "Fair", "Good", "Very good", "Excellent"];
export const OF_FUTURE = [["YES", "Yes"], ["MAYBE", "Maybe"], ["NO", "No"]] as const;
export const OF_FORMAT = [["ONSITE", "On-Site"], ["ONLINE", "Online"], ["HYBRID", "Hybrid"]] as const;
export const OF_SUBMITTER = [["HOD", "HOD"], ["LEAD_ORGANIZER", "Lead Organizer"]] as const;
export const ofLabel = (list: readonly (readonly [string, string])[], v: string | null | undefined) => list.find(([k]) => k === v)?.[1] ?? v ?? "";

/** Average per statement over the answers given (N/A left out); null when nobody rated it. */
export function ofAverages(rows: (number | null)[][]) {
  return OF_ITEMS.map((_, i) => {
    const v = rows.map((a) => a?.[i]).filter((x): x is number => typeof x === "number");
    return v.length ? Math.round((v.reduce((t, x) => t + x, 0) / v.length) * 10) / 10 : null;
  });
}
