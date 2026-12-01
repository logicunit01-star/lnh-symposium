import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { apiUser, staffScope } from "@/lib/auth";
import { getEvent } from "@/lib/event";
import { workshopFlyerPdf, type WorkshopFlyer } from "@/lib/flyer-workshop";

export const dynamic = "force-dynamic";

/**
 * 2 Dec 2026: "Preview flyer" next to "Submit for review" on Form A. Draws the flyer from what is typed in the form, before it is
 * saved; nothing is stored. Marked as a preview that must not be shared. Staff with the workshop form only.
 */
export async function POST(req: Request) {
  const u = await apiUser("workshops");
  if (!u) return new Response("Forbidden", { status: 403 });
  const sc = await staffScope(u);
  const f = await req.formData();
  const str = (k: string) => { const v = f.get(k); return typeof v === "string" && v.trim() ? v.trim() : null; };
  const id = str("id");
  const [existing] = id ? await db.select().from(s.sessions).where(eq(s.sessions.id, id)) : [];
  if (existing && !sc.all && !sc.departments.includes(existing.department ?? "")) return new Response("Forbidden", { status: 403 });

  const date = str("date") ?? "", days = Math.min(3, Math.max(1, Number(str("days")) || 1));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response("Pick the date first, then preview the flyer.", { status: 400 });
  const hm = (h: string, m: string) => `${(str(h) ?? "09").padStart(2, "0")}:${(str(m) ?? "00").padStart(2, "0")}`;
  const [s0, e0] = days > 1 ? ["09:00", "17:00"] : [hm("startH", "startM"), hm("endH", "endM")];
  const last = new Date(new Date(`${date}T12:00:00Z`).getTime() + (days - 1) * 864e5).toISOString().slice(0, 10);
  const mode = ["ONSITE", "ONLINE", "HYBRID"].includes(str("mode") ?? "") ? str("mode")! : "ONSITE";
  const venueId = mode === "ONLINE" ? null : str("venueId");
  const [venue] = venueId ? await db.select().from(s.venues).where(eq(s.venues.id, venueId)) : [];
  const names = f.getAll("facilitatorName").map((x) => String(x).trim()), affs = f.getAll("facilitatorAffiliation").map((x) => String(x).trim());

  const w: WorkshopFlyer = {
    slug: existing?.slug ?? "preview", title: str("title") ?? "Workshop title", department: str("department") ?? existing?.department ?? (sc.all ? null : sc.departments[0] ?? null),
    format: str("format"), mode, organiser: str("organiser"), startsAt: new Date(`${date}T${s0}:00+05:00`), endsAt: new Date(`${last}T${e0}:00+05:00`), days,
    venueName: venue?.name ?? null, building: venue?.building ?? null, workshopNo: existing?.workshopNo ?? null,
    capacity: Number(str("capacity")) || null, fee: Number(str("fee")) || 0, leadFaculty: str("leadFaculty"), facultyDegrees: str("facultyDegrees"),
    objectives: str("objectives"), targetAudience: str("targetAudience"), flyerSummary: str("flyerSummary"),
    facilitators: names.map((name, i) => ({ name, affiliation: affs[i] || null })).filter((x) => x.name),
  };
  const pdf = await workshopFlyerPdf(w, await getEvent(), { notice: `Preview of ${existing ? "unsaved changes" : "a request not yet submitted"} · not for sharing` });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="flyer-preview.pdf"', "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
