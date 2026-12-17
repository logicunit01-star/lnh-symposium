import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageTitle, StatusBadge, Pager, Empty } from "@/components/admin/ui";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/utils";
import { ATT_OPTS, PAY_OPTS, participants, partFilterFrom, partFilterQs } from "@/lib/participants";

export const dynamic = "force-dynamic";
const PER = 50;

/** 16 Dec 2026: every workshop ticket, with filters and CSV / Excel / PDF exports (Manager, Admin, Secretariat, Super Admin). */
export default async function Participants({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const u = await requirePerm("participants");
  const page = Math.max(1, Number(searchParams.page) || 1);
  const f = partFilterFrom(searchParams);
  const [rows, all, workshops, depts] = await Promise.all([
    participants(f, PER, (page - 1) * PER),
    participants(f),
    db.select({ id: s.sessions.id, no: s.sessions.workshopNo, title: s.sessions.title }).from(s.sessions)
      .where(and(eq(s.sessions.type, "WORKSHOP"), sql`exists (select 1 from registration_items i where i.session_id = ${s.sessions.id})`)).orderBy(asc(s.sessions.workshopNo)),
    db.selectDistinct({ d: s.sessions.department }).from(s.sessions)
      .where(and(eq(s.sessions.type, "WORKSHOP"), sql`exists (select 1 from registration_items i where i.session_id = ${s.sessions.id})`)).orderBy(asc(s.sessions.department)),
  ]);
  const n = all.length;
  const k = {
    paid: all.filter((x) => x.r.paymentStatus === "PAID" || x.r.paymentStatus === "WAIVED").length,
    door: all.filter((x) => x.i.attendedAt).length, confirmed: all.filter((x) => x.i.verifiedAt).length, cert: all.filter((x) => x.i.certNo).length,
  };
  const fq = partFilterQs(f);
  const exp = (fmt: string) => `/api/admin/export/participants?${fq ? `${fq}&` : ""}format=${fmt}`;
  return (
    <>
      <PageTitle title="Workshop participants" sub={`${n} ticket${n === 1 ? "" : "s"} · ${k.paid} paid / waived · ${k.door} admitted at the door · ${k.confirmed} attendance confirmed · ${k.cert} certificates`}
        actions={<><a href={exp("csv")} className="a-btn-ghost">Export CSV</a><a href={exp("xlsx")} className="a-btn-ghost">Excel</a><a href={exp("pdf")} className="a-btn-ghost">PDF</a></>} />
      <form className="a-card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto_auto_auto]">
        <input name="q" defaultValue={f.q} placeholder="Search name, reg / ticket no., email, phone, institution…" className="a-input" />
        <select name="ws" defaultValue={f.ws ?? ""} className="a-input max-w-xs" aria-label="Workshop"><option value="">All workshops</option>{workshops.map((w) => <option key={w.id} value={w.id}>{w.no ? `${w.no} · ` : ""}{w.title.slice(0, 60)}</option>)}</select>
        <select name="dept" defaultValue={f.dept ?? ""} className="a-input max-w-[14rem]" aria-label="Department"><option value="">All departments</option>{depts.filter((d) => d.d).map((d) => <option key={d.d!}>{d.d}</option>)}</select>
        <select name="pay" defaultValue={f.pay ?? ""} className="a-input" aria-label="Payment">{PAY_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select name="att" defaultValue={f.att ?? ""} className="a-input" aria-label="Attendance">{ATT_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="dup" value="1" defaultChecked={!!f.dup} />Possible duplicates</label>
        <button className="a-btn-primary">Filter</button>
      </form>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Ticket</th><th>Participant</th><th>Workshop</th><th>Payment</th><th>At the door</th><th>Attendance confirmed</th><th>Certificate</th></tr></thead>
          <tbody>
            {rows.map(({ i, r, w }) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap font-mono text-xs">{i.ticketNo ?? r.regNo}</td>
                <td>{can(u, "registrations") ? <Link href={`/admin/registrations/${r.id}`} className="font-medium text-slate-800 hover:text-lnh-blue">{r.title} {r.firstName} {r.lastName}</Link> : <span className="font-medium">{r.title} {r.firstName} {r.lastName}</span>}
                  <p className="text-xs text-slate-400">{r.email} · {r.phone}</p><p className="text-xs text-slate-400">{[r.designation, r.institution].filter(Boolean).join(" · ")}</p></td>
                <td><p className="font-medium text-slate-700">{w.no ? <span className="mr-1 font-mono text-xs text-slate-500">{w.no}</span> : null}{w.title}</p>
                  <p className="text-xs text-slate-400">{w.department} · {fmtDate(w.startsAt, { weekday: "short", day: "numeric", month: "short" })} {fmtTime(w.startsAt)}</p></td>
                <td><StatusBadge s={r.paymentStatus} /></td>
                <td className="whitespace-nowrap text-xs">{i.attendedAt ? fmtDateTime(i.attendedAt) : "—"}</td>
                <td className="whitespace-nowrap text-xs">{i.verifiedAt ? <>{fmtDateTime(i.verifiedAt)}{i.verifiedBy && <span className="block text-slate-400">by {i.verifiedBy}</span>}</> : "—"}</td>
                <td className="whitespace-nowrap font-mono text-xs">{i.certNo ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>{f.dup ? "No duplicate tickets found." : "No workshop tickets match these filters."}</Empty>}
        <Pager page={page} pages={Math.ceil(n / PER)} base={`/admin/participants${fq ? `?${fq}` : ""}`} />
      </div>
    </>
  );
}
