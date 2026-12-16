import Link from "next/link";
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { REG_TYPES, regConds, regFilterFrom, regFilterQs } from "@/lib/reg-filters";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageTitle, StatusBadge, Pager, Empty } from "@/components/admin/ui";
import { fmtDateTime, pkr } from "@/lib/utils";

const PER = 25;
export default async function Registrations({ searchParams }: { searchParams: { q?: string; status?: string; cat?: string; type?: string; ws?: string; page?: string } }) {
  const u = await requirePerm("registrations");
  const page = Math.max(1, Number(searchParams.page) || 1);
  // 16 Dec 2026: filters shared with the exports (symposium / workshop-only / a given workshop)
  const f = regFilterFrom(searchParams);
  const conds: SQL[] = regConds(f);
  const where = conds.length ? and(...conds) : undefined;
  const [rows, [{ n }], cats, workshops] = await Promise.all([
    db.select({ r: s.registrations, cat: s.feeCategory.label, ws: sql<number>`(select count(*)::int from registration_items i where i.registration_id = ${s.registrations.id})` })
      .from(s.registrations).innerJoin(s.feeCategory, eq(s.feeCategory.id, s.registrations.categoryId))
      .where(where).orderBy(desc(s.registrations.createdAt)).limit(PER).offset((page - 1) * PER),
    db.select({ n: sql<number>`count(*)::int` }).from(s.registrations).where(where),
    db.select().from(s.feeCategory).orderBy(s.feeCategory.order),
    db.select({ id: s.sessions.id, no: s.sessions.workshopNo, title: s.sessions.title }).from(s.sessions)
      .where(and(eq(s.sessions.type, "WORKSHOP"), sql`exists (select 1 from registration_items i where i.session_id = ${s.sessions.id})`)).orderBy(asc(s.sessions.workshopNo)),
  ]);
  const fq = regFilterQs(f);
  const qs = new URLSearchParams(Object.entries(searchParams).filter(([k, v]) => v && k !== "page") as any).toString();
  return (
    <>
      <PageTitle title="Registrations" sub={`${n} matching`} actions={can(u, "registrations.export") ? <><a href={`/api/admin/export/registrations${fq ? `?${fq}` : ""}`} className="a-btn-ghost">Export CSV</a><a href={`/api/admin/export/registrations?${fq ? `${fq}&` : ""}format=pdf`} className="a-btn-ghost">PDF</a><a href={`/api/admin/export/registrations?${fq ? `${fq}&` : ""}format=xlsx`} className="a-btn-ghost">Export Excel</a></> : undefined} />
      <form className="a-card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto_auto]">
        <input name="q" defaultValue={searchParams.q} placeholder="Search name, reg no., email, phone, institution…" className="a-input" />
        <select name="status" defaultValue={searchParams.status ?? ""} className="a-input"><option value="">All statuses</option>{["PENDING", "PAID", "WAIVED", "FAILED", "REFUNDED"].map((x) => <option key={x}>{x}</option>)}</select>
        <select name="cat" defaultValue={searchParams.cat ?? ""} className="a-input"><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <select name="type" defaultValue={searchParams.type ?? ""} className="a-input" aria-label="Registration type">{REG_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select name="ws" defaultValue={searchParams.ws ?? ""} className="a-input max-w-xs" aria-label="Workshop"><option value="">Any workshop</option>{workshops.map((w) => <option key={w.id} value={w.id}>{w.no ? `${w.no} · ` : ""}{w.title.slice(0, 60)}</option>)}</select>
        <button className="a-btn-primary">Filter</button>
      </form>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Reg no.</th><th>Name</th><th>Institution</th><th>Category</th><th>Registration</th><th>Fee</th><th>Status</th><th>Checked in</th><th>Registered</th></tr></thead>
          <tbody>
            {rows.map(({ r, cat, ws }) => (
              <tr key={r.id}>
                <td><Link href={`/admin/registrations/${r.id}`} className="font-mono text-xs font-semibold text-lnh-blue">{r.regNo}</Link></td>
                <td><Link href={`/admin/registrations/${r.id}`} className="font-medium text-slate-800">{r.title} {r.firstName} {r.lastName}</Link><p className="text-xs text-slate-400">{r.email} · {r.phone}</p></td>
                <td className="text-slate-600">{r.institution}</td>
                <td className="text-xs text-slate-500">{cat}</td>
                <td className="whitespace-nowrap text-xs">{r.hasPass ? <span className="badge bg-sky-100 text-sky-800">Symposium</span> : <span className="badge bg-amber-100 text-amber-800">Workshop only</span>}{ws > 0 && <span className="ml-1 text-slate-500">+ {ws} workshop{ws > 1 ? "s" : ""}</span>}</td>
                <td className="whitespace-nowrap">{pkr(r.totalFee)}</td>
                <td><StatusBadge s={r.paymentStatus} /></td>
                <td>{r.checkedInAt ? <span className="badge bg-emerald-100 text-emerald-700">Yes</span> : <span className="text-xs text-slate-400">—</span>}</td>
                <td className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty>No registrations found.</Empty>}
        <Pager page={page} pages={Math.ceil(n / PER)} base={`/admin/registrations${qs ? "?" + qs : ""}`} />
      </div>
    </>
  );
}
