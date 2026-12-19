import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { payProReport } from "@/lib/paypro-report";
import { recordsSheet, xlsxResponse } from "@/lib/xlsx";
import { fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** 19 Dec 2026: the PayPro report as Excel (Super Admin only). */
export async function GET() {
  const u = await apiUser("payments");
  if (!u) return new Response("Forbidden", { status: 403 });
  const [me] = await db.select({ role: s.users.role }).from(s.users).where(eq(s.users.id, u.sub));
  if (me?.role !== "SUPER_ADMIN") return new Response("Forbidden", { status: 403 });
  const { rows, failures, flags, summary: m } = await payProReport();
  const none = (t: string) => [{ Note: t }];
  const sub = `Generated ${fmtDateTime(new Date())} (Pakistan time)`;
  const summary = [
    { Item: "Registrations that opened a PayPro payment", Value: m.regs },
    { Item: "PayPro orders", Value: m.orders },
    { Item: "Registrations with 2 or more PayPro orders", Value: m.multiOrders },
    { Item: "Registrations paid through PayPro (all)", Value: m.paidPaypro },
    { Item: "Failed card attempts", Value: m.failed },
    { Item: "Registrations with a failed attempt", Value: m.regsWithFailure },
    { Item: "  of which paid later (PayPro or another way)", Value: m.paidAfterFailure },
    { Item: "STUCK: failed card attempt and still not paid", Value: m.stuck },
    ...m.outcomes.map(([k, v]) => ({ Item: `Outcome: ${k}`, Value: v })),
    ...m.messages.map(([k, v]) => ({ Item: `Failure message: ${k || "(none)"}`, Value: v })),
  ];
  return xlsxResponse(`paypro-report-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    recordsSheet("Summary", summary, { title: "PayPro payment report", subtitle: sub }),
    recordsSheet("Registrations", rows.length ? rows.map((r) => ({
      "Reg no": r.regNo, Name: r.name, Phone: r.phone, Email: r.email, "Fee (PKR)": r.fee, "Registration status": r.regStatus, "Paid by": r.paidBy, "Paid at": r.paidAt,
      Registered: r.registeredAt, "PayPro orders": r.orders, "First order": r.firstOrder, "Last order": r.lastOrder, "Last PayPro ID": r.lastPayProId,
      "Last order status": r.lastOrderStatus, "Order expires": r.orderExpires, "Failed card attempts": r.failed, "Last failure": r.lastFailure, "Last failure message": r.lastFailureMsg, Outcome: r.outcome,
    })) : none("No PayPro payments yet."), { title: "Registrations that opened a PayPro payment", subtitle: sub }),
    recordsSheet("Card failures", failures.length ? failures.map((f) => ({
      Time: f.at, "Reg no": f.regNo, Name: f.name, Phone: f.phone, "PayPro ID": f.payProId, "Order (txn)": f.txn, Status: f.status, Message: f.msg, "Recorded by": f.source === "portal" ? "Portal" : "Web-server log", "Registration status now": f.regStatus,
    })) : none("No failed card attempts recorded."), { title: "Each failed card attempt", subtitle: sub }),
    recordsSheet("Flagged payments", flags.length ? flags.map(({ p, regNo, first, last, phone }) => ({
      Date: p.createdAt, "Reg no": regNo, Name: `${first} ${last}`, Phone: phone, Flag: p.flag, Note: p.flagNote, "Amount (PKR)": p.amount, "Paid by": p.provider, "Order (txn)": p.txnRef,
    })) : none("No flagged payments."), { title: "Flagged payments (duplicate, late, short)", subtitle: sub }),
  ]);
}
