import "server-only";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema as s } from "./db";

/**
 * 19 Dec 2026: PayPro payment problems report (Super Admin, Admin -> Payments -> PayPro report).
 * One row per registration that opened a PayPro order, with its outcome, plus every failed card attempt.
 * Failed attempts come from two places: what the portal records on PayPro's return (payments.raw.returns, from 19 Dec)
 * and, before that, the web-server access logs (the return address carries ?txn=..&status=..&msg=..), when the app may read them.
 * Log locations: PAYPRO_ACCESS_LOGS (comma-separated files or folders) or the cPanel defaults below.
 */
const LOG_PLACES = (process.env.PAYPRO_ACCESS_LOGS || "/etc/apache2/logs/domlogs,/usr/local/apache/domlogs,/home/symposium2027/logs").split(",").map((x) => x.trim()).filter(Boolean);
const LOG_NAME = /symposium2027/i;
const FAIL = /fail|declin|error|cancel|reject|timeout|expired/i;

export type Attempt = { at: Date; txn: string; status: string; msg: string; ordId: string; source: "portal" | "log" };
export type ReportRow = {
  regId: string; regNo: string; name: string; phone: string; email: string; fee: number; regStatus: string; paidBy: string; paidAt: Date | null; registeredAt: Date;
  orders: number; firstOrder: Date | null; lastOrder: Date | null; lastPayProId: string; lastOrderStatus: string; orderExpires: Date | null;
  failed: number; lastFailure: Date | null; lastFailureMsg: string; outcome: string; stuck: boolean;
};

async function logAttempts(): Promise<{ attempts: Attempt[]; files: string[]; unreadable: string[] }> {
  const files: string[] = [], unreadable: string[] = [], attempts: Attempt[] = [], seen = new Set<string>();
  for (const place of LOG_PLACES) {
    let list: string[] = [];
    try {
      const st = fs.statSync(place);
      if (st.isDirectory()) list = fs.readdirSync(place).filter((n) => LOG_NAME.test(n)).map((n) => path.join(place, n));
      else list = [place];
    } catch { continue; }
    for (const f of list) {
      let real = f; try { real = fs.realpathSync(f); } catch {}
      if (seen.has(real)) continue; seen.add(real);
      try { if (!fs.statSync(real).isFile()) continue; fs.accessSync(real, fs.constants.R_OK); } catch { unreadable.push(f); continue; }
      files.push(f);
      const input = f.endsWith(".gz") ? fs.createReadStream(real).pipe(zlib.createGunzip()) : fs.createReadStream(real);
      const rl = readline.createInterface({ input, crlfDelay: Infinity });
      try {
        for await (const line of rl) {
          if (!line.includes("/api/payments/paypro/return")) continue;
          const a = parseLogLine(line); if (a) attempts.push(a);
        }
      } catch { unreadable.push(`${f} (could not be read to the end)`); }
    }
  }
  return { attempts, files, unreadable };
}

const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
export function parseLogLine(line: string): Attempt | null {
  const m = line.match(/\[(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})\] "(?:GET|POST) (\S+)/);
  if (!m) return null;
  const off = (m[7] === "-" ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  const at = new Date(Date.UTC(+m[3], MON[m[2]] ?? 0, +m[1], +m[4], +m[5], +m[6]) - off * 60_000);
  let q: URLSearchParams; try { q = new URL(m[10], "https://x").searchParams; } catch { return null; }
  return { at, txn: q.get("txn") || "", status: (q.get("status") || "").trim(), msg: (q.get("msg") || q.get("message") || "").trim(), ordId: q.get("ordId") || q.get("ordid") || "", source: "log" };
}

export async function payProReport() {
  const pays = await db.select().from(s.payments).where(eq(s.payments.provider, "paypro")).orderBy(s.payments.createdAt);
  const regIds = [...new Set(pays.map((p) => p.registrationId))];
  const regs = regIds.length ? await db.select().from(s.registrations).where(inArray(s.registrations.id, regIds)) : [];
  const [{ paidPaypro }] = await db.select({ paidPaypro: sql<number>`count(*)::int` }).from(s.registrations)
    .where(sql`${s.registrations.paymentMethod} = 'paypro' and ${s.registrations.paymentStatus} = 'PAID'`);
  const flags = await db.select({ p: s.payments, regNo: s.registrations.regNo, first: s.registrations.firstName, last: s.registrations.lastName, phone: s.registrations.phone })
    .from(s.payments).innerJoin(s.registrations, eq(s.registrations.id, s.payments.registrationId)).where(isNotNull(s.payments.flag)).orderBy(desc(s.payments.createdAt));

  // attempts recorded by the portal (from 19 Dec) + from the access logs; the same return seen in both counts once
  const portal: Attempt[] = pays.flatMap((p) => {
    const r = (p.raw ?? {}) as { returns?: { at: string; status: string; msg: string; ordId: string }[] };
    return (Array.isArray(r.returns) ? r.returns : []).map((x) => ({ at: new Date(x.at), txn: p.txnRef, status: x.status || "", msg: x.msg || "", ordId: x.ordId || "", source: "portal" as const }));
  });
  const logs = await logAttempts();
  const all = [...portal];
  for (const a of logs.attempts) if (!portal.some((p) => p.txn === a.txn && p.status === a.status && Math.abs(+p.at - +a.at) < 120_000)) all.push(a);
  const statuses = new Map<string, number>(), msgs = new Map<string, number>();
  for (const a of all) statuses.set(a.status || "(none)", (statuses.get(a.status || "(none)") || 0) + 1);
  const failures = all.filter((a) => FAIL.test(a.status)).sort((a, b) => +a.at - +b.at);
  for (const f of failures) msgs.set(f.msg || f.status, (msgs.get(f.msg || f.status) || 0) + 1);
  const failsByTxn = new Map<string, Attempt[]>();
  for (const f of failures) failsByTxn.set(f.txn, [...(failsByTxn.get(f.txn) || []), f]);

  const rows: ReportRow[] = regs.map((r) => {
    const mine = pays.filter((p) => p.registrationId === r.id), last = mine[mine.length - 1];
    const fl = mine.flatMap((p) => failsByTxn.get(p.txnRef) || []).sort((a, b) => +b.at - +a.at);
    const paidPay = r.paymentStatus === "PAID" && r.paymentMethod === "paypro";
    const outcome = paidPay ? (fl.length ? "Paid by PayPro after failed attempt(s)" : "Paid by PayPro")
      : r.paymentStatus === "PAID" ? `Paid another way after trying PayPro`
      : r.paymentStatus === "WAIVED" ? "Waived" : r.paymentStatus === "REFUNDED" ? "Refunded"
      : r.paymentStatus === "FAILED" ? (fl.length ? "Cancelled after failed card attempt(s)" : "Cancelled (seat hold ended)")
      : fl.length ? "NOT PAID: card attempt(s) failed" : "NOT PAID: PayPro order open";
    const exp = (last?.raw as { expiresAt?: string } | null)?.expiresAt;
    return {
      regId: r.id, regNo: r.regNo, name: [r.title, r.firstName, r.lastName].filter(Boolean).join(" "), phone: r.phone, email: r.email, fee: r.totalFee,
      regStatus: r.paymentStatus, paidBy: r.paymentMethod ?? "", paidAt: r.paidAt, registeredAt: r.createdAt,
      orders: mine.length, firstOrder: mine[0]?.createdAt ?? null, lastOrder: last?.createdAt ?? null, lastPayProId: last?.providerRef ?? "",
      lastOrderStatus: last?.status ?? "", orderExpires: exp ? new Date(exp) : null,
      failed: fl.length, lastFailure: fl[0]?.at ?? null, lastFailureMsg: fl[0] ? fl[0].msg || fl[0].status : "", outcome,
      stuck: outcome === "NOT PAID: card attempt(s) failed",
    };
  }).sort((a, b) => Number(b.stuck) - Number(a.stuck) || a.outcome.localeCompare(b.outcome) || +(b.lastOrder ?? 0) - +(a.lastOrder ?? 0));

  const payByTxn = new Map(pays.map((p) => [p.txnRef, p])), regById = new Map(regs.map((r) => [r.id, r]));
  const failureRows = failures.map((f) => {
    const p = payByTxn.get(f.txn), r = p ? regById.get(p.registrationId) : undefined;
    return { ...f, regId: r?.id ?? "", regNo: r?.regNo ?? "", name: r ? [r.title, r.firstName, r.lastName].filter(Boolean).join(" ") : "", phone: r?.phone ?? "", payProId: p?.providerRef || f.ordId, regStatus: r?.paymentStatus ?? "" };
  });
  const outcomes = new Map<string, number>(); rows.forEach((r) => outcomes.set(r.outcome, (outcomes.get(r.outcome) || 0) + 1));
  return {
    rows, failures: failureRows, flags,
    summary: {
      regs: regs.length, orders: pays.length, paidPaypro, multiOrders: rows.filter((r) => r.orders >= 2).length,
      outcomes: [...outcomes].sort((a, b) => b[1] - a[1]),
      returns: all.length, failed: failures.length, regsWithFailure: rows.filter((r) => r.failed > 0).length,
      stuck: rows.filter((r) => r.stuck).length, paidAfterFailure: rows.filter((r) => r.failed > 0 && r.regStatus === "PAID").length,
      statuses: [...statuses].sort((a, b) => b[1] - a[1]), messages: [...msgs].sort((a, b) => b[1] - a[1]).slice(0, 10),
      logFiles: logs.files, logUnreadable: logs.unreadable, portalReturns: portal.length,
    },
  };
}
