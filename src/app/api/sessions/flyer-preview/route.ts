import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, deptsWith } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { workshopFlyerPdf } from "@/lib/flyer-workshop";
import { sessionFlyerInput } from "@/lib/flyer-session";

export const dynamic = "force-dynamic";

/**
 * 4 Dec 2026 (LNH): "Preview flyer" on the scientific session form. Draws the flyer from what is typed (not saved); the day, time and
 * venue come from the saved session (To be announced until a slot is allotted). Nothing is stored; marked as a preview.
 */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u || !(can(u, "programme") || deptsWith(u.depts, "dept.sessions").length)) return new Response("Forbidden", { status: 403 });
  const f = await req.formData();
  let d: Record<string, any>;
  try { d = JSON.parse(String(f.get("data") ?? "{}")); } catch { return new Response("Bad request", { status: 400 }); }
  const id = typeof f.get("id") === "string" ? String(f.get("id")) : "";
  const ses = id ? await db.query.sessions.findFirst({ where: eq(s.sessions.id, id), with: { venue: true } }) : undefined;
  const dept = ses?.department ?? (typeof d.department === "string" ? d.department : null);
  if (!can(u, "programme") && !(dept && deptsWith(u.depts, "dept.sessions").includes(dept))) return new Response("Forbidden", { status: 403 });
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const one = (role: string, p: any) => (p && str(p.name) ? [{ role, name: str(p.name), designation: str(p.designation) || null }] : []);
  const list = (role: string, l: unknown) => (Array.isArray(l) ? l : []).map((p: any) => ({ role, name: str(p?.name), designation: str(p?.designation) || null }));
  const special = d.sessionFormat === "PLENARY" || d.sessionFormat === "DEBATE";
  const people = [...one("CHAIR", d.chair), ...one("CO_CHAIR", d.coChair), ...one("MODERATOR", d.moderator),
    ...list(special ? "KEYNOTE" : "SPEAKER", d.speakers), ...list("PANELIST", d.panelists)].map((p, i) => ({ ...p, order: i }));
  const now = new Date();
  const base = ses ?? { id: "preview", slug: "preview", day: 1, startsAt: now, endsAt: now, slotKey: null, hall: null, venue: null };
  const w = sessionFlyerInput({ ...base, title: str(d.title) || ses?.title || "Scientific session", department: dept }, people, ses?.venue);
  const pdf = await workshopFlyerPdf(w, await getEvent(), { notice: `Preview of ${ses ? "unsaved changes" : "a session not yet submitted"} · not for sharing` });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="session-flyer-preview.pdf"', "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
