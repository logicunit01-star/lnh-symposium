import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getEvent } from "./event";
import { db, schema as s } from "./db";
import { basicInfo } from "./registration";
import { normaliseCnic } from "./reg-fields";
import { TITLES } from "./utils";

/**
 * Editing the details of a registration (2 Dec 2026). Staff (registrations.edit) edit any registration from Admin → Registrations;
 * the delegate edits their own from My Registration until the symposium starts. The fee is never changed here: the designation can
 * only move within the same fee tier (staff only), and the email of a delegate's own edit stays their sign-in email.
 * Every change is written to the staff audit log ("who changed what"), shown on the registration.
 */
export const DETAIL_FIELDS = [
  ["title", "Title"], ["gender", "Gender"], ["firstName", "First name"], ["lastName", "Last name"], ["email", "Email"], ["phone", "Mobile"], ["whatsapp", "WhatsApp"],
  ["cnic", "CNIC / passport"], ["country", "Country"], ["province", "Province"], ["city", "City"], ["address", "Address"], ["institution", "Institution"],
  ["specialty", "Specialty"], ["qualification", "Qualification"], ["pmdcNo", "PMDC no."], ["designation", "Designation"], ["employeeId", "LNH employee #"],
] as const;
type Key = (typeof DETAIL_FIELDS)[number][0];
export type Details = Partial<Record<Key, string | null>>;

const str = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.trim() : ""; };
const show = (k: Key, v: string | null | undefined) => (!v ? "(empty)" : k === "cnic" ? `•••${v.replace(/\W/g, "").slice(-4)}` : v);

/** Reads and checks the form. Returns the values to save, or an error message for the person. */
export function readDetails(f: FormData, o: { email?: string; designations?: string[] | null; staff: boolean }): { error: string } | { data: Details } {
  const country = str(f, "country") || "Pakistan";
  const p = basicInfo.safeParse({
    title: str(f, "title"), gender: str(f, "gender"), firstName: str(f, "firstName"), lastName: str(f, "lastName"), email: o.email ?? str(f, "email"),
    phone: str(f, "phone"), whatsapp: str(f, "whatsapp"), address: str(f, "address"), country, province: str(f, "province"), city: str(f, "city"),
    cnic: str(f, "cnic"), pmdcNo: str(f, "pmdcNo"), qualification: str(f, "qualification"), institution: str(f, "institution"),
  });
  if (!p.success) {
    const i = p.error.issues[0], label = DETAIL_FIELDS.find(([k]) => k === i.path[0])?.[1] ?? String(i.path[0] ?? "");
    return { error: `${label}: ${i.message}` };
  }
  const d = p.data;
  if (!TITLES.includes(d.title)) return { error: "Title: choose one from the list." };
  const specialty = str(f, "specialty");
  if (specialty.length > 80) return { error: "Specialty: at most 80 characters." };
  const data: Details = {
    title: d.title, gender: d.gender, firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone, whatsapp: d.whatsapp || null,
    cnic: d.cnic ? normaliseCnic(d.cnic, country) : null, country, province: /^pakistan$/i.test(country) ? d.province || null : null, city: d.city, address: d.address,
    institution: d.institution, specialty: specialty || null, qualification: d.qualification || null, pmdcNo: d.pmdcNo || null,
  };
  if (o.staff) {
    const des = str(f, "designation");
    if (o.designations?.length && des) {
      if (!o.designations.includes(des)) return { error: "Designation: choose one in the same fee tier. A designation in another tier changes the fee: cancel this registration and register again." };
      data.designation = des;
    }
    const emp = str(f, "employeeId");
    if (emp.length > 20) return { error: "LNH employee #: at most 20 characters." };
    data.employeeId = emp || null;
  }
  return { data };
}

/** Saves the details on the given registrations (and the delegate's account) and logs the changes. Returns the change summary. */
export async function saveDetails(regIds: string[], data: Details, actor: string, o: { accountId?: string | null } = {}) {
  if (!regIds.length) return "";
  const regs = await db.select().from(s.registrations).where(inArray(s.registrations.id, regIds));
  const first = regs[0] as unknown as Record<string, string | null>;
  const changes = (Object.keys(data) as Key[]).filter((k) => (first[k] ?? null) !== (data[k] ?? null)).map((k) => `${DETAIL_FIELDS.find(([x]) => x === k)![1]}: ${show(k, first[k])} → ${show(k, data[k])}`);
  if (!changes.length) return "";
  await db.update(s.registrations).set({ ...(data as object), updatedAt: new Date() } as never).where(inArray(s.registrations.id, regIds));
  if (o.accountId) { // keep the account current for the next booking (the sign-in email is not changed here)
    const { email: _e, designation: _d, employeeId: _x, ...acc } = data;
    await db.update(s.accounts).set(acc as never).where(eq(s.accounts.id, o.accountId));
  }
  const detail = changes.join("; ");
  await db.insert(s.staffAudit).values(regs.map((r) => ({ actor, targetId: r.id, target: `Registration ${r.regNo}`, action: "Edited details", detail })));
  return detail;
}

/** The delegate's registrations: own orders plus those made with the same email without an account (desk, guest, volunteer). */
export async function myRegistrations(a: { id: string; email: string }) {
  return db.select().from(s.registrations)
    .where(or(eq(s.registrations.accountId, a.id), and(isNull(s.registrations.accountId), sql`lower(${s.registrations.email}) = ${a.email.toLowerCase()}`)));
}
/** Editing closes when the symposium starts or once the delegate has checked in (then the registration desk corrects it). */
export async function editLock(regs: { checkedInAt: Date | null }[]) {
  const ev = await getEvent();
  if (regs.some((r) => r.checkedInAt)) return "You have checked in, so your details can now only be corrected at the registration desk.";
  if (Date.now() >= new Date(ev.startDate).getTime()) return "The symposium has started, so your details can now only be corrected at the registration desk.";
  return null;
}

