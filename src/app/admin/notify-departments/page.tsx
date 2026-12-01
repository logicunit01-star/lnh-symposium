import { and, asc, desc, eq, like } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageTitle, StatusBadge } from "@/components/admin/ui";
import { BatchProgress } from "@/components/admin/BatchProgress";
import { fmtDateTime } from "@/lib/utils";
import { DEPT_GROUPS, DEPT_ROLES } from "@/lib/dept-mail";
import { DeptMailForm } from "./DeptMailForm";

export const metadata = { title: "Email departments" };

/** 2 Dec 2026: the Workshop Committee Co-Chair, the Scientific Committee Chair, the Secretariat and Admin email department staff. */
export default async function NotifyDepartments({ searchParams }: { searchParams: { batch?: string; sent?: string } }) {
  const u = await requirePerm("notify.depts");
  const [departments, sent] = await Promise.all([
    db.select({ name: s.departments.name }).from(s.departments).where(eq(s.departments.active, true)).orderBy(asc(s.departments.name)),
    db.select().from(s.notificationLog).where(and(eq(s.notificationLog.templateKey, "DEPT_MESSAGE"), like(s.notificationLog.ref, "DEPTMAIL-%"))).orderBy(desc(s.notificationLog.createdAt)).limit(25),
  ]);
  const topic = can(u, "workshops.review") && !can(u, "programme.approve") ? "WORKSHOPS" : can(u, "programme.approve") && !can(u, "workshops.review") ? "SCIENTIFIC" : "WORKSHOPS";
  return (
    <>
      <PageTitle title="Email departments" sub="Email Heads of Department, coordinators and focal persons, for example to review their workshop requests or scientific sessions on the portal. Replies come to your own email." />
      {searchParams.batch && <div className="mb-4"><BatchProgress batch={searchParams.batch} /></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="a-card p-6 lg:col-span-2">
          <DeptMailForm departments={departments.map((d) => d.name)} groups={DEPT_GROUPS} roles={DEPT_ROLES} defaultTopic={topic} sender={u.name} />
        </div>
        <div className="a-card overflow-hidden">
          <p className="px-5 py-4 text-sm font-semibold text-slate-700">Recently sent to departments</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {sent.map((l) => <li key={l.id} className="px-5 py-2.5"><p className="truncate font-medium text-slate-800">{l.subject}</p>
              <p className="flex items-center justify-between gap-2 text-xs text-slate-500"><span className="truncate">{l.to}</span><span className="flex shrink-0 items-center gap-2"><StatusBadge s={l.status} />{fmtDateTime(l.createdAt)}</span></p></li>)}
            {!sent.length && <li className="px-5 py-4 text-slate-400">Nothing sent yet.</li>}
          </ul>
        </div>
      </div>
    </>
  );
}
