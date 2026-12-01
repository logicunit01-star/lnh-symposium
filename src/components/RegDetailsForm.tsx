"use client";
import { useEffect, useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { COUNTRIES, TITLES, cn } from "@/lib/utils";
import { PROVINCES } from "@/lib/reg-fields";

/**
 * Registration details form (2 Dec 2026), used by staff (Admin → Registrations → Edit details, light admin style) and by the
 * delegate (My Registration → Edit my details, dark site style). What was typed stays in the form after an error.
 */
export type RegDetailsInitial = {
  title: string; gender: string; firstName: string; lastName: string; email: string; phone: string; whatsapp?: string | null; cnic?: string | null;
  country?: string | null; province?: string | null; city?: string | null; address?: string | null; institution?: string | null; specialty?: string | null;
  qualification?: string | null; pmdcNo?: string | null; designation?: string | null; employeeId?: string | null;
};
type Result = { error?: string; ok?: string } | null | undefined | void;

function Save({ label, admin }: { label: string; admin: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={admin ? "a-btn-primary" : "btn-primary"}>{pending ? "Saving…" : label}</button>;
}

type Ctx = { admin: boolean; init: RegDetailsInitial; input: string; label: string };
/** one labelled field (a stable component, so typed values survive re-renders) */
function Field({ c, name, l, children, hint, wide }: { c: Ctx; name: string; l: string; children?: React.ReactNode; hint?: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={`rd-${name}`} className={c.label}>{l}{hint && <span className={cn("ml-1 font-normal normal-case tracking-normal", c.admin ? "text-slate-400" : "text-slate-500")}>{hint}</span>}</label>
      {children ?? <input id={`rd-${name}`} name={name} defaultValue={(c.init as Record<string, string | null | undefined>)[name] ?? ""} className={c.input} />}
    </div>
  );
}

export function RegDetailsForm({ action, init, variant, emailLocked, designations, staff, applyAll, cancelHref }: {
  action: (f: FormData) => Promise<Result>; init: RegDetailsInitial; variant: "admin" | "site"; emailLocked?: string; designations?: string[] | null;
  staff?: boolean; applyAll?: number; cancelHref: string;
}) {
  const admin = variant === "admin";
  const [state, run] = useFormState(async (_: { error?: string; ok?: string; n: number } | null, f: FormData) => {
    const r = await action(f);
    return r && (r.error || r.ok) ? { ...r, n: Date.now() } : null;
  }, null);
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [state]);
  const [country, setCountry] = useState(init.country || "Pakistan");
  const pk = /^pakistan$/i.test(country);
  const input = admin ? "a-input" : "input", label = admin ? "a-label" : "label";
  const c = { admin, init, input, label };
  return (
    <form action={run} className="space-y-5">
      {state?.error && <p ref={box} role="alert" className={cn("flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm", admin ? "border-rose-200 bg-rose-50 text-rose-800" : "border-rose-400/40 bg-rose-500/10 text-rose-200")}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{state.error}<span className="block text-xs opacity-80">Nothing was saved. Correct it and save again.</span></span></p>}
      {state?.ok && <p ref={box} role="status" className={cn("flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm", admin ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200")}>
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{state.ok}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field c={c} name="title" l="Title"><select id="rd-title" name="title" defaultValue={init.title} className={input}>{TITLES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field c={c} name="gender" l="Gender"><select id="rd-gender" name="gender" defaultValue={init.gender} className={input}><option value="">Choose…</option><option>Male</option><option>Female</option></select></Field>
        <Field c={c} name="firstName" l="First name" />
        <Field c={c} name="lastName" l="Last name" hint="(printed on the badge and certificate)" />
        <Field c={c} name="email" l="Email" hint={emailLocked ? "(your sign-in email)" : undefined}>
          {emailLocked ? <input id="rd-email" value={emailLocked} readOnly className={cn(input, "opacity-70")} />
            : <input id="rd-email" name="email" type="email" defaultValue={init.email} className={input} />}</Field>
        <Field c={c} name="phone" l="Mobile" hint="(03XX-XXXXXXX, or +country code number)" />
        <Field c={c} name="whatsapp" l="WhatsApp" hint="(optional)" />
        <Field c={c} name="cnic" l={pk ? "CNIC" : "Passport no."} hint="(optional)" />
        <Field c={c} name="country" l="Country"><select id="rd-country" name="country" value={country} onChange={(e) => setCountry(e.target.value)} className={input}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        {pk ? <Field c={c} name="province" l="Province"><select id="rd-province" name="province" defaultValue={init.province ?? ""} className={input}><option value="">Choose…</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field> : <div />}
        <Field c={c} name="city" l="City" />
        <Field c={c} name="institution" l="Institution" />
        <Field c={c} name="address" l="Address" wide />
        <Field c={c} name="specialty" l="Specialty" hint="(optional)" />
        <Field c={c} name="qualification" l="Qualification" hint="(optional)" />
        <Field c={c} name="pmdcNo" l="PMDC no." hint="(optional)" />
        {staff && designations?.length ? (
          <Field c={c} name="designation" l="Designation" hint="(same fee tier only)"><select id="rd-designation" name="designation" defaultValue={init.designation ?? ""} className={input}>
            {init.designation && !designations.includes(init.designation) && <option value="">{init.designation} (keep)</option>}
            {designations.map((d) => <option key={d}>{d}</option>)}</select></Field>
        ) : <Field c={c} name="designation" l="Designation" hint={staff ? "(no designations set for this fee category)" : "(changes the fee: ask the registration desk)"}><input id="rd-designation" value={init.designation ?? ""} readOnly className={cn(input, "opacity-70")} /></Field>}
        {staff && <Field c={c} name="employeeId" l="LNH employee #" hint="(optional)" />}
      </div>
      {!!applyAll && applyAll > 1 && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="applyAll" defaultChecked />Apply to all {applyAll} registrations of this delegate (same account)</label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Save label="Save details" admin={admin} />
        <a href={cancelHref} className={admin ? "a-btn-ghost" : "btn-ghost"}>Back</a>
      </div>
    </form>
  );
}
