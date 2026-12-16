import "server-only";
import { eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { schema as s } from "./db";

/**
 * 16 Dec 2026: registration filters shared by Admin → Registrations and its CSV / Excel / PDF exports.
 * type: symposium = has the Symposium Registration · workshop = workshop tickets only · withws = has at least one workshop ticket.
 * ws: registrations holding a ticket for that workshop.
 */
export type RegFilter = { q?: string; status?: string; cat?: string; type?: string; ws?: string };
export const REG_TYPES: [string, string][] = [["", "All registrations"], ["symposium", "Symposium registration"], ["workshop", "Workshop tickets only"], ["withws", "With workshop tickets"]];
export const STATUSES = ["PENDING", "PAID", "WAIVED", "FAILED", "REFUNDED"];

export function regFilterFrom(p: URLSearchParams | Record<string, string | undefined>): RegFilter {
  const get = (k: string) => (p instanceof URLSearchParams ? p.get(k) : p[k]) || undefined;
  return { q: get("q"), status: get("status"), cat: get("cat"), type: get("type"), ws: get("ws") };
}

export function regConds(f: RegFilter): SQL[] {
  const c: SQL[] = [];
  if (f.q?.trim()) {
    const q = `%${f.q.trim()}%`;
    c.push(or(ilike(s.registrations.regNo, q), ilike(s.registrations.firstName, q), ilike(s.registrations.lastName, q), ilike(s.registrations.email, q), ilike(s.registrations.phone, q), ilike(s.registrations.institution, q))!);
  }
  if (f.status && STATUSES.includes(f.status)) c.push(eq(s.registrations.paymentStatus, f.status as any));
  if (f.cat && Number(f.cat)) c.push(eq(s.registrations.categoryId, Number(f.cat)));
  if (f.type === "symposium") c.push(eq(s.registrations.hasPass, true));
  if (f.type === "workshop") c.push(eq(s.registrations.hasPass, false));
  if (f.type === "withws") c.push(sql`exists (select 1 from registration_items i where i.registration_id = ${s.registrations.id})`);
  if (f.ws) c.push(sql`exists (select 1 from registration_items i where i.registration_id = ${s.registrations.id} and i.session_id = ${f.ws})`);
  return c;
}

/** Query string of the active filters (for export links and paging). */
export const regFilterQs = (f: RegFilter) => new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
