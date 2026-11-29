import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { Search } from "lucide-react";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageTitle, Meter } from "@/components/admin/ui";
import { cn, fmtDate, fmtTime, pkr, SESSION_TYPE_LABEL, ymdPk } from "@/lib/utils";

export const metadata = { title: "Sessions & workshops" };

const STATUS_LABEL: Record<string, string> = { DRAFT: "Draft", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected" };
const SORTS: Record<string, string> = { time: "Date and time", title: "Title (A–Z)", reg: "Most registered", fb: "Best feedback" };

/** 29 Nov 2026: search and filters (type, date, status, registration, sort) for the sessions list; all in the address, so a filtered view can be shared. */
export default async function Sessions({ searchParams }: { searchParams: { q?: string; type?: string; date?: string; status?: string; reg?: string; sort?: string } }) {
  const u = await requirePerm("sessions");
  const all = await db.select({
    x: s.sessions,
    venue: sql<string | null>`(select v.name from venues v where v.id = sessions.venue_id)`,
    reg: sql<number>`(select count(*) from registration_items ri join registrations r on r.id = ri.registration_id where ri.session_id = sessions.id and r.payment_status in ('PENDING','PAID','WAIVED'))::int`,
    paid: sql<number>`(select count(*) from registration_items ri join registrations r on r.id = ri.registration_id where ri.session_id = sessions.id and r.payment_status in ('PAID','WAIVED'))::int`,
    att: sql<number>`(select count(*) from registration_items ri where ri.session_id = sessions.id and ri.attended_at is not null)::int`,
    fb: sql<number>`(select count(*) from feedback f where f.session_id = sessions.id)::int`,
    avg: sql<number>`(select round(avg(overall)::numeric,1) from feedback f where f.session_id = sessions.id)::float`,
  }).from(s.sessions).orderBy(asc(s.sessions.day), asc(s.sessions.startsAt));

  const q = (searchParams.q ?? "").trim().toLowerCase();
  const type = SESSION_TYPE_LABEL[searchParams.type ?? ""] ? searchParams.type : undefined;
  const status = STATUS_LABEL[searchParams.status ?? ""] ? searchParams.status : undefined;
  const dates = [...new Set(all.map((r) => ymdPk(r.x.startsAt)))].sort();
  const date = dates.includes(searchParams.date ?? "") ? searchParams.date : undefined;
  const reg = ["ticketed", "open"].includes(searchParams.reg ?? "") ? searchParams.reg : undefined;
  const sort = SORTS[searchParams.sort ?? ""] ? searchParams.sort! : "time";
  const types = [...new Set(all.map((r) => r.x.type))];

  const rows = all.filter(({ x, venue }) =>
    (!q || [x.title, x.department, x.hall, venue, x.workshopNo, x.leadFaculty, x.slug].some((t) => t?.toLowerCase().includes(q)))
    && (!type || x.type === type) && (!status || x.status === status) && (!date || ymdPk(x.startsAt) === date)
    && (!reg || (reg === "ticketed" ? x.registrable : !x.registrable)));
  if (sort === "title") rows.sort((a, b) => a.x.title.localeCompare(b.x.title));
  if (sort === "reg") rows.sort((a, b) => b.reg - a.reg);
  if (sort === "fb") rows.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.fb - a.fb);
  const filtered = !!(q || type || status || date || reg || sort !== "time");

  return (
    <>
      <PageTitle title="Sessions & workshops" sub={`Each session has its own dashboard with participants, attendance and live feedback. ${rows.length} of ${all.length} shown.`}
        actions={can(u, "sessions.edit") && <Link href="/admin/sessions/new" className="a-btn-primary">+ New session</Link>} />
      <form className="a-card mb-4 flex flex-wrap gap-3 p-4" role="search">
        <label className="relative w-full">
          <span className="sr-only">Search sessions</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input name="q" defaultValue={searchParams.q} placeholder="Search title, department, hall, WS-0001, director…" className="a-input pl-9" />
        </label>
        <select name="type" defaultValue={type ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Type"><option value="">All types</option>{types.map((t) => <option key={t} value={t}>{SESSION_TYPE_LABEL[t] ?? t}</option>)}</select>
        <select name="date" defaultValue={date ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Date"><option value="">All dates</option>{dates.map((d) => <option key={d} value={d}>{fmtDate(new Date(`${d}T12:00:00+05:00`), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</option>)}</select>
        <select name="status" defaultValue={status ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Status"><option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select name="reg" defaultValue={reg ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Registration"><option value="">Ticketed and open</option><option value="ticketed">Ticketed only</option><option value="open">Open to all only</option></select>
        <select name="sort" defaultValue={sort} className="a-input w-auto min-w-[160px] flex-1" aria-label="Sort">{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <div className="flex gap-2"><button className="a-btn-primary">Filter</button>{filtered && <Link href="/admin/sessions" className="a-btn-ghost">Clear</Link>}</div>
      </form>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Day / time</th><th>Session</th><th>Fee</th><th>Registered</th><th>Paid</th><th>Attended</th><th>Feedback</th></tr></thead>
          <tbody>{rows.map(({ x, venue, reg: n, paid, att, fb, avg }) => (
            <tr key={x.id}>
              <td className="whitespace-nowrap text-xs text-slate-500">Day {x.day} · {fmtDate(x.startsAt, { day: "numeric", month: "short" })}<br />{fmtTime(x.startsAt)}–{fmtTime(x.endsAt)}</td>
              <td>{x.workshopNo && <span className="block font-mono text-[11px] font-semibold text-slate-500">{x.workshopNo}</span>}
                <Link href={`/admin/sessions/${x.id}`} className="font-medium text-slate-800 hover:text-lnh-blue">{x.title}</Link>
                <p className="text-xs text-slate-400">{SESSION_TYPE_LABEL[x.type]}{x.department ? ` · ${x.department}` : ""}{venue ?? x.hall ? ` · ${venue ?? x.hall}` : ""}{x.registrable ? "" : " · open to all"}
                  {x.status !== "APPROVED" && <span className={cn("ml-1.5 rounded-full px-1.5 py-px text-[10px] font-bold uppercase", x.status === "REJECTED" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800")}>{STATUS_LABEL[x.status] ?? x.status}</span>}</p></td>
              <td className="whitespace-nowrap text-xs">{x.fee ? pkr(x.fee) : "—"}</td>
              <td>{x.registrable ? <Meter value={n} max={x.capacity} /> : <span className="text-xs text-slate-400">n/a</span>}</td>
              <td className="text-sm">{x.registrable ? paid : "—"}</td>
              <td className="text-sm">{att}</td>
              <td className="whitespace-nowrap text-sm">{fb ? <><b>{avg}</b>/5 <span className="text-xs text-slate-400">({fb})</span></> : <span className="text-xs text-slate-400">—</span>}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="py-10 text-center text-sm text-slate-400">No sessions match. <Link href="/admin/sessions" className="text-lnh-blue underline">Clear the filters</Link></td></tr>}</tbody>
        </table>
      </div>
    </>
  );
}
