import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { loadRegistration } from "@/lib/registration";
import { PageTitle, StatusBadge } from "@/components/admin/ui";
import { fmtDateTime, pkr } from "@/lib/utils";
import { regMarkPaid, regSetStatus, regResend, regNotes, regCheckIn, itemAttend, payResolve } from "../../actions";

const FLAG: Record<string, string> = { DUPLICATE: "Second payment: refund.", LATE: "Paid after cancellation, no seat free: refund or move.", SHORT: "Paid less than the fee." };
const ERR: Record<string, string> = { unpaid: "Payment pending: record the payment before checking in.", approval: "This guest / volunteer registration has not been approved.", nopass: "No Symposium Registration: workshop tickets only.", notfound: "Registration not found.", already: "This registration is already paid or waived.", status: "That change is not possible for the current payment status.", receipt: "Enter the receipt / transfer reference to record a manual payment." };
export default async function RegDetail({ params, searchParams }: { params: { id: string }; searchParams: { err?: string } }) {
  const u = await requirePerm("registrations");
  const r = await loadRegistration({ id: params.id });
  if (!r) notFound();
  const edit = can(u, "registrations.edit");
  // who changed payments / fees on this registration (audit 16 Nov 2026)
  const history = await db.select().from(s.staffAudit).where(eq(s.staffAudit.targetId, params.id)).orderBy(desc(s.staffAudit.createdAt)).limit(20);
  const logs = await db.select().from(s.notificationLog).where(eq(s.notificationLog.to, r.email)).orderBy(desc(s.notificationLog.createdAt)).limit(10);
  const paid = r.paymentStatus === "PAID" || r.paymentStatus === "WAIVED";
  return (
    <>
      <PageTitle title={`${r.title} ${r.firstName} ${r.lastName}`} sub={`${r.regNo} · registered ${fmtDateTime(r.createdAt)}`}
        actions={<>
          <a className="a-btn-ghost" href={`/api/registrations/${r.accessToken}/pdf`} target="_blank">Confirmation PDF</a>
          {r.certificateNo && <a className="a-btn-ghost" href={`/api/certificates/${r.accessToken}`} target="_blank">Certificate</a>}
          {edit && <a className="a-btn-primary" href={`/admin/registrations/${r.id}/edit`}>Edit details</a>}
          {edit && <form action={regResend.bind(null, r.id)}><button className="a-btn-ghost">Resend email + WhatsApp / SMS</button></form>}
        </>} />
      {searchParams.err && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{ERR[searchParams.err] ?? "Not done."}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="a-card p-5">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[["Type", r.regType === "GUEST" ? `Guest · ${r.guestRole ?? ""} · ${r.guestSession ?? ""} (${r.department ?? ""})` : r.regType === "VOLUNTEER" ? `Volunteer · ${r.volunteerDepartment ?? ""} · ${r.academicYear ?? ""}` : "Participant"], ...(r.regType !== "PARTICIPANT" ? [["Approval", `${r.approvalStatus ?? "PENDING"}${r.approvedBy ? ` · ${r.approvedBy}` : ""}`]] : []),
                ["Email", r.email], ["Contact", r.phone], ["WhatsApp", r.whatsapp], ["CNIC / passport", edit ? r.cnic : r.cnic ? `•••••${r.cnic.replace(/\D/g, "").slice(-4)}` : null], ["Gender", r.gender], ["PMDC no.", r.pmdcNo], ["Qualification", r.qualification], ["Specialty", r.specialty], ["Designation", r.designation], ["Institution", r.institution],
                ["Address", [r.address, r.city, r.province, r.country].filter(Boolean).join(", ")], ["Category", r.category.label], ["Symposium Pass", r.hasPass ? "Yes (all symposium sessions)" : "No (workshop tickets only)"], ["Banquet passes", r.hasPass || r.banquetQty ? `${(r.hasPass && r.regType === "PARTICIPANT" ? 1 : 0) + r.banquetQty} (${r.hasPass && r.regType === "PARTICIPANT" ? "1 included" : "none included"}${r.banquetQty ? ` + ${r.banquetQty} extra, ${r.banquetFee.toLocaleString()} PKR` : ""})` : "None"], ["Early-bird", r.earlyBird ? "Yes" : "No"], ["Registered", r.source === "ONSITE" ? "At the onsite desk" : "Online"], ["LNH employee #", r.employeeId]].map(([k, v]) => (
                <div key={k as string}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium text-slate-800">{v || "—"}</dd></div>
              ))}
            </dl>
          </div>
          <div className="a-card overflow-hidden">
            <p className="px-5 py-4 text-sm font-semibold text-slate-700">Sessions & attendance</p>
            <table className="a-table">
              <thead><tr><th>Session</th><th>Fee</th><th>Attended</th></tr></thead>
              <tbody>
                {r.hasPass && <tr><td>Symposium Pass</td><td>{pkr(r.conferenceFee)}</td><td /></tr>}
                {r.items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.session.title}<p className="text-xs text-slate-400">{fmtDateTime(i.session.startsAt)} · {i.session.hall}</p></td>
                    <td>{i.fee ? pkr(i.fee) : "Included"}</td>
                    <td>{can(u, "checkin") ? <form action={itemAttend.bind(null, i.id, !!i.attendedAt, "reg")}><button className={i.attendedAt ? "badge bg-emerald-100 text-emerald-700" : "a-btn-ghost py-1 text-xs"}>{i.attendedAt ? `✓ ${fmtDateTime(i.attendedAt)}` : "Mark attended"}</button></form> : i.attendedAt ? "Yes" : "—"}</td>
                  </tr>
                ))}
                <tr><td className="font-semibold">Total</td><td className="font-bold">{pkr(r.totalFee)}</td><td /></tr>
              </tbody>
            </table>
          </div>
          <div className="a-card overflow-hidden">
            <p className="px-5 py-4 text-sm font-semibold text-slate-700">Payments</p>
            <table className="a-table"><thead><tr><th>Ref</th><th>Provider</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>{r.payments.map((p) => <tr key={p.id}><td className="font-mono text-xs">{p.txnRef}{p.providerRef && <p className="text-slate-400">{p.providerRef}</p>}</td><td>{p.provider}</td><td>{pkr(p.amount)}</td><td><StatusBadge s={p.status} />
                {p.flag && <div className="mt-1 max-w-xs rounded bg-rose-50 p-2 text-xs text-rose-800"><b>{FLAG[p.flag] ?? p.flag}</b> {p.flagNote}
                  {edit && <form action={payResolve.bind(null, p.id)} className="mt-1 flex gap-1"><input name="note" placeholder="e.g. refunded in PayPro on 20 Nov" className="a-input py-1 text-xs" /><button className="a-btn-ghost py-1 text-xs">Mark resolved</button></form>}</div>}
                {!p.flag && p.flagNote && <p className="mt-1 text-xs text-slate-400">{p.flagNote}</p>}
                {p.status === "FAILED" && (p.raw as any)?.error && <p className="mt-1 max-w-xs text-xs text-rose-700">{String((p.raw as any).error).slice(0, 300)}</p>}</td><td className="text-xs">{fmtDateTime(p.createdAt)}</td></tr>)}
                {!r.payments.length && <tr><td colSpan={5} className="text-center text-slate-400">No payment attempts</td></tr>}</tbody></table>
          </div>
          <div className="a-card overflow-hidden">
            <p className="px-5 py-4 text-sm font-semibold text-slate-700">Recent emails to this participant</p>
            <ul className="divide-y divide-slate-100 text-sm">{logs.map((l) => <li key={l.id} className="flex justify-between gap-3 px-5 py-2.5"><span className="truncate">{l.subject}</span><span className="flex shrink-0 items-center gap-2 text-xs text-slate-400"><StatusBadge s={l.status} />{fmtDateTime(l.createdAt)}</span></li>)}</ul>
          </div>
        </div>
        <div className="space-y-6">
          <div className="a-card p-5">
            <p className="text-xs text-slate-500">Payment status</p>
            <div className="mt-1 flex items-center gap-2"><StatusBadge s={r.paymentStatus} /><span className="font-display text-xl font-bold">{pkr(r.totalFee)}</span></div>
            {r.paidAt && <p className="mt-1 text-xs text-slate-500">Paid {fmtDateTime(r.paidAt)} via {r.paymentMethod}</p>}
            {edit && !paid && (
              <form action={regMarkPaid.bind(null, r.id)} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold text-slate-600">Record manual payment</p>
                <select name="method" className="a-input"><option>Cash at desk</option><option>Bank transfer</option><option>Cheque</option><option>Card at desk</option></select>
                <input name="ref" required minLength={3} placeholder="Receipt / transfer reference (required)" className="a-input" />
                <button className="a-btn-primary w-full">Mark as paid & notify</button>
              </form>
            )}
            {edit && (
              <div className="mt-3 flex flex-wrap gap-2">
                {!paid && <form action={regSetStatus.bind(null, r.id, "WAIVED")}><button className="a-btn-ghost text-xs">Waive fee</button></form>}
                {r.paymentStatus === "PAID" && <form action={regSetStatus.bind(null, r.id, "REFUNDED")}><button className="a-btn-ghost text-xs">Mark refunded</button></form>}
                {r.paymentStatus === "PENDING" && <form action={regSetStatus.bind(null, r.id, "FAILED")}><button className="a-btn-ghost text-xs">Cancel (frees seats)</button></form>}
                {["FAILED", "REFUNDED"].includes(r.paymentStatus) && <form action={regSetStatus.bind(null, r.id, "PENDING")}><button className="a-btn-ghost text-xs">Re-open</button></form>}
              </div>
            )}
          </div>
          <div className="a-card p-5">
            <p className="text-xs text-slate-500">Event check-in</p>
            <p className="mt-1 font-semibold">{r.checkedInAt ? `Checked in ${fmtDateTime(r.checkedInAt)}` : "Not checked in"}</p>
            {can(u, "checkin") && <form action={regCheckIn.bind(null, r.id, !!r.checkedInAt, "reg")} className="mt-3"><button className={r.checkedInAt ? "a-btn-ghost" : "a-btn-red"}>{r.checkedInAt ? "Undo check-in" : "Check in now"}</button></form>}
            {r.certificateNo && <p className="mt-4 text-xs text-slate-500">Certificate <b className="text-slate-800">{r.certificateNo}</b></p>}
          </div>
          {edit && (
            <form action={regNotes.bind(null, r.id)} className="a-card space-y-2 p-5">
              <label className="a-label" htmlFor="notes">Internal notes</label>
              <textarea id="notes" name="notes" defaultValue={r.notes ?? ""} rows={4} className="a-input" />
              <button className="a-btn-ghost">Save notes</button>
            </form>
          )}
          {history.length > 0 && (
            <div className="a-card p-5">
              <p className="text-sm font-semibold">Staff actions</p>
              <ul className="mt-2 space-y-2 text-xs">{history.map((h) => <li key={h.id}><span className="text-slate-500">{fmtDateTime(h.createdAt)} · {h.actor}</span><br />{h.action}{h.detail ? `: ${h.detail}` : ""}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
