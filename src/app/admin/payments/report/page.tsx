import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { payProReport } from "@/lib/paypro-report";
import { PageTitle, Stat } from "@/components/admin/ui";
import { cn, fmtDateTime, pkr } from "@/lib/utils";

export const metadata = { title: "PayPro report" };
export const dynamic = "force-dynamic";

const TONE: Record<string, string> = {
  "NOT PAID: card attempt(s) failed": "bg-rose-100 text-rose-800",
  "NOT PAID: PayPro order open": "bg-amber-100 text-amber-800",
  "Paid by PayPro": "bg-emerald-100 text-emerald-800",
  "Paid by PayPro after failed attempt(s)": "bg-emerald-100 text-emerald-800",
  "Paid another way after trying PayPro": "bg-sky-100 text-sky-800",
};
const dt = (d: Date | null) => (d ? fmtDateTime(d) : "—");

/** 19 Dec 2026: PayPro payment problems (Super Admin only), to decide whether failed card payments need a portal change. */
export default async function PayProReport({ searchParams }: { searchParams: { o?: string } }) {
  const u = await requirePerm("payments");
  const [me] = await db.select({ role: s.users.role }).from(s.users).where(eq(s.users.id, u.sub));
  if (me?.role !== "SUPER_ADMIN") redirect("/admin?denied=1");
  const { rows, failures, flags, summary: m } = await payProReport();
  const filter = searchParams.o || "";
  const shown = filter ? rows.filter((r) => r.outcome === filter) : rows;
  const stuck = rows.filter((r) => r.stuck);

  return (
    <>
      <PageTitle title="PayPro report" sub="Registrations that tried to pay through PayPro: who paid, who is stuck after a failed card attempt, and why. Super Admin only."
        actions={<><Link href="/admin/payments" className="a-btn-ghost">Payments settings</Link><a href="/api/admin/payments/report" className="a-btn-primary">Download Excel</a></>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Opened a PayPro payment" value={m.regs} sub={`${m.orders} PayPro order${m.orders === 1 ? "" : "s"} · ${m.multiOrders} with 2 or more`} />
        <Stat label="Paid through PayPro" value={m.paidPaypro} accent="green" />
        <Stat label="Failed card attempts" value={m.failed} sub={`${m.regsWithFailure} registration${m.regsWithFailure === 1 ? "" : "s"} · ${m.paidAfterFailure} paid later`} accent="amber" />
        <Stat label="Stuck: failed and not paid" value={m.stuck} sub="the problem a portal change would solve" accent="red" />
      </div>

      {stuck.length > 0 && (
        <div className="a-card mt-6 border-rose-200 p-5">
          <h2 className="font-display text-base font-bold text-rose-900">Stuck after a failed card attempt ({stuck.length})</h2>
          <p className="mt-1 text-sm text-slate-600">Contact them: they can pay the same PayPro ID through their bank app (Bill payment → PayPro), or at the registration desk (then they must not pay the voucher).</p>
          <div className="mt-3 overflow-x-auto"><table className="a-table">
            <thead><tr><th>Registration</th><th>Phone</th><th>Fee</th><th>PayPro ID</th><th>Failed</th><th>Last failure</th><th>Order expires</th></tr></thead>
            <tbody>{stuck.map((r) => (
              <tr key={r.regId}>
                <td><Link href={`/admin/registrations/${r.regId}`} className="font-medium hover:text-lnh-blue">{r.name}</Link><p className="text-xs text-slate-400">{r.regNo}</p></td>
                <td className="whitespace-nowrap">{r.phone}</td><td className="whitespace-nowrap">{pkr(r.fee)}</td><td className="font-mono text-xs">{r.lastPayProId}</td>
                <td>{r.failed}</td><td className="text-sm">{r.lastFailureMsg || "—"}<p className="text-xs text-slate-400">{dt(r.lastFailure)}</p></td><td className="whitespace-nowrap text-sm">{dt(r.orderExpires)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="a-card p-5">
          <h2 className="font-display text-base font-bold">Outcome per registration</h2>
          <ul className="mt-3 space-y-1.5 text-sm">{m.outcomes.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-3">
              <Link href={`/admin/payments/report?o=${encodeURIComponent(k)}#list`} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold hover:underline", TONE[k] ?? "bg-slate-100 text-slate-700")}>{k}</Link><b>{v}</b>
            </li>
          ))}{!m.outcomes.length && <li className="text-slate-500">No PayPro payments yet.</li>}</ul>
        </div>
        <div className="a-card p-5">
          <h2 className="font-display text-base font-bold">Why card payments failed</h2>
          {m.messages.length ? <ul className="mt-3 space-y-1.5 text-sm">{m.messages.map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span className="text-slate-700">{k || "(no message)"}</span><b>{v}</b></li>)}</ul>
            : <p className="mt-3 text-sm text-slate-500">No failed card attempts recorded.</p>}
          <p className="mt-3 text-xs text-slate-500">All returns from PayPro: {m.returns} · status values: {m.statuses.map(([k, v]) => `${k} ${v}`).join(", ") || "none"}</p>
        </div>
      </div>

      <div id="list" className="a-card mt-6 scroll-mt-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <h2 className="font-display text-base font-bold">All registrations that opened PayPro {filter && <span className="text-sm font-normal text-slate-500">· {filter} ({shown.length})</span>}</h2>
          {filter && <Link href="/admin/payments/report#list" className="text-sm font-semibold text-lnh-blue hover:underline">Show all</Link>}
        </div>
        <table className="a-table">
          <thead><tr><th>Registration</th><th>Phone</th><th>Fee</th><th>Status</th><th>PayPro orders</th><th>Failed</th><th>Last failure</th><th>Outcome</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.regId}>
              <td><Link href={`/admin/registrations/${r.regId}`} className="font-medium hover:text-lnh-blue">{r.name}</Link><p className="text-xs text-slate-400">{r.regNo} · registered {dt(r.registeredAt)}</p></td>
              <td className="whitespace-nowrap">{r.phone}</td><td className="whitespace-nowrap">{pkr(r.fee)}</td>
              <td>{r.regStatus}{r.paidBy && <p className="text-xs text-slate-400">{r.paidBy}{r.paidAt ? ` · ${dt(r.paidAt)}` : ""}</p>}</td>
              <td>{r.orders}<p className="font-mono text-xs text-slate-400">{r.lastPayProId}</p></td>
              <td>{r.failed || "—"}</td><td className="text-sm">{r.lastFailureMsg || "—"}{r.lastFailure && <p className="text-xs text-slate-400">{dt(r.lastFailure)}</p>}</td>
              <td><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", TONE[r.outcome] ?? "bg-slate-100 text-slate-700")}>{r.outcome}</span></td>
            </tr>
          ))}{!shown.length && <tr><td colSpan={8} className="text-slate-500">Nothing to show.</td></tr>}</tbody>
        </table>
      </div>

      <div className="a-card mt-6 overflow-x-auto">
        <h2 className="p-4 font-display text-base font-bold">Each failed card attempt ({failures.length})</h2>
        <table className="a-table">
          <thead><tr><th>Time</th><th>Registration</th><th>Phone</th><th>PayPro ID</th><th>Status</th><th>Message</th><th>Now</th></tr></thead>
          <tbody>{[...failures].reverse().slice(0, 300).map((f, i) => (
            <tr key={i}>
              <td className="whitespace-nowrap text-sm">{dt(f.at)}</td>
              <td>{f.regId ? <Link href={`/admin/registrations/${f.regId}`} className="font-medium hover:text-lnh-blue">{f.name}</Link> : "—"}<p className="text-xs text-slate-400">{f.regNo}</p></td>
              <td className="whitespace-nowrap">{f.phone}</td><td className="font-mono text-xs">{f.payProId}</td><td>{f.status}</td><td className="text-sm">{f.msg || "—"}</td><td>{f.regStatus}</td>
            </tr>
          ))}{!failures.length && <tr><td colSpan={7} className="text-slate-500">No failed card attempts recorded.</td></tr>}</tbody>
        </table>
        {failures.length > 300 && <p className="p-4 text-xs text-slate-500">Showing the latest 300; the Excel download has all {failures.length}.</p>}
      </div>

      {flags.length > 0 && (
        <div className="a-card mt-6 overflow-x-auto">
          <h2 className="p-4 font-display text-base font-bold">Flagged payments ({flags.length}): duplicate, late or short</h2>
          <table className="a-table">
            <thead><tr><th>Registration</th><th>Flag</th><th>Note</th><th>Amount</th><th>Paid by</th><th>Date</th></tr></thead>
            <tbody>{flags.map(({ p, regNo, first, last }) => (
              <tr key={p.id}><td>{first} {last}<p className="text-xs text-slate-400">{regNo}</p></td><td><b>{p.flag}</b></td><td className="text-sm">{p.flagNote}</td><td>{pkr(p.amount)}</td><td>{p.provider}</td><td className="whitespace-nowrap text-sm">{dt(p.createdAt)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <p className="mt-6 text-xs text-slate-500">
        Sources: failed attempts the portal recorded on PayPro&apos;s return ({m.portalReturns}, from 19 Dec 2026){m.logFiles.length ? ` and ${m.logFiles.length} web-server log file(s)` : "; the web-server logs could not be read by the app, so earlier attempts are not included"}.
        {m.logUnreadable.length > 0 && ` Not readable: ${m.logUnreadable.length} log file(s).`} An attempt where the person closed the PayPro page without coming back to the portal is not recorded; such registrations show as &quot;NOT PAID: PayPro order open&quot;.
      </p>
    </>
  );
}
