"use server";
import { sendTemplate } from "@/lib/email";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm, staffScope } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { flyerInput, workshopFlyerCheck } from "@/lib/flyer-workshop";
import { themeWeekOf } from "@/lib/demo-content";
import { sendEmail, emailLayout } from "@/lib/notify";
import { appUrl, fmtDate, ymdPk } from "@/lib/utils";
import { addDays, roomClash, todayPk } from "@/lib/wp-avail";

export type FormResult = { error?: string; ok?: string } | null;

const str = (f: FormData, k: string) => { const v = f.get(k); return v == null || v === "" ? null : String(v).trim(); };
const int = (f: FormData, k: string, d = 0) => { const v = Number(str(f, k)); return Number.isFinite(v) && v >= 0 ? Math.round(v) : d; };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const PHONE = /^(\+92|0)3\d{2}-?\d{7}$/;

function parseEquipment(raw: string | null) {
  return (raw || "").split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [item, qty, ...rest] = l.split(",").map((x) => x.trim());
    return { item: item || l, qty: Math.max(1, Number(qty) || 1), source: rest.join(", ") || "To confirm" };
  }).slice(0, 40);
}

async function log(sessionId: string, u: { sub: string; name: string }, from: string | null, to: string, note?: string | null) {
  await db.insert(s.sessionReviews).values({ sessionId, userId: u.sub, userName: u.name, fromStatus: from, toStatus: to, note: note ?? null });
}

/** Form A — submit a new request or edit an unlocked one. */
export async function submitWorkshop(_: FormResult, f: FormData): Promise<FormResult> {
  const u = await requirePerm("workshops");
  const id = str(f, "id");
  if (!id && !can(u, "workshops.submit")) return { error: "Your role cannot submit workshop requests." };
  const sc = await staffScope(u);
  const ev = await getEvent();
  // 21 Dec 2026 (LNH): "Workshop window closes" is the submission deadline for departments; the committee (workshops.review:
  // Chair / Co-Chair, Admin, Super Admin) may still add workshops and move them to any future date
  const committee = can(u, "workshops.review");
  const closedOn = ev.workshopEnd && Date.now() > ev.workshopEnd.getTime() ? ev.workshopEnd : null;
  const closedMsg = closedOn ? `Workshop submissions closed on ${fmtDate(closedOn, { day: "numeric", month: "short", year: "numeric" })}. Contact the Workshop Committee to add or reschedule a workshop.` : "";
  if (!id && closedOn && !committee) return { error: closedMsg };

  let existing: typeof s.sessions.$inferSelect | undefined;
  if (id) {
    [existing] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
    if (!existing || existing.type !== "WORKSHOP") return { error: "Workshop not found." };
    const own = !sc.all && sc.departments.includes(existing.department ?? "");
    if (!(can(u, "workshops.edit") || (own && can(u, "workshops.submit")))) return { error: "You cannot edit this request." };
    // D3 (13 Nov): editable until the committee decides; after that only the committee (Co-Chairs) or Super Admin can edit
    if (existing.locked && !can(u, "workshops.review")) return { error: "This request is locked after the committee decision. The committee or Super Admin can still edit it." };
  }

  const title = str(f, "title") ?? "";
  const date = str(f, "date") ?? "";
  const start = `${str(f, "startH")}:${str(f, "startM")}`;
  // End time follows the chosen duration (Dashboard Findings, 9 Nov: hours restricted by the workshop duration)
  const dur = int(f, "duration"), sm = Number(str(f, "startH")) * 60 + Number(str(f, "startM"));
  const end = dur >= 30 && sm + dur <= 24 * 60 ? `${String(Math.floor((sm + dur) / 60)).padStart(2, "0")}:${String((sm + dur) % 60).padStart(2, "0")}` : `${str(f, "endH")}:${str(f, "endM")}`;
  // department staff choose among their own departments; the database refuses a name that is not on the department list
  const picked = str(f, "department");
  const department = sc.all ? picked : sc.departments.length === 1 ? sc.departments[0] : sc.departments.includes(picked ?? "") ? picked : null;
  if (!department) return { error: "Choose the owning department." };
  const [deptRow] = await db.select({ active: s.departments.active }).from(s.departments).where(eq(s.departments.name, department));
  if (!deptRow) return { error: "Choose the owning department from the list." };
  const contributors = [...new Set(f.getAll("contributors").map(String).filter((d) => d && d !== department))];
  if (contributors.length) {
    const known = await db.select({ n: s.departments.name }).from(s.departments).where(inArray(s.departments.name, contributors));
    if (known.length !== contributors.length) return { error: "Choose contributing departments from the list." };
  }
  const mode = ["ONSITE", "ONLINE", "HYBRID"].includes(str(f, "mode") ?? "") ? str(f, "mode")! : "ONSITE";
  const days = Math.min(3, Math.max(1, int(f, "days", 1)));
  const venueId = mode === "ONLINE" ? null : str(f, "venueId");
  const onlineLink = mode === "ONSITE" ? null : str(f, "onlineLink");
  const capacity = int(f, "capacity");
  const contact = str(f, "facultyContact");

  if (title.length < 5) return { error: "Enter the workshop title (at least 5 characters)." };
  if (title.length > 100) return { error: "The workshop title can be at most 100 characters (best under 70 for the flyer)." };
  const flyerSummary = str(f, "flyerSummary");
  if (!flyerSummary) return { error: "Enter the flyer summary (required: it is printed under the title on the flyer)." }; // 2 Dec 2026
  if (flyerSummary.length > 140) return { error: "The flyer summary can be at most 140 characters." };
  if (!department) return { error: "Choose the owning department." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick the proposed date." };
  // No past dates (Dashboard Findings, 9 Nov); an existing request may keep its own date. Sundays allowed (LNH, 23 Nov 2026)
  const keepsDate = !!existing && ymdPk(existing.startsAt) === date;
  if (!keepsDate && date < todayPk()) return { error: "The date has passed. Choose a date from today onwards." };
  // D1: multi-day workshops run 09:00-17:00 on consecutive days; the record spans first day 09:00 to last day 17:00
  const [s0, e0] = days > 1 ? ["09:00", "17:00"] : [start, end];
  const startsAt = new Date(`${date}T${s0}:00+05:00`), endsAt = new Date(`${addDays(date, days - 1)}T${e0}:00+05:00`);
  if (!committee && ev.workshopStart && ev.workshopEnd && (startsAt < ev.workshopStart || endsAt > ev.workshopEnd) && !keepsDate)
    return closedOn && endsAt > ev.workshopEnd ? { error: closedMsg } : { error: `The date must fall inside the workshop window (${fmtDate(ev.workshopStart, { day: "numeric", month: "short", year: "numeric" })} – ${fmtDate(ev.workshopEnd, { day: "numeric", month: "short", year: "numeric" })}).` };
  if (!HHMM.test(s0) || !HHMM.test(e0) || endsAt <= startsAt) return { error: "End time must be after start time (24-hour HH:MM)." };
  if (mode !== "ONLINE" && !venueId) return { error: "Choose a venue." };
  const [venue] = venueId ? await db.select().from(s.venues).where(eq(s.venues.id, venueId)) : [];
  if (venueId && !venue) return { error: "Venue not found." };
  if (capacity < 1) return { error: "Seat cap must be at least 1." };
  if (venue && capacity > venue.capacity) return { error: `Seat cap ${capacity} exceeds the capacity of ${venue.name} (${venue.capacity}).` };
  if (existing) { // audit 16 Nov 2026: never below the people already registered
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.registrationItems).innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
      .where(and(eq(s.registrationItems.sessionId, existing.id), inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])));
    if (capacity < n) return { error: `${n} people are already registered for this workshop; the seat cap cannot be lower than ${n}.` };
  }
  if (onlineLink && !/^https?:\/\/\S+$/i.test(onlineLink)) return { error: "The online link must start with https://" };
  const organiser = str(f, "organiser"), objectives = str(f, "objectives"), targetAudience = str(f, "targetAudience");
  if (!organiser) return { error: "Enter the organizing person." };
  if (!objectives) return { error: "Enter the educational objectives." };
  if (!targetAudience) return { error: "Enter the target audience." };
  // facilitators (LNH 30 Nov 2026): up to 8, each with an optional affiliation of at most 70 words
  const facNames = f.getAll("facilitatorName").map((x) => String(x).replace(/\s+/g, " ").trim());
  const facAffs = f.getAll("facilitatorAffiliation").map((x) => String(x).replace(/\s+/g, " ").trim());
  const fac = facNames.map((name, i) => ({ name, affiliation: facAffs[i] || null })).filter((x) => x.name || x.affiliation);
  if (fac.some((x) => !x.name)) return { error: "Enter the facilitator's name for each affiliation, or clear the affiliation." };
  if (fac.length > 8) return { error: "At most 8 facilitators (the e-flyer has room for 8)." };
  const longAff = fac.find((x) => x.affiliation && x.affiliation.split(" ").filter(Boolean).length > 70);
  if (longAff) return { error: `The affiliation of ${longAff.name} is longer than 70 words. Please shorten it.` };
  const facilitatorNames = fac.map((x) => x.name.slice(0, 120)), facilitatorAffiliations = fac.map((x) => x.affiliation);
  if (contact && !PHONE.test(contact.replace(/\s/g, ""))) return { error: "Speaker contact number must look like 0300-1234567." };

  // First come, first served: a room booked (or awaiting approval) for an overlapping time cannot be booked again
  const clash = venueId ? await roomClash(venueId, startsAt, endsAt, id) : null;
  if (clash && venue) return { error: `${venue.name} is already booked ${clash.from}–${clash.to} that day for “${clash.title}”${clash.status === "APPROVED" ? "" : " (awaiting approval)"}. Choose another time or venue.` };

  const fee = int(f, "fee"), earlyFee = str(f, "earlyFee") ? int(f, "earlyFee") : null;
  const data = {
    title, description: str(f, "description"), flyerSummary: flyerSummary ?? null, department, format: str(f, "format"),
    category: str(f, "category") === "A" ? "A" : "B", themeWeek: themeWeekOf(date, ev.themeWeeks),
    startsAt, endsAt, venueId, hall: venue ? venue.name : "Online", capacity, days, mode, onlineLink,
    organiser, objectives, targetAudience, prelimProgramme: str(f, "prelimProgramme"), facilitatorNames, facilitatorAffiliations, fee, earlyFee, // CME hours no longer collected (27 Nov 2026); existing values are left as they are
    leadFaculty: str(f, "leadFaculty"), facultyDegrees: str(f, "facultyDegrees"), facultyContact: contact, facultyProfile: str(f, "facultyProfile"),
    facilitators: facilitatorNames.length, volunteers: int(f, "volunteers"), technicians: int(f, "technicians"),
    equipment: parseEquipment(str(f, "equipment")),
  };

  let sid = id;
  if (existing) {
    await db.update(s.sessions).set(data).where(eq(s.sessions.id, existing.id));
    await log(existing.id, u, existing.status, existing.status, "Request edited");
  } else {
    const slug = `ws-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50)}-${Math.random().toString(36).slice(2, 6)}`;
    const [row] = await db.insert(s.sessions).values({
      ...data, proposedTitle: title, slug, type: "WORKSHOP", day: 0, registrable: true, status: "SUBMITTED", submittedAt: new Date(), proposedById: u.sub,
    }).returning({ id: s.sessions.id });
    sid = row.id;
    await log(sid, u, null, "SUBMITTED", "Form A submitted");
  }
  await db.delete(s.sessionDepartments).where(eq(s.sessionDepartments.sessionId, sid!));
  if (contributors.length) await db.insert(s.sessionDepartments).values(contributors.map((department) => ({ sessionId: sid!, department })));
  revalidatePath("/admin/workshops", "layout");
  redirect(`/admin/workshops/${sid}?saved=1`);
}

/** Committee workflow: Under review (members), Approve / Reject (Co-Chairs). Approve and Reject lock the record. */
export async function reviewWorkshop(id: string, f: FormData) {
  const to = str(f, "status") ?? "";
  const note = str(f, "note");
  const u = await requirePerm(to === "UNDER_REVIEW" ? "workshops.edit" : "workshops.review");
  if (!["UNDER_REVIEW", "APPROVED", "REJECTED"].includes(to)) throw new Error("Invalid status");
  const [w] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!w) throw new Error("Not found");
  if (w.locked) throw new Error("Locked. Unlock for revision first.");
  if (to === "REJECTED" && !note) redirect(`/admin/workshops/${id}?err=note`);
  const decided = to === "APPROVED" || to === "REJECTED";
  await db.update(s.sessions).set({
    status: to, reviewNote: note ?? w.reviewNote, locked: decided,
    ...(to === "APPROVED" ? { flyerStatus: "PENDING", flyerNote: null } : {}),
    ...(decided ? { reviewedAt: new Date(), reviewedById: u.sub } : {}),
  }).where(eq(s.sessions.id, id));
  await log(id, u, w.status, to, note);
  if (decided && w.proposedById) {
    const [p] = await db.select().from(s.users).where(eq(s.users.id, w.proposedById));
    if (p) await sendTemplate(to === "APPROVED" ? "WORKSHOP_REQUEST_APPROVED" : "WORKSHOP_REQUEST_REJECTED", p.email, { name: p.name, workshop: w.title, workshop_date: fmtDate(w.startsAt), note }, { ref: w.title });
  }
  revalidatePath("/admin/workshops", "layout"); revalidatePath("/", "layout");
  redirect(`/admin/workshops/${id}`);
}

export async function unlockWorkshop(id: string, f: FormData) {
  const u = await requirePerm("workshops.review");
  const [w] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!w) throw new Error("Not found");
  const note = str(f, "note") || "Unlocked for revision";
  await db.update(s.sessions).set({ locked: false, status: "UNDER_REVIEW" }).where(eq(s.sessions.id, id));
  await log(id, u, w.status, "UNDER_REVIEW", note);
  revalidatePath("/admin/workshops", "layout"); revalidatePath("/", "layout");
  redirect(`/admin/workshops/${id}`);
}

/** Co-Chairs' remediation for low-fill workshops. CANCEL closes sales. */
export async function decideLowFill(id: string, f: FormData) {
  const u = await requirePerm("workshops.review");
  const d = str(f, "decision") ?? "";
  if (!["RUN", "MERGE", "CANCEL", "PROMOTE"].includes(d)) throw new Error("Invalid decision");
  const [w] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  // audit 16 Nov 2026: Cancel closes registration, leaves the website and tells the ticket holders; undoing it reopens registration
  await db.update(s.sessions).set({ coChairDecision: d, ...(d === "CANCEL" ? { registrable: false } : w?.coChairDecision === "CANCEL" ? { registrable: true } : {}) }).where(eq(s.sessions.id, id));
  if (d === "CANCEL" && w?.coChairDecision !== "CANCEL") {
    const holders = await db.select({ i: s.registrationItems, r: s.registrations }).from(s.registrationItems).innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
      .where(and(eq(s.registrationItems.sessionId, id), inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])));
    for (const { i, r } of holders) await sendTemplate("WORKSHOP_CANCELLED", r.email, {
      name: `${r.title} ${r.firstName} ${r.lastName}`, session_name: w!.title, session_date: fmtDate(w!.startsAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      ticket_no: i.ticketNo ?? r.regNo, link: `${appUrl()}/register/success/${r.accessToken}`,
    }, { ref: i.ticketNo ?? r.regNo }).catch((e) => console.error("cancel notice", e));
  }
  await log(id, u, w?.status ?? null, w?.status ?? "APPROVED", `Low-fill decision: ${d}${str(f, "note") ? ` — ${str(f, "note")}` : ""}`);
  revalidatePath("/admin/workshops", "layout"); revalidatePath("/", "layout");
}

export async function deleteWorkshop(id: string) {
  const u = await requirePerm("workshops");
  const sc = await staffScope(u);
  const [w] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!w) redirect("/admin/workshops");
  const own = !sc.all && sc.departments.includes(w.department ?? "");
  if (!(can(u, "workshops.review") || (own && can(u, "workshops.submit") && !w.locked))) throw new Error("You cannot withdraw this request.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.registrationItems).where(eq(s.registrationItems.sessionId, id));
  if (n > 0) throw new Error("This workshop has registrations. Use the Cancel decision instead.");
  await db.delete(s.sessions).where(eq(s.sessions.id, id));
  revalidatePath("/admin/workshops", "layout"); revalidatePath("/", "layout");
  redirect("/admin/workshops?deleted=1");
}

/** Email the next people on the waitlist when seats are free. */
export async function notifyWaitlist(id: string) {
  await requirePerm("workshops.edit");
  const { notifyWaitlistFor } = await import("@/lib/seat-hold");
  await notifyWaitlistFor(id);
  revalidatePath(`/admin/workshops/${id}`);
}

// ---------------- venues ----------------
export async function saveVenue(id: string | null, f: FormData) {
  await requirePerm("venues");
  const pct = (k: string) => Math.min(100, Math.max(0, Number(str(f, k)) || 50));
  const data = {
    name: str(f, "name")!, building: str(f, "building") || "—", floor: str(f, "floor"), capacity: int(f, "capacity", 1),
    onlineFacility: str(f, "onlineFacility"), equipment: str(f, "equipment"), directions: str(f, "directions"),
    mapX: pct("mapX"), mapY: pct("mapY"), active: f.get("active") === "on",
    usage: ["WORKSHOP", "SCIENTIFIC", "BOTH"].includes(str(f, "usage") ?? "") ? str(f, "usage")! : "BOTH",
  };
  if (id) {
    await db.update(s.venues).set(data).where(eq(s.venues.id, id));
    await db.update(s.sessions).set({ hall: data.name }).where(eq(s.sessions.venueId, id));
  } else await db.insert(s.venues).values(data);
  revalidatePath("/admin/venues"); revalidatePath("/venues");
  redirect(`/admin/venues${id ? `?v=${id}` : ""}`);
}
export async function deleteVenue(id: string) {
  await requirePerm("venues");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.sessions).where(eq(s.sessions.venueId, id));
  if (n > 0) await db.update(s.venues).set({ active: false }).where(eq(s.venues.id, id)); // keep history
  else await db.delete(s.venues).where(eq(s.venues.id, id));
  revalidatePath("/admin/venues"); redirect("/admin/venues");
}


/** Marketing department: approve the generated flyer or ask for changes. */
export async function reviewFlyer(id: string, f: FormData) {
  const u = await requirePerm("flyers");
  const to = str(f, "flyer");
  const note = str(f, "note");
  if (to !== "APPROVED" && to !== "CHANGES") throw new Error("Invalid");
  if (to === "CHANGES" && !note) redirect(`/admin/flyers?w=${id}&err=note`);
  const [w] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!w || w.type !== "WORKSHOP" || w.status !== "APPROVED") throw new Error("Not found");
  // 1 Dec 2026: nothing on the A4 flyer is cut, so a flyer whose text does not fit above the building cannot be approved
  if (to === "APPROVED") {
    const [v] = w.venueId ? await db.select().from(s.venues).where(eq(s.venues.id, w.venueId)) : [];
    const fit = await workshopFlyerCheck(flyerInput(w, v), await getEvent());
    if (!fit.ok) redirect(`/admin/flyers?w=${id}&err=fit`);
  }
  await db.update(s.sessions).set({ flyerStatus: to, flyerNote: note ?? null, flyerReviewedBy: u.name, flyerReviewedAt: new Date() }).where(eq(s.sessions.id, id));
  await log(id, u, null, to === "APPROVED" ? "FLYER_APPROVED" : "FLYER_CHANGES", note ?? (to === "APPROVED" ? "Flyer approved by Marketing" : null));
  if (to === "APPROVED" && w.proposedById) {
    const [p] = await db.select().from(s.users).where(eq(s.users.id, w.proposedById));
    if (p) await sendTemplate("WORKSHOP_FLYER_APPROVED", p.email, { name: p.name, workshop: w.title, workshop_date: fmtDate(w.startsAt), link: `${appUrl()}/workshops/${w.slug}/flyer` }, { ref: w.title });
  }
  revalidatePath("/admin/flyers"); revalidatePath(`/admin/workshops/${id}`);
  redirect(`/admin/flyers?w=${id}&saved=${to}`);
}

/** Workshop committee sends a flyer back to Marketing after fixing the record. */
export async function resubmitFlyer(id: string) {
  const u = await requirePerm("workshops.review");
  await db.update(s.sessions).set({ flyerStatus: "PENDING" }).where(eq(s.sessions.id, id));
  await log(id, u, null, "FLYER_PENDING", "Flyer resubmitted for Marketing review");
  revalidatePath(`/admin/workshops/${id}`); revalidatePath("/admin/flyers");
  redirect(`/admin/workshops/${id}`);
}

/**
 * 8 Dec 2026 (decision: HODs may email their own workshop participants): staff who can see an APPROVED workshop (its department's
 * HOD / coordinator, or the Workshop committee) email its registered participants from the portal. Email only, from the
 * "Messages from staff" mailbox; replies go to the sender's own email. Queued as one batch, recorded in the sent log and in the
 * workshop's history.
 */
export async function messageWorkshopParticipants(workshopId: string, f: FormData) {
  const u = await requirePerm("workshops");
  const back = (q: string) => redirect(`/admin/workshops/${workshopId}?${q}#participants`);
  const { wpWorkshops } = await import("@/lib/wp");
  const row = (await wpWorkshops(await staffScope(u))).find((r) => r.w.id === workshopId);
  if (!row || row.w.status !== "APPROVED") back("msgerr=scope");
  // 17 Dec 2026: only the workshop's own department or the committee (workshops.edit) email participants; view-only roles cannot
  const sc0 = await staffScope(u);
  if (!((!sc0.all && sc0.departments.includes(row!.w.department ?? "")) || can(u, "workshops.edit"))) back("msgerr=scope");
  if (f.get("confirm") !== "on") back("msgerr=confirm");
  const subject = (str(f, "subject") ?? "").slice(0, 150), body = (str(f, "body") ?? "").slice(0, 5000);
  if (subject.length < 3 || body.length < 5) back("msgerr=text");
  const states = f.get("audience") === "ALL" ? ["PENDING", "PAID", "WAIVED"] : ["PAID", "WAIVED"];
  const list = await db.selectDistinct({ title: s.registrations.title, firstName: s.registrations.firstName, lastName: s.registrations.lastName, email: s.registrations.email, regNo: s.registrations.regNo })
    .from(s.registrationItems).innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
    .where(and(eq(s.registrationItems.sessionId, workshopId), inArray(s.registrations.paymentStatus, states as any)));
  if (!list.length) back("msgerr=none");
  const { senderFor } = await import("@/lib/email");
  const snd = await senderFor("BROADCAST");
  const ev = await getEvent(), { eventDaysLabel } = await import("@/lib/event");
  const brand = { name: ev.name, dates: eventDaysLabel(ev), theme: ev.theme || "Shaping the New Era of Healthcare" };
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const intro = `<p style="color:#5C6B8C;font-size:13px">Message about the workshop <b>${esc(row!.w.title)}</b>${row!.w.workshopNo ? ` (${esc(row!.w.workshopNo)})` : ""} from ${esc(u.name)}${row!.w.department ? `, ${esc(row!.w.department)}` : ""}.</p>`;
  const html = (r: { title: string | null; firstName: string; lastName: string }) => emailLayout(esc(subject), `${intro}<p>Dear ${esc(`${r.title ?? ""} ${r.firstName} ${r.lastName}`.trim())},</p>${body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}`, undefined, brand);
  // replies go to the sender, unless their login has no real address (department logins ending .local)
  const own = u.email && !/\.local$/i.test(u.email) ? u.email : null;
  const batch = `BROADCAST-W${Date.now().toString(36).toUpperCase()}`;
  for (const r of list) {
    await sendEmail(r.email, subject, html(r), [], { from: snd.from, fromName: snd.fromName, accountId: snd.accountId, cc: null, replyTo: own ?? snd.replyTo, fallbackReplyTo: snd.fallbackReplyTo, templateKey: "BROADCAST", ref: batch, defer: true });
  }
  await log(workshopId, u, row!.w.status, row!.w.status, `Email to ${list.length} participant(s): “${subject}” (${batch})`);
  revalidatePath(`/admin/workshops/${workshopId}`);
  back(`msg=${batch}&sent=${list.length}`);
}

/**
 * 8 Dec 2026 (LNH): the HOD (or the Workshop committee) emails the facilitator invitation to the people typed on the workshop page.
 * Text and mailbox come from the "Invitation to workshop facilitators" template; the emails are not stored on the workshop.
 */
export async function inviteFacilitators(workshopId: string, f: FormData) {
  const u = await requirePerm("workshops");
  const back = (q: string) => redirect(`/admin/workshops/${workshopId}?${q}#facilitator-invite`);
  const { wpWorkshops } = await import("@/lib/wp");
  const sc = await staffScope(u);
  const row = (await wpWorkshops(sc)).find((r) => r.w.id === workshopId);
  // the workshop's own department (HOD / coordinator) or the Workshop committee (edit rights)
  const allowed = !!row && ((!sc.all && sc.departments.includes(row.w.department ?? "")) || can(u, "workshops.edit"));
  if (!row || !allowed || row.w.status === "REJECTED") back("faerr=scope");
  if (f.get("confirm") !== "on") back("faerr=confirm");
  const { getTemplate, sendTemplate } = await import("@/lib/email");
  if (!(await getTemplate("WORKSHOP_FACILITATOR_INVITE")).enabled) back("faerr=off");
  const names = f.getAll("facName").map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, 120));
  const emails = f.getAll("facEmail").map((x) => String(x).trim().toLowerCase().slice(0, 200));
  const seen = new Set<string>(), list: { name: string; email: string }[] = [];
  for (let i = 0; i < Math.min(names.length, 12); i++) {
    const email = emails[i] ?? "", name = names.at(i) ?? "";
    if (!email) continue;
    if (!name || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) back(`faerr=row&n=${i + 1}`);
    if (!seen.has(email)) { seen.add(email); list.push({ name, email }); }
  }
  if (!list.length) back("faerr=none");
  const { facilitatorInviteVars } = await import("@/lib/facilitator-invite");
  const vars = facilitatorInviteVars(row!.w, row!.venue ?? null);
  const cc = f.get("ccMe") === "on" && u.email && !/\.local$/i.test(u.email) ? u.email : null;
  const batch = `FACINV-${Date.now().toString(36).toUpperCase()}`;
  let ok = 0, failed = 0;
  for (const p of list) {
    const r = await sendTemplate("WORKSHOP_FACILITATOR_INVITE", p.email, { ...vars, name: p.name }, { ref: batch, cc });
    if (r === "FAILED") failed++; else ok++;
  }
  await log(workshopId, u, row!.w.status, row!.w.status, `Facilitator invitation emailed to ${list.map((p) => `${p.name} <${p.email}>`).join(", ")}${failed ? ` (${failed} not delivered yet)` : ""}`);
  revalidatePath(`/admin/workshops/${workshopId}`);
  back(`fasent=${ok}&fafail=${failed}`);
}

/** 18 Dec 2026 (LNH, Organizer_feedback_form.docx): the organizing department's feedback after its workshop has ended.
 *  Head or Coordinator of the workshop's own department (workshops.submit); one per workshop, can be updated later. */
export async function saveOrganizerFeedback(workshopId: string, f: FormData) {
  const u = await requirePerm("workshops");
  const back = (q: string) => redirect(`/admin/workshops/${workshopId}?${q}#organizer-feedback`);
  const { wpWorkshops } = await import("@/lib/wp");
  const { OF_ITEMS, OF_FUTURE, OF_FORMAT, OF_SUBMITTER } = await import("@/lib/organizer-feedback");
  const sc = await staffScope(u);
  const row = (await wpWorkshops(sc)).find((r) => r.w.id === workshopId);
  if (!row || row.w.status !== "APPROVED" || sc.all || !sc.departments.includes(row.w.department ?? "") || !can(u, "workshops.submit")) back("ofberr=scope");
  if (row!.w.endsAt > new Date()) back("ofberr=early");
  const answers: (number | null)[] = [];
  for (let i = 0; i < OF_ITEMS.length; i++) {
    const v = str(f, `q${i}`);
    if (v === "NA" && OF_ITEMS[i].na) { answers.push(null); continue; }
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 5) back(`ofberr=row&n=${i + 1}`);
    answers.push(n);
  }
  const overall = Number(str(f, "overall"));
  if (!Number.isInteger(overall) || overall < 1 || overall > 5) back("ofberr=overall");
  const future = str(f, "future");
  if (!OF_FUTURE.some(([k]) => k === future)) back("ofberr=future");
  const name = (str(f, "byName") ?? "").slice(0, 120);
  if (name.length < 3) back("ofberr=name");
  const role = OF_SUBMITTER.some(([k]) => k === str(f, "byRole")) ? str(f, "byRole")! : "HOD";
  const format = OF_FORMAT.some(([k]) => k === str(f, "format")) ? str(f, "format") : null;
  const values = { format, submittedByName: name, submittedByRole: role, answers, overall, future: future!, comments: (str(f, "comments") ?? "").slice(0, 3000) || null, userId: u.sub, userName: u.name, updatedAt: new Date() };
  const [prev] = await db.select({ id: s.organizerFeedback.id }).from(s.organizerFeedback).where(eq(s.organizerFeedback.sessionId, workshopId));
  if (prev) await db.update(s.organizerFeedback).set(values).where(eq(s.organizerFeedback.id, prev.id));
  else await db.insert(s.organizerFeedback).values({ sessionId: workshopId, ...values });
  await log(workshopId, u, "APPROVED", "APPROVED", prev ? "Organizer feedback updated" : "Organizer feedback submitted");
  revalidatePath(`/admin/workshops/${workshopId}`); revalidatePath("/admin/feedback");
  back(prev ? "ofb=updated" : "ofb=saved");
}
