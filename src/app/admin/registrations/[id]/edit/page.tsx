import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { PageTitle } from "@/components/admin/ui";
import { RegDetailsForm } from "@/components/RegDetailsForm";
import { regEditDetails } from "../../../actions";

export const metadata = { title: "Edit registration details" };

/** 2 Dec 2026: staff edit the delegate's details. Payment, fee, tickets and check-in stay on the registration page. */
export default async function EditRegistration({ params }: { params: { id: string } }) {
  await requirePerm("registrations.edit");
  const [r] = await db.select().from(s.registrations).where(eq(s.registrations.id, params.id));
  if (!r) notFound();
  const [cat] = await db.select().from(s.feeCategory).where(eq(s.feeCategory.id, r.categoryId));
  const others = r.accountId ? (await db.select({ id: s.registrations.id }).from(s.registrations).where(eq(s.registrations.accountId, r.accountId))).length : 1;
  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/admin/registrations/${r.id}`} className="text-lnh-blue hover:underline">← {r.regNo}</Link></p>
      <PageTitle title="Edit registration details" sub={`${r.regNo} · ${r.title} ${r.firstName} ${r.lastName} · fee category ${cat?.label ?? ""}`} />
      <div className="a-card max-w-3xl p-6">
        <p className="mb-4 text-sm text-slate-600">Corrections to the delegate&apos;s details. The fee, payment, tickets and check-in do not change; a designation can only move within the same fee tier. Every change is recorded under Staff actions.</p>
        <RegDetailsForm variant="admin" staff action={regEditDetails.bind(null, r.id)} cancelHref={`/admin/registrations/${r.id}`} applyAll={others}
          designations={r.regType === "PARTICIPANT" ? cat?.designations ?? [] : []} init={{ ...r, email: r.email }} />
      </div>
    </>
  );
}
