"use server";
import { revalidatePath } from "next/cache";
import { readDetails, saveDetails } from "@/lib/reg-edit";
import { redirect } from "next/navigation";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { markPaidManually } from "@/lib/payments";
import { sendRegistrationNotice } from "@/lib/registration";
import { issueCertificates } from "@/lib/certificates";
import { sendEmail, emailLayout } from "@/lib/notify";
import { staffLog } from "@/lib/staff-audit";
import { HOME_TEXT, LONG_TEXT_KEYS } from "@/lib/event";
import { readPhoto } from "@/lib/photo-upload";
import { checkinScope } from "@/lib/attendance";

const str = (f: FormData, k: string) => { const v = f.get(k); return v == null || v === "" ? null : String(v).trim(); };
const num = (f: FormData, k: string) => { const v = str(f, k); return v == null ? null : Number(v); };
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";

// ---------------- registrations ----------------
// audit 16 Nov 2026: every payment / fee change records who made it (Users & roles change log, shown on the registration)
const regLabel = async (id: string) => { const [r] = await db.select({ regNo: s.registrations.regNo }).from(s.registrations).where(eq(s.registrations.id, id)); return { id, label: `Registration ${r?.regNo ?? id}` }; };
export async function regMarkPaid(id: string, f: FormData) {
  const me = await requirePerm("registrations.edit");
  const [r] = await db.select({ st: s.registrations.paymentStatus }).from(s.registrations).where(eq(s.registrations.id, id));
  // a second click (or a colleague at the same time) must not record a second payment or send the confirmation twice
  if (!r || r.st === "PAID" || r.st === "WAIVED") redirect(`/admin/registrations/${id}?err=already`);
  const method = str(f, "method") || "Cash at desk", ref = str(f, "ref");
  // 17 Dec 2026: every manual payment needs its receipt / transfer reference, so it can be traced
  if (!ref || ref.length < 3) redirect(`/admin/registrations/${id}?err=receipt`);
  await markPaidManually(id, method, ref || undefined, `${me.name} (${me.email})`);
  await staffLog(me, await regLabel(id), "Marked paid", `${method}${ref ? `, ref ${ref}` : ""}`);
  revalidatePath(`/admin/registrations/${id}`);
}
const STATUS_LABEL = { WAIVED: "Fee waived", PENDING: "Re-opened (payment pending)", REFUNDED: "Marked refunded", FAILED: "Cancelled (seats freed)" } as const;
export async function regSetStatus(id: string, status: "WAIVED" | "PENDING" | "REFUNDED" | "FAILED", f?: FormData) {
  const me = await requirePerm("registrations.edit");
  const [r] = await db.select({ st: s.registrations.paymentStatus }).from(s.registrations).where(eq(s.registrations.id, id));
  if (!r) redirect("/admin/registrations");
  const allowed: Record<string, string[]> = { WAIVED: ["PENDING", "FAILED"], REFUNDED: ["PAID"], FAILED: ["PENDING"], PENDING: ["FAILED", "REFUNDED"] };
  if (!allowed[status].includes(r.st)) redirect(`/admin/registrations/${id}?err=status`);
  await db.update(s.registrations).set({ paymentStatus: status, ...(status === "WAIVED" ? { paidAt: new Date(), paymentMethod: "Waived" } : status === "PENDING" ? { paidAt: null } : {}) }).where(eq(s.registrations.id, id));
  await staffLog(me, await regLabel(id), STATUS_LABEL[status], f ? str(f, "reason") : null);
  if (status === "WAIVED") await sendRegistrationNotice(id, "paid");
  revalidatePath(`/admin/registrations/${id}`);
}
/** A flagged payment (duplicate, late, short) was handled outside the portal (refund, difference collected): clears the flag. */
export async function payResolve(payId: string, f: FormData) {
  const me = await requirePerm("registrations.edit");
  const [p] = await db.select().from(s.payments).where(eq(s.payments.id, payId));
  if (!p?.flag) return;
  const note = str(f, "note") || "resolved";
  await db.update(s.payments).set({ flag: null, flagNote: `${p.flag} resolved by ${me.name}: ${note}` }).where(eq(s.payments.id, payId));
  await staffLog(me, await regLabel(p.registrationId), "Payment flag resolved", `${p.txnRef} ${p.flag}: ${note}`);
  revalidatePath(`/admin/registrations/${p.registrationId}`); revalidatePath("/admin/payments");
}
export async function regResend(id: string) {
  const me = await requirePerm("registrations.edit");
  // resend what matches the current status (the confirmation with QR codes once paid)
  const [r] = await db.select({ st: s.registrations.paymentStatus }).from(s.registrations).where(eq(s.registrations.id, id));
  await sendRegistrationNotice(id, r?.st === "PAID" || r?.st === "WAIVED" ? "paid" : "created");
  await staffLog(me, await regLabel(id), "Confirmation resent");
  revalidatePath(`/admin/registrations/${id}`);
}
/** 2 Dec 2026: staff edit the delegate's details (name, contact, CNIC, address, institution …); the fee never changes here. */
export async function regEditDetails(id: string, f: FormData): Promise<{ error?: string; ok?: string }> {
  const me = await requirePerm("registrations.edit");
  const [r] = await db.select().from(s.registrations).where(eq(s.registrations.id, id));
  if (!r) return { error: "Registration not found." };
  const [cat] = await db.select({ designations: s.feeCategory.designations }).from(s.feeCategory).where(eq(s.feeCategory.id, r.categoryId));
  const read = readDetails(f, { staff: true, designations: r.regType === "PARTICIPANT" ? cat?.designations ?? [] : [] });
  if ("error" in read) return read;
  const ids = f.get("applyAll") && r.accountId
    ? (await db.select({ id: s.registrations.id }).from(s.registrations).where(eq(s.registrations.accountId, r.accountId))).map((x) => x.id) : [id];
  if (!ids.includes(id)) ids.push(id);
  const changed = await saveDetails(ids, read.data, `${me.name} (${me.email})`, { accountId: r.accountId });
  revalidatePath(`/admin/registrations/${id}`);
  return { ok: changed ? `Saved. ${changed}` : "No changes to save." };
}
export async function regNotes(id: string, f: FormData) {
  await requirePerm("registrations.edit");
  await db.update(s.registrations).set({ notes: str(f, "notes") }).where(eq(s.registrations.id, id));
  revalidatePath(`/admin/registrations/${id}`);
}
/** Why someone may not enter: unpaid, not approved (guest / volunteer), or no symposium registration. null = may enter. */
async function entryBlock(regId: string, forSymposium: boolean) {
  const [r] = await db.select({ st: s.registrations.paymentStatus, t: s.registrations.regType, a: s.registrations.approvalStatus, pass: s.registrations.hasPass }).from(s.registrations).where(eq(s.registrations.id, regId));
  if (!r) return "notfound";
  if (r.t !== "PARTICIPANT" && r.a !== "APPROVED") return "approval";
  if (r.st !== "PAID" && r.st !== "WAIVED") return "unpaid";
  if (forSymposium && !r.pass) return "nopass";
  return null;
}
const backTo = async (from: string | undefined, id: string, q: string) => {
  if (from !== "checkin") redirect(`/admin/registrations/${id}?${q}`);
  const [r] = await db.select({ regNo: s.registrations.regNo }).from(s.registrations).where(eq(s.registrations.id, id));
  redirect(`/admin/checkin?q=${encodeURIComponent(r?.regNo ?? "")}&${q}`);
};
export async function regCheckIn(id: string, undo = false, from?: string) {
  const u = await requirePerm("checkin");
  // 16 Dec 2026: symposium entry is for the global check-in roles only (not department Heads / focal persons)
  if ((await checkinScope(u)).departments) throw new Error("Not allowed");
  // audit 16 Nov 2026: the server checks payment, approval and the symposium registration, not only the button
  if (!undo) { const b = await entryBlock(id, true); if (b) await backTo(from, id, `err=${b}`); }
  await db.update(s.registrations).set({ checkedInAt: undo ? null : new Date() }).where(eq(s.registrations.id, id));
  revalidatePath("/admin/checkin"); revalidatePath(`/admin/registrations/${id}`);
}
export async function itemAttend(itemId: string, undo = false, from?: string) {
  const u = await requirePerm("checkin");
  const [it0] = await db.select().from(s.registrationItems).where(eq(s.registrationItems.id, itemId));
  if (!it0) return;
  // 16 Dec 2026: a Head / focal person admits only to their own department's workshops
  const scope = await checkinScope(u);
  if (scope.departments) {
    const [w] = await db.select({ department: s.sessions.department, type: s.sessions.type }).from(s.sessions).where(eq(s.sessions.id, it0.sessionId));
    if (!w || w.type !== "WORKSHOP" || !scope.departments.includes(w.department ?? "")) throw new Error("Not allowed");
  }
  if (!undo) { const b = await entryBlock(it0.registrationId, false); if (b) await backTo(from, it0.registrationId, `err=${b}`); }
  // workshop attendance only: it no longer checks the person in to the symposium
  await db.update(s.registrationItems).set({ attendedAt: undo ? null : new Date() }).where(eq(s.registrationItems.id, itemId));
  revalidatePath("/admin/checkin"); revalidatePath(`/admin/sessions/${it0.sessionId}`); revalidatePath(`/admin/registrations/${it0.registrationId}`);
}

// ---------------- sessions ----------------
export async function saveSession(id: string | null, f: FormData): Promise<{ error: string } | void> {
  await requirePerm("sessions.edit");
  const bad = (m: string) => ({ error: m }); // shown in the form, which keeps what was typed (30 Nov 2026)
  // audit 16 Nov 2026: workshops and department sessions are changed only in their own editors
  const [old] = id ? await db.select().from(s.sessions).where(eq(s.sessions.id, id)) : [];
  if (old && (old.type === "WORKSHOP" || old.proposal)) return bad("Workshops and department sessions are edited in Workshop Programme / Scientific Programme.");
  if (str(f, "type") === "WORKSHOP") return bad("Workshops are requested through Workshop Programme (Form A).");
  const day = num(f, "day") ?? 1;
  const date = str(f, "date") ?? ""; // yyyy-mm-dd
  const at = (t: string) => new Date(`${date}T${t}:00+05:00`);
  const title = str(f, "title") ?? "";
  if (title.length < 3) return bad("Enter the session title.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(+at(str(f, "start") ?? "")) || isNaN(+at(str(f, "end") ?? ""))) return bad("Enter a valid date, start and end time.");
  if (+at(str(f, "end")!) <= +at(str(f, "start")!)) return bad("The end time must be after the start time.");
  const dept = str(f, "department");
  if (dept) { const [d] = await db.select({ n: s.departments.name }).from(s.departments).where(eq(s.departments.name, dept)); if (!d) return bad("Choose the department from the list."); }
  if (id && num(f, "capacity") != null) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.registrationItems).innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
      .where(and(eq(s.registrationItems.sessionId, id), inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])));
    if (num(f, "capacity")! < n) return bad(`${n} people are already registered; the capacity cannot be lower.`);
  }
  const data = {
    type: str(f, "type") as any, title, description: str(f, "description"), track: str(f, "track"), day,
    startsAt: at(str(f, "start")!), endsAt: at(str(f, "end")!), hall: str(f, "hall"), capacity: num(f, "capacity"),
    fee: num(f, "fee") ?? 0, earlyFee: num(f, "earlyFee"), registrable: bool(f, "registrable"),
    department: str(f, "department"), format: str(f, "format"), status: str(f, "status") || "APPROVED", feedbackOpen: bool(f, "feedbackOpen"), // CME hours no longer used (27 Nov 2026)
  };
  let sid = id;
  if (id) await db.update(s.sessions).set(data).where(eq(s.sessions.id, id));
  else {
    const slug = `d${day}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50)}-${Math.random().toString(36).slice(2, 6)}`;
    [{ id: sid }] = await db.insert(s.sessions).values({ ...data, slug }).returning({ id: s.sessions.id }) as any;
  }
  const speakerIds = f.getAll("speakers").map(String);
  await db.delete(s.sessionSpeakers).where(eq(s.sessionSpeakers.sessionId, sid!));
  if (speakerIds.length) await db.insert(s.sessionSpeakers).values(speakerIds.map((sp) => ({ sessionId: sid!, speakerId: sp, role: str(f, `role_${sp}`) || "Speaker" })));
  revalidatePath("/admin/sessions"); revalidatePath("/", "layout");
  redirect(`/admin/sessions/${sid}`);
}
export async function deleteSession(id: string) {
  await requirePerm("sessions.edit");
  const [x] = await db.select({ t: s.sessions.type, p: s.sessions.proposal }).from(s.sessions).where(eq(s.sessions.id, id));
  if (x && (x.t === "WORKSHOP" || x.p)) throw new Error("Workshops and department sessions are withdrawn in Workshop Programme / Scientific Programme.");
  try { await db.delete(s.sessions).where(eq(s.sessions.id, id)); }
  catch { throw new Error("This session has registrations and cannot be deleted. Set it to non-registrable instead."); }
  revalidatePath("/admin/sessions"); redirect("/admin/sessions");
}


// ---------------- content ----------------
export async function saveSpeaker(id: string | null, f: FormData) {
  await requirePerm("content");
  // 11 Dec 2026: a photo can be uploaded and is kept in the database (served by /api/speakers/[id]/photo)
  const ph = await readPhoto(f.get("photo"));
  if (ph && "error" in ph) return redirect(`/admin/content?err=photo-${ph.error}${id ? `#sp-${id}` : ""}`);
  const typedUrl = str(f, "photoUrl");
  const data = { title: str(f, "title"), name: str(f, "name")!, designation: str(f, "designation"), institution: str(f, "institution"), country: str(f, "country"), bio: str(f, "bio"), topic: str(f, "topic"), photoUrl: f.get("removePhoto") === "on" ? null : typedUrl, linkedin: str(f, "linkedin"), featured: bool(f, "featured"), order: num(f, "order") ?? 0, degrees: str(f, "degrees") };
  let sid = id;
  if (sid) await db.update(s.speakers).set(data).where(eq(s.speakers.id, sid));
  else [{ id: sid }] = await db.insert(s.speakers).values(data).returning({ id: s.speakers.id });
  if (ph) {
    const row = { mime: ph.mime, data: ph.data, updatedAt: new Date() };
    await db.insert(s.speakerPhotos).values({ speakerId: sid!, ...row }).onConflictDoUpdate({ target: s.speakerPhotos.speakerId, set: row });
    await db.update(s.speakers).set({ photoUrl: `/api/speakers/${sid}/photo?v=${ph.version}` }).where(eq(s.speakers.id, sid!));
  } else if (!data.photoUrl?.startsWith(`/api/speakers/${sid}/photo`)) {
    // removed, or replaced by a typed web address: the stored photo is no longer used
    await db.delete(s.speakerPhotos).where(eq(s.speakerPhotos.speakerId, sid!));
  }
  // 14 Dec 2026: sessions / workshops shown on the speaker card (roles already set on a session are kept)
  const want = f.getAll("sessionIds").map(String).filter(Boolean);
  const have = await db.select({ sessionId: s.sessionSpeakers.sessionId }).from(s.sessionSpeakers).where(eq(s.sessionSpeakers.speakerId, sid!));
  // rejected items are not offered in the form, so links to them are left as they are
  const cand = have.map((h) => h.sessionId).filter((x) => !want.includes(x));
  const drop = cand.length ? (await db.select({ id: s.sessions.id }).from(s.sessions).where(and(inArray(s.sessions.id, cand), ne(s.sessions.status, "REJECTED")))).map((x) => x.id) : [];
  if (drop.length) await db.delete(s.sessionSpeakers).where(and(eq(s.sessionSpeakers.speakerId, sid!), inArray(s.sessionSpeakers.sessionId, drop)));
  const add = want.filter((x) => !have.some((h) => h.sessionId === x));
  if (add.length) {
    const types = await db.select({ id: s.sessions.id, type: s.sessions.type }).from(s.sessions).where(inArray(s.sessions.id, add));
    if (types.length) await db.insert(s.sessionSpeakers).values(types.map((t) => ({ sessionId: t.id, speakerId: sid!, role: t.type === "WORKSHOP" ? "Facilitator" : "Speaker" })));
  }
  revalidatePath("/admin/content"); revalidatePath("/", "layout");
  redirect(`/admin/content?saved=speaker#sp-${sid}`);
}
export async function deleteSpeaker(id: string) { await requirePerm("content"); await db.delete(s.speakers).where(eq(s.speakers.id, id)); revalidatePath("/admin/content"); }
export async function saveMember(id: string | null, f: FormData) {
  await requirePerm("content");
  const data = { name: str(f, "name")!, role: str(f, "role")!, designation: str(f, "designation"), department: str(f, "department"), group: str(f, "group") || "Organizing Committee", photoUrl: str(f, "photoUrl"), order: num(f, "order") ?? 0 };
  if (id) await db.update(s.committee).set(data).where(eq(s.committee.id, id)); else await db.insert(s.committee).values(data);
  revalidatePath("/admin/content"); revalidatePath("/committee");
}
export async function deleteMember(id: string) { await requirePerm("content"); await db.delete(s.committee).where(eq(s.committee.id, id)); revalidatePath("/admin/content"); }

// ---------------- settings ----------------
export async function saveSettings(f: FormData): Promise<{ ok?: boolean; error?: string }> {
  const me = await requirePerm("settings");
  // 21 Dec 2026: problems come back to the Save bar instead of an error page; checked before anything is saved
  for (const [k, v] of [...f.entries()])
    if (k.startsWith("tplfile_") && !k.startsWith("tplfile_del_") && typeof v === "object" && v && (v as File).size > 5 * 1024 * 1024) return { error: `${(v as File).name} is larger than 5 MB.` };
  for (const k of ["edition", "name", "theme", "venue", "contactEmail", "contactPhone"]) if (!str(f, k)) return { error: "Fill in the edition, event name, event title, venue, contact email and contact phone." };
  if (!str(f, "startDate") || !str(f, "endDate")) return { error: "Enter the event start and end dates." };
  for (const [k, v] of [...f.entries()]) {
    if (k.startsWith("tplfile_del_") && v === "on") await db.delete(s.agendaTemplateFiles).where(eq(s.agendaTemplateFiles.format, k.slice(12)));
    if (k.startsWith("tplfile_") && !k.startsWith("tplfile_del_") && typeof v === "object" && v && (v as File).size > 0) {
      const file = v as File;
      const row = { format: k.slice(8), fileName: file.name.slice(0, 160), mime: file.type || "application/octet-stream", size: file.size, data: Buffer.from(await file.arrayBuffer()).toString("base64"), uploadedBy: me.name, uploadedAt: new Date() };
      await db.insert(s.agendaTemplateFiles).values(row).onConflictDoUpdate({ target: s.agendaTemplateFiles.format, set: row });
    }
  }
  const d = (k: string) => { const v = str(f, k); return v ? new Date(`${v}:00+05:00`) : null; };
  await db.update(s.event).set({
    edition: str(f, "edition")!, name: str(f, "name")!, theme: str(f, "theme")!, tagline: str(f, "tagline") || "",
    mainTheme: str(f, "mainTheme") || "", eventDays: (str(f, "eventDays") || "").split(/[\s,]+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    regPrefix: (str(f, "regPrefix") || "SYM").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6) || "SYM", processingFeePct: num(f, "processingFeePct") ?? 0,
    startDate: d("startDate")!, endDate: d("endDate")!, venue: str(f, "venue")!, virtualLink: str(f, "virtualLink"), heroVideoUrl: str(f, "heroVideoUrl"),
    registrationOpen: bool(f, "registrationOpen"), earlyBirdUntil: d("earlyBirdUntil"), abstractOpen: d("abstractOpen"), abstractDeadline: d("abstractDeadline"),
    abstractWordLimit: num(f, "abstractWordLimit") ?? 300, contactEmail: str(f, "contactEmail")!, contactPhone: str(f, "contactPhone")!,
    facebook: str(f, "facebook"), instagram: str(f, "instagram"), linkedin: str(f, "linkedin"), youtube: str(f, "youtube"), x: str(f, "x"), whatsapp: str(f, "whatsapp"),
    ...(/^[A-Za-z0-9]{8,40}$/.test(str(f, "guestCode") ?? "") ? { guestCode: str(f, "guestCode") } : {}),
    videos: (str(f, "videos") || "").split(/\s+/).filter(Boolean),
    homeText: Object.fromEntries(Object.keys(HOME_TEXT).map((k) => [k, (str(f, `ht_${k}`) || "").slice(0, LONG_TEXT_KEYS.includes(k) ? 3000 : 300)]).filter(([, v]) => v)),
    tickerItems: (str(f, "tickerItems") || "").split(/\n/).map((l) => l.trim()).filter(Boolean).slice(0, 12),
    galleryUrl: str(f, "galleryUrl"), galleryThumbUrl: str(f, "galleryThumbUrl"),
    agendaLive: bool(f, "agendaLive"), speakersLive: bool(f, "speakersLive"), workshopsLive: bool(f, "workshopsLive"), certificatesLive: bool(f, "certificatesLive"),
    workshopStart: d("workshopStart"), workshopEnd: d("workshopEnd"),
    themeWeeks: (str(f, "themeWeeks") || "").split(/\n/).map((l) => l.match(/^\s*(\d{4}-\d{2}-\d{2})\s*[,|]\s*(.+?)\s*$/)).filter(Boolean).map((m) => ({ from: m![1], label: m![2] })),
    seatTarget: num(f, "seatTarget") ?? 3000, usdRate: num(f, "usdRate") ?? 280, seatHoldHours: Math.max(0, Math.min(720, num(f, "seatHoldHours") ?? 72)),
    sessionSlots: (str(f, "sessionSlots") || "").split(/\n/).map((l) => l.match(/^\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})((?:\s+(?:optional|plenary|debate))*)\s*$/i)).filter(Boolean)
      .map((m) => { const tags = (m![4] || "").toLowerCase(); return { key: `${m![1]}|${m![2]}`, day: m![1], start: m![2], end: m![3], optional: tags.includes("optional"), ...(tags.includes("plenary") ? { special: "PLENARY" as const } : tags.includes("debate") ? { special: "DEBATE" as const } : {}) }; })
      .sort((a, b) => a.key.localeCompare(b.key)),
    abstractP1Open: d("abstractP1Open"), abstractP1Close: d("abstractP1Close"), abstractP2Open: d("abstractP2Open"), abstractP2Close: d("abstractP2Close"),
    sciLockAt: d("sciLockAt"), qcGuidelines: str(f, "qcGuidelines"),
    abstractConfirmBy: d("abstractConfirmBy"), scheduleUpdateBy: d("scheduleUpdateBy"), presenterRegBy: d("presenterRegBy"), scEmail: str(f, "scEmail"),
    banquetFee: Math.max(0, num(f, "banquetFee") ?? 4000), banquetMax: Math.max(0, Math.min(10, num(f, "banquetMax") ?? 2)),
    emailFrom: str(f, "emailFrom"), emailCc: str(f, "emailCc"),
    agendaTemplates: Object.fromEntries([...f.entries()].filter(([k]) => k.startsWith("tpl_")).map(([k, v]) => [k.slice(4), String(v)])),
  }).where(eq(s.event.id, 1));
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function saveFee(id: number | null, f: FormData) {
  await requirePerm("settings");
  const data = { code: str(f, "code")!.toUpperCase(), label: str(f, "label")!, fee: num(f, "fee") ?? 0, earlyFee: num(f, "earlyFee") ?? 0, note: str(f, "note"), order: num(f, "order") ?? 0, active: bool(f, "active"),
    designations: (str(f, "designations") || "").split(",").map((x) => x.trim()).filter(Boolean) };
  if (id) await db.update(s.feeCategory).set(data).where(eq(s.feeCategory.id, id)); else await db.insert(s.feeCategory).values(data);
  revalidatePath("/admin/settings"); revalidatePath("/register");
}

// ---------------- users ----------------
// Users & roles: see users/actions.ts (15 Nov 2026)

// ---------------- messages ----------------
export async function toggleMessage(id: string, handled: boolean) {
  await requirePerm("messages");
  await db.update(s.contactMessages).set({ handled }).where(eq(s.contactMessages.id, id));
  revalidatePath("/admin/messages");
}

// ---------------- communications ----------------
export async function issueCerts(f: FormData) {
  const me = await requirePerm("certificates");
  const { getEvent, beforeEventEnd } = await import("@/lib/event");
  if (beforeEventEnd(await getEvent()) && !bool(f, "early")) redirect("/admin/communications?err=early");
  const n = await issueCertificates({ attendedOnly: bool(f, "attendedOnly"), notify: bool(f, "notify") });
  await staffLog(me, { label: "Symposium certificates" }, "Certificates issued", `${n} certificate(s)${bool(f, "attendedOnly") ? ", checked-in only" : ""}`);
  revalidatePath("/admin/communications");
  redirect(`/admin/communications?issued=${n}`);
}
export async function broadcast(f: FormData) {
  const me = await requirePerm("notifications");
  if (f.get("confirm") !== "on") redirect("/admin/communications?err=confirm");
  const { audienceRecipients } = await import("@/lib/broadcast");
  const list = await audienceRecipients(str(f, "audience") || "PAID", str(f, "sessionId"));
  const subject = str(f, "subject")!, body = str(f, "body")!;
  const channels = ["EMAIL"]; // free-text SMS removed (16 Nov 2026): xNotify sends fixed templates only
  // sender settings of "Messages from staff" (Automated emails), 14 Nov 2026
  const { senderFor } = await import("@/lib/email");
  const snd = await senderFor("BROADCAST");
  // audit 16 Nov 2026: everything is queued under one batch reference and sent in steps (no time-out on Vercel);
  // names typed by participants are escaped before they go into the email
  const batch = `BROADCAST-${Date.now().toString(36).toUpperCase()}`;
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const evB = await (await import("@/lib/event")).getEvent(), { eventDaysLabel } = await import("@/lib/event");
  const brand = { name: evB.name, dates: eventDaysLabel(evB), theme: evB.theme || "Shaping the New Era of Healthcare" }; // 8 Dec 2026: from Event settings
  const html = (r: { title: string | null; firstName: string; lastName: string }) => emailLayout(esc(subject), `<p>Dear ${esc(`${r.title ?? ""} ${r.firstName} ${r.lastName}`.trim())},</p>${body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}`, undefined, brand);
  for (const r of list) {
    if (channels.includes("EMAIL")) await sendEmail(r.email, subject, html(r), [], { from: snd.from, fromName: snd.fromName, accountId: snd.accountId, cc: null, replyTo: snd.replyTo, fallbackReplyTo: snd.fallbackReplyTo, templateKey: "BROADCAST", ref: batch, defer: true });
  }
  await staffLog(me, { label: `Message to ${list.length} registrant(s)` }, "Message sent", `${batch}: “${subject}” by ${channels.join(" + ")}`);
  redirect(`/admin/communications?batch=${batch}&sent=${list.length}`);
}

export async function resetDemoContent() {
  const u = await requirePerm("settings");
  if (u.role !== "SUPER_ADMIN") throw new Error("Only a Super Admin can reset demo content.");
  // audit 16 Nov 2026: it deletes registrations and the programme, so it only exists where the server allows it (test sites)
  if (process.env.ALLOW_DEMO_RESET !== "1") throw new Error("Resetting demo content is switched off on this server.");
  const { seedDemoContent } = await import("@/lib/demo-content");
  await seedDemoContent(db, { reset: true });
  revalidatePath("/", "layout");
  redirect("/admin/settings?reset=1");
}
