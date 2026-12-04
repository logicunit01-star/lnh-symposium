import "server-only";
import { appUrl } from "./utils";
import type { WorkshopFlyer } from "./flyer-workshop";

/**
 * Scientific session flyer input (LNH answers, 4 Dec 2026): the workshop flyer design with "SCIENTIFIC SESSION" and the symposium day,
 * facts day / time / venue only (To be announced until a slot is allotted), no summary, session leads (chair, co-chair, moderator) and
 * speakers (invited / keynote speakers, panelists) with names and designations; free paper / oral abstract presenters are not printed.
 * The QR code opens the session in the agenda; no ID is printed.
 */
const LEADS: [string, string][] = [["CHAIR", "Chairperson"], ["CO_CHAIR", "Co-Chairperson"], ["MODERATOR", "Moderator"]];
const SPEAKERS: Record<string, string> = { KEYNOTE: "Keynote speaker", SPEAKER: "Speaker", PANELIST: "Panelist" };

export function sessionFlyerInput(ses: {
  id: string; slug: string; title: string; department: string | null; day: number; startsAt: Date; endsAt: Date; slotKey: string | null; hall: string | null;
}, people: { role: string; name: string; designation?: string | null; inviteStatus?: string | null; order?: number }[], venue?: { name: string | null; building: string | null } | null): WorkshopFlyer {
  const live = people.filter((p) => p.name?.trim() && p.inviteStatus !== "WITHDRAWN" && p.inviteStatus !== "DECLINED").sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const slotted = !!ses.slotKey;
  return {
    slug: ses.slug, title: ses.title || "Scientific session", department: ses.department, format: null, startsAt: ses.startsAt, endsAt: ses.endsAt, days: 1,
    venueName: slotted ? venue?.name?.replace(/\s*\(.*\)$/, "") ?? ses.hall : null, building: slotted ? venue?.building ?? null : null,
    capacity: null, fee: 0, leadFaculty: null, facultyDegrees: null, facilitators: [],
    session: {
      day: slotted && ses.day > 0 ? `Day ${ses.day}` : null, slotted,
      leads: LEADS.flatMap(([r, l]) => live.filter((p) => p.role === r).slice(0, 1).map((p) => ({ name: p.name, role: l, detail: p.designation }))),
      speakers: live.filter((p) => p.role in SPEAKERS).map((p) => ({ name: p.name, role: SPEAKERS[p.role], detail: p.designation })),
      qrUrl: slotted ? `${appUrl()}/agenda?day=${ses.day}#s-${ses.id}` : `${appUrl()}/agenda`,
    },
  };
}
