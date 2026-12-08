import "server-only";
import { fmtDate, fmtTime24 } from "./utils";

/** Merge values of the facilitator invitation for a workshop (shared by the send and the page preview). */
export function facilitatorInviteVars(w: { title: string; department: string | null; startsAt: Date; endsAt: Date; days: number; mode: string; hall: string | null }, venue: { name: string; building: string | null } | null) {
  const long = (d: Date) => fmtDate(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return {
    workshop: w.title, department: w.department ?? "",
    workshop_date: w.days > 1 ? `${long(w.startsAt)} to ${long(w.endsAt)} (${w.days} days)` : long(w.startsAt),
    workshop_time: `${fmtTime24(w.startsAt)} to ${fmtTime24(w.endsAt)}${w.days > 1 ? " each day" : ""}`,
    venue: w.mode === "ONLINE" ? "Online (the link will be shared by the organizing department)" : `${venue ? [venue.name, venue.building].filter(Boolean).join(", ") : w.hall ?? "To be announced"}, Liaquat National Hospital, Karachi${w.mode === "HYBRID" ? " (also online)" : ""}`,
  };
}

