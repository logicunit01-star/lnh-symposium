"use client";
import { useMemo, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { onsiteRegister, type DeskResult } from "@/app/admin/onsite/actions";
import { cn, pkr, COUNTRIES } from "@/lib/utils";
import { PROVINCES, maskCnic } from "@/lib/reg-fields";

type Cat = { id: number; label: string; fee: number; tier: string; designations: string[] };
type Item = { id: string; title: string; when: string; fee: number; left: number | null; kind: string };
const TITLES = ["Prof.", "Assoc. Prof.", "Asst. Prof.", "Dr.", "Mr.", "Ms.", "Mrs."]; // 19 Dec 2026: "Lecturer" removed
const maskPhone = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 11); return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d; };

function Go() { const { pending } = useFormStatus(); return <button disabled={pending} className="a-btn-red w-full py-3 text-base">{pending ? "Registering…" : "Register and issue pass"}</button>; }

export function OnsiteForm({ cats, items, procPct, banquet }: { cats: Cat[]; items: Item[]; procPct: number; banquet: { fee: number; max: number } }) {
  const [state, action] = useFormState<DeskResult, FormData>(onsiteRegister, null);
  // 6 Dec 2026 (LNH): no pre-selected designation; the desk must choose the designation (fee tier) for every participant
  const [designation, setDesignation] = useState("");
  const catId = cats.find((c) => c.designations.includes(designation))?.id;
  const [staff, setStaff] = useState(true);
  const [banq, setBanq] = useState(0);
  const [cnic, setCnic] = useState("");
  const [country, setCountry] = useState("Pakistan");
  const [pass, setPass] = useState(true);
  const [sel, setSel] = useState<string[]>([]);
  const [phone, setPhone] = useState("");
  const [pay, setPay] = useState("CASH");
  const cat = cats.find((c) => c.id === catId);
  const sub = (pass ? cat?.fee ?? 0 : 0) + (pass ? banq : 0) * banquet.fee + items.filter((i) => sel.includes(i.id)).reduce((a, i) => a + i.fee, 0);
  const total = sub + Math.round((sub * (procPct || 0)) / 100);
  const fe = state?.fields ?? {};
  const err = (k: string) => fe[k] && <p className="mt-1 text-xs text-rose-600">{fe[k]}</p>;
  const groups = useMemo(() => [["WORKSHOP", "Workshops"], ["SESSION", "Symposium sessions"]] as const, []);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {state?.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{state.error}</p>}
        <section className="a-card grid gap-4 p-5 sm:grid-cols-6">
          <h2 className="font-display text-base font-bold sm:col-span-6">Participant</h2>
          <div className="sm:col-span-1"><label className="a-label">Title</label><select name="title" defaultValue="Dr." className="a-input">{TITLES.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="sm:col-span-1"><label className="a-label">Gender</label><select name="gender" required defaultValue="" className="a-input"><option value="" disabled>—</option><option>Male</option><option>Female</option></select>{err("gender")}</div>
          <div className="sm:col-span-2"><label className="a-label">First name</label><input name="firstName" required maxLength={50} className="a-input" />{err("firstName")}</div>
          <div className="sm:col-span-2"><label className="a-label">Last name</label><input name="lastName" required maxLength={50} className="a-input" />{err("lastName")}</div>
          <div className="sm:col-span-3"><label className="a-label">Email</label><input name="email" type="email" required className="a-input" />{err("email")}</div>
          <div className="sm:col-span-3"><label className="a-label">Mobile</label><input name="phone" required inputMode="numeric" placeholder="03XX-XXXXXXX" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} className="a-input font-mono" />{err("phone")}</div>
          <div className="sm:col-span-2"><label className="a-label">WhatsApp no.</label><input name="whatsapp" inputMode="numeric" placeholder="03XX-XXXXXXX" className="a-input font-mono" />{err("whatsapp")}</div>
          <div className="sm:col-span-2"><label className="a-label">Country</label><select name="country" value={country} onChange={(e) => setCountry(e.target.value)} className="a-input">{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="a-label">{country === "Pakistan" ? "CNIC no." : "Passport no."} (optional)</label><input name="cnic" value={cnic} onChange={(e) => setCnic(country === "Pakistan" ? maskCnic(e.target.value) : e.target.value)} placeholder={country === "Pakistan" ? "12345-1234567-1" : ""} className="a-input font-mono" />{err("cnic")}</div>
          <div className="sm:col-span-6"><label className="a-label">Address *</label><input name="address" required className="a-input" />{err("address")}</div>
          <div className="sm:col-span-2"><label className="a-label">Province</label><select name="province" defaultValue="Sindh" className="a-input"><option value="">—</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="a-label">City *</label><input name="city" required defaultValue="Karachi" className="a-input" />{err("city")}</div>
          <div className="sm:col-span-2"><label className="a-label">Highest academic qualification</label><input name="qualification" className="a-input" /></div>
          <div className="sm:col-span-3"><label className="a-label">PMDC no. (medical doctors only)</label><input name="pmdcNo" className="a-input" /></div>
          <div className="sm:col-span-3"><label className="a-label">Organization / institute</label><input name="institution" defaultValue="Liaquat National Hospital" className="a-input" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="lnhStaff" checked={staff} onChange={(e) => setStaff(e.target.checked)} />LNH staff</label>
          <div className="sm:col-span-2"><label className="a-label">Employee # {staff && <span className="text-rose-600">*</span>}</label><input name="employeeId" className="a-input font-mono" placeholder="e.g. 10452" />{err("employeeId")}</div>
          <div className="sm:col-span-2"><label className="a-label">Department</label><input name="department" className="a-input" /></div>
        </section>

        <section className="a-card p-5">
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-[240px] flex-1"><label className="a-label">Designation (fee tier) <span className="text-rose-600">*</span></label>
              <input type="hidden" name="categoryId" value={catId ?? ""} />
              <select name="designation" required value={designation} onChange={(e) => setDesignation(e.target.value)} className={cn("a-input", !designation && "text-slate-400")}><option value="" disabled>Select the designation…</option>{cats.map((c) => <optgroup key={c.id} label={pkr(c.fee)}>{c.designations.map((d) => <option key={d}>{d}</option>)}</optgroup>)}</select>{err("designation")}</div>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="includePass" checked={pass} onChange={(e) => setPass(e.target.checked)} />Symposium pass {cat ? `(${pkr(cat.fee)})` : "(fee after choosing the designation)"}</label>
            <div><label className="a-label">Extra banquet passes ({pkr(banquet.fee)} each; 1 included with the pass)</label><select name="banquetQty" disabled={!pass} value={pass ? banq : 0} onChange={(e) => setBanq(Number(e.target.value))} className="a-input w-28">{Array.from({ length: banquet.max + 1 }, (_, i) => i).map((n) => <option key={n} value={n}>{n === 0 ? "No" : n}</option>)}</select></div>
          </div>
          {groups.map(([k, label]) => {
            const list = items.filter((i) => (k === "WORKSHOP") === (i.kind === "WORKSHOP"));
            if (!list.length) return null;
            return (
              <div key={k} className="mt-5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {list.map((i) => {
                    const full = i.left === 0, on = sel.includes(i.id);
                    return (
                      <li key={i.id}><label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition", on ? "border-lnh-blue bg-lnh-blue/5" : "border-slate-200 hover:border-slate-300", full && "cursor-not-allowed opacity-50")}>
                        <input type="checkbox" name="sessionIds" value={i.id} disabled={full} checked={on} onChange={(e) => setSel((s) => e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id))} className="mt-0.5" />
                        <span className="flex-1"><span className="font-medium text-slate-800">{i.title}</span><span className="block text-xs text-slate-500">{i.when} · {i.left == null ? "open" : full ? "full" : `${i.left} seats left`}</span></span>
                        <span className="whitespace-nowrap text-xs font-semibold">{i.fee ? pkr(i.fee) : "Free"}</span>
                      </label></li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      </div>

      <aside className="a-card h-fit space-y-4 p-5 lg:sticky lg:top-6">
        <h2 className="font-display text-base font-bold">Payment</h2>
        <div className="grid grid-cols-2 gap-2">
          {[["CASH", "Cash"], ["CARD", "Card machine"], ["WAIVED", "Waived"], ["PENDING", "Pay later"]].map(([v, l]) => (
            <label key={v} className={cn("cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-semibold", pay === v ? "border-lnh-navy bg-lnh-navy text-white" : "border-slate-200 text-slate-600")}>
              <input type="radio" name="payment" value={v} checked={pay === v} onChange={() => setPay(v)} className="sr-only" />{l}</label>
          ))}
        </div>
        {(pay === "CASH" || pay === "CARD") && <div><label className="a-label">Receipt no. *</label><input name="receipt" required minLength={3} className="a-input" />{err("receipt")}</div>}
        {fe.allowDuplicate && <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><input type="checkbox" name="allowDuplicate" className="mt-0.5" />Different person: register anyway (I have checked the existing registration)</label>}
        <dl className="space-y-1 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{pkr(sub)}</dd></div>
          {procPct > 0 && <div className="flex justify-between"><dt className="text-slate-500">Tax & processing ({procPct}%)</dt><dd>{pkr(total - sub)}</dd></div>}
          <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{pay === "WAIVED" ? <><s className="mr-2 text-sm font-normal text-slate-400">{pkr(total)}</s>{pkr(0)}</> : pkr(total)}</dd></div>
        </dl>
        <Go />
        <p className="text-xs text-slate-500">Same registration number series, seat caps and confirmation email and WhatsApp / SMS as online. The QR pass opens right after.</p>
      </aside>
    </form>
  );
}
