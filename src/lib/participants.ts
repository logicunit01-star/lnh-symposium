import "server-only";
import { and, asc, eq, ilike, isNotNull, isNull, or, type SQL } from "drizzle-orm";
import { db, schema as s } from "./db";

/**
 * 16 Dec 2026: Workshop participants (every workshop ticket), with filters shared by the page and its exports.
 * pay: confirmed (paid / waived) · pending · cancelled. att: door (scanned at the door) · confirmed (attendance confirmed)
 * · absent (not scanned, not confirmed) · cert (certificate issued).
 */
export type PartFilter = { q?: string; ws?: string; dept?: string; pay?: string; att?: string };
export const PAY_OPTS: [string, string][] = [["", "Any payment"], ["confirmed", "Paid / waived"], ["pending", "Payment pending"], ["cancelled", "Cancelled / refunded"]];
export const ATT_OPTS: [string, string][] = [["", "Any attendance"], ["door", "Admitted at the door"], ["confirmed", "Attendance confirmed"], ["absent", "Not attended yet"], ["cert", "Certificate issued"]];

export const partFilterFrom = (p: URLSearchParams | Record<string, string | undefined>): PartFilter => {
  const get = (k: string) => (p instanceof URLSearchParams ? p.get(k) : p[k]) || undefined;
  return { q: get("q"), ws: get("ws"), dept: get("dept"), pay: get("pay"), att: get("att") };
};
export const partFilterQs = (f: PartFilter) => new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();

export async function participants(f: PartFilter, limit?: number, offset = 0) {
  const c: SQL[] = [eq(s.sessions.type, "WORKSHOP")];
  if (f.q?.trim()) {
    const q = `%${f.q.trim()}%`;
    c.push(or(ilike(s.registrations.regNo, q), ilike(s.registrationItems.ticketNo, q), ilike(s.registrations.firstName, q), ilike(s.registrations.lastName, q), ilike(s.registrations.email, q), ilike(s.registrations.phone, q), ilike(s.registrations.institution, q))!);
  }
  if (f.ws) c.push(eq(s.sessions.id, f.ws));
  if (f.dept) c.push(eq(s.sessions.department, f.dept));
  if (f.pay === "confirmed") c.push(or(eq(s.registrations.paymentStatus, "PAID"), eq(s.registrations.paymentStatus, "WAIVED"))!);
  if (f.pay === "pending") c.push(eq(s.registrations.paymentStatus, "PENDING"));
  if (f.pay === "cancelled") c.push(or(eq(s.registrations.paymentStatus, "FAILED"), eq(s.registrations.paymentStatus, "REFUNDED"))!);
  if (f.att === "door") c.push(isNotNull(s.registrationItems.attendedAt));
  if (f.att === "confirmed") c.push(isNotNull(s.registrationItems.verifiedAt));
  if (f.att === "absent") c.push(and(isNull(s.registrationItems.attendedAt), isNull(s.registrationItems.verifiedAt))!);
  if (f.att === "cert") c.push(isNotNull(s.registrationItems.certNo));
  const q = db.select({ i: s.registrationItems, r: s.registrations, w: { id: s.sessions.id, no: s.sessions.workshopNo, title: s.sessions.title, department: s.sessions.department, startsAt: s.sessions.startsAt, hall: s.sessions.hall } })
    .from(s.registrationItems)
    .innerJoin(s.registrations, eq(s.registrations.id, s.registrationItems.registrationId))
    .innerJoin(s.sessions, eq(s.sessions.id, s.registrationItems.sessionId))
    .where(and(...c)).orderBy(asc(s.sessions.startsAt), asc(s.sessions.workshopNo), asc(s.registrations.lastName));
  return limit ? q.limit(limit).offset(offset) : q;
}

export const payLabel = (st: string) => (st === "PAID" ? "Paid" : st === "WAIVED" ? "Waived" : st === "PENDING" ? "Pending" : st === "FAILED" ? "Cancelled" : st === "REFUNDED" ? "Refunded" : st);
