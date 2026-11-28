import { and, asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db, schema as s } from "@/lib/db";
import { PageHero } from "@/components/ui/PageHero";
import { CampusVenueMap, type VenueSession } from "@/components/site/CampusVenueMap";
import { getEvent } from "@/lib/event";
import { appUrl, fmtDate, fmtTime24, ymdPk } from "@/lib/utils";

/**
 * Venues page: the interactive campus map approved by Dr. Asad (LNH, 27 Nov 2026; integrated 29 Nov 2026), replacing the earlier guide map.
 * Links stay /venues?v=<slug> (footer chips): registration, convention-centre, convention-centre-auditorium, medical-college,
 * medical-technology, college-of-nursing, physiotherapy, rsdc, radiology, dental-opd, building-k, hr, exhibition, lunch, book-fair, masjid, parking.
 * Scientific sessions per venue and day are listed once the programme is released (venue master buildings → map venues below).
 */
const SESSION_VENUES: Record<string, { buildings: string[]; room?: (name: string) => boolean }> = {
  "convention-centre": { buildings: ["Convention Center"], room: (n) => !/auditorium/i.test(n) },
  "convention-centre-auditorium": { buildings: ["Convention Center"], room: (n) => /auditorium/i.test(n) },
  "medical-college": { buildings: ["LNMC", "Medical College"] },
  "medical-technology": { buildings: ["BSMT"] },
  "college-of-nursing": { buildings: ["College of Nursing"] },
  "radiology": { buildings: ["Radiology"] },
  "rsdc": { buildings: ["Research & Skills Development Centre", "RSDC"] },
};

export const metadata = { title: "Venue Map", description: "Campus map of the 9th LNH Symposium venues at Liaquat National Hospital, Karachi: rooms, floors, gates and directions." };
export const dynamic = "force-dynamic";

export default async function VenuesPage({ searchParams }: { searchParams: { v?: string } }) {
  const ev = await getEvent();
  const released = !!ev.programmeReleasedAt;
  const days = ev.eventDays.map((d) => ({ key: d, label: fmtDate(new Date(`${d}T12:00:00+05:00`), { weekday: "short", day: "numeric", month: "short" }) }));
  const [venues, sci] = await Promise.all([
    db.select().from(s.venues).where(eq(s.venues.active, true)),
    released ? db.select({ title: s.sessions.title, startsAt: s.sessions.startsAt, endsAt: s.sessions.endsAt, venueId: s.sessions.venueId, dept: s.sessions.department })
      .from(s.sessions).where(and(eq(s.sessions.status, "APPROVED"), eq(s.sessions.proposal, true))).orderBy(asc(s.sessions.startsAt)) : Promise.resolve([]),
  ]);
  const sessions: Record<string, Record<string, VenueSession[]>> = Object.fromEntries(Object.entries(SESSION_VENUES).map(([slug, m]) => {
    const rooms = venues.filter((v) => m.buildings.includes(v.building) && !/foyer|exhibition/i.test(v.name) && (!m.room || m.room(v.name)));
    return [slug, Object.fromEntries(days.map((d) => [d.key, sci.filter((x) => rooms.some((r) => r.id === x.venueId) && ymdPk(x.startsAt) === d.key)
      .map((x) => ({ title: x.title, time: `${fmtTime24(x.startsAt)}–${fmtTime24(x.endsAt)}`, room: rooms.find((r) => r.id === x.venueId)!.name, dept: x.dept }))]))];
  }));
  const shareUrl = `${appUrl()}/venues`;
  const qrSvg = await QRCode.toString(shareUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).catch(() => undefined);

  return (
    <>
      <PageHero eyebrow="Find your room" title={<>Venues &amp; <span className="text-grad">campus map</span></>} sub="Every workshop and session room at Liaquat National Hospital, Stadium Road, Karachi. Tap a building or a numbered pin." />
      <section id="guide" className="container-x mb-12 scroll-mt-28">
        <p className="mb-4 inline-block rounded-full bg-lnh-navy px-3 py-1 text-[13px] font-semibold text-snow">Scientific sessions · 29, 30 &amp; 31 January 2027</p>
        <CampusVenueMap initial={searchParams.v} days={days} released={released} sessions={sessions} qrSvg={qrSvg} shareUrl={shareUrl} />
      </section>
    </>
  );
}
