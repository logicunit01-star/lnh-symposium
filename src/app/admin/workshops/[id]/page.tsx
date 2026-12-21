import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { AlertTriangle, Ban, Download, ExternalLink, FileSpreadsheet, Image as ImageIcon, Lock, Pencil, Users } from "lucide-react";
import { db, schema as s } from "@/lib/db";
import { requirePerm, staffScope } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { flyerInput, workshopFlyerCheck } from "@/lib/flyer-workshop";
import { CATEGORY_LABEL, DECISION_LABEL, LOW_FILL, wpWorkshops } from "@/lib/wp";
import { PageTitle } from "@/components/admin/ui";
import { Bar, WpStatus, pct } from "@/components/admin/wp";
import { CampusMap } from "@/components/CampusMap";
import { cn, fmtDate, fmtDateTime, pkr } from "@/lib/utils";
import { decideLowFill, deleteWorkshop, inviteFacilitators, messageWorkshopParticipants, notifyWaitlist, resubmitFlyer, reviewWorkshop, saveOrganizerFeedback, unlockWorkshop } from "../actions";
import { OrganizerFeedback } from "@/components/admin/OrganizerFeedback";
import { ParticipantFeedback } from "@/components/admin/ParticipantFeedback";
import { workshopFeedbackFor } from "@/lib/workshop-feedback-view";
import { BatchProgress } from "@/components/admin/BatchProgress";
import { FacilitatorInvite } from "@/components/admin/FacilitatorInvite";
import { getTemplate, renderTemplate } from "@/lib/email";
import { facilitatorInviteVars } from "@/lib/facilitator-invite";

const FA_ERR: Record<string, string> = { confirm: "Tick the confirmation to send the invitations.", none: "Enter at least one facilitator with an email address.", row: "Check row", off: "The facilitator invitation is switched off in Automated emails.", scope: "Only a workshop of your department (not rejected) can send invitations." };

const MSG_ERR: Record<string, string> = { confirm: "Tick the confirmation to send the email.", text: "Enter a subject and a message.", none: "Nobody matches: no registered participants for this choice.", scope: "Only an approved workshop of your department can be emailed from here." };

export default async function WorkshopDetail({ params, searchParams }: { params: { id: string }; searchParams: { saved?: string; err?: string; locked?: string; msg?: string; sent?: string; msgerr?: string; fasent?: string; fafail?: string; faerr?: string; n?: string; ofb?: string; ofberr?: string } }) {
  const u = await requirePerm("workshops");
  const sc = await staffScope(u);
  const ev = await getEvent();
  const row = (await wpWorkshops(sc)).find((r) => r.w.id === params.id);
  if (!row) notFound();
  const { w, venue } = row;
  const [history, waiting, venues] = await Promise.all([
    db.select().from(s.sessionReviews).where(eq(s.sessionReviews.sessionId, w.id)).orderBy(desc(s.sessionReviews.createdAt)),
    db.select().from(s.waitlist).where(eq(s.waitlist.sessionId, w.id)).orderBy(asc(s.waitlist.createdAt)),
    db.select().from(s.venues),
  ]);
  // 6 Dec 2026 (LNH): once approved, the department (HOD) sees who registered for the workshop
  const applicants = w.status === "APPROVED" ? await db.select({ r: s.registrations, i: s.registrationItems }).from(s.registrationItems)
    .innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
    .where(and(eq(s.registrationItems.sessionId, w.id), inArray(s.registrations.paymentStatus, ["PENDING", "PAID", "WAIVED"])))
    .orderBy(asc(s.registrations.createdAt)) : [];
  const own = !sc.all && sc.departments.includes(w.department ?? "");
  const canEdit = (!w.locked || can(u, "workshops.review")) && (can(u, "workshops.edit") || (own && can(u, "workshops.submit")));
  const canReview = can(u, "workshops.review");
  const canMark = can(u, "workshops.edit");
  const free = w.capacity ? Math.max(0, w.capacity - row.booked) : 0;
  const daysTo = Math.ceil((w.startsAt.getTime() - Date.now()) / 864e5);
  const weekLabel = w.themeWeek ? ev.themeWeeks[w.themeWeek - 1]?.label : null;
  // 2 Dec 2026: the flyer can be previewed from submission, so the department can check it (and shorten Form A) before the decision
  const flyerFit = w.status !== "REJECTED" ? await workshopFlyerCheck(flyerInput(w, venue), ev) : null;
  // 8 Dec 2026: facilitator invitation (template from Automated emails), for the workshop's own department or the committee
  const canInvite = w.status !== "REJECTED" && (own || can(u, "workshops.edit"));
  const faTpl = await getTemplate("WORKSHOP_FACILITATOR_INVITE");
  const { eventDaysLabel } = await import("@/lib/event");
  const faPreview = renderTemplate(faTpl, { event_name: ev.name, event_dates: eventDaysLabel(ev), event_theme: ev.theme, contact_email: ev.contactEmail, ...facilitatorInviteVars(w, venue ?? null), name: "Prof. Dr. [facilitator's name]" });
  const faReply = faTpl.replyTo || null;

  // 18 Dec 2026 (LNH): organizer feedback (Departmental Workshop Feedback Form) once the workshop has ended
  const [ofb] = w.status === "APPROVED" ? await db.select().from(s.organizerFeedback).where(eq(s.organizerFeedback.sessionId, w.id)) : [];
  const ended = w.endsAt <= new Date();
  // 21 Dec 2026 (LNH): participants' feedback (with names) for the workshop's own department and the committee
  const pfb = w.status === "APPROVED" ? await workshopFeedbackFor(w.id) : null;
  const attendedN = applicants.filter((x) => x.i.verifiedAt || x.i.attendedAt).length;

  const F = ({ l, v }: { l: string; v: React.ReactNode }) => <div><dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{l}</dt><dd className="mt-0.5 text-sm text-slate-800">{v || <span className="text-slate-400">—</span>}</dd></div>;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/workshops" className="text-lnh-blue hover:underline">← Workshop Programme</Link></p>
      <PageTitle title={w.title} sub={`${w.workshopNo ? `${w.workshopNo} · ` : ""}${w.department ?? ""}${w.category ? ` · ${CATEGORY_LABEL[w.category]}` : ""}${w.themeWeek ? ` · Week ${w.themeWeek}${weekLabel ? ` (${weekLabel})` : ""}` : ""}`}
        actions={<>
          {canEdit && <Link href={`/admin/workshops/${w.id}/edit`} className="a-btn-ghost"><Pencil className="h-4 w-4" />Edit</Link>}
          {/* 23 Nov 2026 (LNH): workshop details as PDF for the Chair */}
          <a href={`/api/admin/workshops/pdf?id=${w.id}`} className="a-btn-ghost"><Download className="h-4 w-4" />Details PDF</a>
          <a href={`/api/admin/workshops/pdf?id=${w.id}&format=xlsx`} className="a-btn-ghost"><FileSpreadsheet className="h-4 w-4" />Details Excel</a>
          {w.status === "APPROVED" ? <><a href={`/workshops/${w.slug}/flyer`} className="a-btn-ghost"><Download className="h-4 w-4" />{w.flyerStatus === "APPROVED" ? "Flyer PDF" : "Flyer preview"}</a><a href={`/workshops/${w.slug}/flyer?format=jpg`} className="a-btn-ghost"><ImageIcon className="h-4 w-4" />Flyer JPG</a></>
            : w.status !== "REJECTED" && <a href={`/workshops/${w.slug}/flyer`} target="_blank" className="a-btn-ghost" title="How the flyer will look, from the details saved on Form A"><ImageIcon className="h-4 w-4" />Preview flyer</a>}
          {w.status === "APPROVED" && <Link href={`/workshops#${w.slug}`} target="_blank" className="a-btn-ghost"><ExternalLink className="h-4 w-4" />Catalogue</Link>}
          {w.status === "APPROVED" && <a href="#participants" className="a-btn-ghost"><Users className="h-4 w-4" />Participants ({row.booked})</a>}
          {can(u, "sessions") && <Link href={`/admin/sessions/${w.id}`} className="a-btn-primary"><Users className="h-4 w-4" />Participants</Link>}
        </>} />

      {searchParams.saved && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Saved. The committee sees this request in the approvals queue.{w.status !== "APPROVED" && <> You can <a href={`/workshops/${w.slug}/flyer`} target="_blank" className="font-semibold underline">preview the flyer</a> made from these details.</>}</p>}
      {flyerFit && !flyerFit.ok && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>Flyer: </b>{flyerFit.message.replace("Ask the department to shorten it on Form A; t", canEdit ? "Shorten it on Form A (Edit); t" : "T")} Marketing cannot approve the flyer until it fits.</span>
        </p>
      )}
      {searchParams.locked && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">This request is locked after the committee decision, or you cannot edit it.</p>}
      {searchParams.err === "note" && <p className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">Give the reason when rejecting a request.</p>}

      {/* 29 Nov 2026 (LNH): rejection status with the reason, the date and who decided, for the department */}
      {w.status === "REJECTED" && (() => { const d = history.find((h) => h.toStatus === "REJECTED"); return (
        <div role="status" className="mb-4 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">Rejected by the Workshop Committee{d?.userName ? ` (${d.userName})` : ""}{(w.reviewedAt ?? d?.createdAt) ? ` on ${fmtDateTime((w.reviewedAt ?? d!.createdAt)!)}` : ""}</p>
            <p className="mt-1"><span className="font-semibold">Reason: </span>{w.reviewNote || d?.note || "No reason recorded."}</p>
            <p className="mt-1 text-xs text-rose-800/80">This request is closed and will not appear on the website. To revise and resubmit it, ask a Workshop Committee Co-Chair to unlock it for revision.</p>
          </div>
        </div>
      ); })()}
      {w.status === "APPROVED" && w.flyerStatus === "CHANGES" && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <p><b>Marketing asked for flyer changes</b>{w.flyerReviewedBy ? ` (${w.flyerReviewedBy})` : ""}: {w.flyerNote}</p>
          {canReview && <form action={resubmitFlyer.bind(null, w.id)} className="mt-2"><button className="a-btn-ghost py-1.5 text-xs">Changes made, send flyer for review again</button></form>}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div className="a-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <WpStatus s={w.status} locked={w.locked} />
              {w.locked && <span className="flex items-center gap-1 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" />Decided {w.reviewedAt ? fmtDateTime(w.reviewedAt) : ""}; only the committee or Super Admin can edit</span>}
              {w.status === "APPROVED" && <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", w.flyerStatus === "APPROVED" ? "bg-emerald-100 text-emerald-800" : w.flyerStatus === "CHANGES" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800")}>Flyer: {w.flyerStatus === "APPROVED" ? "approved by Marketing" : w.flyerStatus === "CHANGES" ? "changes requested" : "awaiting Marketing review"}</span>}
              {row.clash && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">Venue/time clash</span>}
              {w.coChairDecision && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Co-Chair decision: {DECISION_LABEL[w.coChairDecision]}</span>}
              {w.coChairDecision === "CANCEL" && <span className="block w-full text-xs text-rose-700">Cancelled: hidden from the website; ticket holders were emailed. Refund or move them from <Link href={`/admin/sessions/${w.id}`} className="font-semibold underline">the participant list</Link>.</span>}
            </div>
            <dl className="mt-5 grid gap-4 sm:grid-cols-3">
              <F l={w.days > 1 ? "Dates" : "Date"} v={w.days > 1 ? `${fmtDate(w.startsAt, { weekday: "short", day: "numeric", month: "short" })} to ${fmtDate(w.endsAt, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} (${w.days} full days)` : fmtDate(w.startsAt, { weekday: "short", day: "numeric", month: "long", year: "numeric" })} />
              <F l="Time (24h)" v={<span className="font-mono">{row.time}</span>} />
              <F l="Venue" v={w.mode === "ONLINE" ? "Online" : venue ? `${venue.name}, ${venue.building}` : w.hall} />
              <F l="Seat cap" v={w.capacity} /><F l="Fee" v={pkr(w.fee)} />
              <F l="Format" v={w.format} /><F l="Contributing departments" v={(await db.select({ d: s.sessionDepartments.department }).from(s.sessionDepartments).where(eq(s.sessionDepartments.sessionId, w.id))).map((x) => x.d).join(", ") || null} /><F l="Submitted" v={w.submittedAt ? fmtDateTime(w.submittedAt) : null} />
              <F l="Mode" v={{ ONSITE: "Onsite", ONLINE: "Online", HYBRID: "Hybrid" }[w.mode] ?? w.mode} /><F l="Organizing person" v={w.organiser} /><F l="Target audience" v={w.targetAudience} /><F l="Flyer summary" v={w.flyerSummary} />
              {w.onlineLink && <F l="Online link" v={<a href={w.onlineLink} className="break-all text-lnh-blue hover:underline" target="_blank" rel="noreferrer">{w.onlineLink}</a>} />}
              {w.proposedTitle && w.proposedTitle !== w.title && <F l="Proposed title" v={w.proposedTitle} />}
            </dl>
            {w.description && <p className="mt-5 border-t border-slate-100 pt-4 text-sm text-slate-600">{w.description}</p>}
            {w.objectives && <div className="mt-4 border-t border-slate-100 pt-4"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Educational objectives</p><p className="mt-1 whitespace-pre-line text-sm text-slate-600">{w.objectives}</p></div>}
            {w.prelimProgramme && <div className="mt-4 border-t border-slate-100 pt-4"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preliminary programme</p><p className="mt-1 whitespace-pre-line font-mono text-xs text-slate-600">{w.prelimProgramme}</p></div>}
          </div>

          <div className="a-card p-5">
            <h2 className="font-display text-base font-bold">Workshop Director</h2>
            <dl className="mt-3 grid gap-4 sm:grid-cols-3">
              <F l="Name" v={w.leadFaculty} /><F l="Degrees" v={w.facultyDegrees} /><F l="Contact" v={w.facultyContact} />
            </dl>
            {w.facultyProfile && <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{w.facultyProfile}</p>}
            {w.facilitatorNames.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Facilitators</p><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{w.facilitatorNames.map((n, i) => <li key={i}>{n}{w.facilitatorAffiliations?.[i] && <span className="block text-xs text-slate-500">{w.facilitatorAffiliations[i]}</span>}</li>)}</ul></div>}
          </div>

          {/* 8 Dec 2026 (LNH): the HOD invites the facilitators by email with the committee's template */}
          {canInvite && (
            <div id="facilitator-invite" className="a-card scroll-mt-6 p-5">
              <h2 className="font-display text-base font-bold">Invite facilitators by email</h2>
              <p className="mt-1 text-sm text-slate-600">Sends the Workshop Committee&apos;s invitation (Admin → Automated emails → Invitation to workshop facilitators) with this workshop&apos;s title, department, date, time and venue.{faReply ? ` Replies go to ${faReply}.` : ""}</p>
              {searchParams.fasent && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{searchParams.fasent} invitation(s) sent{Number(searchParams.fafail) ? `, ${searchParams.fafail} not delivered yet (retried automatically; see Automated emails → Sent emails)` : ""}. Recorded in this workshop&apos;s history.</p>}
              {searchParams.faerr && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{searchParams.faerr === "row" ? `${FA_ERR.row} ${searchParams.n ?? ""}: enter the name and a valid email address.` : FA_ERR[searchParams.faerr] ?? "Not sent."}</p>}
              {faTpl.enabled ? <>
                <div className="mt-4"><FacilitatorInvite key={searchParams.fasent ?? "new"} action={inviteFacilitators.bind(null, w.id)} names={w.facilitatorNames} canCc={!!u.email && !/\.local$/i.test(u.email)} /></div>
                <details className="mt-4 rounded-xl border border-slate-200"><summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-lnh-blue">Preview the invitation · {faPreview.subject}</summary><div className="overflow-x-auto"><iframe title="Facilitator invitation preview" srcDoc={faPreview.html} className="h-[600px] w-full min-w-[640px] bg-slate-100" /></div></details>
              </> : <p className="mt-3 text-sm text-amber-700">The facilitator invitation is switched off in Automated emails.</p>}
            </div>
          )}

          <div className="a-card p-5">
            <h2 className="font-display text-base font-bold">People and equipment</h2>
            <p className="mt-2 text-sm text-slate-600"><b>{w.facilitators}</b> facilitators · <b>{w.volunteers}</b> volunteers · <b>{w.technicians}</b> technicians</p>
            {w.equipment.length > 0 ? (
              <table className="a-table mt-3"><thead><tr><th>Item</th><th>Qty</th><th>Source</th></tr></thead>
                <tbody>{w.equipment.map((e, i) => <tr key={i}><td>{e.item}</td><td>{e.qty}</td><td className="text-slate-500">{e.source}</td></tr>)}</tbody></table>
            ) : <p className="mt-2 text-sm text-slate-400">No equipment listed.</p>}
          </div>

          {w.status === "APPROVED" && (
            <div id="participants" className="a-card scroll-mt-6 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-base font-bold">Registered participants ({applicants.length})</h2>
                {applicants.length > 0 && <a href={`/api/admin/export/registrations?session=${w.id}&format=xlsx`} className="a-btn-ghost py-1.5 text-xs"><FileSpreadsheet className="h-4 w-4" />Excel</a>}</div>
              {searchParams.msg && <div className="mt-3"><BatchProgress batch={searchParams.msg} /></div>}
              {searchParams.msgerr && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{MSG_ERR[searchParams.msgerr] ?? "Not sent."}</p>}
              {/* 8 Dec 2026: the department (HOD) emails its own workshop participants */}
              {applicants.length > 0 && (own || can(u, "workshops.edit")) && (
                <details key={searchParams.msg ?? "new"} className="mt-3 rounded-xl border border-slate-200 p-3" open={!!searchParams.msgerr}>
                  <summary className="cursor-pointer text-sm font-semibold text-lnh-blue">Email these participants</summary>
                  <form action={messageWorkshopParticipants.bind(null, w.id)} className="mt-3 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div><label className="a-label" htmlFor="m-aud">Send to</label><select id="m-aud" name="audience" className="a-input"><option value="PAID">Confirmed participants (paid or waived)</option><option value="ALL">Everyone registered (including payment pending)</option></select></div>
                      <div><label className="a-label" htmlFor="m-subj">Subject</label><input id="m-subj" name="subject" required minLength={3} maxLength={150} className="a-input" placeholder={`About ${w.title.slice(0, 60)}`} /></div>
                    </div>
                    <div><label className="a-label" htmlFor="m-body">Message</label><textarea id="m-body" name="body" required minLength={5} maxLength={5000} rows={6} className="a-input" placeholder={"e.g. Please bring your laptop and arrive 15 minutes early for registration.\n\nA blank line starts a new paragraph."} />
                      <p className="mt-1 text-xs text-slate-500">Each participant gets a personal email (Dear Dr. …) from the symposium mailbox, with this workshop's name and your name at the top. Replies come to your email. Every email is recorded in the sent log and this workshop's history.</p></div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" required />I have checked the text; send it now</label>
                    <button className="a-btn-red">Send email</button>
                  </form>
                </details>
              )}
              {applicants.length ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="a-table"><thead><tr><th>#</th><th>Participant</th><th>Designation / institution</th><th>Contact</th><th>Payment</th><th>Registered</th><th>Checked in</th></tr></thead>
                    <tbody>{applicants.map(({ r, i }, n) => (
                      <tr key={i.id}>
                        <td className="text-slate-400">{n + 1}</td>
                        <td><span className="font-medium text-slate-800">{[r.title, r.firstName, r.lastName].filter(Boolean).join(" ")}</span><span className="block font-mono text-[11px] text-slate-400">{i.ticketNo ?? r.regNo}</span></td>
                        <td className="text-xs text-slate-600">{[r.designation, r.institution].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="text-xs text-slate-600"><span className="font-mono">{r.phone}</span><span className="block">{r.email}</span></td>
                        <td><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", r.paymentStatus === "PAID" ? "bg-emerald-100 text-emerald-800" : r.paymentStatus === "WAIVED" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800")}>{r.paymentStatus === "PAID" ? "Paid" : r.paymentStatus === "WAIVED" ? "Waived" : "Pending"}</span></td>
                        <td className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(r.createdAt)}</td>
                        <td className="text-xs">{i.attendedAt ? fmtDateTime(i.attendedAt) : <span className="text-slate-400">—</span>}</td>
                      </tr>
                    ))}</tbody></table>
                </div>
              ) : <p className="mt-2 text-sm text-slate-400">Nobody has registered yet.</p>}
            </div>
          )}

          {pfb && <ParticipantFeedback d={pfb} workshopId={w.id} attended={attendedN} />}

          {w.status === "APPROVED" && w.coChairDecision !== "CANCEL" && (
            <OrganizerFeedback action={saveOrganizerFeedback.bind(null, w.id)} fb={ofb ?? null} canSubmit={own && can(u, "workshops.submit")} ended={ended}
              endsLabel={fmtDateTime(w.endsAt)} mode={w.mode} userName={u.name} err={searchParams.ofberr} n={searchParams.n} saved={searchParams.ofb} />
          )}

          <div className="a-card p-5">
            <div className="flex items-center justify-between"><h2 className="font-display text-base font-bold">Waitlist ({waiting.length})</h2>
              {canMark && waiting.some((x) => !x.notifiedAt) && free > 0 && <form action={notifyWaitlist.bind(null, w.id)}><button className="a-btn-primary py-1.5 text-xs">Email next {Math.min(free, waiting.filter((x) => !x.notifiedAt).length)}</button></form>}</div>
            {waiting.length ? (
              <ol className="mt-3 divide-y divide-slate-100 text-sm">{waiting.map((x, i) => (
                <li key={x.id} className="flex justify-between py-2"><span>{i + 1}. {x.name} <span className="text-xs text-slate-400">{x.email}</span></span><span className="text-xs text-slate-500">{x.notifiedAt ? `notified ${fmtDateTime(x.notifiedAt)}` : fmtDateTime(x.createdAt)}</span></li>
              ))}</ol>
            ) : <p className="mt-2 text-sm text-slate-400">Nobody is waiting.</p>}
          </div>
        </div>

        <aside className="space-y-6">
          <div className="a-card p-5">
            <h2 className="font-display text-base font-bold">Registrations</h2>
            <p className="mt-2 font-display text-3xl font-bold">{row.booked}<span className="text-base font-medium text-slate-400"> / {w.capacity ?? "∞"}</span></p>
            {w.capacity ? <div className="mt-2"><Bar pct={row.fill} tone={row.fill >= 1 ? "red" : row.fill < LOW_FILL ? "amber" : "blue"} /></div> : null}
            <p className="mt-2 text-xs text-slate-500">{row.confirmed} paid · {row.attended} checked in · {pkr(row.income)} income</p>
            {w.status === "APPROVED" && row.fill < LOW_FILL && daysTo > 0 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Under {pct(LOW_FILL)} with {daysTo} days to go{daysTo <= 7 ? " — decision due now." : "."}</p>}
            {canReview && w.status === "APPROVED" && (
              <form action={decideLowFill.bind(null, w.id)} className="mt-3 flex flex-wrap gap-1">
                {Object.entries(DECISION_LABEL).map(([v, l]) => <button key={v} name="decision" value={v} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:border-amber-400">{l}</button>)}
              </form>
            )}
          </div>

          <div id="review" className="a-card scroll-mt-6 p-5">
            <h2 className="font-display text-base font-bold">Committee action</h2>
            {w.locked ? (
              <>
                <p className="mt-2 text-sm text-slate-600">Decided: <WpStatus s={w.status} locked />{w.reviewNote && <span className="mt-2 block text-xs text-slate-500">“{w.reviewNote}”</span>}</p>
                {canReview && (
                  <form action={unlockWorkshop.bind(null, w.id)} className="mt-3 space-y-2">
                    <input name="note" placeholder="Reason for unlocking" className="a-input" />
                    <button className="a-btn-ghost w-full">Unlock for revision</button>
                  </form>
                )}
              </>
            ) : (canReview || canMark) ? (
              <form action={reviewWorkshop.bind(null, w.id)} className="mt-3 space-y-2">
                <textarea name="note" rows={3} placeholder="Note to the Workshop Director (required to reject)" className="a-input" defaultValue={w.reviewNote ?? ""} />
                <div className="grid grid-cols-1 gap-2">
                  {w.status !== "UNDER_REVIEW" && <button name="status" value="UNDER_REVIEW" className="a-btn border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100">Mark under review</button>}
                  {canReview && <button name="status" value="APPROVED" className="a-btn bg-emerald-600 text-white hover:bg-emerald-700">Approve and publish</button>}
                  {canReview && <button name="status" value="REJECTED" className="a-btn bg-rose-600 text-white hover:bg-rose-700">Reject</button>}
                </div>
                {!canReview && <p className="text-xs text-slate-500">Only Co-Chairs can approve or reject.</p>}
              </form>
            ) : <p className="mt-2 text-sm text-slate-500">Waiting for the committee. You will get an email when it is decided.</p>}
          </div>

          {venue && (
            <div className="a-card p-3">
              <CampusMap pins={venues} active={venue.id} className="w-full rounded-lg" />
              <p className="px-2 pt-2 text-xs text-slate-500"><b className="text-slate-700">{venue.name}</b> · {venue.building}{venue.floor ? `, ${venue.floor} floor` : ""} · seats {venue.capacity} · online: {venue.onlineFacility ?? "none"}</p>
            </div>
          )}

          <div className="a-card p-5">
            <h2 className="font-display text-base font-bold">History</h2>
            <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4 text-sm">
              {history.map((h) => (
                <li key={h.id} className="relative"><span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-lnh-blue ring-2 ring-white" />
                  <p className="font-medium text-slate-700">{h.fromStatus && h.fromStatus !== h.toStatus ? `${h.fromStatus.replace("_", " ")} → ` : ""}{h.toStatus.replace("_", " ")}</p>
                  <p className="text-xs text-slate-500">{h.userName ?? "System"} · {fmtDateTime(h.createdAt)}</p>
                  {h.note && <p className="text-xs text-slate-600">{h.note}</p>}</li>
              ))}
              {!history.length && <li className="text-slate-400">Seeded demo record.</li>}
            </ol>
          </div>

          {(canReview || (own && !w.locked)) && row.booked === 0 && (
            <form action={deleteWorkshop.bind(null, w.id)}><button className="w-full text-center text-xs font-semibold text-rose-600 hover:underline">Withdraw / delete this request</button></form>
          )}
        </aside>
      </div>
    </>
  );
}
