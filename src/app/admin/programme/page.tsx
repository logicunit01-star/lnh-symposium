import Link from "next/link";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { AlertTriangle, CalendarRange, Lock, Megaphone, Search, Users } from "lucide-react";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getEvent } from "@/lib/event";
import { personConflicts, slotOf, slotTimes } from "@/lib/programme";
import { PageTitle } from "@/components/admin/ui";
import { WpStatus } from "@/components/admin/wp";
import { SESSION_FORMATS, slotLabel } from "@/lib/scientific";
import { cn, fmtDateTime } from "@/lib/utils";
import { releaseAbstractBook, releaseProgramme, saveAbstractBookLaunch } from "./actions";

export const metadata = { title: "Scientific programme" };
const SC_BUILDINGS = ["Convention Center", "College of Nursing", "BSMT", "LNMC", "Radiology"];

const STATUS_LABEL: Record<string, string> = { DRAFT: "Awaiting department", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected" };

/** 29 Nov 2026: search (title, department, chair, speakers, presenters, topic, venue) and filters (status, department, type, slot allotted, changes). */
export default async function Programme({ searchParams }: { searchParams: { day?: string; released?: string; q?: string; status?: string; dept?: string; format?: string; alloc?: string; rev?: string } }) {
  const u = await requirePerm("programme");
  const ev = await getEvent();
  const days = [...new Set(ev.sessionSlots.map((x) => x.day))];
  const day = days.includes(searchParams.day ?? "") ? searchParams.day! : days[0];
  const [props, rooms, conflicts, fixed] = await Promise.all([
    db.query.sessions.findMany({ where: and(eq(s.sessions.proposal, true), inArray(s.sessions.status, ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED"])), orderBy: asc(s.sessions.createdAt), with: { venue: true, people: true } }),
    db.select().from(s.venues).where(and(eq(s.venues.active, true), ne(s.venues.usage, "WORKSHOP"), inArray(s.venues.building, SC_BUILDINGS))).orderBy(asc(s.venues.building), asc(s.venues.name)),
    personConflicts(),
    db.select().from(s.sessions).where(and(eq(s.sessions.proposal, false), inArray(s.sessions.type, ["KEYNOTE", "PLENARY", "SCIENTIFIC", "PANEL", "CEREMONY"]))),
  ]);
  // search and filters
  const q = (searchParams.q ?? "").trim().toLowerCase();
  const fStatus = STATUS_LABEL[searchParams.status ?? ""] ? searchParams.status : undefined;
  const depts = [...new Set(props.map((p) => p.department).filter(Boolean) as string[])].sort();
  const fDept = depts.includes(searchParams.dept ?? "") ? searchParams.dept : undefined;
  const fFormat = SESSION_FORMATS[searchParams.format ?? ""] ? searchParams.format : undefined;
  const fAlloc = ["yes", "no"].includes(searchParams.alloc ?? "") ? searchParams.alloc : undefined;
  const fRev = ["any", "RETURNED", "SUBMITTED"].includes(searchParams.rev ?? "") ? searchParams.rev : undefined;
  const filtered = !!(q || fStatus || fDept || fFormat || fAlloc || fRev);
  const match = (p: (typeof props)[number]) =>
    (!q || [p.title, p.department, p.venue?.name, p.hall, ...p.people.flatMap((x) => [x.name, x.topic, x.affiliation])].some((t) => t?.toLowerCase().includes(q)))
    && (!fStatus || p.status === fStatus) && (!fDept || p.department === fDept) && (!fFormat || p.sessionFormat === fFormat)
    && (!fAlloc || (fAlloc === "yes" ? !!(p.slotKey && p.venueId) : !(p.slotKey && p.venueId)))
    && (!fRev || (fRev === "any" ? !!p.revisionStatus : p.revisionStatus === fRev));
  const results = props.filter(match).sort((a, b) => (a.slotKey ?? "~").localeCompare(b.slotKey ?? "~") || a.title.localeCompare(b.title));
  const filterQs = new URLSearchParams(Object.entries({ q: searchParams.q, status: fStatus, dept: fDept, format: fFormat, alloc: fAlloc, rev: fRev }).filter(([, v]) => v) as [string, string][]).toString();
  const live = props.filter((p) => p.status !== "REJECTED" && (!filtered || match(p)));
  const unscheduled = live.filter((p) => !p.slotKey);
  const unscheduledAll = props.filter((p) => p.status !== "REJECTED" && !p.slotKey).length; // KPI ignores the filters
  const daySlots = ev.sessionSlots.filter((x) => x.day === day);
  const conflictIds = new Set(conflicts.flatMap((c) => c.sessions.map((x) => x.id)));
  const counts = { DRAFT: 0, SUBMITTED: 0, UNDER_REVIEW: 0, APPROVED: 0, REJECTED: 0 } as Record<string, number>;
  props.forEach((p) => { counts[p.status] = (counts[p.status] ?? 0) + 1; });
  const locked = !!ev.sciLockAt && new Date() > ev.sciLockAt;

  return (
    <>
      <PageTitle title="Scientific programme" sub={`Department session proposals, slot and venue allotment, clash checks. Departments edit until ${ev.sciLockAt ? fmtDateTime(ev.sciLockAt) : "the lock date"}.`}
        actions={<>
          {can(u, "programme.edit") && <Link href="/admin/programme/new" className="a-btn-ghost">+ Session for a department</Link>}
          {can(u, "programme.edit") && <Link href="/admin/programme/new?format=PLENARY" className="a-btn-ghost">+ Plenary / debate</Link>}
          {can(u, "programme.edit") && <Link href="/admin/programme/pages" className="a-btn-ghost">Pre-symposium, Inaugural &amp; Meet the Experts</Link>}
          {can(u, "invitations") && <Link href="/admin/invitations" className="a-btn-ghost"><Megaphone className="h-4 w-4" />Invitations</Link>}
          {can(u, "programme.approve") && <form action={releaseProgramme.bind(null, !ev.programmeReleasedAt)}><button className={ev.programmeReleasedAt ? "a-btn-ghost" : "a-btn-red"}>{ev.programmeReleasedAt ? "Withdraw release" : "Release approved programme"}</button></form>}
        </>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="a-card p-4"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Proposals</p><p className="font-display text-2xl font-bold">{props.length}</p><p className="text-xs text-slate-500">{counts.DRAFT ? `${counts.DRAFT} awaiting department · ` : ""}{counts.SUBMITTED} new · {counts.UNDER_REVIEW} in review · {counts.APPROVED} approved · {counts.REJECTED} rejected</p></div>
        <div className="a-card p-4"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Not yet allotted</p><p className="font-display text-2xl font-bold">{unscheduledAll}</p></div>
        <div className="a-card p-4"><p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" />People clashes</p><p className={cn("font-display text-2xl font-bold", conflicts.length > 0 && "text-rose-600")}>{conflicts.length}</p></div>
        <div className="a-card p-4"><p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500"><Lock className="h-3.5 w-3.5" />Agenda lock</p><p className="font-display text-lg font-bold">{locked ? "Locked" : "Open"}</p><p className="text-xs text-slate-500">{ev.sciLockAt ? fmtDateTime(ev.sciLockAt) : "not set"}</p></div>
        <div className="a-card p-4"><p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500"><Users className="h-3.5 w-3.5" />Visibility</p><p className="font-display text-lg font-bold">{ev.programmeReleasedAt ? "Released" : "Provisional"}</p><p className="text-xs text-slate-500">{ev.programmeReleasedAt ? `since ${fmtDateTime(ev.programmeReleasedAt)}` : "Scientific Committee only"}</p></div>
      </div>

      {can(u, "programme.approve") && (
        <div id="ebook" className="a-card mb-4 flex flex-wrap items-end gap-4 p-4">
          <div className="min-w-[220px] flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">e-Abstract book</p>
            <p className="font-display text-lg font-bold">{ev.abstractBookReleasedAt ? "Published" : "Not published"}</p>
            <p className="text-xs text-slate-500">{ev.abstractBookReleasedAt ? `since ${fmtDateTime(ev.abstractBookReleasedAt)}` : ev.abstractBookLaunchAt ? `Launch date shown on the book page: ${fmtDateTime(ev.abstractBookLaunchAt)}` : "Separate from the programme release. Set the launch date, then publish on the day."} · <Link href="/abstracts/book?preview=1" className="underline">Preview</Link></p>
          </div>
          <form action={saveAbstractBookLaunch} className="flex items-end gap-2">
            <div><label className="a-label" htmlFor="eb-launch">Launch date</label><input id="eb-launch" type="date" name="launch" defaultValue={ev.abstractBookLaunchAt ? new Date(ev.abstractBookLaunchAt.getTime() + 5 * 36e5).toISOString().slice(0, 10) : ""} className="a-input" /></div>
            <button className="a-btn-ghost">Save date</button>
          </form>
          <form action={releaseAbstractBook.bind(null, !ev.abstractBookReleasedAt)}><button className={ev.abstractBookReleasedAt ? "a-btn-ghost" : "a-btn-red"}>{ev.abstractBookReleasedAt ? "Withdraw e-book" : "Publish e-abstract book"}</button></form>
        </div>
      )}

      {conflicts.length > 0 && (
        <div role="alert" className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <p className="font-semibold">Same person in two places at the same time</p>
          <ul className="mt-2 space-y-1">{conflicts.map((c, i) => { const sl = slotOf(ev.sessionSlots, c.slot); return <li key={i}><b>{c.name}</b> · {sl ? slotLabel(sl) : c.slot} · {c.sessions.map((x, j) => <span key={x.id}>{j ? " and " : ""}<Link href={`/admin/programme/${x.id}`} className="underline">{x.title}</Link></span>)}</li>; })}</ul>
        </div>
      )}

      <form action="/admin/programme" role="search" className="a-card mb-4 flex flex-wrap gap-3 p-4">
        <input type="hidden" name="day" value={day} />
        <label className="relative w-full">
          <span className="sr-only">Search sessions</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input name="q" defaultValue={searchParams.q} placeholder="Search title, department, chair, speaker, topic, venue…" className="a-input pl-9" />
        </label>
        <select name="status" defaultValue={fStatus ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Status"><option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l} ({counts[k] ?? 0})</option>)}</select>
        <select name="dept" defaultValue={fDept ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
        <select name="format" defaultValue={fFormat ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Session type"><option value="">All session types</option>{Object.entries(SESSION_FORMATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select name="alloc" defaultValue={fAlloc ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Slot and venue"><option value="">Allotted or not</option><option value="yes">Slot and venue allotted</option><option value="no">Waiting for a slot or venue</option></select>
        <select name="rev" defaultValue={fRev ?? ""} className="a-input w-auto min-w-[160px] flex-1" aria-label="Changes after approval"><option value="">Any changes status</option><option value="any">Sent back for changes</option><option value="RETURNED">With HOD for changes</option><option value="SUBMITTED">Changes to review</option></select>
        <div className="flex gap-2"><button className="a-btn-primary">Filter</button>{filtered && <Link href={`/admin/programme?day=${day}`} className="a-btn-ghost">Clear</Link>}</div>
      </form>

      {filtered && (
        <div className="mb-6">
          <h2 className="mb-2 font-display text-lg font-bold">Matching sessions ({results.length})<span className="ml-2 text-sm font-normal text-slate-500">The grid below shows only these sessions.</span></h2>
          <div className="a-card overflow-x-auto">
            <table className="a-table">
              <thead><tr><th>Session</th><th>Department</th><th>Type</th><th>Slot</th><th>Venue</th><th>Expected</th><th>Status</th></tr></thead>
              <tbody>{results.map((p) => { const sl = p.slotKey ? slotOf(ev.sessionSlots, p.slotKey) : null; return (
                <tr key={p.id}>
                  <td><Link href={`/admin/programme/${p.id}`} className="font-medium text-slate-800 hover:text-lnh-blue">{p.title}</Link><p className="text-xs text-slate-400">{p.people.filter((x) => x.role === "CHAIR").map((x) => `Chair: ${x.name}`).join("")}</p></td>
                  <td className="text-sm">{p.department}</td>
                  <td className="text-xs">{SESSION_FORMATS[p.sessionFormat ?? ""]}</td>
                  <td className="whitespace-nowrap text-xs">{sl ? slotLabel(sl) : <span className="text-amber-700">Not allotted</span>}</td>
                  <td className="text-xs">{p.venue?.name ?? <span className="text-slate-400">—</span>}</td>
                  <td className="text-sm">{p.expectedAudience}</td>
                  <td><WpStatus s={p.status} />{p.revisionStatus && <span className={cn("mt-1 block w-fit rounded-full px-2 py-0.5 text-[11px] font-bold", p.revisionStatus === "SUBMITTED" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800")}>{p.revisionStatus === "SUBMITTED" ? "Changes to review" : "With HOD for changes"}</span>}</td>
                </tr>
              ); })}
              {!results.length && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-400">No sessions match. <Link href={`/admin/programme?day=${day}`} className="text-lnh-blue underline">Clear the filters</Link></td></tr>}</tbody>
            </table>
          </div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {days.map((d) => <Link key={d} href={`/admin/programme?day=${d}${filterQs ? `&${filterQs}` : ""}`} className={cn("rounded-lg px-4 py-2 text-sm font-semibold", d === day ? "bg-white text-lnh-navy shadow-sm" : "text-slate-500")}>{new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00+05:00`))}</Link>)}
      </div>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th className="min-w-[200px]">Room (capacity)</th>{daySlots.map((sl) => <th key={sl.key} className={cn("min-w-[200px]", sl.special && "bg-lnh-blue/5 text-lnh-navy")}>{sl.start}–{sl.end}{sl.optional ? " (opt.)" : ""}{sl.special && <span className="block normal-case tracking-normal">{sl.special === "PLENARY" ? "Plenary session" : "Debate session"}</span>}</th>)}</tr></thead>
          <tbody>{rooms.map((v) => (
            <tr key={v.id}>
              <td className="text-sm font-medium">{v.name}<span className="block text-xs text-slate-400">{v.capacity} seats</span></td>
              {daySlots.map((sl) => {
                const here = live.filter((p) => p.slotKey === sl.key && p.venueId === v.id);
                const t = slotTimes(sl);
                const other = fixed.filter((x) => x.venueId === v.id && x.startsAt < t.endsAt && x.endsAt > t.startsAt);
                return (
                  <td key={sl.key} className={cn("align-top", here.length > 1 && "bg-rose-50")}>
                    {here.map((p) => (
                      <Link key={p.id} href={`/admin/programme/${p.id}`} className={cn("mb-1 block rounded-lg border px-2 py-1.5 text-xs hover:border-lnh-blue", conflictIds.has(p.id) ? "border-rose-300 bg-rose-50" : "border-slate-200 bg-white")}>
                        <span className="font-semibold text-slate-800">{p.title}</span>
                        <span className="block text-slate-500">{p.department} · {p.expectedAudience}/{v.capacity}{(p.expectedAudience ?? 0) > v.capacity && <b className="text-rose-600"> over capacity</b>}</span>
                        <span className="mt-1 inline-block"><WpStatus s={p.status} /></span>
                      </Link>
                    ))}
                    {other.map((x) => <span key={x.id} className="mb-1 block rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-500">{x.title}</span>)}
                  </td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>

      <h2 className="mb-3 mt-8 flex items-center gap-2 font-display text-lg font-bold"><CalendarRange className="h-5 w-5 text-lnh-blue" />Waiting for a slot and venue ({unscheduled.length}{filtered ? " matching" : ""})</h2>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Session</th><th>Department</th><th>Type</th><th>Preferred</th><th>Expected</th><th>Status</th></tr></thead>
          <tbody>{unscheduled.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/admin/programme/${p.id}`} className="font-medium text-slate-800 hover:text-lnh-blue">{p.title}</Link><p className="text-xs text-slate-400">{p.people.filter((x) => x.role === "CHAIR").map((x) => `Chair: ${x.name}`).join("")}</p></td>
              <td className="text-sm">{p.department}</td>
              <td className="text-xs">{SESSION_FORMATS[p.sessionFormat ?? ""]}</td>
              <td className="text-xs">{p.preferredSlots.map((k) => { const x = slotOf(ev.sessionSlots, k); return x ? slotLabel(x) : k; }).join(" / ")}</td>
              <td className="text-sm">{p.expectedAudience}</td>
              <td><WpStatus s={p.status} />{p.revisionStatus && <span className={cn("mt-1 block w-fit rounded-full px-2 py-0.5 text-[11px] font-bold", p.revisionStatus === "SUBMITTED" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800")}>{p.revisionStatus === "SUBMITTED" ? "Changes to review" : "With HOD for changes"}</span>}</td>
            </tr>
          ))}</tbody>
        </table>
        {!unscheduled.length && <p className="p-6 text-center text-sm text-slate-400">Every proposal has a slot and a venue.</p>}
      </div>
    </>
  );
}
