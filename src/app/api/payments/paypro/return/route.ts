import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { checkPayPro } from "@/lib/payments";
import { appUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
// The customer comes back from Click2Pay here (?txn=<our order number>&ordId=<PayProId>&status=&msg=).
// The status in the address is not trusted: the order status is asked from PayPro.
export async function GET(req: Request) {
  const u = new URL(req.url), txn = u.searchParams.get("txn") || "";
  const pay = txn ? await db.query.payments.findFirst({ where: eq(s.payments.txnRef, txn) }) : null;
  if (!pay) return NextResponse.redirect(`${appUrl()}/`, 303);
  const [r] = await db.select({ t: s.registrations.accessToken }).from(s.registrations).where(eq(s.registrations.id, pay.registrationId));
  // 19 Dec 2026: keep what PayPro reported on each return (for the Super Admin PayPro report); the status still comes from ggos
  const st = (u.searchParams.get("status") || "").slice(0, 40), msg = (u.searchParams.get("msg") || u.searchParams.get("message") || "").slice(0, 300);
  if (st || msg) {
    const raw = (pay.raw && typeof pay.raw === "object" ? pay.raw : {}) as Record<string, unknown>;
    const returns = Array.isArray(raw.returns) ? (raw.returns as unknown[]).slice(-19) : [];
    await db.update(s.payments).set({ raw: { ...raw, returns: [...returns, { at: new Date().toISOString(), status: st, msg, ordId: (u.searchParams.get("ordId") || "").slice(0, 40) }] } as any })
      .where(eq(s.payments.id, pay.id)).catch((e) => console.error("PayPro return log", e));
  }
  let q = "?pending=1";
  try {
    const c = await checkPayPro(txn);
    if (c?.paid) q = "?paid=1";
    else if ((u.searchParams.get("status") || "").toLowerCase() === "failure") q = "?failed=1";
  } catch (e) { console.error("PayPro return check", e); }
  return NextResponse.redirect(`${appUrl()}/register/success/${r.t}${q}`, 303);
}
