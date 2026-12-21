import Link from "next/link";
import { requirePerm, staffScope } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formAContext } from "@/lib/wp-form";
import { PageTitle } from "@/components/admin/ui";
import { WorkshopForm } from "@/components/admin/WorkshopForm";

export const metadata = { title: "New workshop request" };

export default async function NewWorkshop() {
  const u = await requirePerm("workshops.submit");
  const sc = await staffScope(u);
  const c = await formAContext();
  const committee = can(u, "workshops.review");
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/workshops" className="text-lnh-blue hover:underline">← Workshop Programme</Link></p>
      <PageTitle title="Workshop request · Form A" sub="Workshop Directors submit each request once. The committee reviews it; after approval the same record makes the catalogue card, the flyer and the daily requirements sheet." />
      {/* 21 Dec 2026 (LNH): after "Workshop window closes" departments cannot submit; the committee still can */}
      {c.window.closedOn && !committee ? (
        <div role="status" className="a-card border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Workshop submissions closed on {new Date(`${c.window.closedOn}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.</p>
          <p className="mt-1 text-sm">Contact the Workshop Committee to add or reschedule a workshop. You can still open and edit your existing workshops from the <Link href="/admin/workshops" className="font-semibold underline">Workshop Programme</Link>.</p>
        </div>
      ) : <WorkshopForm committee={committee} venues={c.venues} weeks={c.weeks} window={c.window} departments={c.depts} fixedDepartment={sc.all ? null : sc.departments.length === 1 ? sc.departments[0] : null} ownDepartments={sc.all ? undefined : sc.departments} />}
    </>
  );
}
