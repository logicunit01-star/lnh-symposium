"use server";
import { sendTemplate } from "@/lib/email";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { currentUser, requirePerm } from "@/lib/auth";
import { can, deptsWith, FLYER_LOCK_EDITORS } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { logAbstract } from "@/lib/abstracts";
import { dayNumber, editRule, flyerLocked, revisionOpen, savePeople, sessionPrefillInput, sessionProposalInput, slotOf, slotTimes, snapshotOriginal } from "@/lib/programme";
import { deptPeople, notifyDept } from "@/lib/dept-notify";
import { currentDept } from "@/lib/dept";
import { sendEmail, emailLayout } from "@/lib/notify";
import { appUrl, fmtDateTime } from "@/lib/utils";
import { formatToType, isSpecialFormat, SPECIAL_DEPT, slotLabel } from "@/lib/scientific";

export type ProposalResult = { error?: string; fields?: Record<string, string> } | null;

async function who() {
  const u = await currentUser();
  if (!u) redirect("/admin/login");
  // department staff (Heads, coordinators) work on the department chosen in the department switcher
  const isDept = !can(u, "programme.edit") && can(u, "dept.sessions");
  return { u, dept: isDept ? currentDept(u, "dept.sessions") : null, isDept };
}
async function log(sessionId: string, user: { sub: string; name: string }, from: string | null, to: string, note?: string | null) {
  await db.insert(s.sessionReviews).values({ sessionId, userId: user.sub, userName: user.name, fromStatus: from, toStatus: to, note: note ?? null });
}

/** Department (or committee) saves the Scientific Sessions' Program Details form. */
export async function saveProposal(_: ProposalResult, f: FormData): Promise<ProposalResult> {
  const { u, dept: current, isDept } = await who();
  if (!(can(u, "dept.sessions") || can(u, "programme.edit"))) return { error: "Not allowed." };
  let raw: any; try { raw = JSON.parse(String(f.get("data") || "{}")); } catch { return { error: "Invalid form." }; }
  // department staff: an existing session keeps its own department (one of theirs), a new one takes the department they are working on
  const editId = String(f.get("id") || "") || null;
  const [prev] = editId && isDept ? await db.select({ d: s.sessions.department }).from(s.sessions).where(eq(s.sessions.id, editId)) : [];
  const mine = deptsWith(u.depts, "dept.sessions");
  const dept = isDept ? (prev?.d && mine.includes(prev.d) ? prev.d : prev ? null : current) : null;
  if (isDept && !dept) return { error: "This session belongs to a department you are not part of." };
  if (isDept) raw.department = dept;
  else if (isSpecialFormat(raw?.sessionFormat)) raw.department = SPECIAL_DEPT;
  if (!isDept && raw?.prefill && !isSpecialFormat(raw?.sessionFormat)) return savePrefill(u, raw, String(f.get("id") || "") || null);
  return saveCore(u, isDept, dept, raw, editId, null);
}

/**
 * The save itself. apply = the Scientific Committee approving a department's returned changes (26 Nov 2026): the stored
 * draft is written to the live session with the committee's authority (no lock check) and nothing is redirected.
 * A department save on a session that was sent back is kept as a draft (revision) and does not change the live session.
 */
async function saveCore(u: { sub: string; name: string; role: string }, isDept: boolean, dept: string | null, raw: any, idIn: string | null, apply: { note: string } | null): Promise<ProposalResult> {
  const p = sessionProposalInput.safeParse(raw);
  if (!p.success) { const fields: Record<string, string> = {}; p.error.issues.forEach((i) => { fields[i.path.join(".")] ??= i.message; }); return { error: "Please complete the highlighted fields.", fields }; }
  const d = p.data;
  const ev = await getEvent();
  const special = isSpecialFormat(d.sessionFormat);
  if (special && isDept) return { error: "Plenary and debate sessions are set up by the Scientific Committee." };
  if (special) {
    d.department = SPECIAL_DEPT;
    const fixed = ev.sessionSlots.filter((x) => x.special === d.sessionFormat).map((x) => x.key);
    if (!fixed.length) return { error: `No ${d.sessionFormat.toLowerCase()} slot is defined in Event Settings.` };
    d.preferredSlots = fixed;
  } else if (!isDept && !d.preferredSlots.length && !idIn) {
    return { error: "Please complete the highlighted fields.", fields: { preferredSlots: "Choose at least one day and time slot" } };
  } else if (d.preferredSlots.some((k) => ev.sessionSlots.find((x) => x.key === k)?.special)) {
    return { error: "The plenary and debate slots are reserved for the committee's sessions.", fields: { preferredSlots: "Choose one of the speciality session slots" } };
  }
  // Session title is optional (Dashboard Instructions, revised 06-11-2026)
  if (!d.title) d.title = special ? (d.sessionFormat === "DEBATE" ? "Debate session" : "Plenary session") : `${d.department} session`;
  const id = idIn;
  let existing: typeof s.sessions.$inferSelect | undefined;
  let reopened = false;
  if (id) {
    [existing] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
    if (!existing?.proposal) return { error: "Session not found." };
    // sent back to the HOD for changes: the department may edit (as a draft) until the deadline
    reopened = isDept && existing.department === dept && revisionOpen(existing);
    const block = apply || reopened ? null : editRule({ role: u.role, isDept, ownDept: existing.department === dept, lockAt: ev.sciLockAt, locked: existing.locked, flyerLocked: flyerLocked(existing) });
    if (block) return { error: isDept && existing.revisionStatus && !revisionOpen(existing) ? "The time to make changes has ended. Please ask the Scientific Committee to send the session back again." : block };
  } else if (ev.sciLockAt && new Date() > ev.sciLockAt && !["SC_CHAIR", "SCIENTIFIC_COMMITTEE", "SUPER_ADMIN"].includes(u.role)) return { error: "The agenda deadline has passed. Only the Scientific Committee can add sessions now." };

  // Presenters may reference accepted oral abstracts by ID
  const presenters = [];
  for (const pr of d.hasPresenters ? d.presenters : []) {
    let abstractId: string | null = null;
    if (pr.abstractRef) {
      const [ab] = await db.select().from(s.abstracts).where(eq(s.abstracts.refNo, pr.abstractRef.toUpperCase()));
      if (!ab) return { error: `Abstract ${pr.abstractRef} not found.`, fields: { presenters: `Abstract ${pr.abstractRef} not found` } };
      if (ab.status !== "ACCEPTED" || ab.acceptedAs !== "ORAL") return { error: `${ab.refNo} is not an accepted oral abstract.`, fields: { presenters: `${ab.refNo} is not an accepted oral abstract` } };
      abstractId = ab.id;
    }
    presenters.push({ ...pr, abstractId });
  }
  // a session sent back to the HOD: keep the changes as a draft; the live session and the website change on SC approval
  if (reopened && existing) {
    await db.update(s.sessions).set({ revisionData: raw, revisionStatus: "SUBMITTED", revisionAt: new Date(), revisionBy: u.name }).where(eq(s.sessions.id, existing.id));
    await log(existing.id, u, existing.status, existing.status, "Changes submitted by the department for Scientific Committee approval");
    const to = ev.scEmail || ev.contactEmail;
    if (to) await sendTemplate("AGENDA_CHANGES_SUBMITTED", to, { name: "Scientific Committee", session_name: existing.title, department: existing.department ?? "", note: existing.revisionNote ?? "", link: `${appUrl()}/admin/programme/${existing.id}` }, { ref: existing.title }).catch(() => {});
    revalidatePath("/admin/programme", "layout"); revalidatePath("/admin/dept/sessions");
    redirect("/admin/dept/sessions?saved=changes");
  }
  const first = slotOf(ev.sessionSlots, existing?.slotKey ?? d.preferredSlots[0]);
  const times = first ? slotTimes(first) : { startsAt: new Date(`${ev.eventDays[0] ?? "2027-01-29"}T08:30:00+05:00`), endsAt: new Date(`${ev.eventDays[0] ?? "2027-01-29"}T10:30:00+05:00`) };
  const data = {
    title: d.title, department: d.department, type: formatToType(d.sessionFormat) as any, sessionFormat: d.sessionFormat, formatOther: d.formatOther || null,
    preferredSlots: d.preferredSlots, expectedAudience: d.expectedAudience, track: d.department,
    ...(existing?.slotKey ? {} : { ...times, day: first ? dayNumber(ev.eventDays, first.day) : 1 }),
  };
  let sid = id;
  let firstSubmit = false;
  if (existing) {
    const completing = existing.status === "DRAFT";
    firstSubmit = completing;
    const afterDeadline = !!ev.sciLockAt && new Date() > ev.sciLockAt;
    await db.update(s.sessions).set({ ...data, ...(completing ? { status: "SUBMITTED", submittedAt: new Date() } : {}) }).where(eq(s.sessions.id, existing.id));
    await log(existing.id, u, existing.status, completing ? "SUBMITTED" : existing.status,
      apply ? `Department's changes approved by the Scientific Committee${apply.note ? `: ${apply.note}` : ""}` : completing ? "Programme details completed" : flyerLocked(existing) ? "Changed by the Scientific Sessions Chairperson after flyer approval" : afterDeadline && !isDept ? "Edited by the Scientific Committee after the deadline" : "Agenda edited");
  } else {
    firstSubmit = true;
    const slug = `sci-${d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50)}-${Math.random().toString(36).slice(2, 6)}`;
    const [row] = await db.insert(s.sessions).values({ ...data, ...times, day: first ? dayNumber(ev.eventDays, first.day) : 1, slug, proposal: true, status: "SUBMITTED", registrable: false, submittedAt: new Date(), proposedById: u.sub } as any).returning({ id: s.sessions.id });
    sid = row.id;
    await log(sid, u, null, "SUBMITTED", "Programme details submitted");
  }
  const named = (p: { name: string }) => !!p.name;
  await savePeople(sid!, [
    ...[{ role: "CHAIR", ...d.chair }, { role: "CO_CHAIR", ...d.coChair }, { role: "MODERATOR", ...d.moderator }].filter(named).map((p) => ({ ...p, designation: p.designation || null })),
    ...d.panelists.map((x) => ({ role: "PANELIST", ...x })), ...d.speakers.map((x) => ({ role: special ? "KEYNOTE" : "SPEAKER", ...x })),
    ...presenters.map(({ abstractRef, ...x }) => ({ role: "PRESENTER", ...x })),
  ]);
  for (const pr of presenters) if (pr.abstractId) {
    await db.update(s.abstracts).set({ sessionId: sid }).where(eq(s.abstracts.id, pr.abstractId));
    await logAbstract(pr.abstractId, u.name, "Added to session", d.title);
  }
  // Keep the department's original submission and tell the HOD it was received
  if (firstSubmit && !special) {
    if (isDept) await snapshotOriginal(sid!, u.name);
    await notifyDept(d.department, "AGENDA_SUBMITTED", { session_name: d.title, department: d.department, status: "Submitted, awaiting Scientific Committee review", link: `${appUrl()}/admin/dept/sessions` }).catch(() => {});
  }
  revalidatePath("/admin/programme", "layout"); revalidatePath("/admin/dept/sessions");
  if (apply) return null;
  redirect(isDept ? `/admin/dept/sessions?saved=1` : `/admin/programme/${sid}?saved=1`);
}

/**
 * 26 Nov 2026 (LNH): the Scientific Committee sends a session (also an approved one on the website) back to the department
 * HOD for changes, with a note and an edit deadline. The website keeps the approved version meanwhile.
 */
export async function returnToDept(id: string, f: FormData) {
  const u = await requirePerm("programme.edit");
  const note = String(f.get("note") || "").trim().slice(0, 1000);
  const days = Math.min(30, Math.max(1, Number(f.get("days")) || 3));
  if (!note) redirect(`/admin/programme/${id}?err=note`);
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!ses?.proposal || !ses.department || isSpecialFormat(ses.sessionFormat)) redirect(`/admin/programme/${id}?err=return`);
  if (flyerLocked(ses) && !FLYER_LOCK_EDITORS.includes(u.role)) redirect(`/admin/programme/${id}?err=locked`);
  const until = new Date(Date.now() + days * 864e5);
  await db.update(s.sessions).set({ revisionStatus: "RETURNED", revisionNote: note, editGrantUntil: until, revisionAt: new Date(), revisionBy: u.name }).where(eq(s.sessions.id, id));
  await log(id, u, ses.status, ses.status, `Sent back to the department for changes until ${fmtDateTime(until)}: ${note}`);
  await notifyDept(ses.department, "AGENDA_RETURNED", { session_name: ses.title, department: ses.department, note, status: `Please make the changes and submit them by ${fmtDateTime(until)} (Pakistan time).`, link: `${appUrl()}/admin/dept/sessions?edit=${id}` }).catch(() => {});
  revalidatePath("/admin/programme", "layout"); revalidatePath("/admin/dept/sessions");
  redirect(`/admin/programme/${id}?saved=returned`);
}

/** Approve the department's changes: they go live, and the regenerated flyer goes to the HOD for final approval again. */
export async function acceptRevision(id: string, f: FormData) {
  const u = await requirePerm("programme.approve");
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!ses?.revisionData || ses.revisionStatus !== "SUBMITTED" || !ses.department) redirect(`/admin/programme/${id}?err=norevision`);
  const note = String(f.get("note") || "").trim().slice(0, 1000);
  const r = await saveCore(u, false, null, { ...ses.revisionData, department: ses.department }, id, { note });
  if (r?.error) redirect(`/admin/programme/${id}?err=revision&msg=${encodeURIComponent(r.error)}`);
  const special = isSpecialFormat(ses.sessionFormat);
  const [now] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  await db.update(s.sessions).set({ revisionStatus: null, revisionData: null, revisionNote: null, editGrantUntil: null, reviewedAt: new Date(), reviewedById: u.sub,
    ...(!special && now.status === "APPROVED" ? { flyerStatus: "PENDING", flyerNote: null } : {}) }).where(eq(s.sessions.id, id));
  if (!special && now.status === "APPROVED") {
    const ev = await getEvent();
    const sl = slotOf(ev.sessionSlots, now.slotKey);
    const vars = { session_name: now.title, department: ses.department, session_date: sl ? slotLabel(sl).split(" · ")[0] : "", session_time: sl ? `${sl.start}–${sl.end}` : "", venue: now.hall, status: "Your changes were approved by the Scientific Committee" };
    await notifyDept(ses.department, "AGENDA_APPROVED", { ...vars, link: `${appUrl()}/admin/dept/sessions` }).catch(() => {});
    await log(id, u, null, "FLYER_PENDING", "Updated session flyer sent to the HOD for final approval");
    await notifyDept(ses.department, "SESSION_FLYER_READY", { ...vars, link: `${appUrl()}/admin/dept/flyers?s=${id}` }).catch(() => {});
  }
  revalidatePath("/", "layout");
  redirect(`/admin/programme/${id}?saved=accepted`);
}

/** Withdraw the request (nothing changes on the website); any draft the department made is dropped. */
export async function discardRevision(id: string, f: FormData) {
  const u = await requirePerm("programme.edit");
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!ses?.revisionStatus) redirect(`/admin/programme/${id}`);
  const note = String(f.get("note") || "").trim().slice(0, 1000);
  await db.update(s.sessions).set({ revisionStatus: null, revisionData: null, revisionNote: null, editGrantUntil: null }).where(eq(s.sessions.id, id));
  await log(id, u, ses.status, ses.status, `${ses.revisionStatus === "SUBMITTED" ? "Department's changes not accepted" : "Request for changes withdrawn"}; the approved version stays${note ? `: ${note}` : ""}`);
  revalidatePath("/admin/programme", "layout"); revalidatePath("/admin/dept/sessions");
  redirect(`/admin/programme/${id}?saved=discarded`);
}

/** Scientific Committee allots a slot and a room. */
export async function allotSession(id: string, f: FormData) {
  const u = await requirePerm("programme.edit");
  const ev = await getEvent();
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  const block = editRule({ role: u.role, isDept: false, ownDept: true, lockAt: ev.sciLockAt, locked: ses.locked, flyerLocked: flyerLocked(ses) });
  if (block) redirect(`/admin/programme/${id}?err=locked`);
  const slotKey = String(f.get("slotKey") || ""), venueId = String(f.get("venueId") || "");
  const sl = slotOf(ev.sessionSlots, slotKey);
  const [v] = venueId ? await db.select().from(s.venues).where(eq(s.venues.id, venueId)) : [];
  if (!sl || !v) redirect(`/admin/programme/${id}?err=allot`);
  if ((sl!.special ?? null) !== (ses.sessionFormat === "PLENARY" || ses.sessionFormat === "DEBATE" ? ses.sessionFormat : null)) redirect(`/admin/programme/${id}?err=special`);
  const [clash] = await db.select({ title: s.sessions.title }).from(s.sessions).where(and(eq(s.sessions.slotKey, slotKey), eq(s.sessions.venueId, venueId), ne(s.sessions.id, id), ne(s.sessions.status, "REJECTED")));
  if (clash) redirect(`/admin/programme/${id}?err=room&with=${encodeURIComponent(clash.title)}`);
  await db.update(s.sessions).set({ slotKey, venueId, hall: v.name, capacity: v.capacity, ...slotTimes(sl), day: dayNumber(ev.eventDays, sl.day) }).where(eq(s.sessions.id, id));
  await log(id, u, ses.status, ses.status, `Allotted ${sl.day} ${sl.start}–${sl.end}, ${v.name}`);
  revalidatePath("/admin/programme", "layout");
  redirect(`/admin/programme/${id}?saved=1`);
}

export async function decideSession(id: string, f: FormData) {
  const u = await requirePerm("programme.approve");
  const to = String(f.get("status") || "");
  if (!["UNDER_REVIEW", "APPROVED", "REJECTED"].includes(to)) throw new Error("Invalid");
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (ses.status === "DRAFT" && to === "APPROVED") redirect(`/admin/programme/${id}?err=draft`);
  if (to === "APPROVED" && (!ses.slotKey || !ses.venueId)) redirect(`/admin/programme/${id}?err=unallotted`);
  const special = isSpecialFormat(ses.sessionFormat);
  // Content approval (SC) is separate from the final flyer approval (HOD): approving generates the flyer for the HOD
  const flyer = to === "APPROVED" && !special && ses.flyerStatus !== "APPROVED" ? { flyerStatus: "PENDING", flyerNote: null } : {};
  await db.update(s.sessions).set({ status: to, reviewedAt: new Date(), reviewedById: u.sub, reviewNote: String(f.get("note") || "") || ses.reviewNote, ...flyer }).where(eq(s.sessions.id, id));
  await log(id, u, ses.status, to, String(f.get("note") || "") || null);
  if (to === "APPROVED" && ses.status !== "APPROVED" && !special && ses.department) {
    const ev = await getEvent();
    const sl = slotOf(ev.sessionSlots, ses.slotKey);
    const vars = { session_name: ses.title, department: ses.department, session_date: sl ? slotLabel(sl).split(" · ")[0] : "", session_time: sl ? `${sl.start}–${sl.end}` : "", venue: ses.hall, status: "Approved by the Scientific Committee" };
    await notifyDept(ses.department, "AGENDA_APPROVED", { ...vars, link: `${appUrl()}/admin/dept/sessions` }).catch(() => {});
    if ("flyerStatus" in flyer) {
      await log(id, u, null, "FLYER_PENDING", "Session flyer generated and sent to the HOD for final approval");
      await notifyDept(ses.department, "SESSION_FLYER_READY", { ...vars, link: `${appUrl()}/admin/dept/flyers?s=${id}` }).catch(() => {});
    }
  }
  revalidatePath("/admin/programme", "layout"); revalidatePath("/", "layout");
  redirect(`/admin/programme/${id}?saved=1`);
}

/** After the HOD asked for flyer changes and the committee updated the content: send the regenerated flyer back to the HOD. */
export async function resendFlyer(id: string) {
  const u = await requirePerm("programme.edit");
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
  if (!ses || ses.status !== "APPROVED" || ses.flyerStatus === "APPROVED") redirect(`/admin/programme/${id}`);
  await db.update(s.sessions).set({ flyerStatus: "PENDING" }).where(eq(s.sessions.id, id));
  await log(id, u, null, "FLYER_PENDING", "Updated flyer sent to the HOD for approval");
  if (ses.department) await notifyDept(ses.department, "SESSION_FLYER_READY", { session_name: ses.title, department: ses.department, link: `${appUrl()}/admin/dept/flyers?s=${id}` }).catch(() => {});
  revalidatePath(`/admin/programme/${id}`);
  redirect(`/admin/programme/${id}?saved=1`);
}

async function guardEdit(u: { role: string }, sessionId: string) {
  const ev = await getEvent();
  const [ses] = await db.select().from(s.sessions).where(eq(s.sessions.id, sessionId));
  if (!ses) throw new Error("Session not found");
  const block = editRule({ role: u.role, isDept: false, ownDept: true, lockAt: ev.sciLockAt, locked: ses.locked, flyerLocked: flyerLocked(ses) });
  if (block) redirect(`/admin/programme/${sessionId}?err=locked`);
  return ses;
}

export async function detachAbstract(abstractId: string, sessionId: string) {
  const u = await requirePerm("programme.edit");
  await guardEdit(u, sessionId);
  await db.update(s.abstracts).set({ sessionId: null, sessionOrder: null }).where(eq(s.abstracts.id, abstractId));
  await db.delete(s.sessionPeople).where(and(eq(s.sessionPeople.abstractId, abstractId), eq(s.sessionPeople.sessionId, sessionId), eq(s.sessionPeople.inviteStatus, "NOT_SENT")));
  await logAbstract(abstractId, u.name, "Removed from session");
  revalidatePath(`/admin/programme/${sessionId}`);
}

/** Add accepted oral abstracts by ID (comma or space separated). */
export async function attachAbstracts(sessionId: string, f: FormData) {
  const u = await requirePerm("programme.edit");
  const refs = String(f.get("refs") || "").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const ses = await guardEdit(u, sessionId);
  const bad: string[] = [];
  for (const ref of refs) {
    const [a] = await db.select().from(s.abstracts).where(eq(s.abstracts.refNo, ref));
    if (!a || a.status !== "ACCEPTED" || a.acceptedAs !== "ORAL") { bad.push(ref); continue; }
    await db.update(s.abstracts).set({ sessionId }).where(eq(s.abstracts.id, a.id));
    const [has] = await db.select().from(s.sessionPeople).where(and(eq(s.sessionPeople.sessionId, sessionId), eq(s.sessionPeople.abstractId, a.id)));
    if (!has) await db.insert(s.sessionPeople).values({ sessionId, role: "PRESENTER", name: a.presentingAuthor, email: a.email, phone: a.mobile, affiliation: a.organization, topic: a.abstractTitle, abstractId: a.id, order: 100 });
    await logAbstract(a.id, u.name, "Added to session", ses.title);
  }
  revalidatePath(`/admin/programme/${sessionId}`);
  redirect(`/admin/programme/${sessionId}${bad.length ? `?bad=${encodeURIComponent(bad.join(", "))}` : "?saved=1"}#abstracts`);
}

/** 4 Dec 2026 (LNH): e-abstract book launch date (shown on the book page until it is published) */
export async function saveAbstractBookLaunch(f: FormData) {
  await requirePerm("programme.approve");
  const v = String(f.get("launch") ?? "").trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T09:00:00+05:00`) : null;
  await db.update(s.event).set({ abstractBookLaunchAt: d }).where(eq(s.event.id, 1));
  revalidatePath("/", "layout");
  redirect("/admin/programme?book=date#ebook");
}
/** 4 Dec 2026 (LNH): publish or withdraw the e-abstract book, independently of the programme release */
export async function releaseAbstractBook(on: boolean) {
  await requirePerm("programme.approve");
  await db.update(s.event).set({ abstractBookReleasedAt: on ? new Date() : null }).where(eq(s.event.id, 1));
  revalidatePath("/", "layout");
  redirect(`/admin/programme?book=${on ? 1 : 0}#ebook`);
}

/** Release the approved programme to departments and the public agenda. */
export async function releaseProgramme(on: boolean) {
  const u = await requirePerm("programme.approve");
  await db.update(s.event).set({ programmeReleasedAt: on ? new Date() : null }).where(eq(s.event.id, 1));
  revalidatePath("/", "layout");
  redirect(`/admin/programme?released=${on ? 1 : 0}&by=${encodeURIComponent(u.name)}`);
}


/** Secretariat enters the agreed day/time, expected participants (and later the venue); the department completes the form. */
async function savePrefill(u: { sub: string; name: string; role: string }, raw: any, id: string | null): Promise<ProposalResult> {
  const p = sessionPrefillInput.safeParse(raw);
  if (!p.success) { const fields: Record<string, string> = {}; p.error.issues.forEach((i) => { fields[i.path.join(".")] ??= i.message; }); return { error: "Please complete the highlighted fields.", fields }; }
  const d = p.data;
  const ev = await getEvent();
  if (d.preferredSlots.some((k) => ev.sessionSlots.find((x) => x.key === k)?.special)) return { error: "The plenary and debate slots are reserved.", fields: { preferredSlots: "Choose one of the speciality session slots" } };
  const first = slotOf(ev.sessionSlots, d.preferredSlots[0])!;
  const title = d.title || `${d.department} session (details to be completed)`;
  const base = { title, department: d.department, track: d.department, sessionFormat: d.sessionFormat ?? null, type: formatToType(d.sessionFormat ?? "") as any, preferredSlots: d.preferredSlots, expectedAudience: d.expectedAudience };
  let sid = id;
  if (id) {
    const [ex] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
    if (!ex?.proposal) return { error: "Session not found." };
    await db.update(s.sessions).set(base).where(eq(s.sessions.id, id));
    await log(id, u, ex.status, ex.status, "Pre-fill updated by secretariat");
  } else {
    const slug = `sci-${d.department.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
    const [row] = await db.insert(s.sessions).values({ ...base, ...slotTimes(first), day: dayNumber(ev.eventDays, first.day), slug, proposal: true, status: "DRAFT", registrable: false, proposedById: u.sub } as any).returning({ id: s.sessions.id });
    sid = row.id;
    await log(sid, u, null, "DRAFT", "Pre-filled by secretariat: day/time and expected participants; department to complete");
    const logins = await deptPeople(d.department, "dept.sessions");
    for (const l of logins) await sendTemplate("SESSION_DETAILS_REQUEST", l.email, {
      name: l.name, department: d.department, session_time: slotOf(ev.sessionSlots, first.key) ? `${first.day} ${first.start}–${first.end}` : null,
      participants: String(d.expectedAudience ?? ""), link: `${appUrl()}/admin/dept/sessions?edit=${sid}`,
    }, { ref: d.department });
  }
  revalidatePath("/admin/programme", "layout"); revalidatePath("/admin/dept/sessions");
  redirect(`/admin/programme/${sid}?saved=1`);
}
