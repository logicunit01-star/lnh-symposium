import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/account";
import { PageHero } from "@/components/ui/PageHero";
import { RegDetailsForm } from "@/components/RegDetailsForm";
import { editLock, myRegistrations } from "@/lib/reg-edit";
import { saveMyDetails } from "./actions";

export const metadata = { title: "My details", robots: { index: false } };

/** 2 Dec 2026: the delegate edits their own registration details until the symposium starts (or until check-in). */
export default async function MyDetails() {
  const a = await currentAccount();
  if (!a) redirect("/account?next=/account/details");
  const regs = (await myRegistrations(a)).sort((x, y) => +y.createdAt - +x.createdAt);
  const lock = await editLock(regs);
  const r = regs.find((x) => ["PAID", "WAIVED", "PENDING"].includes(x.paymentStatus)) ?? regs[0];
  const init = r ? { ...r, email: a.email } : { ...a, institution: a.institution ?? "", designation: null, employeeId: null, gender: a.gender ?? "" };
  return (
    <>
      <PageHero eyebrow="My Registration" title={<>My <span className="text-grad">details</span></>}
        sub="Correct your name, contact details, CNIC, address or institution. The changes apply to all your registrations and appear on your badge, confirmation PDF and e-certificate." />
      <div className="container-x max-w-3xl">
        <div className="hud p-6 sm:p-8">
          {lock ? (
            <p role="status" className="text-slate-200">{lock}</p>
          ) : (
            <>
              <p className="mb-5 text-sm text-slate-300">Your email is your sign-in and stays the same. To change your designation (it decides the fee), please contact the registration desk.</p>
              <RegDetailsForm variant="site" action={saveMyDetails} init={init} emailLocked={a.email} cancelHref="/account/bookings" />
            </>
          )}
        </div>
      </div>
    </>
  );
}
