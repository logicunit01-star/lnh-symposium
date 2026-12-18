import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { PageTitle, Stat } from "@/components/admin/ui";
import { fmtTime, SESSION_TYPE_LABEL } from "@/lib/utils";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { OF_FORMAT, OF_FUTURE, OF_ITEMS, OF_OVERALL, OF_SCALE, OF_SUBMITTER, ofAverages, ofLabel } from "@/lib/organizer-feedback";

export const dynamic = "force-dynamic";
export default async function FeedbackBoard() {
  await requirePerm("feedback");
  const rows = await db.select({
    x: s.sessions, n: sql<number>`count(f.id)::int`,
    overall: sql<number>`round(avg(f.overall)::numeric,2)::float`, content: sql<number>`round(avg(f.content)::numeric,1)::float`,
    speaker: sql<number>`round(avg(f.speaker)::numeric,1)::float`, rec: sql<number>`round(100.0*avg(case when f.recommend then 1 else 0 end))::int`,
  }).from(s.sessions).leftJoin(sql`feedback f`, sql`f.session_id = sessions.id`).where(sql`${s.sessions.type} <> 'BREAK'`)
    .groupBy(s.sessions.id).orderBy(asc(s.sessions.day), asc(s.sessions.startsAt));
  // item 5 (16 Nov 2026): overall symposium feedback
  const [sym] = await db.select({ n: sql<number>`count(*)::int`, overall: sql<number>`coalesce(round(avg(overall)::numeric,2),0)::float`, content: sql<number>`coalesce(round(avg(content)::numeric,1),0)::float`,
    speaker: sql<number>`coalesce(round(avg(speaker)::numeric,1),0)::float`, relevance: sql<number>`coalesce(round(avg(relevance)::numeric,1),0)::float`, organization: sql<number>`coalesce(round(avg(organization)::numeric,1),0)::float`,
    rec: sql<number>`coalesce(round(100.0*avg(case when recommend then 1 else 0 end)),0)::int` }).from(s.symposiumFeedback);
  const symComments = await db.select({ c: s.symposiumFeedback.comments, o: s.symposiumFeedback.overall, reg: s.symposiumFeedback.regNo }).from(s.symposiumFeedback)
    .where(sql`${s.symposiumFeedback.comments} is not null`).orderBy(sql`${s.symposiumFeedback.createdAt} desc`).limit(5);
  // 18 Dec 2026 (LNH): organizer (HOD) feedback on the workshops, from the Departmental Workshop Feedback Form
  const ofRows = await db.select({ f: s.organizerFeedback, w: s.sessions }).from(s.organizerFeedback)
    .innerJoin(s.sessions, sql`${s.sessions.id} = ${s.organizerFeedback.sessionId}`).orderBy(sql`${s.organizerFeedback.updatedAt} desc`);
  const ofDoneIds = new Set(ofRows.map((r) => r.w.id));
  const ofWaiting = await db.select({ id: s.sessions.id, title: s.sessions.title, no: s.sessions.workshopNo, dept: s.sessions.department, endsAt: s.sessions.endsAt }).from(s.sessions)
    .where(sql`${s.sessions.type} = 'WORKSHOP' and ${s.sessions.status} = 'APPROVED' and coalesce(${s.sessions.coChairDecision}, '') <> 'CANCEL' and ${s.sessions.endsAt} <= now()`).orderBy(asc(s.sessions.endsAt));
  const ofDue = ofWaiting.filter((x) => !ofDoneIds.has(x.id));
  const ofAvg = ofAverages(ofRows.map((r) => r.f.answers));
  const ofOverall = ofRows.length ? Math.round((ofRows.reduce((a, r) => a + r.f.overall, 0) / ofRows.length) * 10) / 10 : 0;
  const ofCount = (k: string) => ofRows.filter((r) => r.f.future === k).length;
  const total = rows.reduce((a, r) => a + r.n, 0);
  const rated = rows.filter((r) => r.n);
  const avg = rated.length ? (rated.reduce((a, r) => a + r.overall * r.n, 0) / total).toFixed(2) : "—";
  const best = [...rated].sort((a, b) => b.overall - a.overall)[0];
  return (
    <>
      <AutoRefresh seconds={10} />
      <PageTitle title="Live feedback" sub="Real-time compilation of QR feedback across all sessions · refreshes every 10 s" actions={<><a href="/api/admin/export/feedback" className="a-btn-ghost">Export CSV</a><a href="/api/admin/export/feedback?format=xlsx" className="a-btn-ghost">Export Excel</a></>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Responses" value={total} />
        <Stat label="Average rating" value={`${avg} / 5`} accent="amber" />
        <Stat label="Top-rated session" value={best ? `${best.overall}★` : "—"} sub={best?.x.title} accent="green" />
      </div>
      <div className="a-card mt-6 p-5">
        <h2 className="font-display text-base font-bold">Symposium feedback (overall)</h2>
        {sym.n ? <>
          <p className="mt-2 text-sm text-slate-600">{sym.n} response{sym.n === 1 ? "" : "s"} · Overall <b>{sym.overall} / 5</b> · Content {sym.content} · Speakers {sym.speaker} · Relevance {sym.relevance} · Organisation {sym.organization} · Would recommend <b>{sym.rec}%</b></p>
          {symComments.length > 0 && <ul className="mt-3 space-y-1.5 text-sm">{symComments.map((c, k) => <li key={k} className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-amber-600">{"★".repeat(c.o)}</span> {c.c} <span className="text-xs text-slate-400">{c.reg}</span></li>)}</ul>}
        </> : <p className="mt-2 text-sm text-slate-500">No responses yet. Participants who were checked in get a “Give symposium feedback” button on their registration page from Day 1; the form is at /feedback/symposium.</p>}
      </div>
      <div id="organizer" className="a-card mt-6 scroll-mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Organizer feedback on workshops (HODs / organizing departments)</h2>
          <a href="/api/admin/export/organizer-feedback" className="a-btn-ghost py-1.5 text-xs">Export Excel</a>
        </div>
        <p className="mt-1 text-xs text-slate-500">Departmental Workshop Feedback Form, filled in by the department&apos;s Head or Coordinator on the workshop page once the workshop has ended.</p>
        {ofRows.length ? <>
          <p className="mt-3 text-sm text-slate-600"><b>{ofRows.length}</b> of {Math.max(ofWaiting.length, ofRows.length)} ended workshop{ofWaiting.length === 1 ? "" : "s"} · Overall support <b>{ofOverall} / 5</b> ({OF_OVERALL[Math.round(ofOverall) - 1] ?? "—"}) · Would conduct future workshops with this setup: <b>{ofCount("YES")}</b> yes · <b>{ofCount("MAYBE")}</b> maybe · <b>{ofCount("NO")}</b> no</p>
          <ol className="mt-3 grid gap-x-8 gap-y-1.5 lg:grid-cols-2">{OF_ITEMS.map((it, i) => (
            <li key={i} className="grid grid-cols-[1fr_100px_32px] items-center gap-2 text-xs">
              <span className="text-slate-600">{i + 1}. {it.text}{it.negative && <span className="text-slate-400"> (lower is better)</span>}</span>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${it.negative ? "bg-amber-500" : "bg-lnh-blue"}`} style={{ width: `${((ofAvg[i] ?? 0) / 5) * 100}%` }} /></div>
              <b className="text-right">{ofAvg[i] ?? "—"}</b>
            </li>
          ))}</ol>
          <div className="mt-4 overflow-x-auto">
            <table className="a-table">
              <thead><tr><th>Workshop</th><th>Submitted by</th><th>Overall support</th><th>Future with this setup</th><th>Comments</th></tr></thead>
              <tbody>{ofRows.map(({ f, w }) => (
                <tr key={f.id}>
                  <td><Link href={`/admin/workshops/${w.id}#organizer-feedback`} className="font-medium hover:text-lnh-blue">{w.title}</Link><p className="text-xs text-slate-400">{w.workshopNo ? `${w.workshopNo} · ` : ""}{w.department}{f.format ? ` · ${ofLabel(OF_FORMAT, f.format)}` : ""}</p></td>
                  <td className="text-sm">{f.submittedByName}<p className="text-xs text-slate-400">{ofLabel(OF_SUBMITTER, f.submittedByRole)} · {fmtTime(f.updatedAt)} {f.updatedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" })}</p></td>
                  <td><b>{OF_OVERALL[f.overall - 1]}</b></td>
                  <td>{ofLabel(OF_FUTURE, f.future)}</td>
                  <td className="max-w-md text-sm text-slate-600">
                    {f.comments ? <span className="whitespace-pre-line">“{f.comments}”</span> : <span className="text-slate-400">—</span>}
                    <details className="mt-1"><summary className="cursor-pointer text-xs font-semibold text-lnh-blue">All answers</summary>
                      <ol className="mt-1 space-y-0.5 text-xs">{OF_ITEMS.map((it, i) => <li key={i}>{i + 1}. {it.text} <b>{f.answers[i] == null ? "N/A" : `${f.answers[i]} (${OF_SCALE[f.answers[i]! - 1]})`}</b></li>)}</ol>
                    </details>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </> : <p className="mt-3 text-sm text-slate-500">No organizer feedback yet.</p>}
        {ofDue.length > 0 && (
          <details className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-amber-900">Waiting for the department: {ofDue.length} ended workshop{ofDue.length === 1 ? "" : "s"}</summary>
            <ul className="mt-2 space-y-1 text-sm">{ofDue.map((x) => <li key={x.id}><Link href={`/admin/workshops/${x.id}`} className="hover:underline">{x.no ? `${x.no} · ` : ""}{x.title}</Link> <span className="text-xs text-amber-800">{x.dept} · ended {x.endsAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" })}</span></li>)}</ul>
          </details>
        )}
      </div>
      <div className="a-card mt-6 overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Session</th><th>Responses</th><th>Overall</th><th>Content</th><th>Speaker</th><th>Recommend</th></tr></thead>
          <tbody>{rows.map(({ x, n, overall, content, speaker, rec }) => (
            <tr key={x.id}>
              <td><Link href={`/admin/sessions/${x.id}`} className="font-medium hover:text-lnh-blue">{x.title}</Link><p className="text-xs text-slate-400">Day {x.day} · {fmtTime(x.startsAt)} · {SESSION_TYPE_LABEL[x.type]}</p></td>
              <td>{n}</td>
              <td>{n ? <div className="flex items-center gap-2"><div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-lnh-gold" style={{ width: `${(overall / 5) * 100}%` }} /></div><b>{overall}</b></div> : "—"}</td>
              <td>{n ? content : "—"}</td><td>{n ? speaker : "—"}</td><td>{n ? `${rec}%` : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
