import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { BadgeCheck, ClipboardCheck, FileText, Image as ImageIcon, Presentation } from "lucide-react";
import { db, schema as s } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, DEPT_ROLE_LABEL, DEPT_ROLE_PERMS, homeFor } from "@/lib/permissions";
import { currentDept, portalDepts } from "@/lib/dept";
import { DeptSwitcher } from "@/components/admin/DeptSwitcher";
import { redirect } from "next/navigation";
import { getEvent } from "@/lib/event";
import { reviewWindow } from "@/lib/abstracts";
import { PageTitle } from "@/components/admin/ui";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Department portal" };

export default async function DeptHome({ searchParams }: { searchParams: { nodept?: string; denied?: string } }) {
  const u = await currentUser();
  if (!u) redirect("/admin/login");
  const list = portalDepts(u);
  if (!list.length && !can(u, "dept.abstracts")) redirect(homeFor(u));
  const deptName = currentDept(u);
  const role = u.depts.find((d) => d.department === deptName)?.role;
  const ev = await getEvent();
  const w = reviewWindow(ev);
  const [abs] = deptName ? await db.select({ n: sql<number>`count(*)::int`, pending: sql<number>`count(*) filter (where status = 'SUBMITTED' and hod_decision is null)::int` }).from(s.abstracts).where(eq(s.abstracts.assignedDept, deptName)) : [{ n: 0, pending: 0 }];
  const [ses] = deptName ? await db.select({ n: sql<number>`count(*)::int`, flyers: sql<number>`count(*) filter (where status = 'APPROVED' and flyer_status = 'PENDING')::int`, returned: sql<number>`count(*) filter (where revision_status = 'RETURNED' and (edit_grant_until is null or edit_grant_until > now()))::int` }).from(s.sessions).where(and(eq(s.sessions.department, deptName), eq(s.sessions.proposal, true))) : [{ n: 0, flyers: 0, returned: 0 }];
  const [gst] = deptName ? await db.select({ n: sql<number>`count(*) filter (where approval_status = 'PENDING')::int` }).from(s.registrations).where(and(eq(s.registrations.regType, "GUEST"), eq(s.registrations.department, deptName))) : [{ n: 0 }];
  // 29 Nov 2026 (LNH): workshop request status at a glance, rejected ones counted separately
  const [wsk] = deptName && can(u, "workshops") ? await db.select({ n: sql<number>`count(*)::int`, approved: sql<number>`count(*) filter (where status = 'APPROVED')::int`,
    rejected: sql<number>`count(*) filter (where status = 'REJECTED')::int`, pending: sql<number>`count(*) filter (where status in ('SUBMITTED','UNDER_REVIEW'))::int` })
    .from(s.sessions).where(and(eq(s.sessions.type, "WORKSHOP"), eq(s.sessions.department, deptName))) : [{ n: 0, approved: 0, rejected: 0, pending: 0 }];
  const Card = ({ href, I, t, d, k }: { href: string; I: any; t: string; d: string; k: string }) => (
    <Link href={href} className="a-card group p-6 transition hover:border-lnh-blue">
      <I className="h-7 w-7 text-lnh-red" /><p className="mt-4 font-display text-lg font-bold text-slate-900 group-hover:text-lnh-blue">{t}</p>
      <p className="mt-1 text-sm text-slate-500">{d}</p><p className="mt-4 font-display text-2xl font-bold text-lnh-navy">{k}</p>
    </Link>
  );
  return (
    <>
      <PageTitle title={deptName ? `Department of ${deptName}` : "Department portal"} sub={role ? `Your role: ${DEPT_ROLE_LABEL[role]}. Abstract review, the scientific session agenda, session flyer approval, guest approvals and workshop requests.` : "Abstract review, the scientific session agenda, session flyer approval, guest approvals and workshop requests."} />
      <DeptSwitcher list={list} current={deptName} back="/admin/dept" />
      {(searchParams.nodept || !deptName) && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">No department is linked to this login. Ask the Super Admin to add you to your department (Users & roles).</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {(!role || DEPT_ROLE_PERMS[role].includes("dept.abstracts")) && <Card href="/admin/dept/abstracts" I={FileText} t="Abstract review" d={w.p1 ? `Phase 1 open until ${fmtDateTime(ev.abstractP1Close!)}` : w.p2 ? `Phase 2 open until ${fmtDateTime(ev.abstractP2Close!)}` : "Review window closed; decisions are read-only"} k={`${abs.pending} to review · ${abs.n} total`} />}
        <Card href="/admin/dept/sessions" I={Presentation} t="Scientific session agenda" d={ev.sciLockAt ? (new Date() > ev.sciLockAt ? `Locked since ${fmtDateTime(ev.sciLockAt)}; Scientific Committee edits only` : `Editable until ${fmtDateTime(ev.sciLockAt)}`) : "Submit your session programme details"} k={ses.returned ? `${ses.returned} to change` : `${ses.n} session${ses.n === 1 ? "" : "s"}`} />
        <Card href="/admin/dept/flyers" I={ImageIcon} t="Session flyers" d="Final approval of your approved sessions' flyers" k={`${ses.flyers} awaiting approval`} />
        {(!role || DEPT_ROLE_PERMS[role].includes("dept.guests")) && <Card href="/admin/dept/guests" I={BadgeCheck} t="Guest approvals" d="Speakers, chairs, moderators and panelists who registered" k={`${gst.n} awaiting approval`} />}
        {can(u, "workshops") && <Card href={wsk.rejected ? "/admin/workshops?status=REJECTED" : "/admin/workshops"} I={ClipboardCheck} t="Workshop requests"
          d={wsk.n ? `${wsk.approved} approved · ${wsk.pending} with the committee · ${wsk.rejected} rejected${wsk.rejected ? " (open to see the reason)" : ""}` : "Form A and your department's workshops"}
          k={wsk.rejected ? `${wsk.rejected} rejected` : wsk.n ? `${wsk.n} request${wsk.n === 1 ? "" : "s"}` : "Open"} />}
      </div>
    </>
  );
}
